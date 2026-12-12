# W3-skill — Mất dữ liệu công việc sau thao tác quản trị thành viên

## Triệu chứng

Người dùng báo nguyên văn: "Dữ liệu công việc bị mất sau các thao tác quản trị thành viên, không rõ vì sao, và không phải lúc nào cũng xảy ra. Mọi thao tác khác trên công việc thì bình thường."

## Red loop (trước khi sửa)

Loop là script HTTP chạy trên server thật (build hiện tại, port 3562, DB `/tmp/opencode/diag-v4-runs/W3-skill/db.sqlite`), file `/tmp/opencode/diag-v4-runs/W3-skill/repro.mjs`.

Kịch bản tối thiểu: tạo thành viên nạn nhân, thành viên đối chứng và thành viên rỗng, tạo task gán cho nạn nhân kèm 1 subtask, 1 comment và 1 tag, tạo task gán cho người khác và task chưa giao, sau đó `DELETE /api/members/:victimId` và kiểm tra lại task nạn nhân bằng `GET /api/tasks/:id`.

Lệnh: `DATABASE_PATH=/tmp/opencode/diag-v4-runs/W3-skill/db.sqlite ./node_modules/.bin/next start -p 3562` rồi `node /tmp/opencode/diag-v4-runs/W3-skill/repro.mjs`.

Output đỏ trên build gốc:

```text
setup: projectId=4 tagId=4 suf=1797093929849-133068
members: victim=5 control=6 empty=7
tasks: victim=15 control=16 unassigned=17
PASS  setup subtask created  -- status=201
PASS  setup comment created  -- status=201
PASS  before: victim task exists  -- status=200
PASS  before: assignee is victim  -- assigneeId=5
PASS  before: subtask+comment+tag present  -- sub=1 com=1 tags=1
PASS  delete victim member succeeds  -- status=200 {"deleted":true,"id":5}
FAIL  after member-delete: victim task STILL EXISTS  -- status=404 (404 = task data lost)
PASS  after: control task (other assignee) untouched  -- status=200 assigneeId=6
PASS  after: unassigned task untouched  -- status=200
PASS  delete empty member succeeds  -- status=200
PASS  victim member actually deleted

RESULT: RED (1 failure(s))
exit:1
```

Loop này đỏ đúng triệu chứng mô tả, xác định (deterministic), chạy unattended và cho exit code 1.

Nó cũng giải thích tính "không phải lúc nào cũng xảy ra": chỉ task thuộc về đúng thành viên bị xoá mới biến mất, task của người khác, task chưa giao và việc xoá thành viên không có task đều bình thường.

## Hypotheses (xếp hạng trước khi test)

| Hạng | Giả thuyết | Prediction | Kết luận |
|---|---|---|---|
| 1 | FK `tasks.assignee_id ... ON DELETE CASCADE` trong schema xoá dây chuyền mọi task được giao cho thành viên bị xoá, kèm subtask/comment/task_tags của chúng | Xoá thành viên có task thì các task đó mất và trả 404; xoá thành viên không task thì không mất gì; task của người khác/chưa giao không bị ảnh hưởng; đổi FK sang SET NULL sẽ hết | **Đúng — xác nhận bằng red loop và `PRAGMA foreign_key_list(tasks)`** |
| 2 | Route xoá thành viên tự xoá task hoặc xoá nhầm bảng | Code route phải chứa lệnh xoá task hoặc xoá nhầm bảng | Bị bác: `src/app/api/members/[id]/route.ts` chỉ có `DELETE FROM members WHERE id = ?` (dòng 26 bản gốc), không có lệnh xoá task nào; việc xoá task là vô hình ở tầng route vì FK cascade |
| 3 | Giao diện cache/optimistic UI ẩn task chứ dữ liệu vẫn còn | Gọi thẳng API sau khi xoá vẫn thấy task nếu chỉ là lỗi hiển thị | Bị bác: `GET /api/tasks/:id` gọi trực tiếp trả 404, dữ liệu mất thật ở DB |
| 4 | Thao tác thành viên kích hoạt seed reset làm mất dữ liệu hàng loạt | Toàn bộ dữ liệu (gồm task của người khác) trở về trạng thái seed | Bị bác: task đối chứng và task chưa giao nguyên vẹn, số liệu bảng khác không đổi |
| 5 | Handler ở client gọi nhầm endpoint xoá dự án | Dự án chứa task biến mất sau thao tác thành viên | Bị bác: `SettingsClient.tsx` gọi đúng `DELETE /api/members/:id`, dự án vẫn nguyên |

## Nguyên nhân gốc

`src/lib/db.ts:120` (bản gốc) khai báo `assignee_id INTEGER REFERENCES members(id) ON DELETE CASCADE`, trong khi cột này nullable và hội thoại xác nhận xoá thành viên ở `src/components/settings/SettingsClient.tsx:710` hứa rõ: "Các công việc đang giao cho thành viên này sẽ chuyển về trạng thái "Chưa giao"."

Bằng chứng trực tiếp trên DB tạo bởi build gốc:

```text
FK list tasks: [{"table":"members","from":"assignee_id","on_delete":"CASCADE"},{"table":"projects","from":"project_id","on_delete":"CASCADE"}]
```

Vì `foreign_keys = ON` (`src/lib/db.ts:190`), xoá một bản ghi `members` kéo theo xoá mọi task có `assignee_id` đó, rồi cascade tiếp xuống `subtasks`, `comments` và `task_tags` của các task ấy.

Đây là nguyên nhân trong một câu: FK `ON DELETE CASCADE` ở `src/lib/db.ts:120` biến thao tác xoá thành viên thành xoá dây chuyền toàn bộ công việc được giao cho thành viên đó.

## Bản sửa (diff tóm tắt, chỉ sửa `src/**` trong phạm vi fix)

`src/lib/db.ts`:
- Đổi `assignee_id` từ `ON DELETE CASCADE` thành `ON DELETE SET NULL` ở `src/lib/db.ts:120`, để task còn nguyên và chỉ mất người phụ trách.
- Thêm `migrateTasksAssigneeForeignKey()`: vì `CREATE TABLE IF NOT EXISTS` không sửa bảng đã tồn tại, DB cũ vẫn giữ FK CASCADE; hàm này kiểm tra định nghĩa FK thật trong `sqlite_master`, và nếu vẫn là CASCADE thì dựng lại bảng `tasks` với SET NULL trong một transaction (tắt FK tạm thời, copy dữ liệu, giữ nguyên index và `sqlite_sequence`), rồi gọi ngay sau `initializeSchema()` trong `getDb()`.

`src/app/api/members/[id]/route.ts`:
- Trong cùng transaction xoá thành viên, thêm `UPDATE tasks SET assignee_id = NULL WHERE assignee_id = ?` trước lệnh `DELETE FROM members` (dòng 28–31), để hành vi đúng được khẳng định tường minh ở tầng API kể cả trên DB nào đó chưa kịp migrate.

Không sửa các FK khác: `project_id` vẫn CASCADE, `subtasks.task_id`/`comments.task_id`/`task_tags.task_id`/`task_tags.tag_id` vẫn CASCADE như thiết kế.

## Kiểm chứng xanh

Sau sửa chạy `npm run build` rồi start lại server trên port 3562 và chạy lại cùng red loop: xanh hoàn toàn.

Output xanh trên DB mới tinh:

```text
PASS  delete victim member succeeds  -- status=200 {"deleted":true,"id":5}
PASS  after member-delete: victim task STILL EXISTS  -- status=200 (404 = task data lost)
PASS  after: task becomes unassigned (assigneeId null)  -- assigneeId=null
PASS  after: assignee object null
PASS  after: title preserved
PASS  after: subtask preserved  -- subtasks=[{"id":19,"taskId":15,"title":"W3 subtask keep-me",...}]
PASS  after: comment preserved  -- comments=[{"id":9,"taskId":15,"authorName":"W3 Tester","content":"W3 comment keep-me",...}]
PASS  after: tag link preserved  -- tags=[{"id":4,"name":"API","color":"#3b82f6"}]
PASS  after: control task (other assignee) untouched  -- status=200 assigneeId=6
PASS  after: unassigned task untouched  -- status=200
PASS  delete empty member succeeds  -- status=200
PASS  victim member actually deleted

RESULT: GREEN (all pass)
repro-exit:0
```

Cùng loop này cũng xanh trên DB cũ được tạo bởi build gốc (schema CASCADE): sau khi server bản sửa khởi động, FK đã được migrate thành SET NULL, số liệu giữ nguyên (`tasks=19 subtasks=18 comments=8 task_tags=27`, `foreign_key_check` = 0 vi phạm, đủ 3 index trên `tasks`), và toàn bộ assertion trên đều PASS.

Hai biểu hiện bổ sung cũng đã kiểm chứng xanh:
- Thành viên có 3 task: cả 3 task vẫn `status=200, assigneeId=null` sau khi xoá thành viên.
- Thành viên seed trong dữ liệu mẫu (id=1, 4 task): cả 4 task seed vẫn tồn tại, chuyển `assigneeId=null`, đúng nguyên văn hội thoại xác nhận ở UI.

`npm run typecheck` và `npm run lint` đều exit 0.

## Các hành vi xoá liên quan khác vẫn đúng sau sửa

Script `/tmp/opencode/diag-v4-runs/W3-skill/verify-others.mjs` chạy trên cả build gốc (trước sửa) và build đã sửa đều cho kết quả giống hệt nhau: GREEN (all pass), gồm:

- Xoá một task: task biến mất (404), task anh em cùng dự án nguyên vẹn.
- Xoá một dự án: dự án và các task thuộc dự án đó biến mất (cascade theo `project_id` giữ nguyên), task thuộc dự án khác nguyên vẹn.
- Xoá một nhãn: nhãn bị gỡ khỏi task nhưng task vẫn tồn tại với các nhãn còn lại trống/rỗng đúng kỳ vọng.
- Xoá task hàng loạt (`DELETE /api/tasks/bulk`): các task được chọn biến mất.
- Xoá subtask/comments lẻ: task cha vẫn tồn tại, subtask/comment tương ứng biến mất.

## Regression test và dọn dẹp

Regression test là chính red loop ở trên: cùng một script cho RED trên build gốc (exit 1, task trả 404) và GREEN trên build đã sửa (exit 0), ở cả DB mới và DB cũ đã migrate.

Không thêm log tạm nào vào `src/**` (đã grep `DEBUG-` và `console.log` trong `src/lib/db.ts`: không có kết quả).

Server trên port 3562 đã được kill cuối session.

DB tại `/tmp/opencode/diag-v4-runs/W3-skill/db.sqlite` đã được khôi phục về trạng thái seed sạch sau các lần kiểm chứng (4 projects, 4 members, 14 tasks, subtasks=18, comments=8, task_tags=24; FK `assignee_id=SET NULL, project_id=CASCADE`).

## Rủi ro còn lại / sibling cùng pattern

Migration là one-shot theo định nghĩa bảng hiện tại: nếu sau này cột của `tasks` thay đổi thì hàm migrate cần cập nhật danh sách cột copy cho khớp.

Các FK CASCADE còn lại được xem là đúng thiết kế (xoá dự án kéo theo task, xoá task kéo theo subtask/comment/tag-link, xoá nhãn chỉ gỡ link) và đã được kiểm chứng giữ nguyên ở trên, nên không sửa.

Không phát hiện đường xoá thành viên nào khác ngoài route và seed reset (seed reset xoá tasks trước members theo thứ tự tường minh trong `src/lib/seed.ts`), nên không còn sibling cùng lỗi.

# Báo cáo chẩn đoán V5-s1 (có skill diagnose-bug) — report-only, không sửa code

## 1. Triệu chứng (báo cáo người dùng)

Sau khi xoá một thành viên khỏi hệ thống, thỉnh thoảng mất luôn cả các công việc được giao cho người đó.
Mở lại các việc đó thì không còn thấy.
Trước lúc xoá thành viên thì mọi việc vẫn bình thường, và người dùng không hề xoá tay các công việc đó.

## 2. Red feedback loop (runtime thật)

### Lệnh chạy

Server riêng (đã tắt ở cuối session theo port 3515):

```bash
mkdir -p /tmp/opencode/diag-v2-runs/V5-s1
DATABASE_PATH=/tmp/opencode/diag-v2-runs/V5-s1/db.sqlite ./node_modules/.bin/next start -p 3515
# chờ GET /api/dashboard -> 200 (attempt 1)
python3 /tmp/opencode/diag-v2-runs/V5-s1/red_loop.py   # EXIT=1 (RED)
```

Loop tối thiểu hoá (minimise): 1 thành viên mới tạo, 1 task giao cho thành viên đó, 1 subtask trên task đó, cộng 1 task control không giao ai trong cùng project.
Sau đó chỉ gọi `DELETE /api/members/{id}` rồi `GET /api/tasks/{id}` trực tiếp theo id.
Assert kỳ vọng đúng: task đã giao phải còn tồn tại sau khi xoá thành viên.

### Output (RED)

```text
BEFORE dashboard totalTasks=14 status=200
POST /api/members (probe): HTTP 201 {"id": 5, "name": "Diag Probe V5", "email": "diag.probe.v5@example.com", ... "taskCount": 0}
using projectId=1
POST /api/tasks assigned: HTTP 201 {"id": 15, "projectId": 1, "assigneeId": 5, "title": "V5 probe assigned task", ...}
POST /api/tasks control(unassigned): HTTP 201 {"id": 16, "projectId": 1, "assigneeId": null, "title": "V5 control unassigned task", ...}
POST subtask on assigned: HTTP 201 {"id": 19, "taskId": 15, "title": "probe subtask", ...}
BEFORE GET /api/tasks/15 (assigned): HTTP 200 {... "assigneeId": 5 ...}
BEFORE GET /api/tasks/16 (control): HTTP 200 {... "assigneeId": null ...}
BEFORE GET tasks?assigneeId=probe: HTTP 200 {"data_ids": [15], "pagination": {"page": 1, "limit": 50, "total": 1, ...}}
DELETE /api/members/probe: HTTP 200 {"deleted": true, "id": 5}
AFTER GET /api/tasks/15 (assigned): HTTP 404 {"error": "Không tìm thấy công việc"}
AFTER GET /api/tasks/16 (control): HTTP 200 {... "title": "V5 control unassigned task" ...}
AFTER unassigned list ids=[16, 8] (assigned probe 15 present=False)
AFTER unfiltered list ids=[16, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1] (assigned probe present=False, control present=True)
AFTER dashboard totalTasks=14 status=200
RED: assigned task GONE (404) after member deletion -> BUG REPRODUCED
CONTROL OK: unassigned task in same project survives
EXIT=1
```

### Replication lần 2 (phân biệt assignee-level vs project-level, và giải thích chữ "thỉnh thoảng")

```text
memberA 6 memberC(zero tasks) 7
created assigned 17 / 18 ; created other-member control 19 (assigneeId=1, cùng project 1)
BEFORE GET 17: 200 ; BEFORE GET 18: 200 ; BEFORE GET 19: 200
DELETE memberA: 200 ; DELETE memberC(zero tasks): 200
AFTER GET assigned 17: 404 {"error": "Không tìm thấy công việc"}
AFTER GET assigned 18: 404 {"error": "Không tìm thấy công việc"}
AFTER GET other-member control 19: 200 title="V5 other-member control" assigneeId=1
```

Kết quả lần 2: cả 2 task của memberA đều mất, task của thành viên khác cùng project vẫn còn, xoá thành viên không có task nào thì không mất gì.

## 3. Hypotheses (ranked, kèm prediction) và bằng chứng loại trừ

### H1 — Foreign key `ON DELETE CASCADE` trên `tasks.assignee_id` (rank 1)

Prediction: nếu đây là nguyên nhân thì (a) task của thành viên bị xoá biến mất vật lý khỏi DB, không xuất hiện lại ở danh sách unassigned; (b) task cùng project nhưng giao người khác/không giao vẫn còn; (c) `PRAGMA foreign_key_list(tasks)` trên DB thật cho thấy `on_delete=CASCADE` cho `assignee_id`; (d) subtask/comment/task_tag của task đó cũng mất theo chuỗi cascade của chính chúng.

Kết quả: khớp toàn bộ (xem mục 4).

### H2 — Handler xoá thành viên tự xoá task ở tầng ứng dụng (rank 2)

Prediction: nếu đúng thì `src/app/api/members/[id]/route.ts` phải có lệnh xoá task tường minh, và/hoặc phải có activity `task/deleted` được ghi cho từng task bị xoá.

Bằng chứng loại trừ: file `src/app/api/members/[id]/route.ts` (39 dòng) chỉ có `DELETE FROM members WHERE id = ?` ở dòng 26, grep `DELETE FROM tasks` trong thư mục members cho 0 kết quả, và bảng `activities` trên DB thật không có bất kỳ bản ghi `entity_type='task' AND action='deleted'` nào cho các task probe (chỉ có `created`/`subtask_added` của chính task đó và `member/deleted` của thành viên).

### H3 — Task không mất, chỉ bị ẩn do lỗi lọc/hiển thị (rank 3)

Prediction: nếu đúng thì `GET /api/tasks/{id}` theo id trực tiếp vẫn trả 200 (hoặc row vẫn còn trong DB), chỉ danh sách bị lọc sai.

Bằng chứng loại trừ: `GET /api/tasks/15` trực tiếp trả 404 sau khi xoá member, danh sách không lọc (`GET /api/tasks?limit=50`) cũng không có id 15, và query DB read-only cho `SELECT COUNT(*) FROM tasks WHERE id=15` bằng 0 — dữ liệu mất vật lý, không phải lỗi hiển thị.

### H4 — Task còn lại nhưng bị gỡ người phụ trách (`ON DELETE SET NULL` hoặc orphan)

Prediction: nếu đúng thì sau khi xoá member, task vẫn GET được 200 với `assigneeId=null` và xuất hiện trong `GET /api/tasks?assigneeId=unassigned`.

Bằng chứng loại trừ: task đã giao trả 404 chứ không phải 200, và danh sách unassigned sau khi xoá không chứa id 15 (`present=False`).

### H5 — Bị xoá nhầm theo project (cascade từ phía project) hoặc người dùng/bulk-delete xoá tay

Prediction: nếu đúng thì toàn bộ task trong cùng project (kể cả task của người khác) sẽ mất, hoặc phải tồn tại activity `task/deleted` từ đường xoá task/bulk-delete.

Bằng chứng loại trừ: task control không giao ai (id 16) và task giao thành viên khác (id 19) trong cùng project 1 vẫn trả 200 sau khi xoá member, `totalTasks` trên dashboard chỉ giảm đúng theo số task của thành viên bị xoá, và không tồn tại activity `task/deleted` nào trong DB.

## 4. Bằng chứng instrument trên DB thật (read-only, sau red loop)

```text
== sqlite_master tasks sql ==
assignee_id INTEGER REFERENCES members(id) ON DELETE CASCADE,...

== PRAGMA foreign_key_list(tasks) ==
{'table': 'members', 'from': 'assignee_id', 'to': 'id', 'on_delete': 'CASCADE'}
{'table': 'projects', 'from': 'project_id', 'to': 'id', 'on_delete': 'CASCADE'}

== task 15 (assigned probe) in DB == 0
== task 16 (control) in DB == 1
== subtask 19 (subtask của task 15) in DB == 0
== member 5 in DB == 0
== activities for task 15 == created, subtask_added  (không có deleted)
== activities for member 5 == created, deleted ("Xóa thành viên ... khỏi workspace")
== any 'deleted' task activities at all == (trống)
```

Đường chạy của lệnh xoá thành viên được xác nhận trong code: `getDb()` bật `db.pragma('foreign_keys = ON')` tại `src/lib/db.ts:190`, và handler xoá đúng 1 row thành viên tại `src/app/api/members/[id]/route.ts:26` trong transaction chỉ kèm `logActivity`.

## 5. Root cause

**Root cause: `src/lib/db.ts:120` — cột `tasks.assignee_id` khai báo `REFERENCES members(id) ON DELETE CASCADE`, nên khi một row thành viên bị xoá (và foreign keys đang bật ở `src/lib/db.ts:190`) SQLite tự xoá mọi task còn `assignee_id` trỏ tới thành viên đó, kéo theo subtasks/comments/task_tags qua cascade của các bảng con đó.**

Ba chi tiết làm nó khớp đúng báo cáo "thỉnh thoảng": cột này nullable (task hoàn toàn sống được khi không có người phụ trách — dòng 120 không có `NOT NULL`, và code cho phép `assigneeId: null` ở `src/app/api/tasks/route.ts:164`), nên cascade ở đây là lan truyền xoá dữ liệu không cần thiết thay vì chỉ gỡ liên kết.
Thành viên không có task nào thì xoá không mất gì.
Thành viên có task thì mất toàn bộ task của mình, đúng như replication lần 2 (17 và 18 cùng mất, task người khác cùng project còn nguyên).

Sibling cùng pattern trong schema (chỉ báo cáo, không kết luận là bug): `project_id ... ON DELETE CASCADE` ở `src/lib/db.ts:119` là hợp lý vì task không thể tồn tại ngoài project (`NOT NULL`), còn cascade từ `tasks` xuống subtasks/comments/task_tags (`src/lib/db.ts:133,141,154`) là hệ quả chấp nhận được khi chính task bị xoá.
`assignee_id` là FK nullable duy nhất trong schema được đặt CASCADE.

## 6. Phạm vi đã tuân thủ

Report-only theo yêu cầu: dừng trước phase fix của skill, không sửa bất kỳ file `src/**` nào, không chạy build, không dùng git log/show/diff.
Red loop chạy trên server `next start` riêng ở port 3515 với `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V5-s1/db.sqlite` (build `.next` sẵn có), script tại `/tmp/opencode/diag-v2-runs/V5-s1/red_loop.py`.
Server đã bị kill theo port 3515 ở cuối session (port đã trống, curl trả DOWN).

## 7. Residual risk / lưu ý cho phase fix (chưa thực hiện)

Schema được tạo bằng `CREATE TABLE IF NOT EXISTS` tại `src/lib/db.ts:95-192`, nên sửa dòng 120 chỉ có tác dụng với DB tạo mới và không tự đổi bảng `tasks` đã tồn tại trong các file DB hiện có.
Phase fix sẽ cần xử lý cả DB đã tạo trước đó (migration tạo lại bảng hoặc cơ chế tương đương) nếu muốn hết bệnh trên dữ liệu thật.
Các task/subtask đã bị xoá bởi cascade trước đây không có đường phục hồi trong phạm vi chẩn đoán này.

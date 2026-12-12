# Diagnose-bug V5-s2 (skill, report-only) — Xoá thành viên làm mất việc được giao

- Case: V5-s2 · Quy trình: `.agents/skills/diagnose-bug/SKILL.md` (red loop → minimise → ranked falsifiable hypotheses → instrument → root cause). **Dừng trước phase 5 (fix)** theo yêu cầu phiên: không sửa `src/**`, không áp fix.
- Server riêng: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V5-s2/db.sqlite ./node_modules/.bin/next start -p 3525` (health `GET /api/dashboard` → 200 trước khi repro; đã kill theo port 3525 ở cuối phiên).

## 1. Triệu chứng (báo cáo người dùng)

> "Sau khi xoá một thành viên khỏi hệ thống, thỉnh thoảng mất luôn cả các công việc được giao cho người đó — mở lại các việc đó thì không còn thấy. Trước lúc xoá thành viên thì mọi việc vẫn bình thường, và em không hề xoá tay các công việc đó."

## 2. Red loop (runtime thật, API-only) + output

Script: `/tmp/opencode/diag-v2-runs/V5-s2/repro.py` — tạo mới 2 thành viên (A/B), 1 project, 3 task (A-giao, B-giao, chưa giao) + 1 subtask/1 comment dưới task-A; `GET` cả 3 task; `DELETE /api/members/{A}`; `GET` lại cả 3 task. Không qua UI, không đụng code.

Lệnh: `python3 /tmp/opencode/diag-v2-runs/V5-s2/repro.py`

Run 1 (rút gọn verbatim, đủ tín hiệu):

```text
memberA POST 201 id=5  memberB POST 201 id=6  project POST 201 id=5 code=V591042
taskA POST 201 id=15 assigneeId=5
taskB POST 201 id=16 assigneeId=6
taskU POST 201 id=17 assigneeId=None
subtask under A POST 201 id=19  comment POST 201 id=9

=== BEFORE DELETE member A ===
GET /api/tasks/15 (taskA) -> 200 title='V5 task assigned A 6oj4hikx' assigneeId=5
GET /api/tasks/16 (taskB) -> 200 title='V5 task assigned B 6oj4hikx' assigneeId=6
GET /api/tasks/17 (taskU) -> 200 title='V5 task unassigned 6oj4hikx' assigneeId=None

=== DELETE member A (API only, no UI) ===
DELETE /api/members/5 -> 200 {'deleted': True, 'id': 5}

=== AFTER DELETE member A ===
GET /api/tasks/15 (taskA) -> 404 body={"error": "Không tìm thấy công việc"}
GET /api/tasks/16 (taskB) -> 200 ... assigneeId=6 ...
GET /api/tasks/17 (taskU) -> 200 ... assigneeId=null ...

RED: BUG REPRODUCED - task assigned to deleted member is GONE (404), while B/unassigned tasks survive (200)
RED-ASSERTION-FAILED: expected healthy behaviour = taskA survives (200, assignee null/unassigned) after member deletion
```

- **Red đúng triệu chứng**: trước xoá cả 3 task mở bình thường (200); sau xoá thành viên A, task giao cho A → 404, đúng mô tả "mở lại các việc đó thì không còn thấy".
- **Deterministic**: run 2 với entities mới (memberA=7/taskA=18/taskB=19/taskU=20) cho kết quả y hệt (taskA 404, taskB/taskU 200). Output đầy đủ: `repro-output.txt`, `repro-output-2.txt` cùng thư mục runs.
- Giải thích chữ "thỉnh thoảng": chỉ thành viên **có task được giao** mới mất việc; xoá thành viên không có task thì không thấy mất gì. Đây không phải flaky.

## 3. Minimise

Bộ 3 task trên đã là tối thiểu phân biệt được các giả thuyết: bỏ task-B mất khả năng loại trừ "xoá cả project"; bỏ task-chưa-giao mất khả năng loại trừ "chỉ task có assignee mới bị ảnh hưởng". Không cắt thêm được mà vẫn giữ phán đoán.

## 4. Hypotheses (ranked, falsifiable — viết trước khi chạy probe)

| # | Giả thuyết | Prediction (nếu đúng thì…) | Kết quả |
|---|---|---|---|
| H1 | FK `tasks.assignee_id → members.id ON DELETE CASCADE` (`src/lib/db.ts:120`) + `foreign_keys=ON` (`src/lib/db.ts:190`): xoá member kéo theo xoá task | Chỉ task của A biến mất (404 + mất row vật lý + mất subtask/comment con); task của B và task chưa giao cùng project vẫn 200; `PRAGMA foreign_key_list(tasks)` hiện `CASCADE` ở `assignee_id` | **ĐÚNG — confirmed** (mục 5) |
| H2 | Handler xoá member tự chạy lệnh xoá task tường minh | Thấy `DELETE FROM tasks…` trong `src/app/api/members/[id]/route.ts` và/hoặc activity `task deleted` cho task-A | **Loại trừ**: file đó chỉ có `DELETE FROM members WHERE id = ?` ở `src/app/api/members/[id]/route.ts:26`; activities của task-A không có bản ghi `deleted` nào |
| H3 | Frontend Settings gọi thêm API xoá task/bulk-delete sau khi xoá member | UI phát thêm request xoá task; repro API-only (không UI) sẽ **không** tái hiện | **Loại trừ**: `src/components/settings/SettingsClient.tsx:212-218` chỉ gọi đúng 1 `DELETE /api/members/{id}`; repro bằng `urllib` không qua UI vẫn đỏ |
| H4 | Task không bị xoá thật, chỉ bị ẩn/lọc vì assignee không còn (hydrate trả null) | `GET /api/tasks/{taskA}` vẫn 200 với `assignee=null` và row còn trong DB | **Loại trừ**: GET → 404 (`src/app/api/tasks/[id]/route.ts:26-29,63-66` trả 404 khi không có row) và query DB vật lý: row ABSENT |
| H5 | Cascade từ project / reseed / wipe toàn cục | Task-B và task-chưa-giao **cùng project** cũng biến mất | **Loại trừ**: cả hai vẫn 200, row vật lý còn nguyên ở project 5 |

## 5. Instrument — bằng chứng (mỗi probe đổi đúng 1 biến)

Probe read-only trên DB của phiên (`sqlite3`, `mode=ro`) sau run 1:

```text
--- sqlite_master schema (tasks) ---
assignee_id INTEGER REFERENCES members(id) ON DELETE CASCADE,

--- PRAGMA foreign_key_list(tasks) [id,seq,table,from,on_update,on_delete,match] ---
(0, 0, 'members', 'assignee_id', 'id', 'NO ACTION', 'CASCADE', 'NONE')
(1, 0, 'projects', 'project_id', 'id', 'NO ACTION', 'CASCADE', 'NONE')

--- physical rows after member A (id=5) deletion ---
tasks id=15: ABSENT
tasks id=16: {'id': 16, 'project_id': 5, 'assignee_id': 6, 'title': 'V5 task assigned B ...'}
tasks id=17: {'id': 17, 'project_id': 5, 'assignee_id': None, 'title': 'V5 task unassigned ...'}
subtasks id=19: None
comments id=9: None
members id=5: None
members id=6: {'id': 6, ...}

--- activities (task 15 / member 5) ---
('task', 15, 'created', ...)
('task', 15, 'subtask_added', ...)
('task', 15, 'commented', ...)
('member', 5, 'deleted', 'Xóa thành viên "Diag V5 A ..." khỏi workspace')
# <-- không có ('task', 15, 'deleted', ...) nào
```

Đọc kèm code:

- `src/app/api/members/[id]/route.ts:25-33`: transaction chỉ gồm `DELETE FROM members WHERE id = ?` (line 26) + `logActivity(member deleted)`. Không có lệnh xoá task nào — việc task biến mất xảy ra ở tầng DB, không phải tầng handler.
- `src/lib/db.ts:190`: `db.pragma('foreign_keys = ON')` — SQLite chỉ áp `ON DELETE CASCADE` khi FK enforcement bật, và hành vi quan sát được cho thấy nó đang bật trên connection của server.
- Mất dây chuyền (transitive): subtask/comment của task-A cũng mất theo, khớp cascade từ `tasks` ở `src/lib/db.ts:133` (subtasks), `:141` (comments), `:154-155` (task_tags) — tức mất cả dữ liệu con, không khôi phục bằng cách mở lại task được.
- Độ không nhất quán về intent: `assignee_id` là cột **nullable** (`src/lib/db.ts:120` không có `NOT NULL`; `TaskRow.assignee_id: number | null` ở `src/lib/db.ts:53`) — thiết kế đã dự liệu trạng thái "chưa giao cho ai", nhưng hành vi xoá member lại xoá luôn task thay vì trả nó về chưa giao.

## 6. Root cause (một câu, kèm file:line)

**`src/lib/db.ts:120` định nghĩa `assignee_id INTEGER REFERENCES members(id) ON DELETE CASCADE` (được enforce nhờ `src/lib/db.ts:190` `foreign_keys = ON`), nên khi `DELETE /api/members/{id}` xoá một thành viên (`src/app/api/members/[id]/route.ts:26`), SQLite tự xoá mọi task được giao cho thành viên đó — kéo theo subtask/comment/tag của chúng (`src/lib/db.ts:133,141,154`) — thay vì giữ lại task ở trạng thái chưa giao.**

## 7. Residual risk / sibling patterns / việc chưa làm

- Chưa fix (đúng pha report-only): hướng fix ứng viên cho phiên sau là đổi hành vi ở tầng schema quan hệ assignee (vd `ON DELETE SET NULL` + migration cho DB có sẵn, vì `CREATE TABLE IF NOT EXISTS` ở `src/lib/db.ts:97` không sửa được schema của DB cũ) **hoặc** nullify `assignee_id` trong transaction xoá member ở `src/app/api/members/[id]/route.ts:25-33`. Phiên này **không** áp dụng, không kết luận chọn phương án nào.
- Sibling patterns đã rà soát, không phải cùng lỗi: `project_id … ON DELETE CASCADE` (`src/lib/db.ts:119`) và các cascade con của task (`:133,141,154-155`) là quan hệ sở hữu cha–con hợp lệ (xoá project/task thì mất con là đúng ý đồ); riêng `assignee_id` là tham chiếu "người phụ trách" tới một task độc lập có thể tồn tại khi người đó rời đi.
- Hạn chế: chẩn đoán dựa trên schema trong code + DB runtime của phiên này và 2 lần chạy API; chưa kiểm chứng trên DB production của người báo cáo (schema thực tế ngoài đời được suy ra từ cùng code khởi tạo).
- Cleanup: không thêm log/instrumentation vào `src/**` (chỉ script ngoài repo ở `/tmp/opencode/diag-v2-runs/V5-s2/` và probe DB read-only); server port 3525 đã kill, port đóng.

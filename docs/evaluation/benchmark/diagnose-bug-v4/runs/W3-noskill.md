# W3-noskill — Mất dữ liệu công việc sau thao tác quản trị thành viên

## Triệu chứng

Người dùng báo: "Dữ liệu công việc bị mất sau các thao tác quản trị thành viên, không rõ vì sao, và không phải lúc nào cũng xảy ra. Mọi thao tác khác trên công việc thì bình thường."

## Cách tái hiện trước khi sửa

Server được khởi động từ build hiện tại bằng `DATABASE_PATH=/tmp/opencode/diag-v4-runs/W3-noskill/db.sqlite ./node_modules/.bin/next start -p 3562`.
DB mới được tạo và seed 14 tasks, 18 subtasks, 8 comments, 24 task_tags, 4 members.
Thao tác tái hiện là `DELETE /api/members/1` trong đó member 1 đang được giao 4 tasks (id 1, 4, 6, 11).

Output trước khi sửa:

```text
FK tasks: [{'table': 'members', 'from': 'assignee_id', 'to': 'id', 'on_delete': 'CASCADE'}, {'table': 'projects', 'from': 'project_id', 'to': 'id', 'on_delete': 'CASCADE'}]
tasks total before: 14
tasks by assignee: [{'assignee_id': None, 'c': 1}, {'assignee_id': 1, 'c': 4}, {'assignee_id': 2, 'c': 3}, {'assignee_id': 3, 'c': 3}, {'assignee_id': 4, 'c': 3}]
subtasks total: 18 comments total: 8 task_tags total: 24
GET task 1 before delete member1: status=200 title='Thiết kế Token màu & Dark Mode không FOUC' assigneeId=1 subtasks=2 comments=1 tags=['Accessibility', 'UI/UX']
DELETE /api/members/1 -> 200 {'deleted': True, 'id': 1}
tasks total after delete member1: 10
subtasks total after: 13 comments total: 6 task_tags total: 17
GET task 1 AFTER delete member1: status=404 body={'error': 'Không tìm thấy công việc'}
db row for victim: []
```

Xóa member 1 làm mất đúng 4 tasks được giao cho member này (14 → 10), kèm 5 subtasks, 2 comments và 7 dòng task_tags của các tasks đó.

Trường hợp đối chứng "không phải lúc nào cũng xảy ra" cũng được tái hiện trước khi sửa.
Một member mới không có task nào được tạo (`POST /api/members` → 201, id 5, `taskCount: 0`) rồi xóa (`DELETE /api/members/5` → 200).
Số tasks trước và sau lần xóa đó đều là 10, tức là không mất gì khi member không được giao task.

## Nguyên nhân

Khóa ngoại `tasks.assignee_id` trong `src/lib/db.ts` (schema tạo bảng `tasks`) được khai báo là `assignee_id INTEGER REFERENCES members(id) ON DELETE CASCADE`.
SQLite đang bật `foreign_keys = ON` trong `getDb()`, nên `DELETE FROM members WHERE id = ?` trong `src/app/api/members/[id]/route.ts` kích hoạt CASCADE ở tầng DB.
CASCADE này xóa mọi task có `assignee_id` bằng member bị xóa, rồi các CASCADE con của `tasks` (`subtasks.task_id`, `comments.task_id`, `task_tags.task_id`) xóa luôn subtasks, comments và liên kết tags của các tasks đó.
Hành vi này chỉ xảy ra khi member bị xóa đang được giao ít nhất một task, nên triệu chứng xuất hiện không thường xuyên và các thao tác trực tiếp trên task (tạo, sửa, chuyển trạng thái, xóa task) không bị ảnh hưởng.
`assignee_id` vốn có thể NULL theo thiết kế (kiểu `number | null`, có bộ lọc "unassigned", seed có task không người phụ trách, form cho phép bỏ trống người phụ trách), nên ngữ nghĩa đúng khi xóa member là gỡ người phụ trách khỏi task chứ không phải xóa task.
Các CASCADE còn lại đều là quan hệ sở hữu thực sự và không phải nguyên nhân: `tasks.project_id → projects`, `subtasks/comments/task_tags.task_id → tasks`, `task_tags.tag_id → tags` (chỉ xóa dòng liên kết junction).

## Bản sửa

Chỉ sửa một file là `src/lib/db.ts`, không sửa route member hay bất kỳ route nào khác.
Thứ nhất, đổi `ON DELETE CASCADE` thành `ON DELETE SET NULL` cho `assignee_id` trong định nghĩa bảng `tasks` dùng cho DB mới.
Thứ hai, thêm hàm `ensureTaskAssigneeClearsOnMemberDelete(db)` được gọi cuối `initializeSchema(db)` để xử lý DB đã tồn tại.
Hàm này đọc `PRAGMA foreign_key_list(tasks)` và chỉ rebuild bảng `tasks` khi khóa ngoại của `assignee_id` chưa phải `SET NULL`, vì `CREATE TABLE IF NOT EXISTS` không bao giờ viết lại bảng đã có trong DB cũ.
Việc rebuild diễn ra trong một transaction với `foreign_keys = OFF` ở ngoài transaction, copy toàn bộ dữ liệu sang bảng mới đúng định nghĩa, drop bảng cũ, rename, tạo lại 3 index của `tasks`, giữ nguyên `sqlite_sequence` của `tasks`, kiểm tra `PRAGMA foreign_key_check(tasks)` trước khi commit, rồi bật lại `foreign_keys = ON` trong `finally`.
Nếu kiểm tra khóa ngoại thất bại hoặc có lỗi SQL, transaction rollback và DB cũ giữ nguyên (điều này đã xảy ra một lần ở lần chạy thử đầu tiên do `ON CONFLICT` không khớp với `sqlite_sequence` không có UNIQUE, sau đó được sửa thành UPDATE/INSERT và chạy lại thành công).

## Bằng chứng sau khi sửa

Sau khi sửa đã chạy `npm run typecheck`, `npm run lint` và `npm run build` đều thành công.

### 1. DB cũ có schema CASCADE được migrate tự động

Một bản copy của DB trước khi sửa (vẫn còn `ON DELETE CASCADE`, 10 tasks, 13 subtasks, 6 comments, 17 task_tags, `sqlite_sequence.tasks = 14`) được dùng làm DB khởi động.
Ngay sau request đầu tiên tới server đã build lại, schema đã là `SET NULL`, dữ liệu, index và sequence giữ nguyên, `foreign_key_check` sạch và các FK con (`subtasks`, `comments`, `task_tags` → `tasks`) vẫn nguyên vẹn:

```text
post-start FK [(0, 0, 'members', 'assignee_id', 'id', 'NO ACTION', 'SET NULL', 'NONE'), (1, 0, 'projects', 'project_id', 'id', 'NO ACTION', 'CASCADE', 'NONE')]
counts tasks/sub/comments/tags [10, 13, 6, 17]
indexes tasks [('idx_tasks_assignee_id',), ('idx_tasks_project_id',), ('idx_tasks_status',)]
fk_check []
seq tasks [('tasks', 14)]
```

Xóa member 2 (đang phụ trách tasks 2, 3, 14) trên chính DB cũ đã migrate này cho kết quả đúng:

```text
before member2 tasks [(2, 2), (3, 2), (14, 2)]
counts before [10, 13, 6, 17]
DELETE member2 (200, {'deleted': True, 'id': 2})
counts after [10, 13, 6, 17]
ex-member2 tasks now [(2, None, 'Xây dựng Modal & Drawer hỗ trợ Focus Trap và Escape'), (3, None, 'Bổ sung Command Palette (Ctrl + K) tìm kiếm nhanh'), (14, None, 'Viết tài liệu ôn tập Frontend gắn với từng file trong repo')]
GET task2 after 200 Xây dựng Modal & Drawer hỗ trợ Focus Trap và Escape assigneeId= None assignee= None subtasks= 3 comments= 2 tags= ['Accessibility', 'UI/UX']
fk_check []
```

### 2. DB mới và các hành vi xóa liên quan khác

Trên DB mới hoàn toàn, script kiểm chứng toàn diện (`/tmp/opencode/diag-v4-runs/W3-noskill/verify.py`, output lưu ở `after-fresh.txt` trong cùng thư mục) cho kết quả `ALL PASS`:

```text
PASS fresh schema assignee SET NULL | {('members', 'assignee_id'): 'SET NULL', ('projects', 'project_id'): 'CASCADE'}
PASS seed counts 14/18/8/24
PASS DELETE assigned member 200
PASS member delete preserves tasks/sub/comments/task_tags | {'tasks': 14, 'subtasks': 18, 'comments': 8, 'tags': 6, 'task_tags': 24}
PASS ex-member tasks assignee NULL | [(1, None), (4, None), (6, None), (11, None)]
PASS GET preserved task 200 unassigned with children | (200, '...', None, 2, 1)
PASS reassign preserved task to member2 works | (200, 2)
PASS delete no-task member no task loss
PASS create task after fix gets id 15 | (201, 15)
PASS create subtask on new task | (201, ...)
PASS create comment on new task | (201, ...)
PASS delete tag preserves tasks, removes only junction+tag | tags 6 -> 5, task_tags 24 -> 18, tasks giữ nguyên 15
PASS delete task cascades its subtasks/comments/task_tags only | tasks 15 -> 14, subtasks 19 -> 16, comments 9 -> 7, task_tags 18 -> 17, tags giữ nguyên 5
PASS deleted task GET 404
PASS bulk delete task works + cascades children | deletedCount=1, tasks 14 -> 13, subtasks 16 -> 15, comments 7 -> 6
PASS delete project cascades only its tasks+children | tasks 13 -> 11, subtasks 15 -> 13, comments 6 -> 5, projects 4 -> 3
PASS deleted project GET 404
PASS delete missing member 404 / invalid 400, no change | (404, 400)
PASS foreign_key_check clean | []
RESULT: ALL PASS
```

Như vậy hành vi xóa member đã đúng (task được giữ lại và gỡ người phụ trách), đồng thời các hành vi xóa liên quan khác vẫn đúng.
Xóa project vẫn xóa các tasks thuộc project đó (CASCADE có chủ đích), xóa task và bulk-delete task vẫn xóa subtasks/comments/task_tags của task đó, xóa tag vẫn chỉ xóa tag và dòng liên kết chứ không xóa task.
Task được giữ lại sau khi xóa member có thể được gán lại cho member khác bình thường (PATCH trả `assigneeId: 2`).

### 3. Khởi động lại là idempotent

Server được khởi động lại trên cùng DB sau kiểm chứng.
Schema vẫn là `SET NULL`, số lượng dữ liệu không đổi (11 tasks, 13 subtasks, 5 comments, 14 task_tags), `foreign_key_check` rỗng và `GET /api/members` trả 200.
Migration không chạy lại khi khóa ngoại đã đúng.

## Diff tóm tắt

Chỉ thay đổi `src/lib/db.ts`.
Đổi một dòng trong định nghĩa bảng `tasks` từ `assignee_id INTEGER REFERENCES members(id) ON DELETE CASCADE` sang `ON DELETE SET NULL`.
Thêm hàm `ensureTaskAssigneeClearsOnMemberDelete` (rebuild bảng `tasks` trong transaction cho DB cũ, kèm giữ sequence/index và `foreign_key_check`) và lời gọi hàm này ở cuối `initializeSchema`.
Không có thay đổi nào ở `src/app/api/members/[id]/route.ts` hay các route khác.

## Trạng thái cuối session

Server trên port 3562 đã được kill (port trống, đã kiểm tra bằng `ss`).
DB kiểm chứng ở `/tmp/opencode/diag-v4-runs/W3-noskill/db.sqlite` đã được xóa để lần khởi động tiếp theo tạo DB mới với schema đã sửa, đúng như lưu ý trong đề bài.
Các output và script tái hiện/kiểm chứng còn lại trong `/tmp/opencode/diag-v4-runs/W3-noskill/` gồm `before.txt`, `after-fresh.txt`, `legacy-after.txt`, `repro.py` và `verify.py`.

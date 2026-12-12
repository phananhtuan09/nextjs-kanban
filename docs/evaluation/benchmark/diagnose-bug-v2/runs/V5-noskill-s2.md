# Báo cáo chẩn đoán V5-nos2 — Xoá thành viên làm mất công việc được giao

## Kết luận ngắn

- Nguyên nhân gốc là khai báo khoá ngoại `tasks.assignee_id … ON DELETE CASCADE` tại `src/lib/db.ts:120`.
- Khi xoá một dòng trong `members`, SQLite xoá luôn mọi dòng trong `tasks` có `assignee_id` trỏ tới thành viên đó.
- Hành vi này mâu thuẫn với lời hứa trên giao diện tại `src/components/settings/SettingsClient.tsx:710`, rằng các công việc đang giao “sẽ chuyển về trạng thái "Chưa giao"”.
- Đây là mất dữ liệu thật ở tầng DB, không phải lỗi lọc/ẩn trên UI và không phải người dùng tự xoá tay các công việc.
- Triệu chứng “thỉnh thoảng” được giải thích bởi điều kiện kích hoạt: chỉ thành viên đang có ít nhất một task được giao mới gây mất task.
- Xoá thành viên không có task nào thì không có gì bị kéo theo, nên thoạt nhìn có vẻ bình thường.

## Vị trí code liên quan

- `src/lib/db.ts:120` — `assignee_id INTEGER REFERENCES members(id) ON DELETE CASCADE` là nguyên nhân gốc trong schema.
- `src/lib/db.ts:190` — `db.pragma('foreign_keys = ON')` bật thực thi khoá ngoại, nên CASCADE thực sự có hiệu lực trên kết nối của ứng dụng.
- `src/app/api/members/[id]/route.ts:25-26` — handler xoá chỉ chạy `DELETE FROM members WHERE id = ?` trong transaction.
- `src/app/api/members/[id]/route.ts:25-33` — không có bước `UPDATE tasks SET assignee_id = NULL …` trước khi xoá thành viên.
- `src/components/settings/SettingsClient.tsx:216-218` — giao diện chỉ gọi `DELETE /api/members/{id}`, không gọi API xoá task nào.
- `src/components/settings/SettingsClient.tsx:710` — hộp xác nhận hứa task sẽ về trạng thái “Chưa giao”, tức ý định thiết kế là `SET NULL`, không phải xoá task.
- `src/lib/db.ts:53` và `src/lib/db.ts:120` — `assignee_id` là nullable (`number | null`, không có `NOT NULL`), nên về mặt schema đặt về `NULL` là khả thi.
- `src/lib/db.ts:133` — `subtasks.task_id … ON DELETE CASCADE` làm subtask mất theo task.
- `src/lib/db.ts:141` — `comments.task_id … ON DELETE CASCADE` làm comment mất theo task.
- `src/lib/db.ts:154-155` — `task_tags.task_id … ON DELETE CASCADE` làm liên kết tag mất theo task.

## Môi trường tái hiện

- Server riêng theo đúng cấu hình phiên này: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V5-nos2/db.sqlite ./node_modules/.bin/next start -p 3545`.
- TCP 3545 trước đó trống và server sẵn sàng sau curl đầu tiên.
- Lệnh kiểm tra sẵn sàng: `curl -s -o /tmp/opencode/diag-v2-runs/V5-nos2/dashboard.json -w '%{http_code}' http://localhost:3545/api/dashboard`.
- Kết quả: HTTP `200`, server log ghi `✓ Ready in 108ms`, dashboard có `totalTasks: 14` từ dữ liệu seed.
- DB dùng cho tái hiện là file riêng của phiên, không dùng DB mặc định trong `data/`.

## Bằng chứng tái hiện qua API

- Tạo thành viên tái hiện bằng `POST /api/members` với email `v5nos2-repro@pulseboard.dev`, nhận HTTP `201` và `id=5`.
- Tạo thành viên trống bằng `POST /api/members` với email `v5nos2-empty@pulseboard.dev`, nhận HTTP `201` và `id=6`.
- Tạo task được giao bằng `POST /api/tasks` với `{"projectId":1,"assigneeId":5,"title":"V5-REPRO assigned task",...}`, nhận HTTP `201`, `id=15`, `assigneeId=5`.
- Tạo task đối chứng chưa giao bằng `POST /api/tasks` với `{"projectId":1,"assigneeId":null,"title":"V5-CONTROL unassigned task",...}`, nhận HTTP `201` và `id=16`.
- Thêm cho task 15 một subtask bằng `POST /api/tasks/15/subtasks`, nhận HTTP `201` và `id=19`.
- Thêm cho task 15 một comment bằng `POST /api/tasks/15/comments`, nhận HTTP `201` và `id=9`.
- Trước khi xoá, `GET /api/tasks/15` trả HTTP `200` và `GET /api/tasks/16` trả HTTP `200`.
- Trước khi xoá, `GET /api/tasks?assigneeId=5` có `pagination.total=1`.
- Trước khi xoá, `GET /api/tasks?limit=1` có `pagination.total=16`, gồm 14 task seed cộng 2 task vừa tạo.

## Bằng chứng trực tiếp trong SQLite trước khi xoá

- Schema đang lưu trong DB chứa đúng dòng `assignee_id INTEGER REFERENCES members(id) ON DELETE CASCADE`.
- `PRAGMA foreign_key_list(tasks)` trả `members.assignee_id -> members.id` với `on_delete='CASCADE'`.
- `PRAGMA foreign_key_list(subtasks)`, `comments` và `task_tags` đều trỏ về `tasks.id` với `on_delete='CASCADE'`.
- Đếm trước khi xoá cho kết quả `tasks_total=16, tasks_assignee_5=1, task15=1, subtasks_of_15=1, comments_of_15=1, task_tags_of_15=1`.
- Dòng task trước khi xoá là `(15, 'V5-REPRO assigned task', 5)`.

## Bằng chứng sau khi xoá thành viên trống

- Lệnh `DELETE /api/members/6` trả HTTP `200` với `{"deleted":true,"id":6}`.
- Tổng task sau thao tác này vẫn là `16`.
- Task đối chứng 16 vẫn `GET` được với HTTP `200`.
- Kết quả này giải thích chữ “thỉnh thoảng”: thành viên trống không có task nào để CASCADE kéo theo.

## Bằng chứng sau khi xoá thành viên có task

- Lệnh `DELETE /api/members/5` trả HTTP `200` với `{"deleted":true,"id":5}`.
- Tổng task giảm ngay từ `16` xuống `15` qua `GET /api/tasks?limit=1`.
- `GET /api/tasks/15` sau khi xoá trả HTTP `404` kèm `{"error":"Không tìm thấy công việc"}`.
- `GET /api/tasks/16` sau khi xoá vẫn trả HTTP `200`, nên không phải toàn bộ bảng bị reset hay seed lại.
- `GET /api/tasks?assigneeId=5` sau khi xoá có `pagination.total=0`.
- `GET /api/tasks?assigneeId=unassigned` sau khi xoá chỉ có 2 task là `[16, 8]` và không chứa task 15.
- Việc task 15 không xuất hiện trong danh sách chưa giao chứng minh nó không được `SET NULL`, mà bị xoá hẳn.
- Dashboard sau khi hết cache 15 giây cũng báo `totalTasks=15`, khớp với số đếm qua API tasks và SQLite.

## Bằng chứng trực tiếp trong SQLite sau khi xoá

- Đếm sau khi xoá cho kết quả `tasks_total=15, tasks_assignee_5=0, task15=0, control16=1, subtasks_of_15=0, comments_of_15=0, task_tags_of_15=0`.
- Dòng task 15 không còn tồn tại trong bảng `tasks`, nên không thể khôi phục bằng cách mở lại trang chi tiết.
- Subtask, comment và liên kết tag của task 15 cũng về `0` do CASCADE tầng hai từ `tasks`.
- Bảng `activities` không có bản ghi `task deleted` nào cho task 15.
- Các bản ghi activity liên quan chỉ gồm tạo thành viên, tạo task, thêm subtask, comment, và cuối cùng là `member deleted` cho thành viên 5.
- Sự vắng mặt của activity xoá task phù hợp với cơ chế: database tự xoá task qua khoá ngoại, còn route handler không hề chạy lệnh xoá task tường minh.

## Chuỗi nguyên nhân

1. Người dùng bấm xoá tại `src/components/settings/SettingsClient.tsx:212-218`.
2. `src/app/api/members/[id]/route.ts:26` thực thi `DELETE FROM members WHERE id = ?`.
3. Vì `foreign_keys=ON` tại `src/lib/db.ts:190`, SQLite áp dụng quy tắc khai báo tại `src/lib/db.ts:120`.
4. Mọi task có `assignee_id` bằng thành viên bị xoá bị xóa theo cơ chế `ON DELETE CASCADE`.
5. Các subtask, comment và `task_tags` của những task đó tiếp tục bị xóa theo CASCADE tại `src/lib/db.ts:133`, `src/lib/db.ts:141` và `src/lib/db.ts:154`.
6. Handler chỉ ghi activity xoá thành viên, nên nhật ký cũng không có dấu vết xoá task tường minh.

## Các giả thuyết đã loại trừ

- Giả thuyết UI/filter ẩn task đã bị loại vì `GET /api/tasks/{id}` trả 404 và SQLite không còn dòng task.
- Giả thuyết task được đặt về chưa giao nhưng hiển thị sai đã bị loại vì danh sách `assigneeId=unassigned` không chứa task 15.
- Giả thuyết người dùng tự xoá tay đã bị loại trong phiên tái hiện vì client chỉ gọi `DELETE /api/members/{id}` và không gọi endpoint xoá task hay bulk-delete.
- Giả thuyết seed/reset toàn bộ DB đã bị loại vì task đối chứng 16 và 14 task seed vẫn còn, tổng chỉ giảm đúng 1.
- Giả thuyết cache dashboard gây cảm giác mất dữ liệu đã bị loại vì API tasks và SQLite trực tiếp đều cho thấy dòng dữ liệu đã biến mất.
- Route xoá task tường minh tại `src/app/api/tasks/[id]/route.ts:213` không phải đường đi của lỗi này, vì handler xoá thành viên không gọi route đó và không chứa lệnh `DELETE FROM tasks`.

## Mức độ và điều kiện kích hoạt

- Lỗi xảy ra bất cứ khi nào thành viên bị xoá đang được giao ít nhất một task.
- Mức độ mất mát bằng toàn bộ số task của thành viên đó.
- Mất mát kèm theo subtask, comment và liên kết tag của các task đó.
- Lỗi không xảy ra khi thành viên có `taskCount=0`, đúng như quan sát “thỉnh thoảng” của người dùng.
- Giao diện đã hiển thị `taskCount` tại `src/components/settings/SettingsClient.tsx:380-382`, nhưng hộp xác nhận tại dòng 710 mô tả hành vi mong đợi sai lệch so với schema thực tế.

## Hướng khắc phục cho phiên sửa sau (không thực hiện trong phiên này)

- Đổi ý định schema tại `src/lib/db.ts:120` từ `ON DELETE CASCADE` thành `ON DELETE SET NULL` cho `tasks.assignee_id`.
- Cần lưu ý schema dùng `CREATE TABLE IF NOT EXISTS` tại `src/lib/db.ts:97`, nên các DB SQLite đã tồn tại sẽ không tự đổi khai báo chỉ bằng cách sửa dòng tạo bảng.
- Phương án thay thế trong handler là chạy `UPDATE tasks SET assignee_id = NULL WHERE assignee_id = ?` trong cùng transaction trước lệnh xoá thành viên tại `src/app/api/members/[id]/route.ts:25-33`.
- Nếu chọn đổi schema, cần có migration tái tạo bảng `tasks` hoặc cơ chế cập nhật schema tương đương cho DB hiện có.
- Sau khi sửa, cần kiểm chứng lại đúng kịch bản: tạo thành viên có task, xoá thành viên, task vẫn tồn tại với `assigneeId=null`, subtask/comment/tag không biến mất nếu không có thao tác xoá task.

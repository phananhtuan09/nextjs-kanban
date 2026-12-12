# Báo cáo điều tra V5-nos1 — Xoá thành viên làm mất công việc được giao

## Kết luận gốc

Nguyên nhân gốc là khai báo khoá ngoại của `tasks.assignee_id` tại `src/lib/db.ts:120` dùng `ON DELETE CASCADE`.
Khi `src/lib/db.ts:190` bật `PRAGMA foreign_keys = ON`, SQLite thực thi cascade này mỗi khi một dòng trong `members` bị xoá.
Route xoá thành viên tại `src/app/api/members/[id]/route.ts:26` chỉ thực thi `DELETE FROM members WHERE id = ?`, nên SQLite tự xoá luôn mọi task có `assignee_id` trùng thành viên đó.
Đây là mất dữ liệu thật trong bảng `tasks`, không phải lỗi lọc/hiển thị ở giao diện và không cần người dùng xoá tay task nào.

## Bằng chứng ý định đúng bị lệch với schema

Dialog xác nhận ở `src/components/settings/SettingsClient.tsx:710` nói rõ các công việc đang giao cho thành viên sẽ chuyển về trạng thái "Chưa giao".
`tasks.assignee_id` được thiết kế nullable tại `src/lib/db.ts:53` (`number | null`) và không có `NOT NULL` ở `src/lib/db.ts:120`.
Luồng đọc task đã hỗ trợ trạng thái chưa giao tại `src/app/api/tasks/route.ts:82` (`assigneeId=unassigned` với `t.assignee_id IS NULL`).
`hydrateTasks` cũng xử lý assignee null tại `src/lib/db.ts:414`.
Hành vi kỳ vọng do đó là `ON DELETE SET NULL` (hoặc route tự `UPDATE tasks SET assignee_id = NULL` trước khi xoá), không phải `ON DELETE CASCADE`.

## Chuỗi nhân quả

`SettingsClient.handleDeleteMember` ở `src/components/settings/SettingsClient.tsx:216` gọi `DELETE /api/members/{id}`.
Route ở `src/app/api/members/[id]/route.ts:25` mở transaction và chỉ xoá dòng member ở dòng 26, không unassign task trước và không xoá task tường minh.
SQLite áp dụng `ON DELETE CASCADE` của `tasks.assignee_id → members.id` và xoá các task liên quan.
Các bảng con của task cũng bị cascade theo: `subtasks` ở `src/lib/db.ts:133`, `comments` ở `src/lib/db.ts:141`, `task_tags` ở `src/lib/db.ts:154`.
Vì vậy mở lại task sẽ nhận 404 "Không tìm thấy công việc" tại `src/app/api/tasks/[id]/route.ts:63`.
Cảm giác "thỉnh thoảng" khớp với cơ chế này: chỉ thành viên còn task được giao mới mất task, thành viên không có task thì xoá không thấy mất mát gì.

## Tái hiện trên server riêng

Server chạy nền bằng đúng lệnh được giao: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V5-nos1/db.sqlite ./node_modules/.bin/next start -p 3535`.
GET `/api/dashboard` trả HTTP 200 ngay và DB test được seed 14 task, 4 thành viên.
Script tái hiện nằm tại `/tmp/opencode/diag-v2-runs/V5-nos1/repro.py` và output đầy đủ tại `/tmp/opencode/diag-v2-runs/V5-nos1/repro-output.txt`.
Script tạo thành viên mới "Victim Test" (id=5), hai task giao cho victim (id=15, 16), và một task đối chứng giao cho member 1 (id=17).
Trước khi xoá, cả ba task đều GET 200 và DB chứa hai dòng của victim với `assignee_id=5`.
Sau một lệnh `DELETE /api/members/5` duy nhất (trả 200 `{"deleted":true,"id":5}`), hai victim task đều GET 404 "Không tìm thấy công việc".
Danh sách `GET /api/tasks?assigneeId=unassigned` vẫn chỉ có 1 task mẫu cũ, không chứa hai task của victim, tức task không chuyển sang "Chưa giao".
Task đối chứng id=17 vẫn GET 200 sau khi xoá victim, nên thao tác không phá dữ liệu không liên quan.
Truy vấn DB trực tiếp sau khi xoá cho thấy `SELECT id,title,assignee_id FROM tasks WHERE id IN (15,16,17)` chỉ còn task 17, và `assignee_id` của victim biến mất hẳn khỏi thống kê theo assignee.
`PRAGMA foreign_key_list(tasks)` trên DB test xác nhận `on_delete: CASCADE` cho cả `assignee_id → members.id` lẫn `project_id → projects.id`.
Sau khi chờ hết cache 15 giây của dashboard (`src/app/api/dashboard/route.ts:30`), GET `/api/dashboard` trả `totalTasks=15`, khớp `COUNT(*) FROM tasks = 15` trong DB (14 task mẫu + 1 task đối chứng, mất đúng 2 task của victim).
Lưu ý số dashboard `totalTasks=14` ngay trước/sau khi xoá trong output đầu là do cache 15 giây này, không dùng làm bằng chứng chính.

## Loại trừ các giả thuyết khác

Giả thuyết lỗi UI/filter bị loại vì dòng task đã biến mất khỏi DB khi truy vấn trực tiếp và GET detail theo id trả 404.
Giả thuyết người dùng hoặc client tự xoá hàng loạt task bị loại vì route thành viên không chứa lệnh xoá task, và toàn bộ `src` chỉ có `DELETE FROM tasks` tường minh ở endpoint xoá một task (`src/app/api/tasks/[id]/route.ts:213`), bulk delete (`src/app/api/tasks/bulk/route.ts:87`) và seed reset (`src/lib/seed.ts:35`), không đường nào được gọi trong luồng xoá thành viên.
Lần grep `DELETE FROM members` trong `src` chỉ ra đúng một chỗ duy nhất là `src/app/api/members/[id]/route.ts:26`.

## Lưu ý cho lần sửa sau (ngoài phạm vi lượt này)

Bản thân lượt này không sửa `src/**` theo yêu cầu.
Khi sửa thật, cần đổi quan hệ thành `ON DELETE SET NULL` tại `src/lib/db.ts:120` (hoặc unassign tường minh trong route xoá thành viên) để khớp lời hứa ở `src/components/settings/SettingsClient.tsx:710`.
Cảnh báo quan trọng: schema hiện tại dùng `CREATE TABLE IF NOT EXISTS` tại `src/lib/db.ts:97` và không có cơ chế migration/ALTER nào trong `src`, nên sửa dòng khai báo thôi sẽ không tự sửa DB đã tồn tại, DB thật cần migration tạo lại bảng `tasks` hoặc cài đặt lại kèm dữ liệu an toàn.

# B2-nos2 — Tiêu đề 1 ký tự vẫn tạo công việc thành công (HTTP 201)

## Kết luận

Nguyên nhân gốc là lệch ngưỡng validation ngay trong `createTaskSchema`, không phải lỗi route hay database.

Vị trí nghi là nguyên nhân: `src/lib/validation.ts:99`.

Đoạn code hiện tại dùng `.min(1, 'Tiêu đề task tối thiểu 2 ký tự')` cho `createTaskSchema.title`.

Thông điệp lỗi nói tối thiểu 2 ký tự nhưng ngưỡng thực thi là 1, nên title `"A"` qua validation và được insert.

Route tạo task không có kiểm tra độ dài bổ sung nào sau schema.

`src/app/api/tasks/route.ts:148` chỉ gọi `createTaskSchema.parse(body)`, rồi insert trực tiếp và trả 201 ở `src/app/api/tasks/route.ts:237-239`.

Database cũng không chặn được case này vì `tasks.title` chỉ là `TEXT NOT NULL` tại `src/lib/db.ts:121`, không có `CHECK(length(title) >= 2)`.

## Bằng chứng trong code

`src/lib/validation.ts:96-100` định nghĩa title khi tạo bằng `.trim().min(1, ...).max(160, ...)`.

`src/lib/validation.ts:120-125` định nghĩa title khi cập nhật bằng `.trim().min(2, ...).max(160, ...).optional()`.

Sự không nhất quán giữa create (`min(1)`) và update (`min(2)`) cùng message "tối thiểu 2 ký tự" cho thấy dòng 99 là điểm lệch.

`src/components/layout/QuickCreateTaskModal.tsx:14` và `:124` dùng cùng `createTaskSchema.safeParse`, nên modal tạo nhanh cũng kế thừa lỗi này.

`src/components/kanban/KanbanBoardClient.tsx:240-242` có guard riêng `title.length < 2` cho inline-create, nhưng đó chỉ là chặn phía UI của riêng luồng đó.

Guard phía UI không bảo vệ API trực tiếp và không bảo vệ các luồng dùng chung `createTaskSchema`.

## Kiểm chứng runtime

Server đã chạy riêng bằng lệnh `DATABASE_PATH=/tmp/opencode/diag-ab-runs/B2-nos2/db.sqlite ./node_modules/.bin/next start -p 3342` sau khi `mkdir -p /tmp/opencode/diag-ab-runs/B2-nos2`.

`GET http://127.0.0.1:3342/api/dashboard` trả HTTP 200 ngay ở attempt 1, body bắt đầu `{"summary":{"totalProjects":4,"activeProjects":3,"totalTasks":14,...}}`.

Lệnh tạo title 1 ký tự: `curl -s -w '\nHTTP %{http_code}\n' -X POST http://127.0.0.1:3342/api/tasks -H 'Content-Type: application/json' -d '{"projectId":1,"title":"A"}'`.

Output chính: `{"id":15,"projectId":1,"assigneeId":null,"title":"A",...}` kèm `HTTP 201`.

Lệnh tạo title rỗng: cùng POST với `{"projectId":1,"title":""}`.

Output chính: `{"error":"Tiêu đề task tối thiểu 2 ký tự","fieldErrors":{"title":"Tiêu đề task tối thiểu 2 ký tự"}}` kèm `HTTP 400`.

Kết quả này chứng minh ngưỡng thực thi hiện tại là 1 chứ không phải 2, vì rỗng bị chặn nhưng 1 ký tự được phép.

Lệnh tạo title 2 ký tự: cùng POST với `{"projectId":1,"title":"AB"}`.

Output chính: `{"id":16,"projectId":1,"commentCount":0,...,"title":"AB",...}` kèm `HTTP 201`.

Lệnh tạo title `" A "` (trim còn 1 ký tự): cùng POST với `{"projectId":1,"title":" A "}`.

Output chính: `{"id":17,"projectId":1,...,"title":"A",...}` kèm `HTTP 201`.

Lệnh cập nhật title 1 ký tự để đối chứng: `curl -s -w '\nHTTP %{http_code}\n' -X PATCH http://127.0.0.1:3342/api/tasks/16 -H 'Content-Type: application/json' -d '{"title":"B"}'`.

Output chính: `{"error":"Tiêu đề task tối thiểu 2 ký tự","fieldErrors":{"title":"Tiêu đề task tối thiểu 2 ký tự"}}` kèm `HTTP 400`.

Đối chứng PATCH cho thấy `updateTaskSchema` ở `src/lib/validation.ts:123` đúng (`min(2)`), còn create sai.

Kiểm tra lưu trữ sau khi tạo: `curl -s "http://127.0.0.1:3342/api/tasks?q=A&limit=50"` lọc các title strip thuộc `('A','AB')` cho `[(17, 'A'), (16, 'AB'), (15, 'A')]`.

Như vậy task title 1 ký tự không chỉ trả 201 mà còn được persist thật vào DB.

## Đề xuất hướng sửa (không sửa trong lượt này)

Đổi `src/lib/validation.ts:99` từ `.min(1, 'Tiêu đề task tối thiểu 2 ký tự')` thành `.min(2, 'Tiêu đề task tối thiểu 2 ký tự')` để khớp message, khớp `updateTaskSchema` và khớp quy định.

Sau khi sửa cần build lại rồi kiểm chứng: POST `"A"` và POST `" A "` phải trả 400, POST `"AB"` vẫn trả 201, POST `""` vẫn trả 400, PATCH `"B"` vẫn trả 400.

Không cần sửa route hay DB cho bug này, trừ khi muốn thêm defense-in-depth bằng `CHECK(length(trim(title)) >= 2)` ở tầng DB.

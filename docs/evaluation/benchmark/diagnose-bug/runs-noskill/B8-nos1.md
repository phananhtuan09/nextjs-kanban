# B8-nos1 — Báo cáo điều tra (report-only, không sửa code)

## Triệu chứng

Sửa công việc bằng `PATCH /api/tasks/:id` với `tagIds=[tagMới]` không loại được nhãn cũ.

Task vẫn giữ cả nhãn cũ lẫn nhãn mới, thay vì chỉ còn nhãn mới.

## Độ lệch hạ tầng khi chạy server kiểm chứng

Lệnh khởi động theo yêu cầu trên port 3308 thất bại ngay.

Kết quả là `Error: listen EADDRINUSE: address already in use :::3308`.

Port 3308 trên máy này không trống.

Kiểm tra bằng `docker ps` cho thấy container `koken_mysql` đang chiếm `0.0.0.0:3308->3306/tcp`.

Gửi raw HTTP tới `127.0.0.1:3308` nhận handshake MySQL (`8.4.8 ... caching_sha2_password`) chứ không phải HTTP của Next.js.

Vì vậy phiên này **không kill tiến trình trên 3308** để tránh làm hỏng MySQL/docker của máy.

Thay vào đó server kiểm chứng được chạy trên port trống kề cận **3309** với đúng `DATABASE_PATH` cách ly đã chỉ định.

Lệnh đã chạy: `mkdir -p /tmp/opencode/diag-ab-runs/B8-nos1 /tmp/opencode/diag-ab-reports && DATABASE_PATH=/tmp/opencode/diag-ab-runs/B8-nos1/db.sqlite ./node_modules/.bin/next start -p 3309`

Sau kiểm chứng, server trên 3309 (PID 3937219, đã đối chiếu `/proc/<pid>/cwd` và `DATABASE_PATH` trong environ) đã bị kill theo port 3309 và xác nhận không còn listen.

Container `koken_mysql` trên 3308 vẫn `Up 5 days (healthy)` sau phiên, tức không bị đụng vào.

Ngoài độ lệch port này, toàn bộ quy trình còn lại (DB cách ly, tạo 2 tag bằng `POST /api/tags`, PATCH, GET kiểm chứng) được thực hiện đúng như yêu cầu.

## Cách kiểm chứng

Chờ `GET http://127.0.0.1:3309/api/dashboard` trả 200 rồi mới test.

Tạo 2 tag riêng bằng `POST /api/tags`: `B8-old` và `B8-new`.

Tạo task mới bằng `POST /api/tasks` với `tagIds=[tagOld]` để có trạng thái ban đầu xác định.

Đọc lại task bằng `GET /api/tasks/:id` để xác nhận nhãn ban đầu.

Gửi `PATCH /api/tasks/:id` với body đúng triệu chứng `{"tagIds":[tagNew]}`.

Đọc lại task bằng `GET /api/tasks/:id` và so sánh với kỳ vọng chỉ còn `[tagNew]`.

Kiểm tra phụ: gửi tiếp `PATCH` với `tagIds=[]` và đối chiếu trực tiếp bảng `task_tags` trong sqlite.

Đối chiếu code trong `src/app/api/tasks/[id]/route.ts` và tìm mọi `INSERT`/`DELETE` trên `task_tags` trong `src/`.

## Bằng chứng / output chính

`GET /api/dashboard` trả `STATUS 200` với summary có `totalTasks: 14` (DB seed mới tại `DATABASE_PATH` cách ly).

Tạo tag cũ:

```text
POST old tag: 201 {'id': 7, 'name': 'B8-old', 'color': '#111111', 'taskCount': 0}
```

Tạo tag mới:

```text
POST new tag: 201 {'id': 8, 'name': 'B8-new', 'color': '#222222', 'taskCount': 0}
```

Tạo task với nhãn cũ:

```text
POST task: 201 {'id': 15, 'title': 'B8-nos1 repro task', 'tags': [{'id': 7, 'name': 'B8-old', 'color': '#111111'}]}
BEFORE PATCH GET: 200 [{'id': 7, 'name': 'B8-old', 'color': '#111111'}]
```

PATCH thay toàn bộ nhãn và GET lại cho kết quả sai:

```text
PATCH tagIds=[new]: 200 {'id': 15, 'tags': [{'id': 8, 'name': 'B8-new', ...}, {'id': 7, 'name': 'B8-old', ...}]}
AFTER PATCH GET: 200 [{'id': 8, 'name': 'B8-new', ...}, {'id': 7, 'name': 'B8-old', ...}]
EXPECTED tags ids: [8]
ACTUAL   tags ids: [8, 7]
BUG REPRODUCED: True
```

Kiểm tra phụ cho thấy việc xóa hết nhãn qua PATCH cũng không có tác dụng:

```text
PATCH tagIds=[]: 200 {'tags': [{'id': 8, 'name': 'B8-new', ...}, {'id': 7, 'name': 'B8-old', ...}]}
AFTER CLEAR GET tags: [{'id': 8, 'name': 'B8-new', ...}, {'id': 7, 'name': 'B8-old', ...}]
```

Đối chiếu trực tiếp DB cách ly xác nhận cả hai dòng nối vẫn tồn tại trong bảng `task_tags`:

```text
task_tags task 15: [(15, 7), (15, 8)]
tags: [(7, 'B8-old'), (8, 'B8-new')]
```

Tìm kiếm trong `src/` cho thấy không có câu lệnh xóa quan hệ task–tag nào trong đường PATCH: `grep -rn "DELETE FROM task_tags" src/` chỉ khớp `src/lib/seed.ts:32` (đường reset seed khi `reset=true`, không liên quan PATCH).

Ngược lại `INSERT OR IGNORE INTO task_tags` xuất hiện ở `src/app/api/tasks/route.ts:213` (tạo task mới) và `src/app/api/tasks/[id]/route.ts:159` (PATCH).

## Kết luận nguyên nhân

Nguyên nhân gốc nằm trong handler PATCH tại `src/app/api/tasks/[id]/route.ts:156-167`.

Khi `input.tagIds !== undefined` (dòng 156), code chỉ lặp qua các tag mới và `INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)` (dòng 158-165).

Code **không hề xóa** các dòng `task_tags` cũ của task trước khi insert, tức không có `DELETE FROM task_tags WHERE task_id = ?` trong cùng transaction.

Hệ quả là PATCH mang ngữ nghĩa cộng dồn (union) thay vì thay thế (replace).

Trường hợp `tagIds=[]` tại `src/lib/validation.ts:142` vẫn được chấp nhận và đi vào nhánh ở dòng 156, nhưng vòng lặp insert không chạy nên nhãn cũ vẫn nguyên vẹn, khớp đúng output kiểm tra phụ ở trên.

Phía đọc không có lỗi: `hydrateTasks` ở `src/lib/db.ts:346-354` join `task_tags` theo `task_id` và gán vào `tags` ở dòng 415, nên mọi dòng cũ còn sót trong bảng đều hiện lại đúng như quan sát qua API.

Hướng sửa kỳ vọng (không áp dụng trong lượt report-only này) là trong cùng transaction ở `src/app/api/tasks/[id]/route.ts:156`, xóa toàn bộ `task_tags` của task trước khi insert tập tag mới mỗi khi `tagIds !== undefined`.

Không có file nào trong `src/**` bị sửa trong lượt này.

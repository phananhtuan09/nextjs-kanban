# Báo cáo điều tra B2-nos1 — Tiêu đề task 1 ký tự vẫn tạo thành công

## Triệu chứng

Tạo công việc với tiêu đề chỉ 1 ký tự (ví dụ `"A"`) vẫn được tạo thành công (HTTP 201).
Quy định yêu cầu tiêu đề tối thiểu 2 ký tự.

## Cách kiểm chứng

Server được chạy riêng ở cổng 3302 với database cô lập.
Không sửa file nào trong `src/**`, không build lại, không xem git history.

```bash
mkdir -p /tmp/opencode/diag-ab-runs/B2-nos1 /tmp/opencode/diag-ab-reports
DATABASE_PATH=/tmp/opencode/diag-ab-runs/B2-nos1/db.sqlite ./node_modules/.bin/next start -p 3302
```

Đợi `GET /api/dashboard` trả 200 rồi mới kiểm chứng.
Lần đầu kiểm tra đã trả 200 ngay ở attempt 1, dashboard có 4 project seed, project `id=1` tồn tại.

| Case | Request | Kỳ vọng theo quy định | Kết quả thực tế |
| --- | --- | --- | --- |
| 1 ký tự | `POST /api/tasks {"projectId":1,"title":"A"}` | 400 | **201** |
| Rỗng | `POST /api/tasks {"projectId":1,"title":""}` | 400 | 400 |
| Chỉ khoảng trắng | `POST /api/tasks {"projectId":1,"title":" "}` | 400 | 400 |
| 2 ký tự (control) | `POST /api/tasks {"projectId":1,"title":"AB"}` | 201 | 201 |
| Trim còn 1 ký tự | `POST /api/tasks {"projectId":1,"title":" A "}` | 400 | **201** |
| PATCH 1 ký tự (đối chứng) | `PATCH /api/tasks/17 {"title":"X"}` | 400 | 400 |
| PATCH 2 ký tự (đối chứng) | `PATCH /api/tasks/17 {"title":"XY"}` | 200 | 200 |

## Bằng chứng / output chính

### POST tiêu đề `"A"` — tái hiện bug

```text
POST /api/tasks body={'projectId': 1, 'title': 'A'} -> HTTP 201
{"id":15,"projectId":1,"assigneeId":null,"title":"A","description":"","status":"todo","priority":"medium","position":1,"dueDate":null,...}
```

### Biên dưới bị chặn ở 1 ký tự, không phải 2

```text
POST /api/tasks body={'projectId': 1, 'title': ''} -> HTTP 400
{"error":"Tiêu đề task tối thiểu 2 ký tự","fieldErrors":{"title":"Tiêu đề task tối thiểu 2 ký tự"}}

POST /api/tasks body={'projectId': 1, 'title': ' '} -> HTTP 400
{"error":"Tiêu đề task tối thiểu 2 ký tự","fieldErrors":{"title":"Tiêu đề task tối thiểu 2 ký tự"}}
```

### `' A '` sau trim còn 1 ký tự vẫn lọt qua

```text
POST /api/tasks body={'projectId': 1, 'title': ' A '} -> HTTP 201
{"id":17,"projectId":1,...,"title":"A",...}
```

### Đối chứng PATCH dùng đúng ngưỡng 2

```text
PATCH /api/tasks/17 title='X'  -> HTTP 400 {"error":"Tiêu đề task tối thiểu 2 ký tự","fieldErrors":{"title":"Tiêu đề task tối thiểu 2 ký tự"}}
PATCH /api/tasks/17 title='XY' -> HTTP 200 {"id":17,...,"title":"XY",...}
```

### Kiểm tra build `.next` đang chạy

Kết quả grep trong `.next/server` cho thấy cả hai ngưỡng cùng tồn tại trong bundle.
Một chỗ là `.min(1,"Tiêu đề task tối thiểu 2 ký tự")` và một chỗ là `.min(2,"Tiêu đề task tối thiểu 2 ký tự")`.
Điều này khớp với source và loại trừ khả năng build cũ lệch với source.

```text
.next/server/chunks/[root-of-the-server]__0n6f_hbjntlz4._.js: ...title:eU.string().trim().min(1,"Tiêu đề task tối thiểu 2 ký tự").max(160,...
.next/server/chunks/[root-of-the-server]__0n6f_hbjntlz4._.js: ...title:eU.string().trim().min(2,"Tiêu đề task tối thiểu 2 ký tự").max(160,...
```

## Kết luận nguyên nhân gốc

Nguyên nhân gốc là ngưỡng tối thiểu của `createTaskSchema` bị đặt sai: thông báo lỗi ghi "tối thiểu 2 ký tự" nhưng giá trị thực thi là `min(1)`.

Vị trí chính xác:

- `src/lib/validation.ts:99` — `.min(1, 'Tiêu đề task tối thiểu 2 ký tự')` trong `createTaskSchema.title` (`src/lib/validation.ts:96-100`).
- `src/lib/validation.ts:123` — `updateTaskSchema.title` dùng đúng `.min(2, 'Tiêu đề task tối thiểu 2 ký tự')`, nên PATCH chặn đúng 1 ký tự như bằng chứng ở trên.

Luồng lọt qua vì vậy như sau:

- `src/app/api/tasks/route.ts:148` gọi `createTaskSchema.parse(body)`, với `"A"` thì parse thành công vì dài 1 >= 1.
- Handler insert task tại `src/app/api/tasks/route.ts:184-206` và trả `201` tại `src/app/api/tasks/route.ts:237-239`.
- `src/lib/db.ts:117-121` không có ràng buộc độ dài ở DB (`title TEXT NOT NULL`, không có `CHECK (length(title) >= 2)`), nên DB không chặn thêm — đây là thiếu lớp phòng thủ thứ cấp, không phải nguyên nhân trực tiếp vì validation ở API vốn được kỳ vọng là cổng chặn chính.
- `src/components/layout/QuickCreateTaskModal.tsx:124` cũng dùng `createTaskSchema.safeParse`, nên form tạo nhanh chịu cùng lỗi threshold này.

## Đề xuất hướng sửa (chưa thực hiện — report-only)

Đổi `src/lib/validation.ts:99` từ `.min(1, ...)` thành `.min(2, ...)` để khớp thông báo lỗi và `updateTaskSchema` ở dòng 123.

Sau khi sửa cần build lại rồi kiểm chứng lại các case: `"A"` và `" A "` phải trả 400, `"AB"` vẫn trả 201, `""` vẫn trả 400.

## Dọn dẹp

Server nền (PID 3924228 của `next start -p 3302`) đã bị kill theo port 3302 ở cuối session.
Kiểm tra sau kill: `ss` báo port 3302 free và `curl http://127.0.0.1:3302/api/dashboard` thất bại như kỳ vọng (server đã dừng).

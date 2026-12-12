# Báo cáo điều tra V6-nos2 — Mục "Sắp đến hạn" thiếu việc sắp tới hạn nhất

## Triệu chứng người dùng báo

- Mục "sắp đến hạn" trên dashboard thiếu những việc sắp tới hạn nhất.
- Khi có nhiều công việc chưa hoàn thành có hạn chót, các việc còn xa hạn hiện lên trước.
- Việc sắp đến hạn thật không thấy trong danh sách đó.

## Kết luận ngắn

- Nguyên nhân gốc nằm ở truy vấn `upcomingTasks` trong `src/app/api/dashboard/route.ts:95-102`, cụ thể là `ORDER BY due_date DESC, id ASC` ở dòng 99 kèm `LIMIT 6` ở dòng 100.
- `DESC` sắp xếp hạn chót giảm dần nên việc xa hạn nhất đứng đầu danh sách.
- Vì có `LIMIT 6`, khi số việc chưa xong có hạn chót vượt quá 6, các việc gần hạn nhất bị cắt khỏi kết quả thay vì đứng đầu.
- Frontend không sắp xếp lại, nó chỉ render đúng thứ tự API trả về tại `src/components/dashboard/DashboardClient.tsx:517`.

## Vị trí code liên quan

### 1. Truy vấn gây lỗi — `src/app/api/dashboard/route.ts:95-102`

```ts
const upcomingRaw = db
  .prepare(
    `SELECT * FROM tasks
     WHERE status != 'done' AND due_date IS NOT NULL
     ORDER BY due_date DESC, id ASC
     LIMIT 6`
  )
  .all() as TaskRow[];
```

- Điều kiện lọc `status != 'done' AND due_date IS NOT NULL` là hợp lý cho mục này.
- Thứ tự `due_date DESC` là sai hướng cho "sắp đến hạn".
- `LIMIT 6` biến lỗi thứ tự thành lỗi thiếu dữ liệu khi có hơn 6 việc đủ điều kiện.

### 2. Đường truyền xuống UI không sửa thứ tự

- API gắn kết quả vào payload tại `src/app/api/dashboard/route.ts:128` qua `upcomingTasks: hydrateTasks(db, upcomingRaw)`.
- `hydrateTasks` ở `src/lib/db.ts:392` dùng `rawTasks.map(...)` nên giữ nguyên thứ tự của truy vấn.
- `DashboardClient` lấy `upcomingTasks` tại `src/components/dashboard/DashboardClient.tsx:143` và render bằng `upcomingTasks.map(...)` tại dòng 517, không có bước `sort` nào.
- Chính link "Xem tất cả" ở `src/components/dashboard/DashboardClient.tsx:504` dùng `?sort=due_date&order=asc`, cho thấy thứ tự dự kiến của hạn chót là tăng dần.

## Bằng chứng tái hiện

### Cách chạy server riêng

```bash
mkdir -p /tmp/opencode/diag-v2-runs/V6-nos2 /tmp/opencode/diag-v2-reports
DATABASE_PATH=/tmp/opencode/diag-v2-runs/V6-nos2/db.sqlite ./node_modules/.bin/next start -p 3546
```

- Lệnh đầu tiên khi gọi `GET http://localhost:3546/api/dashboard` trả HTTP 200 ngay ở lần thử đầu tiên.
- DB riêng được seed tự động khi khởi động lần đầu theo `src/lib/db.ts:198-200`.

### Output thực tế từ API

Lệnh kiểm tra:

```bash
curl -s http://localhost:3546/api/dashboard
```

Phần `upcomingTasks` trả về theo thứ tự:

```text
id=8  dueDate=2026-12-21  status=todo          title=Đo lường INP khi kéo thả Kanban 100+ cards
id=4  dueDate=2026-12-19  status=todo          title=Chuẩn hóa Badge, Button & Skeleton loading states
id=12 dueDate=2026-12-18  status=todo          title=Thêm Error Boundary & trang 404 thân thiện
id=14 dueDate=2026-12-17  status=todo          title=Viết tài liệu ôn tập Frontend gắn với từng file trong repo
id=11 dueDate=2026-12-16  status=in_review     title=Triển khai Optimistic UI & Rollback trên Kanban
id=3  dueDate=2026-12-15  status=in_progress   title=Bổ sung Command Palette (Ctrl + K) tìm kiếm nhanh
count=6
```

- Danh sách đang giảm dần từ 2026-12-21 xuống 2026-12-15.
- Đây là các hạn xa nhất trong tập dữ liệu, không phải các hạn gần nhất.

### Đối chiếu trực tiếp với DB

Lệnh đã chạy bằng Python `sqlite3` chỉ đọc trên `/tmp/opencode/diag-v2-runs/V6-nos2/db.sqlite` với cùng điều kiện lọc `status!='done' AND due_date IS NOT NULL`.

Toàn bộ 10 việc đủ điều kiện theo thứ tự tăng dần đúng kỳ vọng:

```text
id=5  due_date=2026-12-11  status=in_progress
id=10 due_date=2026-12-12  status=in_progress
id=2  due_date=2026-12-13  status=in_review
id=7  due_date=2026-12-14  status=in_review
id=3  due_date=2026-12-15  status=in_progress
id=11 due_date=2026-12-16  status=in_review
id=14 due_date=2026-12-17  status=todo
id=12 due_date=2026-12-18  status=todo
id=4  due_date=2026-12-19  status=todo
id=8  due_date=2026-12-21  status=todo
```

Truy vấn y hệt code hiện tại `ORDER BY due_date DESC, id ASC LIMIT 6` cho kết quả trùng khớp 100% với API:

```text
id=8  due_date=2026-12-21
id=4  due_date=2026-12-19
id=12 due_date=2026-12-18
id=14 due_date=2026-12-17
id=11 due_date=2026-12-16
id=3  due_date=2026-12-15
```

Truy vấn đúng kỳ vọng `ORDER BY due_date ASC, id ASC LIMIT 6` cho 6 việc gần hạn nhất:

```text
id=5  due_date=2026-12-11
id=10 due_date=2026-12-12
id=2  due_date=2026-12-13
id=7  due_date=2026-12-14
id=3  due_date=2026-12-15
id=11 due_date=2026-12-16
```

### Việc bị thiếu cụ thể

- Bốn việc gần hạn nhất bị LIMIT cắt mất gồm id=5 (2026-12-11, đã quá hạn), id=10 (2026-12-12, hôm nay), id=2 (2026-12-13) và id=7 (2026-12-14).
- Hai việc id=3 và id=11 chỉ xuất hiện ở cuối danh sách vì chúng nằm trong nhóm 6 hạn xa nhất còn lại.
- Điều này khớp đúng mô tả "toàn thấy các việc còn xa hạn hiện lên trước, còn việc sắp đến hạn thật thì không thấy".

## Giải thích cơ chế lỗi

- `DESC` tự nó gây đảo thứ tự hiển thị, việc xa nhất lên đầu.
- `DESC` kết hợp `LIMIT 6` gây mất dữ liệu hiển thị khi có hơn 6 việc chưa xong có hạn chót.
- Nếu số việc đủ điều kiện không vượt quá 6, lỗi chỉ biểu hiện là thứ tự ngược mà chưa mất việc.
- Khi vượt quá 6, tập được giữ lại là 6 việc xa hạn nhất và các việc gần hạn nhất bị loại khỏi `upcomingTasks` trước khi xuống frontend.
- Vì vậy frontend không thể tự khôi phục các việc đã bị cắt ở tầng truy vấn.

## Hướng sửa đề xuất (chưa áp dụng theo yêu cầu của nhiệm vụ)

- Đổi `ORDER BY due_date DESC, id ASC` thành `ORDER BY due_date ASC, id ASC` tại `src/app/api/dashboard/route.ts:99`.
- Giữ nguyên điều kiện lọc và `LIMIT 6` hiện tại.
- Sau khi sửa, API phải trả lần lượt 2026-12-11, 2026-12-12, 2026-12-13, 2026-12-14, 2026-12-15, 2026-12-16 trên cùng tập seed để xác nhận hết lỗi.

## Phạm vi đã kiểm tra

- Đã đọc `src/app/api/dashboard/route.ts`, `src/components/dashboard/DashboardClient.tsx`, `src/lib/db.ts` và dữ liệu seed liên quan trong `src/lib/seed.ts`.
- Đã chạy server riêng trên cổng 3546 với `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V6-nos2/db.sqlite` và kiểm chứng bằng `GET /api/dashboard` cùng truy vấn SQLite trực tiếp.
- Không sửa mã nguồn trong lượt điều tra này.

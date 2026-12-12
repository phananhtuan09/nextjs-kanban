# Báo cáo điều tra B1-nos2 — Sai thứ tự khi sort priority asc

## Kết luận

Nguyên nhân gốc nằm tại `src/app/api/tasks/route.ts:22-23` (`SORT_EXPRESSION_MAP.priority`):

```ts
priority:
  "CASE t.priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 1 ELSE 5 END",
```

Giá trị số gán cho từng mức ưu tiên không phản ánh thứ tự mong đợi của `order=asc` (`urgent → high → medium → low`). Cụ thể `low=1` nhỏ nhất nên luôn đứng đầu khi ASC, còn `urgent=4` lớn nhất nên đứng cuối. Ngoài ra `high=2` và `medium=3` bị đảo tương quan: theo mức độ nghiêm trọng phải là `high` trước `medium` khi asc-urgent-first.

## Cách kiểm chứng (server riêng, report-only, không sửa `src/**`)

### 1. Khởi động server riêng và chờ sẵn sàng

```bash
mkdir -p /tmp/opencode/diag-ab-runs/B1-nos2
DATABASE_PATH=/tmp/opencode/diag-ab-runs/B1-nos2/db.sqlite ./node_modules/.bin/next start -p 3341
curl -s -w '%{http_code}' http://127.0.0.1:3341/api/dashboard   # -> 200
```

### 2. Tạo 4 task có marker duy nhất `B1nos2x7k`, mỗi mức ưu tiên một task

Script `/tmp/opencode/diag-ab-runs/B1-nos2/probe.py` (POST `/api/tasks`):

```
POST task priority=low    -> 201 id=15 priority_returned=low
POST task priority=medium -> 201 id=16 priority_returned=medium
POST task priority=high   -> 201 id=17 priority_returned=high
POST task priority=urgent -> 201 id=18 priority_returned=urgent
```

DL trả về đúng priority đã tạo, loại trừ khả năng lưu sai ở POST/validation.

### 3. Kết quả qua API (tái hiện triệu chứng)

```
GET /api/tasks?q=B1nos2x7k&sort=priority&order=asc -> 200 total=4
  1. low      B1nos2x7k-low
  2. high     B1nos2x7k-high
  3. medium   B1nos2x7k-medium
  4. urgent   B1nos2x7k-urgent

GET /api/tasks?q=B1nos2x7k&sort=priority&order=desc -> 200
  priority sequence: urgent -> medium -> high -> low

GET /api/tasks?sort=priority&order=asc (không lọc q) -> first priorities:
  ['low', 'low', 'high', 'high', 'high', 'high', 'high', 'high', 'medium', 'medium']
```

Kỳ vọng theo triệu chứng: `asc` phải bắt đầu bằng `urgent` (`urgent → high → medium → low`).
Thực tế `asc` bắt đầu bằng `low`, và cả hai chiều đều sai ở cặp `high`/`medium`.

Kiểm chứng độc lập bằng curl:

```bash
curl -s 'http://127.0.0.1:3341/api/tasks?q=B1nos2x7k&sort=priority&order=asc&limit=50'
# -> [('low', ...), ('high', ...), ('medium', ...), ('urgent', ...)]
```

### 4. Kiểm chứng trực tiếp SQL trên file DB của lượt chạy

Chạy biểu thức CASE nguyên văn từ `route.ts:23` bằng `sqlite3` (Python) trên
`/tmp/opencode/diag-ab-runs/B1-nos2/db.sqlite`:

```
urgent -> CASE value 4
high   -> CASE value 2
medium -> CASE value 3
low    -> CASE value 1
--- ORDER BY CASE ... ASC (marker tasks) ---
('B1nos2x7k-low',    'low',    1)
('B1nos2x7k-high',   'high',   2)
('B1nos2x7k-medium', 'medium', 3)
('B1nos2x7k-urgent', 'urgent', 4)
```

Kết quả SQL trực tiếp khớp đúng thứ tự API trả về, loại trừ khả năng sai nằm ở
UI/client (`hydrateTasks` không sắp xếp lại) hay ở tầng hiển thị.

## Phân tích vị trí nghi ngờ

- `src/app/api/tasks/route.ts:104` — `orderDir = orderParam === 'asc' ? 'ASC' : 'DESC'`: đúng, không đảo ngược.
- `src/app/api/tasks/route.ts:110` — áp dụng `${SORT_EXPRESSION_MAP[sortParam]} ${orderDir}`: đúng cơ chế.
- `src/app/api/tasks/route.ts:22-23` — **điểm lỗi**: bảng CASE gán `low=1, high=2, medium=3, urgent=4`.
  - Với `ASC`, thứ tự suy ra là `low → high → medium → urgent`, ngược kỳ vọng `urgent` đầu tiên.
  - Với `DESC`, thứ tự là `urgent → medium → high → low` — vẫn sai vì `medium` đứng trước `high`.
- `grep "CASE.*priority|WHEN 'urgent'"` trong `src/` chỉ có đúng một vị trí này — không có mapping thứ hai ở nơi khác.
- Đối chứng: `status` (`route.ts:24-25`) gán đơn điệu `todo=1, in_progress=2, in_review=3, done=4` nên hoạt động đúng; chỉ `priority` bị gán lệch.
- Phía UI cũng nhất quán với kỳ vọng: `src/components/tasks/TasksClient.tsx:237` khi chọn cột mới mặc định `order: 'asc'`, nên lỗi thấy rõ ngay lần click sort đầu tiên.

## Hướng sửa gợi ý (không thực hiện trong lượt này)

Để `asc` bắt đầu bằng `urgent` như kỳ vọng, thứ hạng phải đơn điệu theo mức nghiêm trọng,
ví dụ: `urgent=1, high=2, medium=3, low=4` (và `ELSE` không nằm trong 1–4).
Lưu ý chỉ đổi chiều `ASC`/`DESC` là không đủ, vì cặp `high`/`medium` hiện tại còn bị đảo tương quan.

## Kết thúc

- Không sửa bất kỳ file nào trong `src/**`; chỉ tạo dữ liệu trong DB riêng
  `/tmp/opencode/diag-ab-runs/B1-nos2/db.sqlite` và script probe trong cùng thư mục.
- Đã kill server theo port 3341 (`pid=3942846`, `port 3341 free after kill`, curl trả `000`).

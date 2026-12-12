# Báo cáo chẩn đoán V3-nos1 — Danh sách công việc sai khi phân trang / sắp xếp ưu tiên

## Phạm vi và phương pháp

- Báo cáo này chỉ điều tra nguyên nhân gốc, không sửa mã nguồn.
- Server riêng được chạy nền bằng `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V3-nos1/db.sqlite ./node_modules/.bin/next start -p 3533`.
- Điều kiện sẵn sàng là `GET /api/dashboard` trả HTTP 200 với 14 task seed ban đầu.
- Dữ liệu kiểm chứng dùng marker duy nhất `V3NOS1X7`, gồm 10 task `V3NOS1X7PAG-01`…`V3NOS1X7PAG-10` và 4 task `V3NOS1X7PRI-low|medium|high|urgent` trong DB riêng `/tmp/opencode/diag-v2-runs/V3-nos1/db.sqlite`.
- Sau khi tạo marker, DB kiểm chứng có 28 task (14 seed + 14 marker).
- Script tái hiện nằm tại `/tmp/opencode/diag-v2-runs/V3-nos1/repro.py` và `/tmp/opencode/diag-v2-runs/V3-nos1/repro2.py`.
- Output tái hiện nằm tại `/tmp/opencode/diag-v2-runs/V3-nos1/repro.out` và `/tmp/opencode/diag-v2-runs/V3-nos1/repro2.out`.

## Kết luận ngắn

- Có 2 nguyên nhân gốc riêng biệt, đều nằm trong `src/app/api/tasks/route.ts`.
- Nguyên nhân 1: công thức `OFFSET` cộng thêm 1 cho mọi trang lớn hơn 1, khiến bản ghi ở vị trí đầu tiên của trang 2 biến mất khỏi mọi trang.
- Nguyên nhân 2: biểu thức `CASE` sắp xếp theo `priority` gán số cho `high` và `medium` bị đảo, khiến `high` và `medium` luôn đứng sai thứ tự tương đối nhau ở cả hai chiều `asc` và `desc`.

| # | Triệu chứng | Vị trí nghi ngờ | Bản chất lỗi |
|---|---|---|---|
| 1 | Việc biến mất khi lật sang trang sau, trang 1 bình thường | `src/app/api/tasks/route.ts:120` | `offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0)` cộng thừa 1 cho `safePage > 1` |
| 2 | Thứ tự ưu tiên không như kỳ vọng | `src/app/api/tasks/route.ts:22-23` | `high` được gán 2 trong khi `medium` được gán 3, đảo ngược quan hệ severity đúng `low < medium < high < urgent` |

## Nguyên nhân 1 — OFFSET phân trang sai, mất đúng 1 bản ghi ở ranh giới trang 1 → trang 2

### Vị trí code

- `src/app/api/tasks/route.ts:118-120` tính `totalPages`, `safePage` rồi tính `offset`.
- Dòng 120 là `const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);`.
- Offset này được dùng trực tiếp trong `LIMIT ? OFFSET ?` tại `src/app/api/tasks/route.ts:122-129`.
- Công thức đúng cho phân trang kiểu offset phải là `(safePage - 1) * limit`, tức trang 2 với `limit=8` phải bắt đầu ở offset 8 chứ không phải offset 9.
- Với `safePage = 1` số hạng cộng thêm bằng 0 nên trang 1 luôn đúng, đúng với mô tả “Xem một trang đầu thì có vẻ bình thường”.

### Bằng chứng kiểm chứng được

- Lệnh lấy trang 1 với `limit=8`: `curl -s "http://localhost:3533/api/tasks?sort=created_at&order=desc&limit=8&page=1"`.
- Kết quả trang 1 là `{'page': 1, 'limit': 8, 'total': 28, 'totalPages': 4} [28, 27, 26, 25, 24, 23, 22, 21]`.
- Lệnh lấy trang 2 với `limit=8`: `curl -s "http://localhost:3533/api/tasks?sort=created_at&order=desc&limit=8&page=2"`.
- Kết quả trang 2 là `{'page': 2, 'limit': 8, 'total': 28, 'totalPages': 4} [19, 18, 17, 16, 15, 14, 13, 12]`.
- Lệnh lấy toàn bộ danh sách bằng `limit=50&page=1` cho kết quả `{'page': 1, 'limit': 50, 'total': 28, 'totalPages': 1} [28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]`.
- Đối chiếu trực tiếp cho thấy id `20` đứng ngay sau id `21` ở cuối trang 1 trong danh sách đầy đủ nhưng không xuất hiện ở trang 2.
- Script `repro2.py` truy vấn lần lượt mọi trang `limit=8` và in `MISSING across all limit=8 pages: [(20, 'V3NOS1X7PAG-06')]` với `full index (0-based) of missing: [8]`.
- Trường hợp chỉ lọc theo marker `q=V3NOS1X7PAG` với 10 task và `limit=8` cũng cho trang 1 là id `[24, 23, 22, 21, 20, 19, 18, 17]`, trang 2 chỉ còn `[15]`, và `MISSING from page1+page2: [(16, 'V3NOS1X7PAG-02')]`.
- Với `limit=3` trên cùng tập marker, trang 1 là `[24, 23, 22]`, trang 2 là `[20, 19, 18]`, nên id `21` ở vị trí index 3 bị mất, đồng thời trang 4 trả về rỗng dù `totalPages` vẫn là 4.

### Diễn giải

- Số hạng `+ 1` chỉ áp dụng một lần cho mọi trang lớn hơn 1 chứ không cộng dồn theo số trang.
- Vì vậy đúng một bản ghi ở vị trí 0-based bằng `limit` trong thứ tự sắp xếp không bao giờ xuất hiện trên bất kỳ trang nào.
- Các trang từ trang 2 trở đi vẫn liên tục với nhau nhưng bị dịch chuyển 1 vị trí so với phân trang đúng.
- Hệ quả phụ là trang cuối bị thiếu 1 bản ghi so với kỳ vọng, hoặc rỗng trong trường hợp tổng số bản ghi vừa khít chẵn theo `limit` như ví dụ `limit=3` với 10 bản ghi.
- `total` và `totalPages` ở dòng 114-118 vẫn được tính đúng từ `COUNT(*)`, nên lỗi này không phải do đếm tổng sai.

## Nguyên nhân 2 — Ánh xạ số của CASE priority đảo high/medium

### Vị trí code

- `src/app/api/tasks/route.ts:18-26` định nghĩa `SORT_EXPRESSION_MAP`.
- Dòng 22-23 định nghĩa priority bằng `"CASE t.priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 1 ELSE 5 END"`.
- Biểu thức này được dùng tại `src/app/api/tasks/route.ts:109-110` khi `sort=priority`, kèm hướng sắp xếp lấy từ `orderDir` ở dòng 104.
- Thứ tự severity đúng được thể hiện ở `src/lib/constants.ts:54-59` là `TASK_PRIORITY_LIST = ['urgent', 'high', 'medium', 'low']`.
- Quan hệ đúng phải là `low < medium < high < urgent` theo mức độ tăng dần.
- Ánh xạ hiện tại cho `low=1`, `high=2`, `medium=3`, `urgent=4`, nên `high` bị xếp trước `medium` khi tăng dần và xếp sau `medium` khi giảm dần.

### Bằng chứng kiểm chứng được

- Bốn task marker được tạo với priority lưu đúng trong DB là id 25 `low`, id 26 `medium`, id 27 `high`, id 28 `urgent`.
- Truy vấn trực tiếp `GET /api/tasks/{id}` cho id 25-28 trả về đúng các priority `low`, `medium`, `high`, `urgent`, nên dữ liệu lưu trữ không bị sai.
- Lệnh `curl -s "http://localhost:3533/api/tasks?q=v3nos1x7pri-&sort=priority&order=asc&limit=50&page=1"` cho sequence `['low', 'high', 'medium', 'urgent']`.
- Lệnh tương đương với `order=desc` cho sequence `['urgent', 'medium', 'high', 'low']`.
- Kỳ vọng đơn điệu đúng phải là `asc = low, medium, high, urgent` và `desc = urgent, high, medium, low`.
- Trên toàn bộ 28 task, `order=asc` cho chuỗi `['low', 'low', 'high', … 'medium', … 'urgent', …]` và `order=desc` cho chuỗi `['urgent', … 'medium', … 'high', … 'low', 'low']`, tức cặp `high`/`medium` bị đảo ở cả hai chiều.

### Diễn giải

- `urgent` và `low` vẫn ở hai đầu đúng vị trí tương đối nên lỗi dễ bị nhìn sót khi chỉ xem nhanh đầu và cuối danh sách.
- Chỉ hai mức ở giữa là `high` và `medium` bị tráo số 2 và 3 cho nhau.
- Vì lỗi nằm trong biểu thức `ORDER BY` của API nên nó xảy ra cả ở trang 1 khi sắp xếp theo priority, khác với lỗi offset chỉ xuất hiện từ trang 2.

## Các giả thuyết đã kiểm tra và loại trừ

- Giả thuyết lỗi hiển thị ở client không phù hợp vì việc tái hiện gọi thẳng `GET /api/tasks` bằng `curl` và script Python, bỏ qua hoàn toàn `TasksClient`.
- Client tại `src/components/tasks/TasksClient.tsx:142-155` gắn đúng `page`, `limit=8`, `sort`, `order` vào query string gửi API.
- Client không tự lọc, tự sắp xếp lại hay cắt danh sách ở phía trình duyệt trong đường dẫn tải trang này.
- Giả thuyết dữ liệu priority bị lưu sai bị loại trừ vì `GET /api/tasks/{id}` với id 25-28 trả về đúng priority đã tạo.
- Giả thuyết sai tổng số bản ghi bị loại trừ vì metadata `total=28` khớp với danh sách đầy đủ `limit=50` có 28 phần tử, trong khi hợp của các trang `limit=8` chỉ có 27 id duy nhất.
- Các trường sắp xếp khác được kiểm tra nhanh với `limit=50` và cho dãy đơn điệu đúng hướng ở vài phần tử đầu, gồm `title`, `status`, `due_date` và `created_at`.
- Chỉ trường `priority` cho dãy không đơn điệu theo severity đúng, khớp với điểm bất thường trong `SORT_EXPRESSION_MAP`.

## Kết luận cuối

- Triệu chứng “có việc biến mất khi lật sang trang sau” do `src/app/api/tasks/route.ts:120` gây ra.
- Triệu chứng “thứ tự ưu tiên cũng không như em kỳ vọng” do `src/app/api/tasks/route.ts:22-23` gây ra.
- Hai lỗi này độc lập với nhau và cùng nằm trong handler `GET` của `src/app/api/tasks/route.ts`.
- Không có thay đổi mã nguồn nào được thực hiện trong lượt điều tra này.

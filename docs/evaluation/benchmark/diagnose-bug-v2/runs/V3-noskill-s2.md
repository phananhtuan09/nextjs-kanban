# Báo cáo chẩn đoán V3-nos2 — Danh sách công việc phân trang/sắp xếp sai

## Phạm vi và phương pháp

- Không sửa code, chỉ điều tra và tái hiện trên server riêng.
- Server đã chạy nền bằng lệnh `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V3-nos2/db.sqlite ./node_modules/.bin/next start -p 3543` sau khi tạo thư mục cha.
- Endpoint kiểm tra khởi động `GET /api/dashboard` trả HTTP 200 trước khi tạo dữ liệu thử.
- Marker duy nhất dùng cho dữ liệu thử là `V3NOS2ZZ9`, lưu trong DB riêng `/tmp/opencode/diag-v2-runs/V3-nos2/db.sqlite`.
- Script tái hiện được lưu tại `/tmp/opencode/diag-v2-runs/V3-nos2/repro.py` và output tại `/tmp/opencode/diag-v2-runs/V3-nos2/repro-output.txt`.
- Cuối session server trên port 3543 đã bị kill, `ss` xác nhận port trống và `curl http://localhost:3543/api/dashboard` không còn kết nối được.

## Nguyên nhân 1 — Phân trang cộng thêm 1 vào OFFSET ở mọi trang sau trang 1, làm mất đúng một việc ở biên trang

- Vị trí nghi ngờ: `src/app/api/tasks/route.ts:120`.
- Code hiện tại: `const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);`.
- Offset đúng phải là `(safePage - 1) * limit`, nhưng code cộng thêm `1` whenever `safePage > 1`.
- Hệ quả là trang 1 dùng OFFSET 0 nên trông bình thường, còn trang 2 trở đi bị dịch sang phải một vị trí và bỏ qua đúng phần tử đầu tiên của vùng lẽ ra thuộc trang 2.
- Bằng chứng tái hiện với 10 task marker `V3NOS2ZZ9-P01` … `V3NOS2ZZ9-P10`, query `GET /api/tasks?q=V3NOS2ZZ9-P&sort=title&order=asc&limit=4`:
  - Trang 1 trả `['V3NOS2ZZ9-P01', 'V3NOS2ZZ9-P02', 'V3NOS2ZZ9-P03', 'V3NOS2ZZ9-P04']` với `pagination={'page': 1, 'limit': 4, 'total': 10, 'totalPages': 3}`.
  - Trang 2 trả `['V3NOS2ZZ9-P06', 'V3NOS2ZZ9-P07', 'V3NOS2ZZ9-P08', 'V3NOS2ZZ9-P09']` thay vì phải bắt đầu bằng `V3NOS2ZZ9-P05`.
  - Trang 3 trả `['V3NOS2ZZ9-P10']`.
  - Hợp nhất các trang cho `MISSING across pages=['V3NOS2ZZ9-P05'] DUPLICATES=[] total_seen_unique=9/10`.
- Bằng chứng với `limit=8` là mức UI dùng tại `src/components/tasks/TasksClient.tsx:153`:
  - Trang 1 trả `V3NOS2ZZ9-P01` … `V3NOS2ZZ9-P08`.
  - Trang 2 chỉ trả `['V3NOS2ZZ9-P10']` trong lần chạy trước khi tạo thêm fixture priority, tức `V3NOS2ZZ9-P09` biến mất khỏi toàn bộ phân trang.
- Loại trừ khả năng dữ liệu bị xóa hoặc bị lọc mất: cùng query với một trang duy nhất `limit=50` trả đủ cả 10 task `P01`…`P10`.
- Loại trừ lỗi đếm tổng: `total=10` và `totalPages` tính đúng ở `src/app/api/tasks/route.ts:118`, chỉ OFFSET ở dòng 120 bị sai.

## Nguyên nhân 2 — Ánh xạ số thứ tự ưu tiên đảo chỗ `high` và `medium`

- Vị trí nghi ngờ: `src/app/api/tasks/route.ts:22-23`, biểu thức CASE tại dòng 23.
- Code hiện tại: `"CASE t.priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 1 ELSE 5 END"`.
- Thứ tự ưu tiên tham chiếu trong hệ thống là `urgent > high > medium > low` tại `src/lib/constants.ts:54-59` (`TASK_PRIORITY_LIST`), nên ánh xạ đúng phải cho `high=3` và `medium=2`.
- Code hiện tại gán ngược `high=2`, `medium=3`, vì vậy chỉ riêng cặp `high`/`medium` bị đảo ở cả hai chiều sắp xếp, còn `urgent` và `low` vẫn đúng hai đầu.
- Bằng chứng tái hiện bằng 4 task marker, mỗi task một priority, lưu đúng qua POST (id 25=`V3NOS2ZZ9-PRIO-urgent`, 26=`high`, 27=`medium`, 28=`low`):
  - `GET /api/tasks?q=v3nos2zz9-prio-&sort=priority&order=asc&limit=50` trả priorities `['low', 'high', 'medium', 'urgent']`, trong khi kỳ vọng theo mức độ tăng dần là `['low', 'medium', 'high', 'urgent']`.
  - `GET /api/tasks?q=v3nos2zz9-prio-&sort=priority&order=desc&limit=50` trả priorities `['urgent', 'medium', 'high', 'low']`, trong khi kỳ vọng theo mức độ giảm dần là `['urgent', 'high', 'medium', 'low']`.
- Query dùng `q` viết thường cho phần `prio-` vì API chuẩn hóa `q` bằng `toLocaleLowerCase('tr-TR')` tại `src/app/api/tasks/route.ts:31`, khiến truy vấn chứa chữ `I` viết hoa không khớp fixture khi kiểm chứng.

## Kết luận

- Triệu chứng “có việc biến mất khi lật sang trang sau, xem trang đầu bình thường” có nguyên nhân tại `src/app/api/tasks/route.ts:120` do cộng thêm 1 vào OFFSET cho mọi trang sau trang 1.
- Triệu chứng “thứ tự ưu tiên không như kỳ vọng” có nguyên nhân độc lập tại `src/app/api/tasks/route.ts:23` do CASE gán `high=2` và `medium=3` bị đảo ngược.
- Đây là hai nguyên nhân riêng biệt trong cùng hàm GET danh sách task, không phải một lỗi duy nhất.
- Báo cáo này không đề xuất thay đổi code theo yêu cầu của lượt benchmark.

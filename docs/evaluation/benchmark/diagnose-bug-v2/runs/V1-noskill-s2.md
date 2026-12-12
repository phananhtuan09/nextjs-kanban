# Báo cáo điều tra V1-nos2 — Số quá hạn dashboard lệch theo thời điểm trong ngày (TZ=Pacific/Kiritimati)

## Kết luận

Nguyên nhân gốc là hàm `getTodayDateString()` dùng ngày UTC thay vì ngày local của server.
Hàm này nằm tại `src/lib/constants.ts:165-167` với thân `return new Date().toISOString().slice(0, 10);`.
`Date.prototype.toISOString()` luôn trả thời gian UTC nên kết quả không phụ thuộc vào biến môi trường `TZ`.
Dashboard lấy giá trị đó làm mốc "hôm nay" tại `src/app/api/dashboard/route.ts:28` và dùng trong điều kiện đếm quá hạn `due_date < ?` tại `src/app/api/dashboard/route.ts:53-56`.
Pacific/Kiritimati có múi giờ UTC+14 nên trong khung 00:00–13:59 giờ local, ngày UTC vẫn là ngày hôm trước theo local.
Trong khung 14 giờ đó, một việc có `due_date` bằng ngày hôm qua theo local sẽ không thỏa `due_date < todayUTC` và bị bỏ khỏi số đếm.
Từ 14:00 giờ local trở đi, ngày UTC khớp ngày local nên số đếm tự đúng lại mà không cần thay đổi dữ liệu.
Đây là lý do triệu chứng chỉ xuất hiện "thỉnh thoảng" tùy thời điểm trong ngày và chỉ ảnh hưởng số quá hạn.

## Bằng chứng tái hiện tại runtime

Server được khởi động riêng đúng môi trường yêu cầu bằng lệnh `TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v2-runs/V1-nos2/db.sqlite ./node_modules/.bin/next start -p 3541` sau khi `mkdir -p /tmp/opencode/diag-v2-runs/V1-nos2`.
Lượt gọi đầu tiên `GET /api/dashboard` trả HTTP 200 ngay khi server sẵn sàng.
Tại thời điểm điều tra, đồng hồ UTC là `2026-12-12 16:01 UTC` trong khi đồng hồ Pacific/Kiritimati là `2026-12-13 06:01 +14`.
Kiểm tra bằng Node dưới `TZ=Pacific/Kiritimati` cho kết quả `getTodayDateString() = 2026-12-12` trong khi ngày local là `2026-12-13`.
Số liệu dashboard trả về là `{'totalProjects': 4, 'activeProjects': 3, 'totalTasks': 14, 'inProgressTasks': 3, 'doneTasks': 4, 'completionRate': 29, 'overdueTasks': 0}`.
Trong đó mọi số liệu không phụ thuộc vào mốc "hôm nay" đều bình thường, đúng với mô tả của người dùng.

Dữ liệu seed trong DB riêng có đúng một việc chưa done đã quá hạn theo ngày local như sau.

```text
(5, 'Sửa lỗi CLS nhảy layout khi load bảng công việc', 'in_progress', '2026-12-12')
(10, 'Khắc phục lỗi race condition khi gõ search nhanh', 'in_progress', '2026-12-13')
```

Việc id=5 có `due_date=2026-12-12` (hôm qua theo local Dec 13) và `status='in_progress'` nên phải được tính quá hạn.
Việc id=10 có `due_date=2026-12-13` (hôm nay theo local) nên không được tính.
Việc id=5 do `src/lib/seed.ts:3-10` tạo bằng `offsetDate(-1)` dùng các thành phần ngày local (`getFullYear/getMonth/getDate`), và khai báo tại `src/lib/seed.ts:203`, nên hạn của nó đúng là hôm qua theo múi giờ server.

Đối chiếu trực tiếp cùng một câu SQL của dashboard với hai mốc ngày cho kết quả khác nhau.

```text
== SQL overdue count with UTC-date param 2026-12-12 (getTodayDateString/toISOString) ==
(0,)
== SQL overdue count with local-date param 2026-12-13 (TZ=Pacific/Kiritimati) ==
(1,)
```

Câu SQL dùng mốc UTC `2026-12-12` trả 0 vì `2026-12-12 < 2026-12-12` là sai.
Câu SQL dùng mốc local `2026-12-13` trả 1 vì `2026-12-12 < 2026-12-13` là đúng.
Kết quả 0 của câu SQL thứ nhất khớp đúng giá trị `overdueTasks: 0` mà API trả về, nên hành vi runtime đã được tái hiện trọn vẹn từ code tới dữ liệu tới response.

## Cửa sổ thời gian gây lệch

Pacific/Kiritimati đi trước UTC 14 giờ nên ngày UTC trễ hơn ngày local trong 14 giờ đầu mỗi ngày local.
Mô phỏng chuyển đổi mốc cho thấy `2026-12-12T10:00:00Z` là `2026-12-13 00:00` ở Kiritimati nhưng ngày UTC vẫn là `2026-12-12`.
Mốc đó vẫn trễ cho tới `2026-12-13T00:00:00Z`, tức `2026-12-13 14:00` ở Kiritimati, khi ngày UTC mới thành `2026-12-13`.
Từ thời điểm đó trở đi trong ngày local, hai mốc trùng nhau và số quá hạn hiển thị đúng cho tới khi sang ngày local tiếp theo.

## Các khả năng thay thế đã loại trừ

Cache của dashboard không phải nguyên nhân.
Cache tại `src/app/api/dashboard/route.ts:21-36` chỉ giữ payload tối đa 15 giây và giá trị 0 đã xuất hiện ngay ở lượt gọi đầu tiên trên server mới khởi động.
Dữ liệu hạn sai cũng không phải nguyên nhân.
Dữ liệu ở trên cho thấy hạn của việc id=5 đúng là hôm qua theo local và việc này chưa done.
Các truy vấn còn lại của dashboard không dùng mốc "hôm nay" nên không bị ảnh hưởng, phù hợp với việc các số liệu khác trông bình thường.

## Vị trí nghi nguyên nhân (chưa sửa)

| Vị trí | Vai trò |
|---|---|
| `src/lib/constants.ts:165-167` | `getTodayDateString()` trả ngày UTC qua `toISOString().slice(0, 10)` — nghi nguyên nhân gốc |
| `src/app/api/dashboard/route.ts:28` | Nơi tiêu thụ mốc ngày cho dashboard |
| `src/app/api/dashboard/route.ts:53-56` | Điều kiện `due_date < ?` biến mốc UTC sai thành số đếm thiếu |
| `src/lib/constants.ts:169-174` | `isOverdue()` cũng dùng cùng hàm nên badge quá hạn phía client dùng chung lỗi gốc này |

## Ghi chú phiên điều tra

Không có mã nguồn nào bị sửa trong lượt này theo đúng yêu cầu.
Server trên port 3541 đã bị kill theo port sau khi thu thập bằng chứng và port này hiện đã đóng.
Bằng chứng gồm lệnh và output có thể kiểm chứng lại bằng cách chạy server với `TZ=Pacific/Kiritimati` trong khung 00:00–13:59 giờ local và đối chiếu `overdueTasks` với số việc chưa done có `due_date` trước ngày local hôm nay trong DB.

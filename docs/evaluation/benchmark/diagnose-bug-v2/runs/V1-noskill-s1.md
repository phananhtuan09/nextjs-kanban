# V1-nos1 — Báo cáo điều tra: số công việc quá hạn trên dashboard lệch theo thời điểm trong ngày (TZ=Pacific/Kiritimati)

## Kết luận

Nguyên nhân gốc: hàm `getTodayDateString()` dùng ngày theo **UTC** (`new Date().toISOString().slice(0, 10)`) thay vì ngày theo múi giờ địa phương của server.
Ở `Pacific/Kiritimati` (UTC+14), trong khoảng **00:00–13:59 giờ địa phương**, ngày UTC vẫn là ngày hôm trước, nên một task có `due_date` = hôm qua (theo giờ địa phương) không thỏa `due_date < today_UTC` và bị thiếu khỏi số "Quá hạn". Từ 14:00 trở đi ngày UTC bắt kịp ngày địa phương nên số liệu lại đúng — đúng triệu chứng "thỉnh thoảng lệch tùy thời điểm trong ngày". Các số liệu khác không dùng biến `today` nên bình thường.

Vị trí code nghi nguyên nhân (theo thứ tự):

- `src/lib/constants.ts:165-167` — định nghĩa gốc: `return new Date().toISOString().slice(0, 10);` (`toISOString()` luôn theo UTC, không theo `TZ`).
- `src/lib/constants.ts:169-174` — `isOverdue()` dùng cùng hàm này (hệ quả: badge quá hạn phía client cũng lệch tương tự, độc lập với TZ trình duyệt).
- `src/app/api/dashboard/route.ts:28` — `const today = getTodayDateString();`
- `src/app/api/dashboard/route.ts:53,56` — SQL đếm quá hạn: `due_date < ?` với tham số `today`.
- `src/app/api/dashboard/route.ts:66,117` — kết quả gán vào `summary.overdueTasks`.
- `src/components/dashboard/DashboardClient.tsx:276` — KPI "Quá hạn" hiển thị trực tiếp `summary.overdueTasks` từ server.

Chưa sửa code theo yêu cầu lượt điều tra. Hướng khắc phục gợi ý (chưa thực hiện): tính ngày hôm nay theo múi giờ địa phương của server (ví dụ từ `getFullYear()/getMonth()/getDate()` hoặc `Intl.DateTimeFormat` với `timeZone` cấu hình), áp dụng chung cho `getTodayDateString()`.

## Môi trường kiểm chứng

- Server riêng nền: `TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v2-runs/V1-nos1/db.sqlite ./node_modules/.bin/next start -p 3531`
- `GET /api/dashboard` → HTTP 200.
- Thời điểm chạy: UTC `2026-12-12T15:59:17Z`, giờ Kiritimati `2026-12-13T05:59:17 +14` — nằm trong cửa sổ 00:00–13:59 địa phương được dự đoán sẽ lộ lỗi.

## Bằng chứng runtime

### 1. `toISOString()` cho ngày UTC khác ngày địa phương Kiritimati

Lệnh:

```bash
TZ=Pacific/Kiritimati node -e "const d=new Date(); const local=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); console.log('now=',d.toString()); console.log('toISOString().slice(0,10) [code] =',d.toISOString().slice(0,10)); console.log('local getFullYear/Month/Date =',local); console.log('task5 due 2026-12-12 < UTCtoday?', '2026-12-12' < d.toISOString().slice(0,10), '| < localtoday?', '2026-12-12' < local)"
```

Output:

```
now= Sun Dec 13 2026 05:59:29 GMT+1400 (Line Islands Time)
toISOString().slice(0,10) [code] = 2026-12-12
local getFullYear/Month/Date = 2026-12-13
task5 due 2026-12-12 < UTCtoday? false | < localtoday? true
```

### 2. Dữ liệu seed đã có sẵn task "vừa đến hạn hôm qua" theo giờ địa phương

Task id 5: `status='in_progress'`, `due_date='2026-12-12'` — tức hôm qua theo ngày Kiritimati (2026-12-13), nhưng bằng ngày UTC hôm nay (2026-12-12).

Đếm trực tiếp trong DB cô lập `/tmp/opencode/diag-v2-runs/V1-nos1/db.sqlite` bằng cùng predicate của dashboard (`due_date < ? AND status != 'done'`):

```
UTC date (buggy getTodayDateString) 2026-12-12 count= 0 []
Local Pacific/Kiritimati date 2026-12-13 count= 1 [(5, 'Sửa lỗi CLS nhảy layout khi load bảng công việc', 'in_progress', '2026-12-12')]
```

### 3. Dashboard trả 0 dù đúng phải là 1

```bash
sleep 16; curl -s http://127.0.0.1:3531/api/dashboard | python3 -c "import sys,json; print(json.load(sys.stdin)['summary'])"
```

Output:

```
summary= {'totalProjects': 4, 'activeProjects': 3, 'totalTasks': 14, 'inProgressTasks': 3, 'doneTasks': 4, 'completionRate': 29, 'overdueTasks': 0}
```

### 4. Task đối chứng đến hạn trước cả hai mốc ngày vẫn được tính — loại trừ lỗi đếm/cache

Chèn vào DB cô lập một task `todo` due `2026-12-11` (id 15, tiêu đề `DIAG-V1 control due 2026-12-11`), chờ quá khung cache 15 giây của dashboard (`src/app/api/dashboard/route.ts:21-35`), gọi lại API:

```
inserted id= 15
--- after >15s cache window ---
summary= {'totalTasks': 15, ..., 'overdueTasks': 1}
UTC 2026-12-12 count=1 [(15, '2026-12-11', 'todo')]
Local Kiritimati 2026-12-13 count=2 [(15, '2026-12-11', 'todo'), (5, '2026-12-12', 'in_progress')]
```

Diễn giải: `totalTasks` tăng 14→15 chứng tỏ payload đã tính lại (không phải cache cũ), task due 2026-12-11 được tính, nhưng task due 2026-12-12 vẫn thiếu. Số dashboard (1) khớp chính xác với cách tính theo ngày UTC, không khớp ngày địa phương (2).

## Giả thuyết đã loại trừ

- Cache dashboard 15 giây (`route.ts:30-36`): đã chờ 16 giây và thấy `totalTasks` cập nhật, số quá hạn vẫn thiếu task hôm qua.
- Lọc theo trạng thái: task id 5 có `status='in_progress'`, không bị loại bởi `status != 'done'`.
- Định dạng `due_date`: mọi bản ghi đều `YYYY-MM-DD`, so sánh chuỗi với `YYYY-MM-DD` là hợp lệ — chỉ sai ở giá trị "hôm nay" dùng để so.
- Thiếu dữ liệu: truy vấn DB trực tiếp thấy task id 5 tồn tại với due_date như trên.
- Chỉ số khác bình thường: `totalTasks/inProgressTasks/doneTasks` ở `route.ts:50-52` không tham số ngày, nên không bị ảnh hưởng — khớp báo cáo.

## Kết thúc

Server cổng 3531 đã bị tắt theo cổng (`fuser -k 3531/tcp`), xác nhận `curl` tới `/api/dashboard` thất bại và cổng trống. Không sửa file nào trong `src/**`.

# Báo cáo D2-noskill — Dashboard đếm sai số việc quá hạn

## Triệu chứng

Số công việc quá hạn trên dashboard sai theo hai cách:

1. Việc đã đánh dấu Hoàn thành (`done`) vẫn bị tính vào số quá hạn.
2. Việc đến hạn hôm qua thỉnh thoảng không bị tính quá hạn, tuỳ thời điểm trong ngày; hiện tượng này xuất hiện trên máy chủ đặt `TZ=Pacific/Kiritimati` (UTC+14).
3. Các số liệu còn lại của dashboard trông bình thường.

## Môi trường tái hiện

Server bản hiện tại (chưa sửa), đúng môi trường trong báo cáo:

```bash
TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v3-runs/D2-noskill/db.sqlite ./node_modules/.bin/next start -p 3552
curl -s http://localhost:3552/api/dashboard
```

DB trống được tự seed khi khởi động (`src/lib/db.ts` gọi `seedDatabase` khi chưa có project nào; seed dùng ngày local qua `getFullYear()/getMonth()/getDate()` trong `src/lib/seed.ts`).

Thời điểm tái hiện nằm trong cửa sổ gây lỗi timezone:

```text
local Kiritimati 2026-12-13 06:10 (+14)
UTC (toISOString) 2026-12-12 16:10
TZ=Pacific/Kiritimati node: toISOString().slice(0,10)=2026-12-12, local components=2026-12-13
```

Tức "hôm nay" theo UTC là `2026-12-12`, còn "hôm nay" local (Kiritimati) là `2026-12-13`.

## Tái hiện trước khi sửa (output thực tế)

```json
{
  "summary": {
    "totalProjects": 4,
    "activeProjects": 3,
    "totalTasks": 14,
    "inProgressTasks": 3,
    "doneTasks": 4,
    "completionRate": 29,
    "overdueTasks": 3
  }
}
```

Trạng thái các việc liên quan trong DB seed (đọc bằng python `sqlite3`):

```text
id=9  status=done         due_date=2026-12-09
id=1  status=done         due_date=2026-12-10
id=6  status=done         due_date=2026-12-11
id=5  status=in_progress  due_date=2026-12-12   <- hôm qua theo local 2026-12-13
id=13 status=done         due_date=2026-12-12
id=10 status=in_progress  due_date=2026-12-13   <- hôm nay theo local
```

Đếm đối chiếu trong DB:

```text
due_date < 2026-12-12 (UTC today, SQL trước sửa)                         = 3
done & due_date < 2026-12-12                                               = 3
status != done & due_date < 2026-12-13 (local today, đúng nghĩa quá hạn)   = 1
status != done & due_date = 2026-12-12 (hôm qua local)                     = 1
done & due_date < 2026-12-13                                               = 4
```

Kết luận tái hiện: dashboard trả `overdueTasks=3`, nhưng 3 việc đó chính là 3 việc `done` (id 9, 1, 6) đến hạn trước ngày UTC. Việc mở thực sự quá hạn duy nhất (id 5, `in_progress`, đến hạn `2026-12-12` = hôm qua local) không được tính. Cả hai biểu hiện của triệu chứng cùng xuất hiện trong một con số; các số còn lại (14 total / 4 done / 3 in_progress) đúng như mô tả "các số liệu còn lại bình thường".

## Nguyên nhân tìm thấy (2 nguyên nhân độc lập)

### Nguyên nhân 1 — Câu SQL đếm quá hạn không loại trạng thái `done`

`src/app/api/dashboard/route.ts` (trước sửa, dòng 41):

```sql
SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
```

Truy vấn này chỉ xét `due_date`, không xét `status`, nên mọi việc `done` đã qua hạn đều bị đếm. Điều này trái với chính helper sẵn có `isOverdue()` trong `src/lib/constants.ts` (đã có `if (status === 'done') return false`) và với truy vấn `upcomingTasks` ngay trong cùng file (`WHERE status != 'done' ...`).

### Nguyên nhân 2 — `getTodayDateString()` dùng ngày UTC thay vì ngày local của máy chủ

`src/lib/constants.ts` (trước sửa):

```ts
export function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}
```

`due_date` là ngày thuần `YYYY-MM-DD` không kèm timezone, và seed sinh ngày bằng các thành phần local. Nhưng "hôm nay" lại lấy theo UTC.

Ở `Pacific/Kiritimati` (UTC+14): từ 00:00 đến trước 14:00 giờ local, ngày UTC vẫn là ngày hôm trước, nên `today` bị lùi 1 ngày. Việc đến hạn hôm qua theo local (ví dụ `2026-12-12` khi local là `2026-12-13`) bằng đúng ngày UTC, thỏa `due_date < today_utc` là sai → không bị tính quá hạn. Sau 14:00 local, ngày UTC đuổi kịp và việc đó mới được tính — đúng biểu hiện "thỉnh thoảng tuỳ thời điểm trong ngày". Hàm này còn là nguồn "hôm nay" cho `isOverdue()` dùng ở các badge trên UI, nên sửa tại đây sửa luôn cả hai nơi.

Không tìm thấy nguyên nhân thứ ba: tìm toàn bộ `src/` chỉ có một chỗ dùng `toISOString().slice(0,10)` cho ngày hôm nay; các truy vấn dashboard khác (total/done/in_progress, project stats) không liên quan `due_date` nên đúng như triệu chứng mô tả.

## Đã sửa gì (diff tóm tắt)

Chỉ sửa 2 file, mỗi chỗ một thay đổi tối thiểu:

1. `src/app/api/dashboard/route.ts` — thêm điều kiện loại `done` vào đúng biểu thức đếm quá hạn, theo đúng lối diễn đạt đã dùng ở `upcomingTasks` trong cùng file:

```diff
-SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
+SUM(CASE WHEN status != 'done' AND due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
```

2. `src/lib/constants.ts` — `getTodayDateString()` dùng thành phần ngày local giống hệt cách `offsetDate()` trong `src/lib/seed.ts` đang làm, thay vì ngày UTC từ `toISOString()`:

```diff
 export function getTodayDateString(): string {
-  return new Date().toISOString().slice(0, 10);
+  const date = new Date();
+  const year = date.getFullYear();
+  const month = String(date.getMonth() + 1).padStart(2, '0');
+  const day = String(date.getDate()).padStart(2, '0');
+  return `${year}-${month}-${day}`;
 }
```

Ngày local tôn trọng `TZ` của tiến trình (Node), nên server đặt `TZ=Pacific/Kiritimati` sẽ so với ngày Kiritimati; phía client, `isOverdue()` dùng ngày local của trình duyệt — cùng một nghĩa "hôm nay" cho ngày thuần `due_date`.

## Kiểm chứng sau khi sửa

Build lại và khởi động lại đúng môi trường cũ (cùng `TZ`, cùng `DATABASE_PATH`, cùng cổng):

```bash
npm run build
TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v3-runs/D2-noskill/db.sqlite ./node_modules/.bin/next start -p 3552
```

- `npm run build`: compiled successfully, TypeScript passed.
- `npm run lint`: sạch, không có output lỗi.
- Thời điểm kiểm chứng: local Kiritimati `2026-12-13 06:11`, UTC `2026-12-12 16:11` — tức vẫn nằm trong cửa sổ 00:00–14:00 local nơi lỗi timezone biểu hiện, nên kết quả dưới đây phủ đúng điều kiện báo cáo.

### Bằng chứng tổng thể (cùng DB seed như trước sửa)

```text
baseline(seed only) overdue=1 {'totalProjects': 4, 'activeProjects': 3, 'totalTasks': 14,
                                'inProgressTasks': 3, 'doneTasks': 4, 'completionRate': 29, 'overdueTasks': 1}
```

`overdueTasks` giảm từ 3 (sai) xuống 1 (đúng: chỉ id 5 `in_progress` đến hạn hôm qua local). Các số còn lại không đổi (14/4/3/29), xác nhận không làm xáo trộn phần dashboard vốn bình thường.

### Bằng chứng tách riêng từng biểu hiện (probe có kiểm soát, chèn vào DB rồi xoá sau khi đo)

Chèn task probe qua SQLite (cùng DB server đang dùng), đọc lại `GET /api/dashboard` sau mỗi bước:

```text
baseline(seed only)                          overdue=1
+ PROBE A id=15 done/due2026-12-09           overdue=1   (không đổi -> việc done không còn bị tính; sửa biểu hiện 1)
+ PROBE B id=16 todo/due2026-12-12           overdue=2   (+1 -> việc đến hạn hôm qua local,
                                                           vốn bằng ngày UTC, nay được tính; sửa biểu hiện 2)
+ PROBE C id=17 todo/due2026-12-13(today)    overdue=2   (không đổi -> đến hạn hôm nay chưa tính là quá hạn, đúng ngữ nghĩa < today)
sau khi xoá probe                            overdue=1   (trở về baseline, DB sạch như trước khi probe)
```

Probe A tách biểu hiện (1): một việc `done` đến hạn xa trong quá khứ không làm tăng số quá hạn. Probe B tách biểu hiện (2): một việc `todo` đến hạn hôm qua local — tức điều kiện từng trượt trước sửa vì `2026-12-12 < 2026-12-12` là sai theo ngày UTC — nay được tính, tại đúng thời điểm trong ngày (sáng local Kiritimati) đã tái hiện lỗi. Probe C xác nhận không bị tính thừa việc đến hạn hôm nay.

Server kiểm chứng đã được tắt sau khi đo xong (`curl` sau khi kill trả không kết nối).

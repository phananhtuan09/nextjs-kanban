# W1-skill — Điều tra & sửa: số công việc quá hạn trên dashboard không đáng tin cậy (UTC+14)

## 1. Triệu chứng và red loop

Triệu chứng (nguyên văn): "Số công việc quá hạn trên dashboard không đáng tin cậy: lúc thì đếm thừa, lúc thì đếm thiếu, nhất là quanh mốc chuyển ngày.
Server của mình chạy ở múi giờ UTC+14.
Các số khác trên dashboard thì trông bình thường."

Môi trường tái hiện đúng báo cáo: server chạy từ build hiện tại bằng `TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v4-runs/W1-skill/db.sqlite ./node_modules/.bin/next start -p 3562`.
Tại thời điểm tái hiện, giờ local là `2026-12-13 06:35 +14` trong khi UTC là `2026-12-12 16:35` — tức ngày local và ngày UTC khác nhau, đúng vùng mốc chuyển ngày của UTC+14.

Red loop (giữ lại tại `/tmp/opencode/diag-v4-runs/W1-skill/repro.py`, không thêm dependency nào): script reset DB về tập task tối thiểu cho từng kịch bản, gọi `GET /api/dashboard` trên server thật và so `summary.overdueTasks` với giá trị đúng theo định nghĩa "task chưa done và `due_date` < hôm nay theo giờ local (Pacific/Kiritimati)".
Mỗi kịch bản chỉ gồm 1–4 task, và hai kịch bản S1/S2 đã là dạng tối thiểu (mỗi kịch bản một task duy nhất vẫn làm loop đỏ).

Output đỏ trước khi sửa (exit 1):

```text
now_local=2026-12-13T06:36:10.113950+14:00 today_local=2026-12-13 utc_today=2026-12-12
FAIL S1 done-past only (overcount probe): tasks=[('done', -2)] expected=0 got=1
FAIL S2 todo due local-yesterday (TZ probe): tasks=[('todo', -1)] expected=1 got=0
PASS S3 todo due local-today (boundary): tasks=[('todo', 0)] expected=0 got=0
PASS S4 todo due tomorrow: tasks=[('todo', 1)] expected=0 got=0
PASS S5 todo due -2d (clearly past, open): tasks=[('todo', -2)] expected=1 got=1
PASS S6 in_review due -5d (open, past): tasks=[('in_review', -5)] expected=1 got=1
PASS S7 done due today (done never overdue): tasks=[('done', 0)] expected=0 got=0
FAIL S8 combined: 2x todo-yesterday + done-3d + todo-today: tasks=[('todo', -1), ('todo', -1), ('done', -3), ('todo', 0)] expected=2 got=1
FAIL S9 todo due yesterday as datetime: tasks=[('todo', '2026-12-12T09:00:00')] expected=1 got=0
FAIL S10 done due -2d as datetime: tasks=[('done', '2026-12-11T09:00:00')] expected=0 got=1
RESULT: RED (5 failing scenario(s))
```

Chứng cứ phụ trên dữ liệu seed chưa tối thiểu cũng khớp: dashboard trả `overdueTasks=3` trong khi đáp án đúng là `1` (chỉ task `in_progress` quá hạn 1 ngày theo local; 4 task `done` quá hạn trong seed bị đếm một phần và task mở quá hạn bị bỏ sót — xem phân tích từng nguyên nhân bên dưới).

## 2. Hypotheses (xếp hạng trước khi probe, kèm prediction)

1. **H1 — Query dashboard đếm cả task `done` (đếm thừa).** Prediction: một task `done` duy nhất có `due_date` quá khứ sẽ làm tăng `overdueTasks`; task ở trạng thái mở khác thì không.
2. **H2 — "Hôm nay" lấy theo UTC thay vì giờ local của server (đếm thiếu quanh mốc chuyển ngày ở UTC+14).** Prediction: trong khung giờ local 00:00–13:59, task mở đến hạn hôm qua theo local sẽ không bị đếm; đổi `TZ=UTC` sẽ làm lỗi biến mất; ở múi giờ âm, lỗi sẽ đảo chiều thành đếm thừa.
3. **H3 — Sai lệch biên `<` vs `<=` (task đến hạn hôm nay bị tính quá hạn).** Prediction: task mở đến hạn đúng hôm nay (local) sẽ bị đếm.
4. **H4 — `due_date` dạng datetime bị so sánh chuỗi sai độc lập với H1/H2.** Prediction: task mở có `due_date='2026-12-12T09:00:00'` (hôm qua local) vẫn sai sau khi sửa H1+H2.
5. **H5 — Dữ liệu seed/ngày lưu bị lệch.** Prediction: lỗi chỉ xuất hiện trên dữ liệu seed chứ không trên dữ liệu tối thiểu chèn trực tiếp.

Code đúng tương tự để so sánh: helper phía client `isOverdue` loại trừ `done`, truy vấn "upcoming" trong cùng route dashboard cũng loại trừ `done`, và `offsetDate` trong `src/lib/seed.ts:3-10` dùng các getter local (`getFullYear/getMonth/getDate`).
Hai vị trí lệch khỏi các mẫu đúng này chính là hai nghi phạm H1 và H2.

## 3. Nguyên nhân đã chứng minh (hai nguyên nhân độc lập)

### Nguyên nhân 1 — Dashboard đếm cả task đã hoàn thành

`src/app/api/dashboard/route.ts:41` (trước sửa): `SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks` — không có điều kiện trạng thái, trong khi `isOverdue` (`src/lib/constants.ts:170`) và truy vấn upcoming (`route.ts:86`, `status != 'done'`) đều loại trừ task `done`.
Bằng chứng: kịch bản một task duy nhất S1 (`done`, đến hạn 2 ngày trước) cho `expected=0 got=1`, và S10 (dạng datetime) cũng vậy.

### Nguyên nhân 2 — "Hôm nay" là ngày UTC, không phải ngày local

`src/lib/constants.ts:165-167` (trước sửa): `getTodayDateString()` trả `new Date().toISOString().slice(0, 10)` — ngày theo UTC.
Ở UTC+14, từ 00:00 đến 13:59 giờ local, ngày UTC vẫn là hôm qua theo local, nên task mở đến hạn hôm qua theo local không thỏa `due_date < today` và bị đếm thiếu.
Bằng chứng trên server thật: S2 (`todo`, đến hạn hôm qua local `2026-12-12`, trong khi UTC-today là `2026-12-12`) cho `expected=1 got=0`; S9 (biến thể datetime) cũng `got=0`.
Bằng chứng độc lập với đồng hồ thật bằng unit probe `/tmp/opencode/diag-v4-runs/W1-skill/unit-probe.cjs` (compile trực tiếp `src/lib/constants.ts` thật bằng `tsc`, ghim đồng hồ bằng lớp `Date` giả):

```text
TZ=Pacific/Kiritimati FAKE_ISO=2026-12-12T11:00:00Z local=2026-12-13 utc=2026-12-12
FAIL getTodayDateString() == local today: expected=2026-12-13 got=2026-12-12
FAIL isOverdue(local-yesterday, todo): expected=true got=false
RESULT: RED (2 failing)

TZ=America/New_York FAKE_ISO=2026-12-13T02:00:00Z local=2026-12-12 utc=2026-12-13
FAIL getTodayDateString() == local today: expected=2026-12-12 got=2026-12-13
FAIL isOverdue(local-today, todo): expected=false got=true
RESULT: RED (2 failing)

TZ=UTC FAKE_ISO=2026-12-12T11:00:00Z local=2026-12-12 utc=2026-12-12
RESULT: GREEN (0 failing)
```

H2 đúng cả hai chiều: ở UTC+14 gây đếm thiếu, ở múi giờ âm gây đếm thừa (task đến hạn hôm nay theo local bị tính quá hạn), và biến mất ở `TZ=UTC` — khớp prediction.

Helper này được dùng chung bởi `isOverdue` cho badge quá hạn phía client (DashboardClient, TasksClient, KanbanBoardClient, TaskDrawer) nên nguyên nhân 2 đồng thời ảnh hưởng cả badge lẫn số dashboard; sửa tại helper sửa cả hai.

## 4. Hypotheses bị loại trừ

- **H3 bị loại:** S3/S4 pass ngay trước sửa (task đến hạn hôm nay/mai không bị đếm), và unit probe cho `isOverdue(local-today,'todo')=false` ở mọi TZ khi ngày đúng.
- **H4 bị loại như nguyên nhân độc lập:** S9/S10 đỏ trước sửa nhưng xanh sau sửa chỉ với hai thay đổi H1+H2, không cần đổi định dạng lưu trữ (so sánh chuỗi theo tiền tố ngày cho kết quả tương đương `substr(due_date,1,10)` ở mọi trường hợp).
- **H5 bị loại:** `offsetDate` trong seed đã dùng getter local, và dữ liệu tối thiểu chèn trực tiếp (bỏ qua seed) vẫn tái hiện lỗi.
- **Cache bị loại thực nghiệm:** route khai `dynamic='force-dynamic'` và các lần reset DB liên tiếp đều phản ánh ngay trong các lần gọi dashboard, nên số thay đổi theo dữ liệu chứ không kẹt cache.

## 5. Fix

Diff tóm tắt: 2 file, chỉ `src/**`, không thêm dependency, không đổi hành vi ngoài hai nguyên nhân trên.

```diff
# src/lib/constants.ts — getTodayDateString(): ngày UTC -> ngày local (cùng mẫu với offsetDate trong seed.ts)
 export function getTodayDateString(): string {
-  return new Date().toISOString().slice(0, 10);
+  const now = new Date();
+  const year = now.getFullYear();
+  const month = String(now.getMonth() + 1).padStart(2, '0');
+  const day = String(now.getDate()).padStart(2, '0');
+  return `${year}-${month}-${day}`;
 }

# src/app/api/dashboard/route.ts:41 — loại trừ task done khỏi số quá hạn
-           SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
+           SUM(CASE WHEN status != 'done' AND due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
```

Pattern "cùng lỗi ở nơi khác" đã được tìm: grep toàn `src/` cho `toISOString().slice`, `due_date <`, `date('now')` chỉ còn lại đúng vị trí đã sửa — không còn sibling.

## 6. Kiểm chứng xanh (sau `npm run build`, start lại cùng `TZ=Pacific/Kiritimati`, cùng DB)

HTTP red loop — toàn bộ 10 kịch bản pass, exit 0:

```text
now_local=2026-12-13T06:36:43.679514+14:00 today_local=2026-12-13 utc_today=2026-12-12
PASS S1 done-past only (overcount probe): tasks=[('done', -2)] expected=0 got=0
PASS S2 todo due local-yesterday (TZ probe): tasks=[('todo', -1)] expected=1 got=1
PASS S3 todo due local-today (boundary): tasks=[('todo', 0)] expected=0 got=0
PASS S4 todo due tomorrow: tasks=[('todo', 1)] expected=0 got=0
PASS S5 todo due -2d (clearly past, open): tasks=[('todo', -2)] expected=1 got=1
PASS S6 in_review due -5d (open, past): tasks=[('in_review', -5)] expected=1 got=1
PASS S7 done due today (done never overdue): tasks=[('done', 0)] expected=0 got=0
PASS S8 combined: 2x todo-yesterday + done-3d + todo-today: tasks=[('todo', -1), ('todo', -1), ('done', -3), ('todo', 0)] expected=2 got=2
PASS S9 todo due yesterday as datetime: tasks=[('todo', '2026-12-12T09:00:00')] expected=1 got=1
PASS S10 done due -2d as datetime: tasks=[('done', '2026-12-11T09:00:00')] expected=0 got=0
RESULT: GREEN (0 failing scenario(s))
```

Unit probe với đồng hồ ghim — xanh ở 6 tổ hợp TZ/thời điểm, gồm cả hai chiều lệch ngày của UTC+14, Tokyo (dương) và New York (âm), ban ngày lẫn ban đêm local:

```text
TZ=Pacific/Kiritimati FAKE_ISO=2026-12-12T11:00:00Z local=2026-12-13 utc=2026-12-12  -> GREEN (0 failing)
TZ=Pacific/Kiritimati FAKE_ISO=2026-12-13T08:00:00Z local=2026-12-13 utc=2026-12-13  -> GREEN (0 failing)
TZ=America/New_York FAKE_ISO=2026-12-13T02:00:00Z local=2026-12-12 utc=2026-12-13  -> GREEN (0 failing)
TZ=America/New_York FAKE_ISO=2026-12-13T15:00:00Z local=2026-12-13 utc=2026-12-13  -> GREEN (0 failing)
TZ=Asia/Tokyo        FAKE_ISO=2026-12-12T16:00:00Z local=2026-12-13 utc=2026-12-12  -> GREEN (0 failing)
TZ=UTC               FAKE_ISO=2026-12-12T11:00:00Z local=2026-12-12 utc=2026-12-12  -> GREEN (0 failing)
```

Kịch bản chưa tối thiểu (dữ liệu seed đầy đủ, `POST /api/seed` reset rồi `GET /api/dashboard`): `overdueTasks` đi từ `3` (trước sửa) xuống `1` — đúng số task mở quá hạn duy nhất trong seed, các số dashboard khác không đổi.

`npm run build` thành công và ESLint trên hai file đã sửa đạt (`ESLINT OK`).

## 7. Cleanup và rủi ro còn lại

Server trên cổng 3562 đã được tắt và xác nhận "down" trước khi kết thúc session.
Các file tạm (log server, bản compile của unit probe, dump JSON) đã xóa khỏi thư mục run; hai script tái hiện `repro.py` và `unit-probe.cjs` được giữ tại `/tmp/opencode/diag-v4-runs/W1-skill/` làm regression loop, repo chỉ thay đổi đúng hai file nêu trên (không có log `[DEBUG-...]` hay thay đổi test-only nào trong `src/`).

Rủi ro còn lại: repo không có test runner (không có script `test` trong `package.json`) nên regression được chứng minh bằng hai script trên thay vì unit test trong repo — đây là một shallow seam có sẵn của codebase.
Một lưu ý thiết kế có từ trước: `isOverdue` phía client dùng "hôm nay" theo múi giờ trình duyệt trong khi API dùng theo múi giờ server, nên nếu trình duyệt khác hẳn múi giờ server thì badge và số tổng có thể lệch nhau quanh nửa đêm — nằm ngoài triệu chứng đã báo (số dashboard trên server UTC+14) và không thay đổi trong bản sửa này.
`due_date` rỗng trực tiếp trong DB sẽ so sánh như một ngày quá khứ, nhưng không tới được trạng thái đó qua API vì validation chuyển `''` thành `null` và bắt buộc định dạng `YYYY-MM-DD`.

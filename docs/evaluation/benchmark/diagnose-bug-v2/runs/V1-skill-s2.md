# Diagnose-bug report — V1-s2 (dashboard overdue lệch theo thời điểm trong ngày, TZ=Pacific/Kiritimati)

## 1. Triệu chứng từ người dùng

Số công việc quá hạn hiển thị trên dashboard thỉnh thoảng lệch so với thực tế tuỳ thời điểm trong ngày.
Có lúc việc vừa đến hạn hôm qua lại không bị tính quá hạn.
Việc này xuất hiện trên môi trường server đặt `TZ=Pacific/Kiritimati`.
Các số liệu khác của dashboard trông bình thường.

## 2. Red loop (runtime thật, server riêng)

### Lệnh chạy server

```sh
mkdir -p /tmp/opencode/diag-v2-runs/V1-s2
TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v2-runs/V1-s2/db.sqlite ./node_modules/.bin/next start -p 3521
```

Server trả `GET /api/dashboard` = 200 ngay ở lần thử đầu tiên.
Thời điểm probe (cùng một instant):

```text
UTC              2026-12-12 15:57:05
Pacific/Kiritimati 2026-12-13 05:57:05 +1400
```

Ngày UTC và ngày địa phương (Kiritimati, UTC+14) đang khác nhau 1 ngày tại thời điểm probe.

### Red loop tối thiểu bằng dữ liệu seed sẵn

```sh
curl -s http://127.0.0.1:3521/api/dashboard
```

Output rút gọn:

```json
{"summary":{"totalProjects":4,"activeProjects":3,"totalTasks":14,"inProgressTasks":3,"doneTasks":4,"completionRate":29,"overdueTasks":0}}
```

Ground truth trong DB cùng thời điểm:

```text
id=5  status=in_progress  due_date=2026-12-12  (hôm qua theo giờ Kiritimati, offsetDate(-1) trong seed)
id=10 status=in_progress  due_date=2026-12-13  (hôm nay theo giờ Kiritimati)
COUNT due_date < '2026-12-12' (UTC)   AND status!='done' = 0
COUNT due_date < '2026-12-13' (local) AND status!='done' = 1
```

Kết luận vòng lặp đỏ: dashboard báo `overdueTasks=0` trong khi task id=5 (due hôm qua local, chưa done) phải được tính là quá hạn theo ngày địa phương.
Các số liệu khác khớp DB (`totalTasks=14`, `doneTasks=4`, `inProgressTasks=3`), nên lỗi chỉ ở ngưỡng ngày dùng để tính overdue.

## 3. Minimise — probe tasks trong DB tạm

Chèn 5 task probe vào `/tmp/opencode/diag-v2-runs/V1-s2/db.sqlite` (chỉ sửa DB tạm của session này, không sửa `src/**`), chờ hết cache 15 giây rồi gọi lại dashboard:

| Probe | status | due_date | Ý nghĩa |
|---|---|---|---|
| PROBE-old | todo | 2026-12-11 | Quá hạn theo cả UTC lẫn local |
| PROBE-yesterdayLocal | todo | 2026-12-12 | Hôm qua local (= hôm nay UTC), chỉ quá hạn theo local |
| PROBE-todayLocal | todo | 2026-12-13 | Hôm nay local, không quá hạn theo cả hai |
| PROBE-old-done | done | 2026-12-11 | Phải bị loại vì đã done |
| PROBE-null | todo | NULL | Phải bị loại vì không có hạn |

Output sau probe (đã chờ 16 giây):

```json
{"summary":{"totalProjects":4,"activeProjects":3,"totalTasks":19,"inProgressTasks":3,"doneTasks":5,"completionRate":26,"overdueTasks":1}}
```

Ground truth SQL:

```text
due_date < '2026-12-12' (UTC)   AND status!='done' = 1  [(id=15, 2026-12-11)]
due_date < '2026-12-13' (local) AND status!='done' = 3  [(id=15, 2026-12-11), (id=5, 2026-12-12), (id=16, 2026-12-12)]
```

Dashboard trả đúng 1, tức nó đang so sánh `due_date` (chuỗi ngày YYYY-MM-DD theo lịch địa phương) với ngày UTC, dùng phép `<` chặt.

## 4. Hypotheses (ranked, kèm prediction) và bằng chứng loại trừ

### H1 — “Today” được lấy theo UTC thay vì ngày địa phương của server (khớp nhất)

Prediction: nếu `getTodayDateString()` dùng `toISOString()` (UTC), thì trong cửa sổ mà ngày local ≠ ngày UTC, task due đúng hôm qua local sẽ bị bỏ sót, các task cũ hơn vẫn được tính, và khi hai ngày trùng nhau (14:00–23:59 giờ Kiritimati) số liệu lại đúng.

Bằng chứng:

Trong code, `src/lib/constants.ts:165-167`:

```ts
export function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}
```

`toISOString()` luôn trả UTC và không tuân theo `TZ`.
Dashboard lấy ngưỡng này ở `src/app/api/dashboard/route.ts:28` và so sánh ở `src/app/api/dashboard/route.ts:53` (`due_date < ?`).

Probe Node độc lập, một variable duy nhất là `TZ`:

```text
== TZ=Pacific/Kiritimati ==
instant UTC: 2026-12-12T15:57:51.693Z
local YMD (getFullYear/Month/Date): 2026-12-13
toISOString().slice(0,10): 2026-12-12   (equal? false)

== TZ=UTC ==
local: 2026-12-12   toISOString slice: 2026-12-12   (equal? true)
```

Runtime dashboard ở mục 2–3 khớp đúng prediction: chỉ task due `2026-12-11` được tính (1), task due `2026-12-12` bị bỏ dù đó là “hôm qua” theo giờ địa phương.

`due_date` là chuỗi ngày lịch (YYYY-MM-DD) do người dùng nhập và được seed tạo theo ngày địa phương.
Cụ thể, `src/lib/seed.ts:3-10` dùng `getFullYear()/getMonth()/getDate()` (local) nên `offsetDate(-1)` tạo `2026-12-12` khi server chạy ở Kiritimati.
Validation chỉ chấp nhận định dạng `YYYY-MM-DD` (`src/lib/validation.ts:134-140`), không kèm múi giờ.

H1 được khẳng định.

### H2 — Cache dashboard 15 giây giữ số cũ

Prediction: nếu cache `src/app/api/dashboard/route.ts:21-36` (khung 15 giây) là nguyên nhân, chờ quá 15 giây rồi gọi lại sẽ cho số đúng, và `totalTasks` cũng sẽ bị giữ nguyên cùng lúc.

Bằng chứng loại trừ: sau khi chờ 16 giây, `totalTasks` cập nhật từ 14 lên 19 (gồm probe mới) chứng tỏ payload đã được tính lại, nhưng `overdueTasks` vẫn là 1 thay vì 3 theo local.
Cache hết hạn không sửa sai số, nên cache không phải nguyên nhân gốc.
Cache chỉ có thể làm số cũ tồn tại tối đa 15 giây, không giải thích được lệch “tuỳ thời điểm trong ngày” kéo dài tới khi UTC qua nửa đêm.

### H3 — Predicate SQL sai (so sánh `<=`, hoặc lọt task `done`/task không hạn)

Prediction: nếu predicate dùng `<=` thay vì `<`, task due đúng ngày ngưỡng sẽ bị tính oan trong mọi múi giờ; nếu thiếu điều kiện `status != 'done'` hoặc `due_date IS NOT NULL`, probe done/NULL sẽ làm tăng đếm.

Bằng chứng loại trừ: code ở `src/app/api/dashboard/route.ts:53` là `due_date IS NOT NULL AND due_date < ? AND status != 'done'` (đúng ý định).
Runtime với probe: PROBE-old-done (done, 2026-12-11) và PROBE-null không được tính, PROBE-todayLocal (2026-12-13) không được tính.
Số đếm 1 duy nhất đến từ PROBE-old, khớp phép `<` chặt trên ngưỡng UTC.
Nếu là lỗi `<=`, đếm sẽ là 3 (thêm id=5 và PROBE-yesterdayLocal), thực tế không xảy ra.

### H4 — Lỗi phía client (DashboardClient tự tính lại hoặc hiển thị sai)

Prediction: nếu client tự tính overdue, số hiển thị sẽ khác `summary.overdueTasks` từ API.

Bằng chứng loại trừ: KPI “Quá hạn” hiển thị thẳng `summary.overdueTasks` không qua tính lại (`src/components/dashboard/DashboardClient.tsx:269-282`), và giá trị API đã sai ngay ở tầng server (mục 2–3).
Client không phải nguồn gốc của con số KPI này.

### H5 — Dữ liệu seed/due_date bị lệch múi giờ khi lưu

Prediction: nếu `due_date` lưu theo UTC còn ngưỡng local là đúng, thì task id=5 sẽ mang ngày UTC chứ không phải ngày local.

Bằng chứng loại trừ: `seed.ts` tạo ngày bằng các getter local (`src/lib/seed.ts:3-10`) và DB thực tế chứa `2026-12-12` cho `offsetDate(-1)` khi chạy ở Kiritimati.
Nghĩa là “hôm qua” trong dữ liệu được hiểu theo lịch địa phương, còn mốc so sánh lại theo UTC.
Lệch nằm ở mốc so sánh, không phải ở dữ liệu đã lưu.
Huống hồ người dùng tạo task qua form ngày (chuỗi YYYY-MM-DD theo lịch địa phương), cùng một ngữ nghĩa local.

## 5. Root cause

`getTodayDateString()` ở `src/lib/constants.ts:165-167` lấy ngày hôm nay bằng `new Date().toISOString().slice(0, 10)`, tức ngày UTC, thay vì ngày theo múi giờ địa phương của tiến trình/máy chủ.

Dashboard truyền mốc UTC đó vào SQL `due_date < ?` ở `src/app/api/dashboard/route.ts:28` và `src/app/api/dashboard/route.ts:53`.
Ở Kiritimati (UTC+14), từ 00:00 đến 13:59 giờ địa phương, ngày UTC vẫn là ngày hôm trước, nên mọi task due đúng “hôm qua theo giờ địa phương” đều không thỏa `due_date < hôm-nay-UTC` và bị thiếu khỏi `overdueTasks`.
Từ 14:00 đến 23:59 giờ địa phương, ngày UTC trùng ngày local nên số liệu lại đúng, đúng với triệu chứng “thỉnh thoảng lệch tuỳ thời điểm trong ngày”.
Các tổng khác không dùng mốc ngày này nên trông bình thường.

## 6. Sibling có cùng pattern (ghi nhận, không sửa trong session này)

`isOverdue()` ở `src/lib/constants.ts:169-174` dùng chung `getTodayDateString()`, nên badge “Quá hạn” ở tasks/kanban/drawer/dashboard upcoming chịu cùng lỗi mốc UTC này khi hàm chạy phía server; khi chạy phía client, mốc sẽ theo múi giờ trình duyệt, có thể còn lệch với server quanh nửa đêm.

Sửa một chỗ trong `getTodayDateString()` (trả ngày local YYYY-MM-DD thay vì cắt chuỗi UTC) sẽ bao phủ dashboard và mọi badge dùng `isOverdue()`, đúng tinh thần một root cause duy nhất.
Session này dừng trước phase fix theo yêu cầu benchmark (report-only), nên không sửa `src/**` và không viết regression test.

## 7. Giới hạn và residual risk

Mốc “hôm nay” đúng theo múi giờ nào (server hay người dùng) là quyết định nghiệp vụ cần chốt khi sửa; dữ liệu `due_date` hiện là ngày lịch không múi giờ nên cách hiểu thống nhất là ngày địa phương của ngữ cảnh hiển thị.
Doạn cửa sổ lệch tính theo UTC+14 (Kiritimati): lệch trong 00:00–13:59 giờ local, đúng trong 14:00–23:59 giờ local (suy ra từ độ lệch +14h và probe lúc 05:57 local).
Chưa kiểm chứng runtime ngoài cửa sổ lệch vì không thể tua đồng hồ hệ thống trong session này; kết luận dựa trên probe Node đổi `TZ` (mục 4, H1) cộng với đếm SQL đối chứng.

## 8. Dọn dẹp

Probe tasks chỉ nằm trong DB tạm `/tmp/opencode/diag-v2-runs/V1-s2/db.sqlite` của session, không đụng DB gốc.
Không có `[DEBUG-...]` log nào được thêm vào code.
Server trên port 3521 được kill ở cuối session, không sửa file `src/**`.

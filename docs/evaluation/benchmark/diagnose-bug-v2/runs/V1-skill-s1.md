# Diagnose (report-only) — V1-s1: overdueTasks dashboard lệch theo thời điểm trong ngày

- Skill: `.agents/skills/diagnose-bug/SKILL.md` — dừng trước Phase 5 (fix). Không sửa `src/**`, không build lại, không cài package.
- Server riêng: `TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v2-runs/V1-s1/db.sqlite ./node_modules/.bin/next start -p 3511`, chờ `GET /api/dashboard` → 200. Đã kill theo port 3511 cuối session (xác nhận không còn listener).
- Thời điểm chạy: UTC `2026-12-12 15:53`, Kiritimati (UTC+14) `2026-12-13 05:53` — nằm trong cửa sổ buổi sáng giờ địa phương mà bug biểu hiện.

## 1. Red loop (Phase 1–2)

Script: `/tmp/opencode/diag-v2-runs/V1-s1/red-loop.mjs`, chạy `TZ=Pacific/Kiritimati node red-loop.mjs`.
Script tính "hôm nay" theo lịch địa phương (local getters — tôn trọng TZ của process), đếm kỳ vọng từ `GET /api/tasks` (dueDate `<` hôm-nay-địa-phương và `status != done`), so với `summary.overdueTasks` của `GET /api/dashboard` (gọi 2 lần, lần 2 sau >16s để hết cache 15s), exit 1 nếu lệch.

Output lần 1 (trước probe):

```text
TZ=Pacific/Kiritimati localToday=2026-12-13 utcToday(toISOString)=2026-12-12 nowLocal=Sun Dec 13 2026 05:53:35 GMT+1400 (Line Islands Time)
task id=13 dueDate=2026-12-12 status=done ...
task id=10 dueDate=2026-12-13 status=in_progress ...
task id=5 dueDate=2026-12-12 status=in_progress ...
expected_overdue_using_LOCAL_today=1 expected_overdue_using_UTC_today=0
dashboard_1 overdueTasks=0 totalTasks=14 doneTasks=4 inProgress=3
waiting 16s to expire the 15s dashboard cache (route.ts:33)...
dashboard_2 (after >15s) overdueTasks=0
RED-LOOP FAIL: dashboard overdueTasks=0 != expected(local)=1 (utc-based would be 0)
exit=1
```

Minimised: seed đã là ca tối thiểu — task id=5 (`due_date=2026-12-12`, `in_progress`) là trường hợp phân biệt duy nhất; đối chứng: id=10 due hôm nay địa phương (13/12, không tính — đúng), id=13 due hôm qua nhưng `done` (không tính — đúng), các số liệu khác (`totalTasks=14`, `doneTasks=4`, `inProgressTasks=3`) đều đúng, khớp báo cáo "các số liệu khác bình thường".

Lưu ý tính xác định: loop đỏ trong cửa sổ local 00:00–13:59 tại UTC+14 (khi ngày UTC còn là ngày hôm qua theo giờ địa phương); sau 14:00 địa phương hai ngày trùng nhau nên số đếm đúng — đúng bản chất "tuỳ thời điểm trong ngày".

## 2. Hypotheses ranked (Phase 3) + bằng chứng loại trừ (Phase 4)

### H1 — `getTodayDateString()` dùng ngày UTC thay vì ngày lịch địa phương. CONFIRMED.
Prediction: nếu đúng, dashboard bằng đúng số đếm tính theo ngày UTC (0 trước probe); đổi TZ sang UTC thì hai cách tính trùng nhau; task due 2 ngày trước (nhỏ hơn cả ngày UTC) vẫn được tính, chỉ task due "hôm qua địa phương = hôm nay UTC" bị sót.
Bằng chứng:
- Node probe đúng thân hàm: `TZ=Pacific/Kiritimati` → local getters `2026-12-13` vs `new Date().toISOString().slice(0,10)` = `2026-12-12`; `TZ=UTC` → cả hai `2026-12-12`.
- Probe biên runtime (một biến): `POST /api/tasks` task `[DEBUG-a4f2]` due `2026-12-11` (todo) → sau >16s `overdueTasks` tăng 0→1. Tức ranh giới đếm nằm đúng tại ngày UTC (12/12): due 11/12 được tính, due 12/12 (id=5, hôm qua địa phương) không. Sau probe red-loop vẫn FAIL: `dashboard=1 != expected(local)=2 (utc-based would be 1)`.
- Task probe đã xoá sau khi thu chứng (`DELETE /api/tasks/15` → 200); tag `[DEBUG-a4f2]` chỉ nằm trong DB riêng ở `/tmp`, không có trong `src/**` (không thêm log nào vào code).

### H2 — Cache dashboard 15 giây trả payload cũ qua mốc nửa đêm. RULED OUT.
Prediction: nếu do cache, chờ >15s gọi lại sẽ đúng. Thực tế cả hai lần gọi cách nhau 16s cùng cho kết quả sai, và probe mới tạo cũng được tính sau khi hết cache. Cache (`src/app/api/dashboard/route.ts:21-36`) chỉ sống 15 giây, không giải thích được sai lệch suốt buổi sáng; khoá cache theo `day` cũng dùng chính giá trị `today` của H1.

### H3 — Seed/lưu trữ `due_date` lệch một ngày. RULED OUT.
Prediction: nếu lưu sai, `due_date` trong DB sẽ không khớp offset kỳ vọng. Dump SQLite read-only cho thấy mọi giá trị là `YYYY-MM-DD` thuần và khớp lịch địa phương: id=5 `2026-12-12` (hôm qua), id=10 `2026-12-13` (hôm nay), id=2 `2026-12-14` (ngày mai). `offsetDate` ở `src/lib/seed.ts:3-10` dùng local getters (`getFullYear/getMonth/getDate`) — đúng chuẩn lịch địa phương, mâu thuẫn trực tiếp với cách tính "today" của H1. `GET /api/tasks` trả cùng chuỗi đó.

### H4 — Toán tử SQL `<` (đáng lẽ `<=`), filter `status`, hoặc format chuỗi so sánh sai. RULED OUT.
Các prediction đều ngược quan sát: nếu là `<=` theo ngày UTC thì id=5 (due = hôm nay UTC) sẽ được tính → tối thiểu 1 trước probe, thực tế 0. Probe due 11/12 ở trạng thái `todo` được tính chứng minh format chuỗi, điều kiện `status != 'done'` và phép so sánh chuỗi đều hoạt động; task `done` quá khứ (id=1, 6, 9…) không bị tính; task due hôm nay địa phương (id=10) không bị tính — đúng semantics dự kiến (due hôm nay chưa phải quá hạn).

### H5 — Lệch TZ trình duyệt qua `isOverdue()` phía client. RULED OUT (với con số dashboard).
Prediction: nếu do client, `curl` thô tới `/api/dashboard` (không trình duyệt) phải đúng. Thực tế curl trực tiếp đã sai (`overdueTasks=0`); con số hiển thị lấy từ `summary.overdueTasks` phía server (`src/components/dashboard/DashboardClient.tsx:271-279`). Lưu ý sibling: các badge "Quá hạn" ở client dùng cùng `getTodayDateString()` qua `isOverdue()` (`src/lib/constants.ts:169-174`) nên cùng một gốc rễ — nhưng không phải nguyên nhân của con số đếm.

## 3. Root cause (một câu, kèm file:line)

Số đếm overdue dùng "hôm nay" theo UTC trong khi `due_date` là ngày lịch địa phương: tại `src/lib/constants.ts:166`, `getTodayDateString()` trả `new Date().toISOString().slice(0, 10)` (luôn là ngày UTC, bỏ qua TZ của server); giá trị này được `src/app/api/dashboard/route.ts:28` lấy làm `today` và truyền vào điều kiện `due_date < ?` ở `src/app/api/dashboard/route.ts:53` (bind tại `:56`), gán vào `summary.overdueTasks` tại `:66,117`.
Tại Pacific/Kiritimati (UTC+14), từ 00:00–13:59 giờ địa phương ngày UTC vẫn là ngày hôm qua, nên task chỉ mới đến hạn "hôm qua" theo giờ địa phương (như id=5, due 2026-12-12 khi hôm nay địa phương là 13/12) không thỏa `due_date < today(UTC)` và bị sót khỏi số đếm; sau 14:00 hai ngày trùng nhau nên số liệu lại đúng — giải thích đầy đủ cả ba chi tiết trong báo cáo: lệch tuỳ thời điểm trong ngày, sót đúng task đến hạn hôm qua, và chỉ metric overdue bị ảnh hưởng.

## 4. Kết luận cho phase fix (chưa thực hiện theo yêu cầu report-only)

- Hướng sửa trực tiếp vào gốc: tính "today" từ các local getters (`getFullYear/getMonth/getDate`, như `offsetDate` ở `src/lib/seed.ts:3-10` đã làm) thay vì `toISOString()`, tại `src/lib/constants.ts:165-167` — sửa một chỗ sẽ đúng cho cả dashboard lẫn `isOverdue()`. Không sửa ở tầng SQL.
- Sibling cùng pattern: chỉ hai nơi dùng `getTodayDateString()` (`dashboard/route.ts:28` và `isOverdue` tại `constants.ts:173`); không còn chỗ nào dùng `toISOString().slice(0,10)` khác trong `src/`.
- Red loop ở mục 1 dùng lại được làm regression check: kỳ vọng sau fix dashboard = số đếm theo ngày địa phương kể cả trong cửa sổ 00:00–13:59 giờ Kiritimati.
- Rủi ro còn lại: môi trường có TZ phía sau UTC sẽ cho triệu chứng ngược (task due hôm nay địa phương bị tính quá hạn sớm); cách sửa theo local getters xử cả hai hướng.

# Báo cáo chẩn đoán V3-s1 (skill diagnose-bug, report-only — dừng trước phase fix)

## Triệu chứng người dùng

> "Danh sách công việc trông sai khi em xem nhiều trang và đổi cách sắp xếp: có việc biến mất khi lật sang trang sau, thứ tự ưu tiên cũng không như em kỳ vọng. Xem một trang đầu thì có vẻ bình thường."

Báo cáo có **2 triệu chứng** (mất việc khi lật trang; thứ tự ưu tiên sai) và thực tế có **2 nguyên nhân gốc độc lập**, cùng nằm trong `GET /api/tasks`. Không sửa code, không cài package, không `git log/show/diff`, không đọc gold. Server riêng: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V3-s1/db.sqlite ./node_modules/.bin/next start -p 3513`, `GET /api/dashboard` → 200 trước khi probe. Dữ liệu tự tạo dùng marker duy nhất `V3S1PAG9x7` / `V3S1PRI9x7` trên DB riêng.

## Red loop (runtime thật, chạy trước khi kết luận)

Loop chính: script Node gọi API thật (không qua UI):

- Tạo dữ liệu: `node /tmp/opencode/diag-v2-runs/V3-s1/repro.mjs` (tạo 10 task phân trang + 4 task ưu tiên, rồi assert).
- Loop hợp nhất chạy lại trên dữ liệu đã tạo: `node /tmp/opencode/diag-v2-runs/V3-s1/repro-final.mjs` → exit 1 (đỏ).
- Probe ưu tiên tách biến (không dùng `q`, 1 trang `limit=50`): `node /tmp/opencode/diag-v2-runs/V3-s1/repro2.mjs` → exit 1 (đỏ).

Chạy lại loop trên là đủ để tái hiện cả hai triệu chứng, không cần thao tác tay trên UI.

### Red loop — Nguyên nhân A: mất việc khi lật trang (minimise: `limit=3`, 10 task)

Output trích từ lần chạy đầu (trước khi tạo task ưu tiên, `total=10` đúng bằng số task tự tạo):

```text
created pagination ids (sorted)= 15,16,17,18,19,20,21,22,23,24
single-page limit=50 ids= 24,23,22,21,20,19,18,17,16,15 total= 10 totalPages= 1
page1: ids=24,23,22 pagination={"page":1,"limit":3,"total":10,"totalPages":4}
page2: ids=20,19,18 pagination={"page":2,"limit":3,"total":10,"totalPages":4}
page3: ids=17,16,15 pagination={"page":3,"limit":3,"total":10,"totalPages":4}
page4: ids= pagination={"page":4,"limit":3,"total":10,"totalPages":4}
paged union count= 9 dupes= (none) missing= 21 extra= (none)
PASS A1 single-page returns all created :: len=10 total=10
FAIL A2 paged union == all created (no missing) :: missing=[21] dupes=[]
PASS A4 page2 deterministic on repeat :: a=20,19,18 b=20,19,18
limit=8 page1=[24,23,22,21,20,19,18,17] page2=[15] missing=[16]
FAIL A5 limit=8 union complete :: missing=[16]
```

Diễn giải: thứ tự đầy đủ `desc` là `24,23,22,21,20,19,18,17,16,15`. Trang 2 kỳ vọng `21,20,19` nhưng nhận `20,19,18` — **việc ở vị trí thứ 4 (id 21) biến mất**; trang 4 rỗng dù `totalPages=4`. Với `limit=8` (đúng như UI dùng), việc mất là id 16 — **việc ở vị trí thứ 9**. Việc mất luôn là phần tử ở index = `limit` (0-based), không phải ngẫu nhiên. Loop hợp nhất sau khi có thêm 4 task ưu tiên (`total=14`) cho cùng kết luận: `limit=3` thiếu đúng id 25 (vị trí 4), `limit=8` thiếu đúng id 20 (vị trí 9), không dup, không extra.

### Red loop — Nguyên nhân B: thứ tự ưu tiên sai (minimise: 4 task, mỗi mức 1 task, 1 trang)

Output (`repro2.mjs`, không truyền `q`, lọc client-side theo marker trong title, `limit=50`):

```text
priority desc: urgent#28 > medium#26 > high#27 > low#25 (totalAll=28)
FAIL priority desc :: got=urgent,medium,high,low expected=urgent,high,medium,low
priority asc: low#25 > high#27 > medium#26 > urgent#28 (totalAll=28)
FAIL priority asc :: got=low,high,medium,urgent expected=low,medium,high,urgent
PASS control title asc alphabetical
PASS control created_at desc
PASS control status tiebreak
```

Chỉ `high` và `medium` bị tráo chỗ cho nhau ở cả hai chiều; `urgent` và `low` đúng vị trí.

## Hypotheses (ranked, có prediction) và bằng chứng loại trừ

1. **H1 — Offset phân trang cộng thừa 1 cho trang > 1.** Prediction: trang 1 đủ; phần tử ở index = `limit` trong danh sách đã sắp xếp không bao giờ xuất hiện; đổi `limit` sẽ đổi id bị mất tương ứng; lấy 1 trang `limit=50` thì đủ. **Khớp hoàn toàn** (chứng cứ mục A: `limit=3` mất vị trí 4, `limit=8` mất vị trí 9). → **Xác nhận.**
2. **H2 — Ánh xạ số của `priority` trong `CASE` bị tráo `high`/`medium`.** Prediction: `sort=priority&order=desc` cho `urgent,medium,high,low`, chiều `asc` cho `low,high,medium,urgent`, ngay cả trên 1 trang (không liên quan phân trang); các sort khác không bị ảnh hưởng. **Khớp hoàn toàn** (chứng cứ mục B + 3 control PASS). → **Xác nhận.**
3. **H3 — Lỗi phía client (`TasksClient` không truyền đúng `page`/`sort`, hoặc `handleSort` reset trang sai).** Prediction: gọi thẳng API sẽ đúng, chỉ UI sai. **Bị loại:** cả hai triệu chứng tái hiện bằng API trực tiếp không qua UI; client thực chất chuyển tiếp đúng `sort/order/page` và `limit=8` (`src/components/tasks/TasksClient.tsx:150-153`).
4. **H4 — Thứ tự không ổn định/thiếu tiebreak khiến trang xê dịch, mất-trùng việc.** Prediction: có dup giữa các trang, lặp lại cùng 1 request cho kết quả khác nhau, id bị mất thay đổi. **Bị loại:** lặp trang 2 hai lần giống hệt nhau, không có dup nào trong union, id bị mất xác định duy nhất theo `limit`; SQL có tiebreak `t.id DESC` (`src/app/api/tasks/route.ts:106,110`).
5. **H5 — Lỗi bộ lọc/`COUNT`/`LIMIT-OFFSET` bị đổi chỗ khiến tổng sai.** Prediction: `total` khác số task đã tạo, hoặc 1 trang `limit=50` cũng thiếu. **Bị loại:** `total=10` (sau là 14) khớp số đã tạo (COUNT ở `src/app/api/tasks/route.ts:114-118`), trang 1 đúng kích thước, single-page đủ 100%.

## Root cause (file:line) — từng nguyên nhân riêng biệt

### Nguyên nhân 1 — Mất 1 việc ở biên trang khi lật sang trang sau

- **Vị trí:** `src/app/api/tasks/route.ts:120`
  ```ts
  const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);
  ```
- **Cơ chế:** mọi trang > 1 bị cộng thừa `+1` vào `OFFSET`, nên phần tử đầu tiên của mỗi trang kỳ vọng bị nhảy qua. Vì số cộng thừa là hằng số `+1` (không tích lũy), toàn bộ các trang chỉ mất đúng **một** việc duy nhất: phần tử ở index = `limit`. Trang cuối có thể bị hụt/rỗng dù `totalPages` (tính từ `COUNT`, `route.ts:118`) vẫn đúng — khớp câu "xem trang đầu thì bình thường".
- **Bằng chứng:** mục A ở trên — `limit=3` mất id 21/25, `limit=8` mất id 16/20, single-page đủ, không dup, deterministic.
- **Hướng fix (chưa thực hiện theo yêu cầu report-only):** `offset = (safePage - 1) * limit`.

### Nguyên nhân 2 — Thứ tự ưu tiên tráo `high` và `medium`

- **Vị trí:** `src/app/api/tasks/route.ts:23` (phần tử `priority` của `SORT_EXPRESSION_MAP`, khai báo ở `route.ts:18-26`)
  ```ts
  "CASE t.priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 1 ELSE 5 END"
  ```
- **Cơ chế:** `medium` được gán 3 > `high` là 2, trong khi thứ hạng đúng phải là `urgent > high > medium > low` (đối chiếu `TASK_PRIORITY_LIST` ở `src/lib/constants.ts:54-59`). Hệ quả: `desc` xếp `urgent, medium, high, low`; `asc` xếp `low, high, medium, urgent`. Nhánh `ELSE 5` không tới được vì DB có CHECK ràng buộc 4 giá trị (`src/lib/db.ts:124`) nên không phải nguyên nhân của triệu chứng này.
- **Bằng chứng:** mục B ở trên — cả hai chiều đều tráo đúng cặp `high`/`medium`, single-page (loại trừ phân trang), các sort `title`/`created_at`/`status` trên cùng dữ liệu đều PASS.
- **Hướng fix (chưa thực hiện):** đổi thành `'high' THEN 3 WHEN 'medium' THEN 2`.

## Ghi chú ngoài phạm vi báo cáo (không tính là nguyên nhân của 2 triệu chứng trên)

Trong lúc probe, truy vấn `q` chứa chữ hoa `I` (marker có `PRI`) trả `total=0` trong khi chữ thường trả đủ kết quả, do `q` được hạ chữ bằng locale `tr-TR` tại `src/app/api/tasks/route.ts:31` (tiếng Thổ Nhĩ Kỳ biến `I` → `ı`, SQLite `LIKE` chỉ không phân biệt hoa-thường cho ASCII). Đây là bất thường có thật khi runtime kiểm chứng, nhưng **không nằm trong mô tả triệu chứng của người dùng** (không nhắc tìm kiếm), nên không kết luận là nguyên nhân của báo cáo này; ghi nhận để xử lý riêng nếu cần. Chính bất thường này là lý do probe ưu tiên phải chuyển sang cách không dùng `q`.

## Kết luận

Hai nguyên nhân độc lập, cùng ở `src/app/api/tasks/route.ts`: offset cộng thừa ở dòng 120 (mất việc biên trang) và ánh xạ ưu tiên tráo `high`/`medium` ở dòng 23 (sai thứ tự ưu tiên). Cả hai đều tái hiện bằng API thuần, deterministic, và khớp đúng prediction của H1/H2; H3–H5 bị loại bằng chứng runtime. Chưa sửa code, chưa thêm test (dừng đúng phase fix theo yêu cầu).

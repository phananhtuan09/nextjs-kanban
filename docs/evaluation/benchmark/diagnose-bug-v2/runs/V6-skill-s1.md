# V6-s1 — Chẩn đoán (report-only): Mục "Sắp đến hạn" thiếu việc sắp tới hạn nhất

## Triệu chứng người dùng

Mục "sắp đến hạn" trên dashboard thiếu những việc sắp tới hạn nhất khi có nhiều công việc chưa hoàn thành có hạn chót.
Toàn thấy các việc còn xa hạn hiện lên trước, còn việc sắp đến hạn thật thì không thấy trong danh sách đó.

## Phương pháp

Đã tuân thủ `.agents/skills/diagnose-bug/SKILL.md` đến hết phase Instrument (phase 4), dừng trước phase Fix (phase 5) theo chỉ thị case.
Không sửa `src/**`, không cài package, không chạy build.
Server riêng: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V6-s1/db.sqlite ./node_modules/.bin/next start -p 3516` (build `.next` sẵn có), chờ `GET /api/dashboard` trả 200.
Server đã bị kill theo port 3516 ở cuối session (`fuser -k 3516/tcp`, curl sau đó không kết nối được).
Ngày chạy là 2026-12-12 (UTC), DB seed mới tạo riêng cho case này.

## 1. Red feedback loop (runtime thật)

Loop là script `/tmp/opencode/diag-v2-runs/V6-s1/repro.py`, chạy không giám sát.
Script gọi `GET /api/dashboard`, lấy `upcomingTasks` theo đúng thứ tự API trả.
Script tính kỳ vọng độc lập từ DB: 6 task chưa `done` có `due_date` sớm nhất theo `ORDER BY due_date ASC, id ASC LIMIT 6`.
Script exit 1 (RED) khi API không khớp kỳ vọng đó, exit 0 (PASS) khi khớp.

Lệnh chạy: `python3 /tmp/opencode/diag-v2-runs/V6-s1/repro.py`

Output RED trên dữ liệu seed (10 task chưa xong có hạn chót, chạy lặp lại sau mỗi lần chờ 16 giây cho hết cache 15 giây, kết quả giống hệt nhau cả hai lần):

```text
today(UTC server) summary.overdueTasks=1
API upcomingTasks (id,dueDate) in order:
   (8, '2026-12-21')
   (4, '2026-12-19')
   (12, '2026-12-18')
   (14, '2026-12-17')
   (11, '2026-12-16')
   (3, '2026-12-15')
Expected earliest-6 ASC (id,dueDate) from DB:
   (5, '2026-12-11')
   (10, '2026-12-12')
   (2, '2026-12-13')
   (7, '2026-12-14')
   (3, '2026-12-15')
   (11, '2026-12-16')
missing_earliest=[(5, '2026-12-11'), (10, '2026-12-12'), (2, '2026-12-13'), (7, '2026-12-14')]
extra_farthest=[(8, '2026-12-21'), (4, '2026-12-19'), (12, '2026-12-18'), (14, '2026-12-17')]
api_order_is_DESC=True
RESULT: RED - upcomingTasks is NOT the 6 earliest due tasks
exit=1
```

Loop đỏ đúng triệu chứng người dùng mô tả, không phải lỗi phụ.
Bốn việc sớm nhất đều vắng mặt khỏi danh sách: việc quá hạn id 5 (2026-12-11), việc đến hạn hôm nay id 10 (2026-12-12), việc ngày mai id 2 (2026-12-13), và id 7 (2026-12-14).
Số đếm `overdueTasks=1` trong summary vẫn đúng, nên lỗi chỉ nằm ở danh sách `upcomingTasks`.

## 2. Minimise

Đã thu nhỏ bằng cách tạm đánh dấu `done` các task xa hạn nhất trong DB riêng của case (không đụng dữ liệu gốc của repo), chờ 16 giây để cache 15 giây ở `src/app/api/dashboard/route.ts:33` hết hạn rồi mới đo lại.
Sau khi cắt, khôi phục nguyên trạng thái gốc của mọi task và chạy lại red loop, kết quả quay về RED y hệt như trên.

Mốc thu nhỏ thứ nhất, còn đúng 6 task chưa xong có hạn (ids 5, 10, 2, 7, 3, 11), output sau 16 giây:

```text
[after-16s] 2026-12-12T22:54:17.820721 upcoming=[(11, '2026-12-16'), (3, '2026-12-15'), (7, '2026-12-14'), (2, '2026-12-13'), (10, '2026-12-12'), (5, '2026-12-11')]
```

Mốc thu nhỏ thứ hai, còn đúng 3 task (id 5 quá hạn 2026-12-11, id 10 hôm nay 2026-12-12, id 2 ngày mai 2026-12-13), output sau 16 giây:

```text
[after-16s, 3 tasks] 2026-12-12T22:55:16.472894 upcoming=[(2, '2026-12-13'), (10, '2026-12-12'), (5, '2026-12-11')]
got DESC? True
```

Với 3 task thì `LIMIT 6` không cắt mất task nào nữa, nhưng thứ tự vẫn ngược hoàn toàn, việc quá hạn đứng cuối danh sách.
Vậy phần tử tối thiểu cần thiết cho lỗi thứ tự là một tập nhiều hơn một task có hạn khác nhau, và phần tử cần thiết cho triệu chứng "mất việc sắp hạn" là tập lớn hơn 6 task.

## 3. Hypotheses (xếp hạng, kèm prediction trước khi đo)

### H1 — Thứ tự truy vấn ngược chiều (khả năng cao nhất)

Nếu câu truy vấn lấy `upcomingTasks` sắp xếp giảm dần theo hạn chót rồi mới giới hạn 6 dòng, thì tập đông việc sẽ trả 6 việc xa hạn nhất theo thứ tự giảm dần, và việc sắp hạn nhất bị cắt khỏi danh sách.
Prediction: API trả đúng 6 `due_date` lớn nhất theo chiều giảm dần khi có hơn 6 task, và vẫn trả thứ tự giảm dần khi thu nhỏ xuống 3 task.

### H2 — Bộ lọc loại nhầm việc quá hạn/sắp hạn

Nếu điều kiện lọc loại bỏ việc quá hạn (hoặc việc đến hạn hôm nay), thì các việc đó vắng mặt kể cả khi tổng số task còn lại không vượt quá 6.
Prediction: sau khi thu nhỏ còn 6 task gồm cả việc quá hạn, việc quá hạn vẫn không xuất hiện nếu H2 đúng.

### H3 — Client tự sắp xếp lại hoặc cắt danh sách

Nếu `DashboardClient` sắp xếp lại, đảo ngược, hay cắt `upcomingTasks` trước khi hiển thị, thì thứ tự trên UI khác thứ tự API gốc.
Prediction: API gốc đúng chiều tăng dần nhưng UI hiển thị ngược, hoặc mã client chứa một thao tác sort/reverse/slice lên `upcomingTasks`.

### H4 — Cache 15 giây trả payload cũ

Nếu cache dashboard giữ payload cũ, thì ngay sau khi thay đổi dữ liệu, API còn trả danh sách cũ trong tối đa 15 giây.
Prediction: fetch ngay sau khi sửa DB cho kết quả cũ, fetch lại sau hơn 15 giây cho kết quả mới, và cache không giải thích được thứ tự xa-hạn-trước kéo dài vô hạn.

### H5 — Hydration làm xáo trộn thứ tự hoặc sai `dueDate`

Nếu `hydrateTasks` đổi thứ tự hàng hoặc ánh xạ sai cột ngày, thì `dueDate` trong API sẽ lệch với `due_date` trong DB hoặc thứ tự bị xáo ngẫu nhiên.
Prediction: (id, dueDate) ở API không khớp DB theo từng id, hoặc thứ tự API không đơn điệu theo ngày.

## 4. Bằng chứng theo từng probe

### H1 được xác nhận

Payload API trên seed khớp chính xác từng dòng của chiều giảm dần, kể cả thứ tự phụ `id ASC`.
Chạy cùng câu truy vấn giảm dần có sẵn trong DB cho đúng 6 dòng API đã trả về, theo đúng thứ tự.
Probe thu nhỏ 3 task vẫn cho thứ tự giảm dần đầy đủ, nên hướng sắp xếp độc lập tồn tại với `LIMIT`.
Mã nguồn tại `src/app/api/dashboard/route.ts:95-102` là:

```sql
SELECT * FROM tasks
WHERE status != 'done' AND due_date IS NOT NULL
ORDER BY due_date DESC, id ASC
LIMIT 6
```

Chiều giảm dần ở dòng 99 cộng với `LIMIT 6` ở dòng 100 chính là cơ chế cắt mất các việc sắp hạn nhất.

### H2 bị loại trừ

Ở mốc thu nhỏ còn 6 task, việc quá hạn id 5 (2026-12-11) và việc hôm nay id 10 (2026-12-12) đều xuất hiện trong API.
Bộ lọc `status != 'done' AND due_date IS NOT NULL` ở `src/app/api/dashboard/route.ts:98` vì vậy không loại nhầm việc quá hạn hay việc sắp hạn.
Việc vắng mặt ở tập đông là do bị cắt bởi giới hạn 6 sau khi sắp giảm dần, chứ không phải do bộ lọc.

### H3 bị loại trừ

API thô đã sai thứ tự trước khi tới client, nên client không phải nguyên nhân gốc.
Trong `src/components/dashboard/DashboardClient.tsx` không có thao tác sort, reverse hay slice nào tác động lên `upcomingTasks`, chỉ có vòng lặp hiển thị nguyên thứ tự tại dòng 517.
Tiêu đề mục hiển thị là "Sắp đến hạn & Quá hạn" tại `src/components/dashboard/DashboardClient.tsx:500`, và đường dẫn "Xem tất cả" trỏ tới `sort=due_date&order=asc` tại dòng 504, tức ý định thiết kế là tăng dần chứ không phải giảm dần.
Đường dẫn tương tự ở danh sách task (`src/app/api/tasks/route.ts:104`) tôn trọng tham số `asc` thành `ASC`, cho thấy dashboard là nơi lệch khỏi mẫu chung.

### H4 có thật nhưng bị loại trừ là nguyên nhân gốc

Probe cache cho thấy ngay sau khi sửa DB, fetch lập tức vẫn trả payload cũ, còn fetch sau 16 giây trả payload mới:

```text
[immediate-after-mutation] 2026-12-12T22:54:01.800590 upcoming=[(8, '2026-12-21'), (4, '2026-12-19'), (12, '2026-12-18'), (14, '2026-12-17'), (11, '2026-12-16'), (3, '2026-12-15')]
immediate == baseline (stale cache)? True
[after-16s] 2026-12-12T22:54:17.820721 upcoming=[(11, '2026-12-16'), (3, '2026-12-15'), (7, '2026-12-14'), (2, '2026-12-13'), (10, '2026-12-12'), (5, '2026-12-11')]
fresh == immediate? False
```

Cache 15 giây tại `src/app/api/dashboard/route.ts:30-36` chỉ giải thích độ trễ tối đa 15 giây sau khi sửa dữ liệu.
Red loop chạy lặp lại cách quãng 16 giây hai lần vẫn cho cùng một kết quả RED, nên triệu chứng kéo dài không thể do cache.

### H5 bị loại trừ

Mọi cặp (id, dueDate) trong API khớp chính xác `due_date` trong DB theo từng id.
Thứ tự API đơn điệu giảm dần hoàn toàn, không có xáo trộn ngẫu nhiên.
`hydrateTasks` giữ nguyên thứ tự mảng đầu vào qua `rawTasks.map(...)` tại `src/lib/db.ts:392` và ánh xạ `dueDate: task.due_date` tại `src/lib/db.ts:410`.

## 5. Root cause

Truy vấn lấy danh sách sắp đến hạn sắp xếp theo hạn chót giảm dần (`ORDER BY due_date DESC`) trước khi giới hạn 6 dòng, nên với hơn 6 công việc chưa xong có hạn chót, hệ thống trả 6 việc xa hạn nhất và cắt mất toàn bộ việc quá hạn, việc hôm nay và các việc sắp tới hạn nhất tại `src/app/api/dashboard/route.ts:99`.

## 6. Trạng thái xử lý

Chưa sửa mã nguồn, đúng phạm vi chẩn đoán report-only của case này.
Không có log `[DEBUG-...]` nào được chèn vào mã nguồn, và dữ liệu DB riêng của case đã được khôi phục nguyên trạng sau các probe thu nhỏ.
Artifact bằng chứng nằm tại `/tmp/opencode/diag-v2-runs/V6-s1/` gồm `repro.py`, `probe-minimise-cache.txt`, `probe-minimal3.txt` và `dash-seed.json`.

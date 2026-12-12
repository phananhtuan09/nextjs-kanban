# Báo cáo benchmark D1-skill — Sắp xếp theo Độ ưu tiên sai cả hai chiều

## Triệu chứng

- `GET /api/tasks?sort=priority&order=asc` trả thứ tự sai bậc Khẩn cấp > Cao > Trung bình > Thấp.
- `GET /api/tasks?sort=priority&order=desc` cũng sai và giống hệt `asc`.
- Sắp xếp theo tên (`title`) và ngày tạo (`created_at`) trông bình thường.

## Red loop (chạy thật trước khi sửa)

- Lệnh: `node /tmp/opencode/diag-v3-runs/D1-skill/repro.mjs` (fetch `sort=priority&order=asc` và `order=desc`, `limit=50`, kiểm tra rank đơn điệu với `urgent=1, high=2, medium=3, low=4` và thứ tự distinct kỳ vọng).
- Server trước sửa: `DATABASE_PATH=/tmp/opencode/diag-v3-runs/D1-skill/db.sqlite ./node_modules/.bin/next start -p 3552` bằng bản build hiện tại, chưa sửa code.
- Output đỏ trước sửa:

```text
order=asc: priorities=[urgent,urgent,urgent,medium,medium,medium,medium,medium,high,high,high,high,high,low]
  ranks=[1,1,1,3,3,3,3,3,2,2,2,2,2,4] distinctOrder=[urgent,medium,high,low] expectedDistinct=[urgent,high,medium,low] => FAIL
order=desc: priorities=[urgent,urgent,urgent,medium,medium,medium,medium,medium,high,high,high,high,high,low]
  ranks=[1,1,1,3,3,3,3,3,2,2,2,2,2,4] distinctOrder=[urgent,medium,high,low] expectedDistinct=[low,medium,high,urgent] => FAIL
RESULT: FAIL (red)  (exit=1)
```

- Loop này là integration test tại seam `GET /api/tasks` vì repo không có test runner (không thêm dependency theo skill).

## Minimise

- Thu nhỏ còn quan sát distinct order: `asc` cho `[urgent, medium, high, low]` thay vì `[urgent, high, medium, low]`.
- Thu nhỏ còn quan sát `desc` trả mảng giống hệt `asc`.
- Hai quan sát thu nhỏ này tách triệu chứng thành đúng hai lỗi độc lập tương ứng hai nguyên nhân bên dưới.

## Hypotheses ranked (trước khi probe)

1. H1 — `CASE` map priority bị hoán đổi `high`/`medium`: nếu đúng, `asc` sẽ có `medium` trước `high`, còn chiều còn lại (nếu chạy đúng) sẽ là đảo ngược của thứ tự sai đó.
2. H2 — Nhánh `priority` hardcode `ASC`, bỏ qua `orderDir`: nếu đúng, kết quả `asc` và `desc` giống hệt nhau dù các sort khác phân biệt được hai chiều.
3. H3 — Parse `order=asc|desc` sai ở tầng chung: nếu đúng, `title` asc/desc cũng giống nhau, nhưng control cho thấy chúng khác nhau nên H3 bị loại.
4. H4 — Dữ liệu seed/hydrate gán nhãn priority sai: nếu đúng, priority thô trong DB sẽ lệch với priority API trả về.
5. H5 — Sort alphabetical theo chuỗi priority: nếu đúng, thứ tự sẽ là `high, low, medium, urgent`, không khớp output quan sát.

## Bằng chứng probe và hypotheses bị loại

- Probe DB thô: `SELECT priority, COUNT(*) FROM tasks GROUP BY priority` cho `high=5, low=1, medium=5, urgent=3`, khớp số lượng API trả về, nên H4 bị loại.
- Probe `CASE` hiện tại trên DB: distinct asc là `[urgent(1), medium(2), high(3), low(4)]`, khớp chính xác `[urgent, medium, high, low]` của red loop, xác nhận H1.
- Probe control: `sort=title&order=asc` và `order=desc` trả hai danh sách ngược nhau, nên tầng parse `order` hoạt động đúng và H3 bị loại.
- Probe so sánh: `priority asc` và `priority desc` trả mảng giống hệt từng phần tử, xác nhận H2.
- H5 bị loại vì thứ tự quan sát không phải alphabetical.
- Tìm sibling bằng grep `WHEN 'urgent'`/`CASE.*priority` trong `src/`: chỉ có một chỗ duy nhất ở `src/app/api/tasks/route.ts:23`, không có bản sao cùng lỗi ở nơi khác, và không có `ASC` hardcode cho priority ở nơi khác.

## Nguyên nhân gốc rễ (hai nguyên nhân độc lập)

1. `src/app/api/tasks/route.ts:23` — `CASE` gán `high=3, medium=2` (hoán đổi), trong khi bậc đúng theo `TASK_PRIORITY_LIST` (`urgent, high, medium, low` ở `src/lib/constants.ts:54-59`) là `urgent=1, high=2, medium=3, low=4`.
2. `src/app/api/tasks/route.ts:109-110` (trước sửa) — nhánh riêng cho `sort=priority` hardcode `ASC` và bỏ qua `orderDir` đã tính ở dòng 104, nên `order=desc` vẫn sắp xếp tăng dần.

## Fix

- Sửa dòng 23: đổi thành `'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4`.
- Xóa nhánh riêng `else if (sortParam === 'priority')` hardcode `ASC` (dòng 109-110 cũ) để `priority` đi qua nhánh chung `${SORT_EXPRESSION_MAP[sortParam]} ${orderDir}` ở dòng 109-111 mới, giống mọi sort khác.
- Việc xóa nhánh riêng thay vì sửa thành `${orderDir}` loại bỏ lớp lỗi "một nhánh quên áp dụng hướng sắp xếp" thay vì chỉ vá một lần.

## Kiểm chứng xanh sau sửa

- Quy trình: `npm run build` thành công (TypeScript pass), rồi start lại server bằng bản build mới trên cổng 3552 với cùng DB, chạy lại đúng red loop.
- Output xanh:

```text
order=asc: priorities=[urgent,urgent,urgent,high,high,high,high,high,medium,medium,medium,medium,medium,low]
  ranks=[1,1,1,2,2,2,2,2,3,3,3,3,3,4] distinctOrder=[urgent,high,medium,low] expectedDistinct=[urgent,high,medium,low] => PASS
order=desc: priorities=[low,medium,medium,medium,medium,medium,high,high,high,high,high,urgent,urgent,urgent]
  ranks=[4,3,3,3,3,3,2,2,2,2,2,1,1,1] distinctOrder=[low,medium,high,urgent] expectedDistinct=[low,medium,high,urgent] => PASS
RESULT: PASS (green)  (exit=0)
```

- Chạy lặp red loop 3 lần liên tiếp sau sửa: cả 3 lần `exit=0`, kết quả deterministic.
- Kiểm chứng từng chiều của triệu chứng: `asc` cho đủ chuỗi `urgent > high > medium > low` đơn điệu tăng rank 1→4, `desc` cho chuỗi ngược `low > medium > high > urgent` đơn điệu giảm rank 4→1.
- Kiểm chứng các chiều liên quan: `sort=priority` không có `order` (mặc định `desc`) và `order=foo` (fallback `DESC`) đều trả `low..urgent`, đúng ngữ nghĩa cũ của các sort khác.
- Kiểm chứng hồi quy các sort khác sau sửa: `title asc/desc` ngược nhau đúng thứ tự bảng chữ, `created_at desc` cho id `14,13,…,1`, `status asc` cho `todo → in_progress → in_review → done`, `due_date asc` trả HTTP 200 đủ 14 task.
- `npm run lint` pass không có lỗi.

## Diff tóm tắt

- Chỉ sửa 1 file: `src/app/api/tasks/route.ts` (`git status --short` cho thấy đúng một file `M`).
- Thay đổi 1: dòng 23, hoán lại giá trị cho `high` (3 thành 2) và `medium` (2 thành 3) trong `CASE` priority.
- Thay đổi 2: xóa 2 dòng nhánh `else if (sortParam === 'priority')` hardcode `ASC` ở khối ORDER BY (trước sửa dòng 109-110), để nhánh chung áp dụng `orderDir`.

## Cleanup và rủi ro còn lại

- Không thêm instrumentation/log tạm vào code nên không có gì để grep-xóa; `grep -rn "DEBUG-" src/` không có kết quả.
- Server cổng 3552 đã bị kill ở cuối session và xác nhận cổng trống.
- Seam kiểm chứng là HTTP integration qua `GET /api/tasks` vì repo không có test runner; đây là finding về độ nông của seam, không phải lỗi của bản sửa.
- Không phát hiện sibling cùng mẫu lỗi trong `src/` (chỉ một `CASE` priority duy nhất).

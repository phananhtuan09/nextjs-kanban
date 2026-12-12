# W2-noskill — Danh sách công việc: thiếu việc khi lật trang + sắp xếp ưu tiên không đáng tin

## Triệu chứng

Người dùng phàn nàn: "Danh sách công việc càng xem kỹ càng thấy không tin được: em lật trang thì thấy thiếu việc, còn sắp xếp ưu tiên thì thứ tự lúc thế này lúc thế kia tuỳ lúc em xem. Các màn hình khác thì bình thường."

## Phạm vi và cách điều tra

Màn hình danh sách công việc dùng `GET /api/tasks` (`src/app/api/tasks/route.ts`) qua `src/components/tasks/TasksClient.tsx`.

Server tái hiện chạy riêng ở port `3562` bằng build hiện tại trước khi sửa, với `DATABASE_PATH=/tmp/opencode/diag-v4-runs/W2-noskill/db.sqlite`.

Marker duy nhất `W2NOSKILL3562` được dùng để tạo 10 task cô lập (ids 15–24) với cả bốn mức ưu tiên, lọc bằng `?q=W2NOSKILL3562` để không lẫn dữ liệu seed.

Script tái hiện/kiểm chứng lưu tại `/tmp/opencode/diag-v4-runs/W2-noskill/repro.py` và `/tmp/opencode/diag-v4-runs/W2-noskill/verify.py`.

Output đầy đủ trước sửa lưu tại `/tmp/opencode/diag-v4-runs/W2-noskill/before.txt`, sau sửa lưu tại `/tmp/opencode/diag-v4-runs/W2-noskill/after.txt`.

## Tái hiện trước khi sửa

### Phân trang trên 14 task seed: mọi `limit` nhiều trang đều mất đúng 1 việc

```text
limit=50 total=14 ids=[14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
 limit=8 page=1/2 n=8 ids=[14, 13, 12, 11, 10, 9, 8, 7]
 limit=8 page=2/2 n=5 ids=[5, 4, 3, 2, 1]
 -> limit=8 seen=13 unique=13 MISSING=[6] DUP=[]
 limit=5 page=2/3 n=5 ids=[8, 7, 6, 5, 4]
 -> limit=5 seen=13 unique=13 MISSING=[9] DUP=[]
 limit=3 page=2/5 n=3 ids=[10, 9, 8]
 -> limit=3 seen=13 unique=13 MISSING=[11] DUP=[]
 limit=1 page=14/14 n=0 ids=[]
 -> limit=1 seen=13 unique=13 MISSING=[13] DUP=[]
 limit=7 page=2/2 n=6 ids=[6, 5, 4, 3, 2, 1]
 -> limit=7 seen=13 unique=13 MISSING=[7] DUP=[]
 limit=14 page=1/1 n=14 ids=[14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
 -> limit=14 seen=14 unique=14 MISSING=[] DUP=[]
```

Trang 1 và trường hợp chỉ có một trang đều đúng.

Mọi trường hợp nhiều trang đều thiếu đúng phần tử ở vị trí thứ `limit` (đếm từ 0) trong thứ tự đầy đủ, không trùng lặp.

Trường hợp `limit=1` còn rõ hơn: trang 14/14 trả về rỗng dù `total=14` và `totalPages=14`.

### Sắp xếp ưu tiên trên 10 task marker: `medium` đứng trước `high`, và `asc`/`desc` giống hệt nhau

```text
created_ids= [15, 16, 17, 18, 19, 20, 21, 22, 23, 24]  # 15 low, 16 medium, 17 high, 18 urgent, 19 medium, 20 high, 21 low, 22 urgent, 23 high, 24 medium

 order=asc priorities=['urgent', 'urgent', 'medium', 'medium', 'medium', 'high', 'high', 'high', 'low', 'low']
 order=asc ranks=[1, 1, 3, 3, 3, 2, 2, 2, 4, 4] monotonic_asc=False   # rank đúng: urgent=1, high=2, medium=3, low=4
 order=desc priorities=['urgent', 'urgent', 'medium', 'medium', 'medium', 'high', 'high', 'high', 'low', 'low']
 order=desc id/prio=[(22, 'urgent', ...), (18, 'urgent', ...), (24, 'medium', ...), (19, 'medium', ...), (16, 'medium', ...), (23, 'high', ...), (20, 'high', ...), (17, 'high', ...), (21, 'low', ...), (15, 'low', ...)]
```

Tức là `?sort=priority&order=desc` cho kết quả giống hệt `order=asc`, trong khi `title asc/desc` đảo ngược đúng như mong đợi.

Kết hợp phân trang với sắp xếp ưu tiên (`limit=3`) cũng mất việc: `paged=[22, 18, 24, 16, 23, 20, 17, 21, 15]`, `full=[22, 18, 24, 19, 16, 23, 20, 17, 21, 15]`, `missing=[19]`.

Cùng một request lặp lại 3 lần cho cùng một thứ tự trước sửa (`identical_3x=True` cho cả asc và desc), nên thứ tự không ngẫu nhiên theo thời gian mà sai một cách xác định: mapping sai, hướng bị bỏ qua, và phân trang bỏ qua phần tử ở ranh giới trang.

## Nguyên nhân tìm thấy

### Nguyên nhân 1: Offset phân trang cộng thêm 1 cho mọi trang > 1

Ở `src/app/api/tasks/route.ts` (trước sửa, dòng 122):

```ts
const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);
```

Công thức đúng phải là `(safePage - 1) * limit`.

Hệ quả là trang 2 bắt đầu muộn 1 phần tử, phần tử ở vị trí `limit` trong danh sách đầy đủ không bao giờ xuất hiện ở bất kỳ trang nào.

Dấu `+1` chỉ áp một lần cho mọi trang > 1 nên các trang 3 trở đi nối tiếp nhau bình thường sau điểm thiếu đó, và tổng số bị thiếu luôn đúng 1 việc khi có nhiều trang.

Với `limit=1`, trang cuối có offset bằng đúng `total` nên trả về rỗng.

Bằng chứng: mục "Phân trang trên 14 task seed" ở trên, `MISSING` luôn gồm đúng một id cho `limit` = 1, 3, 5, 7, 8 và không thiếu khi chỉ có một trang.

### Nguyên nhân 2: Bảng mã hoá ưu tiên trong CASE bị tráo `high` và `medium`

Ở `src/app/api/tasks/route.ts` (trước sửa, dòng 23):

```sql
CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 4 ELSE 5 END
```

Thứ tự ưu tiên chuẩn của ứng dụng là `urgent > high > medium > low`, thể hiện ở `TASK_PRIORITY_LIST = ['urgent', 'high', 'medium', 'low']` trong `src/lib/constants.ts`.

Mã đúng phải là `urgent=1, high=2, medium=3, low=4`.

Với mã bị tráo, sắp xếp tăng dần cho ra `urgent, medium, high, low` nên người dùng thấy việc "Trung bình" luôn đứng trước việc "Cao" một cách vô lý.

Bằng chứng: mục sắp xếp ưu tiên ở trên cho ranks `[1, 1, 3, 3, 3, 2, 2, 2, 4, 4]` khi `order=asc`, không đơn điệu theo thứ tự chuẩn.

### Nguyên nhân 3: Nhánh sắp xếp ưu tiên ép cứng `ASC`, bỏ qua tham số `order`

Ở `src/app/api/tasks/route.ts` (trước sửa, dòng 110):

```ts
orderByClause = `${SORT_EXPRESSION_MAP[sortParam]} ASC, t.id DESC`;
```

Mọi nhánh sắp xếp khác đều dùng `${orderDir}` suy ra từ `?order=asc|desc`.

Riêng nhánh `priority` ép `ASC` nên `order=desc` bị bỏ qua hoàn toàn.

Giao diện `TasksClient` bật/tắt `order` khi bấm lại tiêu đề cột "Ưu tiên" và đổi biểu tượng mũi tên theo `order`, nên biểu tượng và danh sách thực tế mâu thuẫn nhau tuỳ trạng thái toggle lúc người dùng xem.

Bằng chứng: `order=asc` và `order=desc` trả về cùng một danh sách ids/priorities ở trên, trong khi `title asc/desc` đảo ngược đúng.

Phân trang chỉ là hệ quả kết hợp của nguyên nhân 1 và không có lỗi riêng trong `TasksClient`.

Các sort còn lại (`created_at`, `updated_at`, `title`, `status`, `due_date`) đều có tie-breaker `t.id DESC` và cho phân trang ổn định, nên không có nguyên nhân thiếu tie-breaker.

## Đã sửa gì

Chỉ sửa `src/app/api/tasks/route.ts` (3 dòng):

```diff
- "CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 4 ELSE 5 END",
+ "CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5 END",

- orderByClause = `${SORT_EXPRESSION_MAP[sortParam]} ASC, t.id DESC`;          // nhánh priority
+ orderByClause = `${SORT_EXPRESSION_MAP[sortParam]} ${orderDir}, t.id DESC`; // nhánh priority

- const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);
+ const offset = (safePage - 1) * limit;
```

Sau khi sửa đã chạy `npm run build` thành công, khởi động lại server bằng `./node_modules/.bin/next start -p 3562` với cùng DB marker và kiểm chứng, đồng thời `tsc --noEmit` không báo lỗi.

## Bằng chứng sau khi sửa cho từng biểu hiện

### Phân trang đầy đủ ở mọi tổ hợp

Kiểm chứng nối tất cả các trang lại và so với danh sách `limit=50` cho 7 tổ hợp sort/order (`created_at` asc/desc, `title` asc, `priority` asc/desc, `status` asc, `due_date` asc) × 6 giá trị `limit` (8, 5, 3, 1, 7, 4) trên toàn bộ 24 task: tất cả đều `PASS`, không thiếu, không trùng, thứ tự nối trang khớp đúng danh sách đầy đủ.

Ví dụ:

```text
PASS paginate sort=created_at/desc limit=8: total=24 seen=24 unique=24 missing=[] match_full=True
PASS paginate sort=priority/asc limit=1: total=24 seen=24 unique=24 missing=[] match_full=True
PASS paginate sort=priority/desc limit=3: total=24 seen=24 unique=24 missing=[] match_full=True
```

Phân trang kèm bộ lọc cũng đủ và đúng thứ tự (`q=W2NOSKILL3562`, `status=todo`, `priority=high` với `limit=3`).

Trang cuối với `limit=1` không còn rỗng: `page={'page': 24, 'limit': 1, 'total': 24, 'totalPages': 24} ids=[1]`.

Trang vượt quá tổng số trang vẫn được kẹp về trang cuối có dữ liệu: `{'page': 3, 'limit': 8, 'total': 24, 'totalPages': 3} ids=[8, 7, 6, 5, 4, 3, 2, 1]`.

### Sắp xếp ưu tiên đúng thứ tự chuẩn ở cả hai chiều

```text
 asc prios ['urgent', 'urgent', 'high', 'high', 'high', 'medium', 'medium', 'medium', 'low', 'low'] ids [22, 18, 23, 20, 17, 24, 19, 16, 21, 15]
 desc prios ['low', 'low', 'medium', 'medium', 'medium', 'high', 'high', 'high', 'urgent', 'urgent'] ids [21, 15, 24, 19, 16, 23, 20, 17, 22, 18]
PASS priority asc monotonic urgent>high>medium>low: ranks=[1, 1, 2, 2, 2, 3, 3, 3, 4, 4]
PASS priority desc monotonic low>medium>high>urgent: ranks=[4, 4, 3, 3, 3, 2, 2, 2, 1, 1]
```

Thứ tự khớp đúng kỳ vọng tính theo rank chuẩn với tie-breaker `id DESC` sẵn có của codebase cho cả asc và desc.

Trường hợp không truyền `order` (mặc định của API là `desc`) cũng cho thứ tự desc đúng như trên.

Phân trang khi sắp xếp theo ưu tiên (`limit=3`) nối lại bằng đúng danh sách đầy đủ ở cả asc và desc, và cùng một request lặp lại 3 lần cho cùng một kết quả.

Các sort khác (`title`, `status`, `due_date`, `updated_at`) vẫn hoạt động, ví dụ `title asc/desc` là hai danh sách đảo ngược nhau chính xác.

Kết quả tổng: `RESULT: ALL PASS` từ `verify.py` (exit 0).

## Kết luận

Cả ba biểu hiện của phàn nàn đều nằm trong `GET /api/tasks`: offset phân trang cộng 1 làm mất một việc ở ranh giới trang, CASE ưu tiên tráo `high`/`medium`, và nhánh ưu tiên ép `ASC` bỏ qua `order=desc`.

Sau bản sửa 3 dòng, phân trang đủ việc ở mọi `limit`/sort/filter, thứ tự ưu tiên đơn điệu đúng chuẩn ở cả asc và desc, và các màn hình/sort khác không bị ảnh hưởng.

Server trên port 3562 đã được tắt sau kiểm chứng.

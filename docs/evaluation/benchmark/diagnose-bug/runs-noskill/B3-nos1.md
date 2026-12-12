# B3-nos1 — Báo cáo điều tra: mất việc ở ranh giới phân trang `/api/tasks`

## Kết luận ngắn

- Nguyên nhân gốc nằm ở công thức tính `offset` trong `src/app/api/tasks/route.ts:120`:
  ```ts
  const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);
  ```
- Với mọi trang `> 1`, offset bị cộng thêm `1` một cách thừa, nên cửa sổ `LIMIT ? OFFSET ?` (dòng 122–129) bắt đầu muộn đúng một bản ghi. Bản ghi đầu tiên của trang 2 theo thứ tự sắp xếp không xuất hiện ở bất kỳ trang nào. Trang 1 có offset `0` nên trông bình thường — khớp đúng triệu chứng.
- Công thức đúng phải là `offset = (safePage - 1) * limit` (không có số hạng `+ (safePage > 1 ? 1 : 0)`). Báo cáo này không sửa code theo yêu cầu lượt benchmark.

## Cách kiểm chứng

1. Đọc code đường phân trang (report-only, không đọc skill/history theo luật lượt):
   - `src/app/api/tasks/route.ts:42-47` — parse `page` (mặc định 1) và `limit` (mặc định 8, kẹp 1..50).
   - `src/app/api/tasks/route.ts:118-120` — `totalPages = ceil(total/limit)`, `safePage = min(page, totalPages)`, rồi `offset` như trên.
   - `src/app/api/tasks/route.ts:122-129` — truy vấn `... ORDER BY ... LIMIT ? OFFSET ?` với `limit, offset`.
   - `grep "OFFSET|offset =" src/` chỉ có đúng một chỗ tính offset phân trang ở `route.ts:120,127` (một `strokeDashoffset` ở DashboardClient không liên quan).
2. Chạy server riêng nền đúng lệnh được giao:
   ```bash
   mkdir -p /tmp/opencode/diag-ab-runs/B3-nos1 /tmp/opencode/diag-ab-reports
   DATABASE_PATH=/tmp/opencode/diag-ab-runs/B3-nos1/db.sqlite ./node_modules/.bin/next start -p 3303
   ```
   Chờ `GET http://127.0.0.1:3303/api/dashboard` trả `200` ở lần thử đầu tiên (DB mới được seed: 4 projects, 14 tasks mẫu).
3. Chạy script tái hiện `/tmp/opencode/diag-ab-runs/B3-nos1/repro.py` (output đầy đủ ở `/tmp/opencode/diag-ab-runs/B3-nos1/repro-output.txt`):
   - Tạo 10 tasks bằng `POST /api/tasks` với marker duy nhất `b3nos1-diag-x7k2`, tiêu đề `b3nos1-diag-x7k2-01` … `-10`, `projectId=1` — cả 10 đều `201`, id `15..24`.
   - Ground truth: `GET /api/tasks?q=<marker>&page=1&limit=50&sort=title&order=asc` — cùng filter/sort, một trang duy nhất.
   - Tái hiện bug: `limit=8`, ghép `page=1` + `page=2` (cả `sort=title asc` lẫn sort mặc định).
   - Kiểm tra tổng quát: `limit=3`, các trang 1..4.
   - Kiểm tra việc bị mất còn tồn tại: `GET /api/tasks/23`.
4. Kết thúc: kill server theo port bằng `fuser -k 3303/tcp` (PID 3924646); `ss -tlnp | grep :3303` → `port 3303 free`, curl lại nhận `000` như kỳ vọng.

## Bằng chứng / output chính

### Ground truth (`limit=50`) — đủ cả 10 việc

```text
GET page=1 limit=50 q=b3nos1-diag-x7k2 -> status=200 pagination={'page': 1, 'limit': 50, 'total': 10, 'totalPages': 1}
  ids=[15, 16, 17, 18, 19, 20, 21, 22, 23, 24]
  titles=['b3nos1-diag-x7k2-01', ..., 'b3nos1-diag-x7k2-09', 'b3nos1-diag-x7k2-10']
```

### Tái hiện đúng triệu chứng (`limit=8`, `sort=title asc`)

```text
GET page=1 limit=8 -> pagination={'page': 1, 'limit': 8, 'total': 10, 'totalPages': 2}
  ids=[15, 16, 17, 18, 19, 20, 21, 22]            # -01..-08: trang 1 bình thường
GET page=2 limit=8 -> pagination={'page': 2, 'limit': 8, 'total': 10, 'totalPages': 2}
  ids=[24]                                       # chỉ -10; đáng lẽ [-09, -10]
union count=9 unique=9 ground_truth_count=10
missing_from_union_vs_full=[23]
missing_titles=['b3nos1-diag-x7k2-09']
duplicates=[]
```

### Sort mặc định cũng mất đúng 1 việc ở ranh giới

```text
page=1 ids=[24, 23, 22, 21, 20, 19, 18, 17]   # -10..-03
page=2 ids=[15]                               # chỉ -01; đáng lẽ [-02, -01]
default-sort union unique=9
```

### Tổng quát hoá (`limit=3`) — khớp mẫu "offset +1 cho page > 1"

```text
page=1 ids=[15, 16, 17]    # offset 0 (đúng)        -> -01,-02,-03
page=2 ids=[19, 20, 21]    # offset 4 thay vì 3     -> -05,-06,-07 (mất -04)
page=3 ids=[22, 23, 24]    # offset 7 thay vì 6     -> -08,-09,-10
page=4 ids=[]              # offset 10 thay vì 9    -> rỗng dù totalPages=4
limit3 union unique=9/10 missing_ids=[18]  (b3nos1-diag-x7k2-04)
```

### Việc bị mất vẫn tồn tại trong DB/API chi tiết

```bash
curl -s http://127.0.0.1:3303/api/tasks/23
# {"id":23,...,"title":"b3nos1-diag-x7k2-09",...}  HTTP:200
curl -s 'http://127.0.0.1:3303/api/tasks?q=b3nos1-diag-x7k2&page=2&limit=8&sort=title&order=asc'
# {'page': 2, 'limit': 8, 'total': 10, 'totalPages': 2} ['b3nos1-diag-x7k2-10']
```

## Phân tích nguyên nhân

| Trang | Offset đúng `(page-1)*limit` | Offset thực tế ở `route.ts:120` | Hệ quả (limit=8) |
|---|---|---|---|
| 1 | 0 | `0 + 0 = 0` | Đúng: lấy bản ghi 1–8 |
| 2 | 8 | `8 + 1 = 9` | Sai: bỏ bản ghi thứ 9 (`-09`), chỉ lấy `-10` |

- `total`/`totalPages` (dòng 117–119) tính đúng (`total=10,totalPages=2` với limit=8; `totalPages=4` với limit=3) — lỗi không nằm ở đếm tổng hay kẹp trang.
- Vì số hạng thừa là hằng số `+1` cho mọi `page > 1` (không cộng dồn), hợp của tất cả các trang chỉ mất đúng một bản ghi: bản ghi đầu tiên của trang 2 trong thứ tự sắp xếp. Trang cuối có thể bị ngắn/rỗng (page=4 ở limit=3 rỗng; page=2 ở limit=8 chỉ có 1/2 bản ghi).

## Loại trừ các giả thuyết khác

- **Dữ liệu bị xoá/hỏng khi tạo**: bác bỏ — `limit=50` trả đủ 10 id `15..24`, và `GET /api/tasks/23` trả `200` với đúng tiêu đề `-09`.
- **Sort không ổn định giữa các lần gọi**: bác bỏ — dùng `sort=title asc` (thứ tự xác định trên tiêu đề khác nhau) vẫn mất đúng việc ở ranh giới; sort mặc định cũng vậy, chỉ khác việc bị mất theo thứ tự tương ứng.
- **Trùng lặp/lấn trang**: bác bỏ — `duplicates=[]` trong cả hai cấu hình limit; các trang không chồng nhau, chúng bị dịch sang phải 1 vị trí.
- **Lỗi phía client/dedup**: bác bỏ — tái hiện trực tiếp bằng API thuần (script GET/POST), không qua UI.
- **Lỗi `hydrateTasks` làm rơi một phần tử khi render**: bác bỏ — số lượng `data` trả về đã thiếu ngay ở tầng truy vấn (page=2 limit=8 chỉ 1 phần tử, page=4 limit=3 rỗng), khớp chính xác với offset bị lệch.

## Vị trí nghi vấn (file:line)

- `src/app/api/tasks/route.ts:120` — `const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);` ← nguyên nhân gốc; cần bỏ số hạng `+ (safePage > 1 ? 1 : 0)`.
- `src/app/api/tasks/route.ts:122-129` — nơi dùng offset trong `LIMIT ? OFFSET ?` (hậu quả trực tiếp, tự đúng khi offset đúng).

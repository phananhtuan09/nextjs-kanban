# B3-nos2 — Bug phân trang mất việc ở ranh giới trang

## Kết luận

Offset của trang 2+ bị cộng thừa `+1` trong `GET /api/tasks`, khiến bản ghi đầu tiên lẽ ra mở đầu trang đó bị bỏ qua. Trang 1 không bị ảnh hưởng vì offset của nó là 0.

Vị trí nghi là nguyên nhân: `src/app/api/tasks/route.ts:120`

```ts
const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);
```

Offset đúng phải là `(safePage - 1) * limit` (không cộng thêm 1).

## Môi trường kiểm chứng

- Server riêng: `DATABASE_PATH=/tmp/opencode/diag-ab-runs/B3-nos2/db.sqlite ./node_modules/.bin/next start -p 3343` (đã `mkdir -p` thư mục cha, xoá DB cũ để dùng DB sạch; DB tự seed 4 project / 14 task).
- Chờ `GET http://127.0.0.1:3343/api/dashboard` trả HTTP 200 (đạt ngay ở lần thử 1).
- Marker duy nhất: `B3NOS2-7f3aMARK`. Tạo 10 task bằng `POST /api/tasks` (`projectId=1`), tiêu đề `B3NOS2-7f3aMARK-01` … `-10`, nhận id 15–24, tất cả HTTP 201.
- Script tái hiện: `/tmp/opencode/diag-ab-runs/B3-nos2/repro.py`, output lưu tại `/tmp/opencode/diag-ab-runs/B3-nos2/repro.out`.
- Không sửa bất kỳ file nào trong `src/**` (chỉ report).

## Bằng chứng

Thứ tự mặc định là `created_at DESC, id DESC` (`src/app/api/tasks/route.ts:106`), nên `limit=50&page=1` trả đủ 10 task theo thứ tự:

```
ids    = [24, 23, 22, 21, 20, 19, 18, 17, 16, 15]
titles = [B3NOS2-7f3aMARK-10, ..., B3NOS2-7f3aMARK-02, B3NOS2-7f3aMARK-01]
pagination = {page:1, limit:50, total:10, totalPages:1}
```

`limit=8&page=1` (8 bản ghi đầu — trông bình thường):

```
pagination = {page:1, limit:8, total:10, totalPages:2}
ids = [24, 23, 22, 21, 20, 19, 18, 17]   // 8 bản ghi đầu của limit=50
```

`limit=8&page=2` (chỉ 1 bản ghi, thiếu mất bản ghi thứ 9):

```
pagination = {page:2, limit:8, total:10, totalPages:2}
ids = [15]                                // B3NOS2-7f3aMARK-01
```

Grep nối trang 1 + trang 2:

```
page1 ids=[24, 23, 22, 21, 20, 19, 18, 17]
page2 ids=[15]
union count=9 unique=9 overlap=[]
limit50 ids=[24, 23, 22, 21, 20, 19, 18, 17, 16, 15]
missing_from_pages=[16]
missing_titles=['B3NOS2-7f3aMARK-02']
```

Kiểm chứng chéo trực tiếp bằng curl:

```
$ curl -s "http://127.0.0.1:3343/api/tasks?q=B3NOS2-7f3aMARK&limit=8&page=2"
{'page': 2, 'limit': 8, 'total': 10, 'totalPages': 2}
[(15, 'B3NOS2-7f3aMARK-01')]
```

(Trang 3 bị clamp về `page=2` theo `totalPages`, trả cùng kết quả [15].)

## Phân tích nguyên nhân

Với `limit=8`:

| Trang | Offset đúng `(page-1)*limit` | Offset thực tế ở `route.ts:120` | Hệ quả |
|---|---|---|---|
| 1 | 0 | 0 + 0 = 0 | Đúng — trang 1 trông bình thường |
| 2 | 8 | 8 + 1 = 9 | Bỏ qua phần tử ở index 8 (bản ghi thứ 9 theo thứ tự DESC, id 16) |

Phần tử bị bỏ qua ở trang 2 là chính xác phần tử đầu tiên lẽ ra thuộc trang 2 (id 16, `B3NOS2-7f3aMARK-02`), khớp 1-1 với `missing_from_pages=[16]` quan sát được. Tổng số `total`/`totalPages` vẫn đúng (10 / 2) vì được tính từ `COUNT(*)` ở `route.ts:114-118`, không phụ thuộc offset — nên giao diện hiển thị tổng đúng nhưng thiếu 1 việc khi nối các trang.

Loại trừ các giả thuyết khác:

- Không phải lỗi sắp xếp không ổn định: `limit=50`, trang 1 và tiêu đề/id đều nhất quán theo `created_at DESC, id DESC` (`route.ts:106`); trang 1 khớp đúng 8 phần tử đầu của `limit=50`.
- Không phải lỗi frontend cắt mảng: tái hiện trực tiếp bằng API/curl, không qua UI.
- Đây là site SQL `OFFSET` duy nhất trong `src/` (đã grep `OFFSET|offset`): `src/app/api/tasks/route.ts:120` (tính offset) và `:127-129` (`LIMIT ? OFFSET ?`).

Với tập dữ liệu lớn hơn, công thức trên cộng +1 cố định cho mọi trang > 1, nên mỗi ranh giới trang sau trang 1 đều mất đúng 1 bản ghi đầu trang.

## Đề xuất sửa (chưa áp dụng — lượt này chỉ report)

```ts
const offset = (safePage - 1) * limit;
```

## Dọn dẹp

Server trên port 3343 đã bị kill theo port (`fuser -k 3343/tcp`, PID 3940501); `curl` sau đó nhận `connection refused`, xác nhận server đã dừng.

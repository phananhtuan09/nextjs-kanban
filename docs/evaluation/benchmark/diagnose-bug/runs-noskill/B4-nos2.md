# B4-nos2 — Báo cáo điều tra (report-only, không sửa code)

## Kết luận

Nguyên nhân gốc là chuyển đổi query sang chữ thường bằng locale Thổ Nhĩ Kỳ tại
`src/app/api/tasks/route.ts:31`:

```ts
const q = (searchParams.get('q') ?? '').trim().toLocaleLowerCase('tr-TR');
```

Trong locale `tr-TR`, chữ `I` hoa (ASCII U+0049) hạ xuống thành `ı`
(U+0131, dotless i) chứ không phải `i`. Query đã đổi bị dùng làm pattern
SQLite `LIKE` ở `src/app/api/tasks/route.ts:52-55`:

```ts
const like = `%${q}%`;
conditions.push('(t.title LIKE ? OR t.description LIKE ?)');
```

SQLite `LIKE` chỉ phân biệt hoa/thường với ASCII A–Z; pattern chứa ký tự
non-ASCII `ı` không khớp với `I`/`i` ASCII trong title đã lưu. Do đó bất kỳ
query nào có `I` hoa đều không bao giờ khớp, kể cả chỉ một chữ cái đầu hoa
(`Important`, `IMP`).

Các trường hợp còn lại hoạt động đúng vì:

- `important` (đã thường): `i` hạ xuống vẫn là `i` trong locale Thổ.
- `UPDATE`: không chứa `I`, hạ xuống thành `update` ASCII bình thường và
  `LIKE` không phân biệt hoa/thường ASCII nên khớp `UPDATE`.

## Bằng chứng 1 — hành vi locale (`node`)

Lệnh:

```bash
node -e "for(const s of ['IMPORTANT','important','LOGIN','FIX','I','İ']){const tr=s.toLocaleLowerCase('tr-TR');const en=s.toLocaleLowerCase();console.log(JSON.stringify(s),'tr-TR=',JSON.stringify(tr),[...tr].map(c=>c.codePointAt(0).toString(16)).join(' '),'|default=',JSON.stringify(en))}"
```

Output chính:

```text
"IMPORTANT" tr-TR= "ımportant" 131 6d 70 6f 72 74 61 6e 74 |default= "important"
"important" tr-TR= "important" 69 6d 70 6f 72 74 61 6e 74 |default= "important"
"LOGIN"     tr-TR= "logın"     6c 6f 67 131 6e          |default= "login"
"FIX"       tr-TR= "fıx"       66 131 78                |default= "fix"
"I"         tr-TR= "ı"         131                      |default= "i"
```

`grep -rn "toLocaleLowerCase|tr-TR" src` chỉ có đúng một kết quả:
`src/app/api/tasks/route.ts:31`. Các chỗ hạ chữ thường khác dùng
`toLowerCase()` mặc định (`route.ts:40`, `KanbanBoardClient.tsx:152`).

## Bằng chứng 2 — tái hiện trên server thật (port 3344)

Server:

```bash
mkdir -p /tmp/opencode/diag-ab-runs/B4-nos2
DATABASE_PATH=/tmp/opencode/diag-ab-runs/B4-nos2/db.sqlite \
  ./node_modules/.bin/next start -p 3344
```

`GET /api/dashboard` trả `200` ngay lần thử đầu (seed 4 projects, 14 tasks).

Tạo task kiểm chứng:

```bash
curl -X POST http://127.0.0.1:3344/api/tasks \
  -H 'Content-Type: application/json' \
  -d '{"projectId":1,"title":"IMPORTANT fix login","description":"control B4","status":"todo","priority":"high","tagIds":[]}'
# -> HTTP 201, id=15, title="IMPORTANT fix login"

curl -X POST http://127.0.0.1:3344/api/tasks \
  -H 'Content-Type: application/json' \
  -d '{"projectId":1,"title":"UPDATE setup guide","description":"control no-I uppercase","status":"todo","priority":"medium","tagIds":[]}'
# -> HTTP 201, id=16, title="UPDATE setup guide"
```

Kết quả `GET /api/tasks?q=...` (script urllib):

| q | pagination.total | Kết quả |
|---|---|---|
| `IMPORTANT` | 0 | không ra task 15 |
| `important` | 1 | `IMPORTANT fix login` |
| `Important` | 0 | không ra |
| `IMP` | 0 | không ra |
| `imp` | 1 | `IMPORTANT fix login` |
| `I` | 0 | không ra |
| `i` | 16 | có cả task 15 và 16 |
| `LOGIN` | 0 | không ra |
| `login` | 1 | `IMPORTANT fix login` |
| `UPDATE` | 1 | `UPDATE setup guide` (đối chứng không chứa I) |
| `update` | 1 | `UPDATE setup guide` |
| `SETUP` | 1 | `UPDATE setup guide` |

Đúng triệu chứng: hoa có `I` → 0 kết quả; thường → tìm thấy; hoa không có
`I` → tìm thấy.

## Bằng chứng 3 — đối chứng endpoint khác và SQLite `LIKE`

`GET /api/search?q=IMPORTANT` trả task 15 bình thường. Route này
(`src/app/api/search/route.ts:16`) chỉ `trim()`, không `toLocaleLowerCase`,
rồi dùng pattern nguyên vẹn với `LIKE` (`route.ts:33,46`) — khẳng định lỗi
nằm ở bước hạ chữ thường của `/api/tasks`, không nằm ở dữ liệu hay SQLite.

Kiểm tra độc lập bằng sqlite3 (cùng ngữ nghĩa `LIKE` của SQLite):

```python
import sqlite3
c = sqlite3.connect(":memory:")
tests = [
    ("IMPORTANT fix login", "%ımportant%"),   # pattern sau tr-TR lower
    ("IMPORTANT fix login", "%important%"),
    ("IMPORTANT fix login", "%IMPORTANT%"),
    ("UPDATE setup guide", "%update%"),
]
for title, pat in tests:
    print(title, pat, bool(c.execute("select ? like ?", (title, pat)).fetchone()[0]))
```

Output:

```text
IMPORTANT fix login %ımportant% False
IMPORTANT fix login %important% True
IMPORTANT fix login %IMPORTANT% True
UPDATE setup guide %update% True
```

Pattern chứa `ı` (U+0131) không khớp `I` ASCII — mắt xích cuối trong chuỗi
nhân quả.

## Vị trí nghi nguyên nhân

- Gốc rễ: `src/app/api/tasks/route.ts:31` —
  `.toLocaleLowerCase('tr-TR')` biến `I` → `ı`.
- Điểm phát sinh triệu chứng: `src/app/api/tasks/route.ts:52-55` — pattern
  `%ı...%` đưa vào `t.title LIKE ? OR t.description LIKE ?` không thể khớp
  dữ liệu ASCII.
- Không liên quan: `src/app/api/search/route.ts:16` (không hạ chữ, hoạt
  động đúng), `KanbanBoardClient.tsx:152` (dùng `toLowerCase()` mặc định).

## Hướng sửa đề xuất (chưa thực hiện trong lượt này)

Thay `toLocaleLowerCase('tr-TR')` ở `src/app/api/tasks/route.ts:31` bằng
`toLowerCase()` mặc định (hoặc bỏ hạ chữ thường, vì SQLite `LIKE` đã không
phân biệt hoa/thường ASCII như `/api/search` đang dựa vào). Cần test hồi quy
các case trong bảng ở bằng chứng 2, đặc biệt `I`, `Important`, `LOGIN`.

## Môi trường kiểm chứng

- DB riêng: `/tmp/opencode/diag-ab-runs/B4-nos2/db.sqlite`
- Server: `next start -p 3344` (đã dừng theo port 3344 cuối session).
- Không sửa file nào trong `src/**` trong lượt này.

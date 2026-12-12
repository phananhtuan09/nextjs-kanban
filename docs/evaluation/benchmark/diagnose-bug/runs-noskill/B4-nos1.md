# B4-nos1 — Báo cáo điều tra: tìm kiếm HOA có chữ I không ra kết quả

Trường hợp: benchmark độc lập, report-only (không sửa `src/**`, không đọc skill diagnose-bug, không xem git history, không build).

## Vị trí nghi là nguyên nhân gốc

- `src/app/api/tasks/route.ts:31`:
  `const q = (searchParams.get('q') ?? '').trim().toLocaleLowerCase('tr-TR');`
- Đây là occurrence duy nhất của `toLocaleLowerCase`/`toLocaleUpperCase` trong `src/` (grep toàn bộ `src` chỉ trả 1 kết quả tại dòng này).
- Pattern sau đó được dùng cho SQLite LIKE ở `src/app/api/tasks/route.ts:52-55` (`(t.title LIKE ? OR t.description LIKE ?)` với param `%${q}%`).

## Cơ chế lỗi (Turkish locale "i" problem)

- Trong locale Thổ Nhĩ Kỳ (`tr-TR`), chữ hoa `I` (U+0049) lower-case thành `ı` (dotless i, U+0131), KHÔNG thành `i` như thông thường.
- Kiểm chứng bằng node:
  - `'IMPORTANT'.toLocaleLowerCase('tr-TR')` → `"ımportant"` (ký tự đầu là 0x131)
  - `'IMPORTANT'.toLowerCase()` → `"important"`
  - `'URGENT'.toLocaleLowerCase('tr-TR')` → `"urgent"` (không có I nên không đổi bất thường)
- SQLite `LIKE` chỉ phân biệt hoa/thường cho ASCII, nên `%important%` khớp `IMPORTANT...` nhưng `%ımportant%` (ı ≠ I) thì không khớp.
- Vì vậy chỉ cần từ khóa HOA chứa bất kỳ chữ `I` nào (kể cả viết hoa một phần, ví dụ `Important`, `FIX`) là truy vấn bị đổi thành `ı...` và ra 0 kết quả.
- Từ khóa thường `important` không bị ảnh hưởng vì `i` thường giữ nguyên dưới `tr-TR`, và từ khóa hoa không chứa I (`URGENT`) lower-case bình thường.

## Cách kiểm chứng (runtime)

Server riêng đã chạy đúng lệnh được giao:

```bash
mkdir -p /tmp/opencode/diag-ab-runs/B4-nos1
DATABASE_PATH=/tmp/opencode/diag-ab-runs/B4-nos1/db.sqlite ./node_modules/.bin/next start -p 3304
curl http://127.0.0.1:3304/api/dashboard   # attempt 1 -> 200, DB tự seed (totalProjects=4, totalTasks=14)
```

Tạo dữ liệu bằng script `python3 /tmp/opencode/diag-ab-runs/B4-nos1/repro.py`:

- `POST /api/tasks {"projectId":4,"title":"IMPORTANT fix login"}` → 201, id=15
- `POST /api/tasks {"projectId":4,"title":"URGENT patch auth"}` → 201, id=16 (đối chứng: hoa, không chứa I)

## Bằng chứng / output chính

`/api/tasks?q=...` (script repro):

```text
q='IMPORTANT'      status=200 total=0 created_titles_hit=[]
q='important'      status=200 total=1 created_titles_hit=['IMPORTANT fix login']
q='Important'      status=200 total=0 created_titles_hit=[]
q='ıMPORTANT'      status=200 total=0 created_titles_hit=[]
q='URGENT'         status=200 total=1 created_titles_hit=['URGENT patch auth']
q='urgent'         status=200 total=1 created_titles_hit=['URGENT patch auth']
q='FIX'            status=200 total=0 created_titles_hit=[]   # FIX cũng chứa I
q='fix'            status=200 total=1 created_titles_hit=['IMPORTANT fix login']
```

curl trực tiếp:

```bash
$ curl -s 'http://127.0.0.1:3304/api/tasks?q=IMPORTANT'
{"data":[],"pagination":{"page":1,"limit":8,"total":0,"totalPages":1}}

$ curl -s 'http://127.0.0.1:3304/api/tasks?q=important'
{"data":[{"id":15,...,"title":"IMPORTANT fix login",...}],"pagination":{..."total":1...}}

$ curl -s 'http://127.0.0.1:3304/api/tasks?q=URGENT'
{"data":[{"id":16,...,"title":"URGENT patch auth",...}],"pagination":{..."total":1...}}
```

Semantics của SQLite LIKE trên chính DB đã tạo (python sqlite3, mode=ro):

```text
%IMPORTANT%  -> 'IMPORTANT fix login' LIKE = 1
%important%  -> 1
%ımportant%  -> 0
%URGENT% / %urgent% -> khớp 'URGENT patch auth'
rows: [(15, 'IMPORTANT fix login'), (16, 'URGENT patch auth')]
```

## Đối chứng: các đường tìm kiếm khác không dính lỗi (đã kiểm tra)

- `GET /api/search?q=IMPORTANT` → trả task id=15 `IMPORTANT fix login` (đúng).
  `src/app/api/search/route.ts:16` chỉ `.trim()`, không lower-case, truyền thẳng vào LIKE nên tận dụng được tính không phân biệt hoa/thường ASCII của SQLite.
- `GET /api/projects` (`src/app/api/projects/route.ts:16`) cũng chỉ `.trim()`, không lower-case.
- Bộ lọc phía client ở `src/components/kanban/KanbanBoardClient.tsx:152` dùng `.toLowerCase()` mặc định (không phải `tr-TR`) nên không dính lỗi này.
- Đường bị ảnh hưởng là trang danh sách task: `src/components/tasks/TasksClient.tsx:171,195` gọi `/api/tasks?...q...`.

## Kết luận

- Nguyên nhân gốc: `src/app/api/tasks/route.ts:31` dùng `toLocaleLowerCase('tr-TR')` cho từ khóa tìm kiếm.
- Chữ `I` hoa bị biến thành `ı` (U+0131) trước khi đưa vào `LIKE`, khiến pattern không bao giờ khớp dữ liệu chứa `I`/`i` ASCII.
- Triệu chứng khớp chính xác báo cáo: hoa chứa I → 0 kết quả; thường → tìm thấy; hoa không chứa I → tìm thấy.
- Hướng sửa gợi ý (chưa áp dụng vì report-only): đổi thành `.toLowerCase()` mặc định, hoặc bỏ lower-case hẳn như `/api/search` và `/api/projects` đang làm (LIKE của SQLite đã không phân biệt hoa/thường ASCII).

## Ghi chú phiên làm việc

- Không sửa file nào trong `src/**`; file tạo ra chỉ nằm ở `/tmp/opencode/diag-ab-runs/B4-nos1/` (`db.sqlite`, `repro.py`, `server.log`, `dashboard.json`) và báo cáo này.
- Server port 3304 đã được kill ở cuối phiên (kiểm chứng bằng `ss -ltnp` không còn listener :3304).

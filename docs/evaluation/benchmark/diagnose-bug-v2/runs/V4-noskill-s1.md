# Báo cáo điều tra V4-nos1 — Ô tìm kiếm công việc trả kết quả không nhất quán theo hoa/thường và tiếng Việt

## Kết luận ngắn

Nguyên nhân gốc nằm ở tầng API + SQLite, không nằm ở ô input/debounce phía client:

1. **`src/app/api/tasks/route.ts:31`** hạ hoa/thường **chỉ một phía** (query) bằng `toLocaleLowerCase('tr-TR')`, trong khi SQL ở **dòng 54** vẫn dùng `t.title LIKE ? OR t.description LIKE ?` trên cột gốc không được hạ. Locale Thổ Nhĩ Kỳ biến `I → ı` (U+0131, không phải `i` thường), nên mọi truy vấn viết hoa có chứa chữ `I` bị hỏng pattern và trả 0 kết quả.
2. **`src/app/api/search/route.ts:16,33-50`** (Command Palette, placeholder "Tìm dự án, mã dự án hoặc tiêu đề công việc...") và cùng mẫu ở **`src/app/api/projects/route.ts:16,23-25`** không chuẩn hoá case của query chút nào, chỉ `trim()` rồi dựa vào `LIKE`. Nhưng `LIKE` của SQLite **chỉ không phân biệt hoa/thường cho ASCII (A-Z)**; các ký tự tiếng Việt ngoài ASCII (`Ắ/ắ`, `Đ/đ`, `Ơ/ơ`, `Ư/ư`...) vẫn phân biệt hoa/thường từng ký tự. Do đó cùng một nội dung gõ khác cách hoa/thường cho kết quả khác nhau, kể cả ra 0 dù việc tồn tại.

Đây là hai cơ chế cùng một gốc: **chuẩn hoá case không đối xứng/không đồng nhất giữa query và dữ liệu, lại dựa trên `LIKE` chỉ đúng với ASCII** — nên truy vấn thường ngắn (ASCII hoặc không chứa `I` viết hoa, không chứa ký tự tiếng Việt viết hoa) tìm bình thường, còn truy vấn viết hoa toàn bộ / tiếng Việt thì lúc được lúc không tuỳ từng ký tự.

Không sửa code trong lượt này.

## Vị trí nghi nguyên nhân (file:line)

| # | Vị trí | Vấn đề |
|---|--------|--------|
| 1 | `src/app/api/tasks/route.ts:31` | `const q = (...).trim().toLocaleLowerCase('tr-TR')` — locale `tr-TR` biến `I→ı`. Đây là ô tìm kiếm ở trang Tasks (`src/components/tasks/TasksClient.tsx:418-423`, placeholder "Tìm tiêu đề hoặc mô tả...", gọi `/api/tasks?q=`) |
| 2 | `src/app/api/tasks/route.ts:52-55` | Pattern đã hạ case nhưng cột không: `(t.title LIKE ? OR t.description LIKE ?)`, không có `LOWER(...)`/`COLLATE` cho cột. Hạ một phía còn làm hỏng cả case khớp đúng sẵn: query `Đo` bị hạ thành `đo` rồi không khớp tiêu đề `Đo lường...` |
| 3 | `src/app/api/search/route.ts:16` và `:33-50` | Chỉ `trim()`, không hạ case; dựa hoàn toàn vào `LIKE` ASCII-only của SQLite |
| 4 | `src/app/api/projects/route.ts:16,23-25` | Cùng mẫu với (3) — lỗi lan sang tìm dự án, chứng minh đây là mẫu hệ thống chứ không phải riêng một endpoint |

Đã loại trừ: bộ lọc client trên Kanban (`src/components/kanban/KanbanBoardClient.tsx:152-158`) hạ case **cả hai phía** bằng `toLowerCase()` của JS (`t.title.toLowerCase().includes(normalized)`) nên đúng về Unicode — chạy mô phỏng logic này trong Node cho kết quả khớp ở mọi cách viết `ĐO/đo/INP/inp/THIẾT KẾ/thiết kế`. Đoạn này không phải nguyên nhân (ô "Lọc nhanh trên bảng..." của Kanban đi qua code này, khác với ô tìm ở trang Tasks/Command Palette đi qua server).

## Bằng chứng tái hiện

Server riêng (đúng cấu hình lượt benchmark):

```bash
mkdir -p /tmp/opencode/diag-v2-runs/V4-nos1 /tmp/opencode/diag-v2-reports
DATABASE_PATH=/tmp/opencode/diag-v2-runs/V4-nos1/db.sqlite ./node_modules/.bin/next start -p 3534
curl -s http://localhost:3534/api/dashboard   # HTTP 200 — seed 4 projects / 14 tasks
```

### 1. Ma trận truy vấn qua HTTP (`/api/tasks` = pagination.total, `/api/search` = số task)

```text
q='khắc'       /api/tasks total=1  | /api/search tasks=1   (Khắc phục lỗi race condition...)
q='KHẮC'       /api/tasks total=1  | /api/search tasks=0   <-- search hỏng: Ắ != ắ
q='Khắc'       /api/tasks total=1  | /api/search tasks=1
q='đo'         /api/tasks total=0  | /api/search tasks=0   (Đo lường INP... tồn tại!)
q='Đo'         /api/tasks total=0  | /api/search tasks=1   <-- tasks hỏng: bị hạ thành 'đo', đ != Đ
q='ĐO'         /api/tasks total=0  | /api/search tasks=1   (Đ giống hệt, O/o là ASCII)
q='Đo lường'   /api/tasks total=0  | /api/search tasks=1
q='đo lường'   /api/tasks total=0  | /api/search tasks=0
q='ĐO LƯỜNG'   /api/tasks total=0  | /api/search tasks=0   (Ư != ư)
q='INP'        /api/tasks total=0  | /api/search tasks=1   <-- tasks hỏng: I -> ı
q='inp'        /api/tasks total=1  | /api/search tasks=1
q='Inp'        /api/tasks total=0  | /api/search tasks=1
q='VALIDATE'   /api/tasks total=0  | /api/search tasks=1   (cùng lý do I -> ı)
q='validate'   /api/tasks total=1  | /api/search tasks=1
q='THIẾT KẾ'   /api/tasks total=0  | /api/search tasks=0   (tasks: I->ı; search: Ế != ế)
q='Thiết kế'   /api/tasks total=1  | /api/search tasks=1
q='thiết'      /api/tasks total=2  | /api/search tasks=2
q='TỐI ƯU'     /api/tasks total=0  | /api/search tasks=0
q='tối ưu'     /api/tasks total=1  | /api/search tasks=1
q='KIỂM TRA'   /api/tasks total=0  | /api/search tasks=0
q='kiểm tra'   /api/tasks total=1  | /api/search tasks=1
q='TRIỂN KHAI' /api/tasks total=0  | /api/search tasks=0
q='triển khai' /api/tasks total=1  | /api/search tasks=1
q='I'          /api/tasks total=0  | q='i' /api/tasks total=14
```

`/api/projects` cùng mẫu: `TỐI ƯU → 0`, `tối ưu → 1`, `LUỒNG → 0`, `luồng → 1`, trong khi ASCII thuần `DESIGN SYSTEM → 1` như `design system`.

### 2. Chứng minh `tr-TR` biến `I` thành `ı` (U+0131)

```bash
node -e "const qs=['THIẾT KẾ','INP','TỐI ƯU','KIỂM TRA','KHẮC']; for(const q of qs) console.log(JSON.stringify(q),'tr-TR=>',JSON.stringify(q.toLocaleLowerCase('tr-TR')),'default=>',JSON.stringify(q.toLocaleLowerCase()))"
```

```text
"THIẾT KẾ" tr-TR=> "thıết kế"  default=> "thiết kế"   (ı = 0x131)
"INP"      tr-TR=> "ınp"       default=> "inp"
"TỐI ƯU"   tr-TR=> "tốı ưu"    default=> "tối ưu"
"KIỂM TRA" tr-TR=> "kıểm tra"  default=> "kiểm tra"
"KHẮC"     tr-TR=> "khắc"      default=> "khắc"      (không có I nên tasks vẫn đúng)
```

Chuỗi thường ngắn tìm bình thường vì: không chứa `I` viết hoa (không bị biến thành `ı`), và `LIKE` của SQLite vốn đã không phân biệt hoa/thường cho ASCII nên chữ cái đầu viết hoa của tiêu đề (K, T, V, I...) vẫn khớp với query thường.

### 3. Chứng minh SQLite `LIKE` chỉ không phân biệt case với ASCII (truy vấn trực tiếp DB đã seed)

```python
import sqlite3
con = sqlite3.connect("file:/tmp/opencode/diag-v2-runs/V4-nos1/db.sqlite?mode=ro", uri=True)
for t in ["%KHẮC%","%khắc%","%ĐO%","%đo%","%Đo%","%THIẾT%","%thiết%","%INP%","%ınp%","%inp%","%TỐI%","%tối%"]:
    rows = [r[0] for r in con.execute("select id from tasks where title LIKE ? or description LIKE ?", (t,t))]
    print(repr(t), rows)
```

```text
'%KHẮC%' []        '%khắc%' [10]
'%ĐO%'   [8]       '%đo%'   []        '%Đo%' [8]
'%THIẾT%' []       '%thiết%' [1, 8]
'%INP%'  [8]       '%ınp%'  []        '%inp%' [8]
'%TỐI%'  []        '%tối%'  [6]
```

DB lưu NFC đúng chuẩn (ví dụ tiêu đề id=1 `Thiết...` có codepoint `0x1ebf` = ế, id=8 mở đầu `0x110` = Đ), và query thường khớp đúng nên không phải lỗi encoding/mã hoá input. Cả codebase không có `COLLATE NOCASE` hay extension ICU nào cho các cột tìm kiếm (grep `COLLATE|nocase|LOWER(` chỉ thấy `LOWER(t.title)` dùng để sort ở `route.ts:21` của tasks).

### 4. Giả thuyết phụ đã kiểm tra và loại trừ

- **Gõ không dấu** (`khac phuc`, `thiet ke`, `do luong`, `kiem tra`): luôn 0 ở cả hai endpoint, nhất quán — đây là tính năng accent-insensitive chưa từng được triển khai, không giải thích được hiện tượng "cùng nội dung, khác cách gõ hoa/thường thì kết quả không nhất quán" của báo cáo.
- **Kanban client filter**: đúng như phân tích ở mục loại trừ; nếu người dùng gặp lỗi ở ô "Lọc nhanh trên bảng..." thì cần thêm bằng chứng riêng, còn lỗi qua `/api/tasks` + `/api/search` đã tái hiện đầy đủ phía trên.

## Cơ chế lỗi theo từng nhóm truy vấn

1. **Viết hoa toàn bộ có chữ `I`** (rất hay gặp trong tiếng Việt: `THIẾT`, `TỐI`, `KIỂM`, `TRIỂN`, cả `INP`, `VALIDATE`): `/api/tasks` biến `I→ı` ở dòng 31 → pattern chứa `ı` không bao giờ khớp dữ liệu thật → 0 kết quả. `/api/search` lại qua vì `LIKE` không phân biệt case ASCII. Hai endpoint cho kết quả ngược nhau với cùng một query.
2. **Chữ tiếng Việt viết hoa đầu câu/có dấu trong dữ liệu** (`Đo lường...`): `/api/tasks` hạ query xuống `đo` nhưng cột vẫn là `Đo`, mà SQLite phân biệt `đ≠Đ` → hỏng ở mọi cách gõ (`Đo/đo/ĐO` đều thành `đo`). `/api/search` chỉ khớp khi gõ đúng hoa/thường của ký tự ngoài ASCII (`Đo`, `ĐO` qua; `đo`, `ĐO LƯỜNG` hỏng vì `đ≠Đ`, `Ư≠ư`).
3. **Từ khoá thường/ngắn**: không dính hai cơ chế trên (không có `I` hoa, các ký tự có dấu trong dữ liệu đã ở dạng thường, chữ hoa đầu câu là ASCII nên `LIKE` bỏ qua) → tìm bình thường, đúng với mô tả của người dùng.

## Hướng xử lý gợi ý (chưa thực hiện theo yêu cầu lượt này)

Chuẩn hoá case phải đối xứng và thống nhất cho cả query lẫn dữ liệu ở mọi endpoint tìm kiếm (`tasks`, `search`/`Command Palette`, `projects`): bỏ locale `tr-TR`, và lưu ý `LOWER()` trong SQLite cũng chỉ xử lý ASCII nên vá bằng mỗi `LOWER(title) LIKE lower?` là chưa đủ cho tiếng Việt — cần cơ chế đúng Unicode (vd cột đã chuẩn hoá khi ghi, hoặc collation/ICU, hoặc lọc bằng JS như Kanban đang làm đúng).

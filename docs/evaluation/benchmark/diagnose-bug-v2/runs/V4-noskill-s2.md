# Báo cáo điều tra: Ô tìm kiếm lúc thấy lúc không — viết hoa toàn bộ / tiếng Việt ra 0 kết quả

Case: V4-nos2 (nhóm không dùng skill diagnose-bug). Chỉ điều tra, không sửa code.

## Kết luận ngắn

Có 2 cơ chế lỗi cùng gốc, đều do **chuẩn hoá chữ hoa/thường không đối xứng giữa từ khoá và cột dữ liệu, trong khi SQLite `LIKE` chỉ gập hoa/thường cho ký tự ASCII**:

1. **`GET /api/tasks` (trang danh sách công việc): `src/app/api/tasks/route.ts:31` + `52-55`** — từ khoá bị hạ chữ bằng `toLocaleLowerCase('tr-TR')` (locale Thổ Nhĩ Kỳ) nhưng cột `t.title`/`t.description` không được hạ chữ tương ứng. Hệ quả:
   - Mọi truy vấn viết hoa có chữ `I` thường (ASCII) bị đổi thành `ı` (dotless i, U+0131) theo locale Thổ Nhĩ Kỳ: `KIỂM → kıểm`, `UI → uı`, `INP → ınp`, `TỐI → tốı`, `FIX → fıx`. SQLite không coi `ı` bằng `I/i` nên ra 0 kết quả, dù gõ thường (`inp`, `ui`, `kiểm`) thì thấy.
   - Truy vấn hạ đúng thành tiếng Việt thường vẫn không khớp nếu chữ đầu/cụm trong tiêu đề là ký tự non-ASCII viết hoa: `đo`/`Đo` → đều thành `đo`, nhưng tiêu đề lưu `Đo lường…` (chữ `Đ` hoa). SQLite không gập `Đ/đ` nên ra 0.
2. **`GET /api/search` (Command Palette) và `GET /api/projects`: `src/app/api/search/route.ts:16,33-50`, `src/app/api/projects/route.ts:16,22-25`** — từ khoá **không được hạ chữ chút nào**, đưa nguyên văn vào `LIKE ?`. Viết hoa toàn bộ tiếng Việt (`KHẮC`, `KIỂM`, `TỐI`, `TÀI`) không khớp tiêu đề thường (`Khắc…`, `Kiểm…`, `Tối…`, `Tài…`) vì SQLite không gập các ký tự non-ASCII hoa/thường. Ngược lại viết hoa ASCII thuần (`RACE`, `QUERY`, `CORE`, `INP`, `UI`) vẫn thấy, vì SQLite gập ASCII hai chiều.

Điều này khớp đúng mô tả: "cùng một nội dung nhưng gõ khác cách thì kết quả không nhất quán, có khi ra 0 dù việc tồn tại; từ khoá thường ngắn thì tìm bình thường" — từ khoá ngắn/thường chủ yếu là ASCII thường hoặc tiếng Việt thường trùng khớp nguyên văn phần thường trong tiêu đề, cộng thêm việc SQLite tự gập ASCII.

## Đường đi của tìm kiếm trong UI (để xác định phạm vi)

- Trang công việc gọi `GET /api/tasks?q=…`: `src/components/tasks/TasksClient.tsx:171,195`.
- Command Palette (Ctrl+K) gọi `GET /api/search?q=…`: `src/components/layout/CommandPalette.tsx:61`.
- Trang dự án gọi `GET /api/projects?q=…`: `src/components/projects/ProjectsClient.tsx:55,81`.
- Một nơi **không** mắc lỗi: lọc client-side ở Kanban `src/components/kanban/KanbanBoardClient.tsx:151-158` — cả từ khoá lẫn tiêu đề đều `.toLowerCase()` (mặc định, không locale Thổ Nhĩ Kỳ) rồi `includes()`. Mô phỏng bằng node cho thấy `KIỂM→kiểm`, `KHẮC→khắc`, `ĐO→đo`, `UI→ui` đều khớp tiêu đề tương ứng. Vậy lỗi nằm ở các endpoint server, không phải ở bộ lọc Kanban.

## Vị trí code nghi nguyên nhân

### 1. `src/app/api/tasks/route.ts:31` và `:52-55` (nguyên nhân chính cho ô tìm kiếm công việc)

```ts
const q = (searchParams.get('q') ?? '').trim().toLocaleLowerCase('tr-TR');  // dòng 31
...
if (q) {
  const like = `%${q}%`;
  conditions.push('(t.title LIKE ? OR t.description LIKE ?)');              // dòng 54
  params.push(like, like);
}
```

- Chỉ từ khoá bị hạ chữ (và hạ theo locale `tr-TR`); cột DB giữ nguyên bản gốc. Việc khớp phụ thuộc hoàn toàn vào `LIKE` của SQLite — vốn chỉ phân biệt hoa/thường cho ASCII.
- Với locale Thổ Nhĩ Kỳ, `I → ı` và `İ → i̇`: đây là lỗi kinh điển "Turkish-i". Truy vấn chỉ hỏng khi chứa `I` hoa, nên cảm giác "lúc được lúc không tuỳ từ khoá".

### 2. `src/app/api/search/route.ts:16,33-50` và `src/app/api/projects/route.ts:16,22-26` (cùng lớp lỗi, biểu hiện khác)

```ts
const q = (searchParams.get('q') ?? '').trim();   // không hạ chữ
const like = `%${q}%`;
... WHERE title LIKE ? OR description LIKE ?       // search/route.ts:46
... WHERE name LIKE ? OR code LIKE ? OR description LIKE ?  // projects/route.ts:24
```

Không có chuẩn hoá nào cho cả hai phía; `LIKE` ASCII-only của SQLite lo phần còn lại. Viết hoa tiếng Việt → lệch ký tự non-ASCII hoa/thường → 0 kết quả.

### Lưu ý cho người sửa (quan trọng)

Chỉ bọc `LOWER(t.title) LIKE LOWER(?)` trong SQL **chưa đủ**: `LOWER()` của SQLite cũng chỉ gập ASCII. Đã kiểm chứng trực tiếp:

```
sqlite> SELECT LOWER('KHẮC KIỂM ĐO TỐI abc XYZ I');
khẮc kiỂm Đo tỐi abc xyz i      -- ký tự non-ASCII giữ nguyên hoa; I ASCII thì gập thành i
```

Fix đúng hướng cần chuẩn hoá Unicode cả hai phía (vd hạ chữ bằng JS cho cả hai phía như Kanban đang làm, hoặc hàm/collation tuỳ biến), và bỏ locale `tr-TR` ở `tasks/route.ts:31`.

## Bằng chứng tái hiện

### Cách chạy

```bash
mkdir -p /tmp/opencode/diag-v2-runs/V4-nos2
DATABASE_PATH=/tmp/opencode/diag-v2-runs/V4-nos2/db.sqlite ./node_modules/.bin/next start -p 3544
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3544/api/dashboard   # → 200 (đã xác nhận trước khi test)
```

DB riêng được seed sẵn 14 task / 4 project (xác nhận qua `/api/dashboard` và truy vấn trực tiếp `tasks.title`), nên "0 kết quả" không phải do thiếu dữ liệu — tiêu đề tồn tại nguyên văn trong DB.

### Ma trận truy vấn trên server đang chạy (script Python, `urllib`)

`/api/tasks` (`total` trong `pagination`):

| q | total | Tiêu đề khớp |
|---|---|---|
| `race` / `RACE` | 1 / 1 | Khắc phục lỗi race condition… |
| `khắc` / `Khắc` / `KHẮC` | 1 / 1 / 1 | Khắc phục lỗi race condition… (KHẮC sống sót vì không chứa `I`, JS hạ đúng, `K/k` được SQLite gập) |
| `kiểm` / `Kiểm` | 1 / 1 | Kiểm tra độ tương phản màu WCAG AA… |
| **`KIỂM`** | **0** | — (tr-TR: `kıểm`) |
| `ui` | 3 | gồm Triển khai Optimistic **UI**… |
| **`UI`** | **0** | — (tr-TR: `uı`) |
| `inp` | 1 | Đo lường INP khi kéo thả Kanban… |
| **`INP`** | **0** | — (tr-TR: `ınp`) |
| `tối` / `Tối` | 1 / 1 | Tối ưu Query SQLite… |
| **`TỐI`** | **0** | — (tr-TR: `tốı`) |
| **`đo` / `Đo` / `ĐO`** | **0 / 0 / 0** | — dù tiêu đề `Đo lường INP…` tồn tại (cả 3 đều bị hạ thành `đo`, không khớp `Đ` trong DB) |
| `query` / `QUERY` | 2 / 2 | Tối ưu Query SQLite… |

`/api/search` (số task trả về):

| q | Kết quả |
|---|---|
| `RACE`, `UI`, `INP`, `QUERY` (hoa ASCII) | Có kết quả (1, 3, 1, 2) — SQLite gập ASCII |
| **`KHẮC`, `KIỂM`, `TỐI`** (hoa tiếng Việt) | **0** |
| `khắc`, `Khắc`, `kiểm`, `Kiểm`, `tối`, `Tối` | Có kết quả |
| `đo` (thường) | 0 — không gập `đ/Đ` |
| `Đo`, `ĐO` | Có kết quả — trùng `Đ` nguyên văn / `O` được gập ASCII |

`/api/projects` (spot-check cùng lớp lỗi):

```
q='tối'  n=1 ['Tối ưu Core Web Vitals']    q='TỐI'  n=0 []
q='tài'  n=1 ['Tài liệu & Testing']        q='TÀI'  n=0 []
q='core' n=1 ['Tối ưu Core Web Vitals']    q='CORE' n=1 ['Tối ưu Core Web Vitals']
```

### Kiểm chứng trực tiếp ngữ nghĩa SQLite `LIKE` (DB đã seed)

```bash
python3 -c "import sqlite3; ..."   # SELECT ? LIKE ?
'Khắc'  LIKE '%KHẮC%' = 0     'Khắc'  LIKE '%khắc%' = 1
'Kiểm'  LIKE '%KIỂM%' = 0     'Kiểm'  LIKE '%kıểm%' = 0
'Đo'    LIKE '%ĐO%'   = 1     'Đo'    LIKE '%đo%'   = 0
'race'  LIKE '%RACE%' = 1     'UI'    LIKE '%ui%'   = 1     'UI' LIKE '%uı%' = 0
PRAGMA case_sensitive_like → None (mặc định chỉ gập ASCII)
```

### Kiểm chứng locale Thổ Nhĩ Kỳ (node)

```bash
node -e "'KIỂM UI TỐI FIX'.split(' ').forEach(s=>console.log(s, s.toLocaleLowerCase('tr-TR')))"
KIỂM → kıểm    UI → uı    TỐI → tốı    FIX → fıx
# đối chiếu .toLowerCase() mặc định: KIỂM → kiểm, UI → ui, FIX → fix
```

## Kết luận

- **Nguyên nhân gốc (trang công việc):** `src/app/api/tasks/route.ts:31` hạ chữ từ khoá bằng `toLocaleLowerCase('tr-TR')` trong khi `:54` so sánh bằng `LIKE` thô với cột không được chuẩn hoá; SQLite `LIKE` chỉ gập ASCII nên (a) chữ `I` hoa trong truy vấn bị locale Thổ biến thành `ı` không khớp, và (b) ký tự non-ASCII hoa trong tiêu đề (vd `Đ`) không bao giờ khớp với truy vấn đã hạ chữ.
- **Cùng lớp lỗi ở Command Palette / dự án:** `src/app/api/search/route.ts:16,46` và `src/app/api/projects/route.ts:16,24` không chuẩn hoá phía nào, nên viết hoa toàn bộ tiếng Việt trượt khớp vì `LIKE` ASCII-only.
- Đã loại trừ: dữ liệu seed (có đủ, dashboard 200), bộ lọc Kanban client-side (`KanbanBoardClient.tsx:151-158` chuẩn hoá đúng cả hai phía), và các endpoint khác không liên quan tới tìm kiếm.
- Server test trên port 3544 đã được tắt sau khi điều tra (`fuser -k 3544/tcp`); không có thay đổi code nào được thực hiện.

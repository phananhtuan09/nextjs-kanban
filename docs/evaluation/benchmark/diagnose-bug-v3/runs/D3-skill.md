# D3-skill — Diagnose & fix: ô tìm kiếm công việc lúc thấy lúc không (hoa/thường, tiếng Việt)

## 1. Triệu chứng và red loop

Triệu chứng: ô tìm kiếm công việc lúc tìm thấy lúc không tuỳ từ khoá, nhất là truy vấn viết hoa toàn bộ và tiếng Việt — cùng một nội dung gõ khác cách thì kết quả không nhất quán, có khi 0 kết quả dù việc tồn tại; từ khoá thường ngắn tìm bình thường; truy vấn tiếng Việt gõ đúng nguyên văn (exact-case) đang tìm thấy đúng và không được thành hỏng sau khi sửa.

Red loop (chạy trước mọi sửa đổi): build bản hiện tại, start server riêng port 3552 với `DATABASE_PATH=/tmp/opencode/diag-v3-runs/D3-skill/db.sqlite`, rồi chạy `node /tmp/opencode/diag-v3-runs/D3-skill/repro.mjs http://localhost:3552 core`.

Loop bắn trực tiếp HTTP vào `/api/tasks?q=`, `/api/search?q=`, `/api/projects?q=` (28 core cases: hoa toàn bộ / thường / exact-case / mixed-case, có dấu tiếng Việt; kiểm tra tiêu đề đúng xuất hiện trong kết quả) và exit 1 nếu có case core nào FAIL.

Output đỏ trước sửa (rút gọn, giữ nguyên FAIL/PASS):

```text
PASS  exact-case VN (prev working)  q="Khắc phục lỗi race condition"
PASS  lowercase VN  q="khắc phục lỗi"
FAIL  UPPERCASE VN + I words  q="KHẮC PHỤC LỖI RACE CONDITION"  got=[]
FAIL  UPPERCASE VN KI... (tr-TR I)  q="KIỂM TRA ĐỘ TƯƠNG PHẢN"  got=[]
FAIL  lowercase VN, title initial Đ  q="đo lường inp"  got=[]
FAIL  UPPERCASE VN initial Đ + INP  q="ĐO LƯỜNG INP"  got=[]
FAIL  ASCII uppercase INP (tr-TR I)  q="INP"  got=[]
PASS  ASCII lowercase inp (prev working)  q="inp"
PASS  exact-case VN title  q="Tối ưu Query SQLite"
FAIL  UPPERCASE VN + SQLITE (tr-TR I)  q="TỐI ƯU QUERY SQLITE"  got=[]
PASS  lowercase VN shorter  q="tối ưu"
PASS  mixed-case ASCII  q="DaRk MoDe"
PASS  UPPERCASE no-I ASCII TOKEN  q="TOKEN"
PASS  lowercase VN mid-title  q="bảng công việc"
FAIL  UPPERCASE VN VIỆC (tr-TR I)  q="BẢNG CÔNG VIỆC"  got=[]
PASS  exact-case VN Thiết kế  q="Thiết kế Token"
PASS  lowercase VN thiết kế  q="thiết kế token"
FAIL  PROBE no-diacritic kiem tra  q="kiem tra do tuong phan"  got=[]
FAIL  PROBE no-diacritic khac phuc  q="khac phuc loi race condition"  got=[]
FAIL  PROBE decomposed NFD VN  q="Kiểm tra" (NFD)  got=[]
PASS  search exact-case / PASS search lowercase VN  q="khắc phục lỗi"
FAIL  search UPPERCASE VN  q="KHẮC PHỤC LỖI"  got=[]
FAIL  search UPPERCASE KIỂM TRA  q="KIỂM TRA"  got=[]
FAIL  search lowercase đo lường (Đ title)  q="đo lường"  got=[]
FAIL  search UPPERCASE ĐO LƯỜNG INP  q="ĐO LƯỜNG INP"  got=[]
PASS  projects lowercase tối ưu  q="tối ưu"
FAIL  projects UPPERCASE TỐI ƯU  q="TỐI ƯU CORE WEB VITALS"  got=[]
PASS  projects exact Thiết lập (desc)
FAIL  projects UPPERCASE THIẾT LẬP  q="THIẾT LẬP UNIT TESTS"  got=[]
PASS  projects lowercase chuẩn hóa  q="chuẩn hóa component"

CORE: 15 passed, 13 failed | PROBE(no-diacritic/NFD): 0 passed, 3 failed
EXIT=1
```

Minimised repro: `/api/tasks?q=INP` → 0 kết quả trong khi `q=inp` → gặp "Đo lường INP…"; `/api/tasks?q=đo lường` → 0 dù tiêu đề "Đo lường INP…" tồn tại; `/api/search?q=KHẮC PHỤC` → 0 trong khi `q=khắc phục` → gặp.

## 2. Hypotheses (ranked, kèm prediction) và bằng chứng

1. **H1 — `toLocaleLowerCase('tr-TR')` làm hỏng chữ `I` trong truy vấn viết hoa (tasks endpoint).** Prediction: mọi truy vấn hoa có chữ `I` sẽ trượt, cùng truy vấn không có `I` (vd `TOKEN`) hoặc viết thường vẫn đạt.
   Bằng chứng xác nhận: `node -e` cho thấy `'INP'.toLocaleLowerCase('tr-TR') === 'ınp'` (dotless ı U+0131), `'KIỂM TRA'` → `'kıểm tra'`, `'TỐI ƯU QUERY SQLITE'` → `'tốı ưu query sqlıte'`; đúng các case FAIL trên, còn `TOKEN`/`inp` PASS.
2. **H2 — SQLite `LIKE`/`LOWER()` chỉ fold case ASCII, chữ có dấu ngoài ASCII so sánh phân biệt hoa/thường.** Prediction: query thường `đo lường` vẫn trượt tiêu đề `Đo lường…`; pattern hoa có dấu trượt tiêu đề thường có dấu; fix naïve bằng `LOWER(column)` trong SQL vẫn trượt vì `LOWER('Đo …') = 'Đo …'` (Đ giữ nguyên).
   Bằng chứng xác nhận (probe better-sqlite3 in-memory): `'Đo lường' LIKE '%đo%'` → 0, `'Khắc phục' LIKE '%KHẮC%'` → 0, `LOWER('Đo LƯỜNG')` → `'Đo lƯỜng'`, trong khi ASCII fold cả hai chiều (`'TOKEN' LIKE '%token%'` → 1). Đây cũng là lý do exact-case/lowercase ngắn vẫn PASS trước sửa (chữ đầu thường là ASCII hoặc đã đúng hoa/thường).
3. **H3 — `/api/search` và `/api/projects` không fold query chút nào, dựa hẳn vào `LIKE` ASCII-only.** Prediction: hoa toàn bộ tiếng Việt trượt ở hai endpoint này, ASCII hoa vẫn đạt nhờ LIKE fold ASCII.
   Bằng chứng xác nhận: các case FAIL search/projects phía trên; code cũ `q` chỉ `.trim()` rồi `%${q}%`.
4. **H4 — Dạng chuẩn hoá Unicode (NFC vs NFD) khác nhau làm lệch khớp.** Prediction: query NFD (`Kiểm` dạng tổ hợp) trượt tiêu đề NFC lưu trong DB dù đúng chính tả và đúng case.
   Bằng chứng xác nhận trước sửa: probe NFD FAIL; sau sửa (fold 2 phía có `normalize('NFC')`) PASS — xem mục 4.
5. **H5 (probe, ngoài phạm vi core) — gõ không dấu (`kiem tra`) có được kỳ vọng tìm thấy không.** Prediction: chỉ strip dấu cả hai phía mới đạt; đây là thay đổi semantics (khớp cả từ khác dấu) chứ không phải lỗi case.

Đã loại trừ bằng bằng chứng: lỗi debounce/race/abort ở UI (curl trực tiếp server vẫn đỏ, xác định 100% qua nhiều lần chạy); lỗi phân trang/limit (red loop dùng `limit=50`, `total=0`); lỗi encoding URL (exact-case tiếng Việt qua cùng đường encoding vẫn PASS); bộ lọc nhanh trên Kanban board (`KanbanBoardClient.tsx` dùng `toLowerCase()` mặc định của JS ở cả hai phía — probe `'Đo lường INP'.toLowerCase().includes('ĐO LƯỜNG INP'.toLowerCase())` → `true`, tức board vốn đúng cho case, chỉ thiếu NFC).

## 3. Nguyên nhân gốc

Hai cơ chế chồng nhau trên đường tìm kiếm của `/api/tasks` (và một cơ chế tương tự ở `/api/search`, `/api/projects`):

- `src/app/api/tasks/route.ts:31` (trước sửa): `q` bị hạ chữ bằng locale Thổ Nhĩ Kỳ `toLocaleLowerCase('tr-TR')`, biến mọi `I` hoa thành `ı`, nên pattern không bao giờ khớp tiêu đề chứa `i/I` khi người dùng viết hoa toàn bộ.
- Cả ba endpoint đặt pattern đã hạ chữ (hoặc nguyên văn) vào `LIKE` trên cột thô, trong khi SQLite chỉ fold case ASCII — chữ Việt có dấu hoa/thường (`Đ/đ`, `Ắ/ắ`, …) lệch nhau là trượt, nên kết quả phụ thuộc may rủi vào việc chữ cái đầu câu/từ trong tiêu đề là ASCII hay có dấu, và người dùng gõ hoa/thường ra sao.

## 4. Fix

Sửa gốc ở tầng fold đồng nhất hai phía, không dựa vào `LIKE`/`LOWER` ASCII-only của SQLite nữa:

- `src/lib/db.ts:218-227`: thêm `foldSearchText()` (NFC-normalize + `toLowerCase()` Unicode mặc định — `I→i`, `Đ→đ`, nhất quán cả hai phía) và `searchLikePattern()` (fold query + escape `\ % _` để LIKE là substring literal).
- `src/lib/db.ts:191-195`: đăng ký hàm SQL `fold_search_text` trong `getDb()` (mọi route đều qua `getDb()`, nên cột được fold bằng đúng luật JS với query).
- `src/app/api/tasks/route.ts:32,54-58`: bỏ `toLocaleLowerCase('tr-TR')`; điều kiện thành `fold_search_text(t.title) LIKE ? ESCAPE '\' OR fold_search_text(t.description) LIKE ? ESCAPE '\'` với pattern từ `searchLikePattern(q)`.
- `src/app/api/search/route.ts:34-53` và `src/app/api/projects/route.ts:24-28`: áp cùng pattern (fold cột + pattern đã fold/escape) cho cả projects lẫn tasks — đây là code anh em cùng lỗi (H3).
- `src/components/kanban/KanbanBoardClient.tsx:152-158`: thêm `normalize('NFC')` cạnh `toLowerCase()` hiện có ở cả query lẫn title/description để bộ lọc trên board nhất quán với server.

Không đổi semantics dấu: truy vấn có dấu đúng chính tả vẫn khớp đúng như trước (kể cả exact-case từng PASS), chỉ nay thêm khớp mọi cách biến hoa/thường và dạng NFD/NFC.

## 5. Kiểm chứng xanh

Sau sửa: `npm run build` thành công, start lại server port 3552 cùng DB `/tmp/opencode/diag-v3-runs/D3-skill/db.sqlite`, chạy lại đúng red loop:

```text
PASS  exact-case VN (prev working)  q="Khắc phục lỗi race condition"
PASS  lowercase VN  q="khắc phục lỗi"
PASS  UPPERCASE VN + I words  q="KHẮC PHỤC LỖI RACE CONDITION"
PASS  UPPERCASE VN KI... (tr-TR I)  q="KIỂM TRA ĐỘ TƯƠNG PHẢN"
PASS  lowercase VN, title initial Đ  q="đo lường inp"
PASS  UPPERCASE VN initial Đ + INP  q="ĐO LƯỜNG INP"
PASS  ASCII uppercase INP (tr-TR I)  q="INP"
PASS  ASCII lowercase inp (prev working)  q="inp"
PASS  exact-case VN title  q="Tối ưu Query SQLite"
PASS  UPPERCASE VN + SQLITE (tr-TR I)  q="TỐI ƯU QUERY SQLITE"
PASS  lowercase VN shorter  q="tối ưu"
PASS  mixed-case ASCII  q="DaRk MoDe"
PASS  UPPERCASE no-I ASCII TOKEN  q="TOKEN"
PASS  lowercase VN mid-title  q="bảng công việc"
PASS  UPPERCASE VN VIỆC (tr-TR I)  q="BẢNG CÔNG VIỆC"
PASS  exact-case VN Thiết kế  q="Thiết kế Token"
PASS  lowercase VN thiết kế  q="thiết kế token"
PASS  PROBE decomposed NFD VN
PASS  search exact-case / lowercase / UPPERCASE VN / KIỂM TRA / đo lường / ĐO LƯỜNG INP
PASS  projects lowercase tối ưu / UPPERCASE TỐI ƯU / exact Thiết lập / UPPERCASE THIẾT LẬP / lowercase chuẩn hóa

CORE: 28 passed, 0 failed | PROBE(no-diacritic/NFD): 1 passed, 2 failed
EXIT=0
```

Toàn bộ truy vấn từng PASS trước sửa (exact-case tiếng Việt, lowercase ngắn, ASCII hoa không có `I`) vẫn PASS — không phá hành vi đúng cũ.

Kiểm tra biên bổ sung trên server đã sửa: query vô nghĩa `zzz-no-match-xyz` → 0 ở cả ba endpoint; `q=%` → 0 (literal, không còn wildcard); `q=100+ cards` → gặp đúng task; `q=` rỗng → tasks `total=14`; hoa + filter status (`KHẮC PHỤC` + `in_progress`) → đúng 1 task, sai status → 0; `sort=title` vẫn hoạt động.

`npm run typecheck` và `eslint` trên 5 file sửa: đều exit 0.

## 6. Diff tóm tắt, cleanup, rủi ro còn lại

```text
src/lib/db.ts                            +foldSearchText, +searchLikePattern, đăng ký SQL fold_search_text trong getDb()
src/app/api/tasks/route.ts               bỏ toLocaleLowerCase('tr-TR'); fold 2 phía + ESCAPE
src/app/api/search/route.ts              fold 2 phía + ESCAPE cho projects & tasks
src/app/api/projects/route.ts            fold 2 phía + ESCAPE
src/components/kanban/KanbanBoardClient.tsx  normalize('NFC') ở cả hai phía lọc nhanh trên board
```

Regression test: repo không có test runner trong `package.json`, nên không thêm dependency; vòng lặp hồi quy là `repro.mjs` ở trên (28 core cases) chạy qua HTTP thật — đỏ trước sửa (13 FAIL), xanh sau sửa (28/28 PASS). Không có `[DEBUG-*]` hay file tạm nào trong `src/` (đã grep sạch); script repro nằm ở `/tmp/opencode/diag-v3-runs/D3-skill/`, ngoài repo. Server port 3552 đã kill cuối session.

Rủi ro/giới hạn còn lại:

- Fold bằng hàm SQL theo từng dòng nên không dùng index cho cột tìm kiếm — chấp nhận được ở quy mô app này (đã đúng semantics cho mọi chữ Unicode, kể cả `Đ` đầu từ mà `LOWER()` của SQLite bỏ qua).
- Pattern giờ là substring literal có escape (`%`/`_` người dùng gõ sẽ không còn là wildcard) — đúng ý nghĩa ô tìm kiếm, nhưng là thay đổi hành vi với các query chứa ký tự đó.
- Truy vấn không dấu (`kiem tra`, `khac phuc`) vẫn 0 kết quả: fix giữ nguyên accent-sensitive như hành vi đúng cũ và như board client; strip dấu là thay đổi semantics ngoài triệu chứng hoa/thường + có dấu, không khẳng định trong báo cáo này là đã hỗ trợ.
- `İ` (I có chấm, U+0130) fold mặc định thành `i` + combining dot nên không khớp `i` thường — hành vi Unicode mặc định, không thuộc tiếng Việt/ASCII trong triệu chứng.
- Sắp xếp theo tiêu đề (`LOWER(t.title)` trong sort map) vẫn ASCII-only — chỉ ảnh hưởng thứ tự hiển thị, không ảnh hưởng tìm thấy/không tìm thấy, ngoài phạm vi triệu chứng.

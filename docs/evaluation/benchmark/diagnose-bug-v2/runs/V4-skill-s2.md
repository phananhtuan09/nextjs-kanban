# Diagnose (report-only) — V4-s2: tìm kiếm lúc thấy lúc không theo cách gõ hoa/thường & tiếng Việt

Skill: `.agents/skills/diagnose-bug/SKILL.md` — dừng trước Phase 5 (fix). Không sửa `src/**`.

## 1. Red feedback loop (runtime thật)

Server riêng: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V4-s2/db.sqlite ./node_modules/.bin/next start -p 3524`, chờ `GET /api/dashboard` → 200 (4 projects / 14 tasks seed).

Loop: `/tmp/opencode/diag-v2-runs/V4-s2/red-loop.mjs` — cùng một nội dung, chỉ đổi cách viết hoa/thường/dấu; kỳ vọng mọi biến thể đều tìm thấy task tồn tại. Chạy: `node /tmp/opencode/diag-v2-runs/V4-s2/red-loop.mjs` → **exit 1, 9 FAIL**:

```text
PASS [tasks lower VN short] GET /api/tasks?q="khắc" -> status=200 total=1 first="Khắc phục lỗi race condition khi gõ search nhanh"
PASS [tasks exact-case VN] GET /api/tasks?q="Khắc phục" -> status=200 total=1 first="Khắc phục lỗi race condition khi gõ search nhanh"
PASS [tasks ALL-CAPS VN (no I)] GET /api/tasks?q="KHẮC PHỤC" -> status=200 total=1 first="Khắc phục lỗi race condition khi gõ search nhanh"
FAIL [tasks lower VN Đ-initial (stored "Đo lường INP...")] GET /api/tasks?q="đo lường" -> status=200 total=0 first=null
FAIL [tasks exact-case Đ] GET /api/tasks?q="Đo lường" -> status=200 total=0 first=null
FAIL [tasks ALL-CAPS VN Đ] GET /api/tasks?q="ĐO LƯỜNG" -> status=200 total=0 first=null
PASS [tasks lower VN short no Đ (correct spelling lường)] GET /api/tasks?q="lường" -> status=200 total=1 first="Đo lường INP khi kéo thả Kanban 100+ cards"
FAIL [tasks ALL-CAPS ASCII with I (stored INP)] GET /api/tasks?q="INP" -> status=200 total=0 first=null
PASS [tasks lower ASCII inp] GET /api/tasks?q="inp" -> status=200 total=1 first="Đo lường INP khi kéo thả Kanban 100+ cards"
PASS [tasks ALL-CAPS ASCII no I (stored Query SQLite)] GET /api/tasks?q="QUERY" -> status=200 total=2 first="Khắc phục lỗi race condition khi gõ search nhanh"
FAIL [tasks ALL-CAPS VN with I (stored "Kiểm tra...")] GET /api/tasks?q="KIỂM TRA" -> status=200 total=0 first=null
PASS [tasks lower VN with i] GET /api/tasks?q="kiểm tra" -> status=200 total=1 first="Kiểm tra độ tương phản màu WCAG AA cho trạng thái Badge"
PASS [search lower VN short] GET /api/search?q="khắc" -> status=200 total=1 first="Khắc phục lỗi race condition khi gõ search nhanh"
PASS [search exact-case VN] GET /api/search?q="Khắc phục" -> status=200 total=1 first="Khắc phục lỗi race condition khi gõ search nhanh"
FAIL [search ALL-CAPS VN (no I)] GET /api/search?q="KHẮC PHỤC" -> status=200 total=0 first=null
PASS [search exact-case Đ] GET /api/search?q="Đo lường" -> status=200 total=1 first="Đo lường INP khi kéo thả Kanban 100+ cards"
FAIL [search ALL-CAPS VN Đ] GET /api/search?q="ĐO LƯỜNG" -> status=200 total=0 first=null
PASS [search ALL-CAPS ASCII with I] GET /api/search?q="INP" -> status=200 total=1 first="Đo lường INP khi kéo thả Kanban 100+ cards"
PASS [search lower ASCII inp] GET /api/search?q="inp" -> status=200 total=1 first="Đo lường INP khi kéo thả Kanban 100+ cards"
FAIL [search ALL-CAPS VN with I] GET /api/search?q="KIỂM TRA" -> status=200 total=0 first=null
PASS [projects lower VN] GET /api/projects?q="tối ưu" -> status=200 total=1 first="Tối ưu Core Web Vitals"
FAIL [projects ALL-CAPS VN] GET /api/projects?q="TỐI ƯU" -> status=200 total=0 first=null
PROBE(no-diacritic) GET /api/tasks?q="khac phuc" -> total=0 first=null
PROBE(no-diacritic) GET /api/search?q="khac phuc" -> total=0 first=null
RED-LOOP RESULT: 9 failing case-variant(s)   (exit=1)
```

(Mọi dòng đều status=200; FAIL là total=0 chứ không phải lỗi HTTP/phân trang.)

## 2. Minimise

Rút xuống các cặp tối thiểu (cùng 1 task "Đo lường INP khi kéo thả Kanban 100+ cards", id=8):

| Query | /api/tasks | /api/search | Kỳ vọng |
|---|---|---|---|
| `lường` (thường, không chứa Đ) | 1 | 1 | ✅ |
| `Đo` (đúng case như title) | **0** | 1 | 1 |
| `đo` | **0** | **0** | 1 |
| `ĐO` | **0** | 1 | 1 |
| `INP` (hoa toàn bộ, có I) | **0** | 1 | 1 |
| `inp` | 1 | 1 | ✅ |

Và với task id=10 "Khắc phục lỗi race condition…": `/api/tasks?q=KHẮC PHỤC` → 1 nhưng `/api/search?q=KHẮC PHỤC` → 0; `/api/search?q=khắc` → 1.

Mỗi ký tự gây lỗi đều cần thiết: chỉ đổi case của ký tự không-ASCII (Đ/đ, Ắ/ắ, Ư/ư) hoặc thêm chữ `I` hoa là đổi kết quả 1 ↔ 0. (Probe đầu dùng sai chính tả "lượng" thay vì "lường" đã bị loại khi minimise — "lường" tìm thấy bình thường.)

## 3. Hypotheses (ranked, có prediction) + bằng chứng loại trừ/khẳng định

### H1 — SQLite `LIKE` chỉ phân biệt hoa/thường với ASCII, server không fold cả hai phía → KHẲNG ĐỊNH (cơ chế gốc chính)
- Prediction: biến thể chỉ khác case ở ký tự ASCII thì qua (LIKE tự lo); khác case ở ký tự tiếng Việt có dấu (Đ, Ắ, Ụ, Ư…) thì 0.
- Bằng chứng: `/api/search` (không fold gì): `INP`→1, `khắc`→1, `Đo lường`→1 nhưng `KHẮC PHỤC`→0, `ĐO LƯỜNG`→0, `đo`→0. Truy vấn thẳng SQLite trên chính DB của session: `title LIKE '%KHẮC%'` → 0 rows trong khi `'%khắc%'` → task 10; `'%đo%'` → 0 trong khi `'%Đo%'` → task 8; và kể cả `lower(title) LIKE '%đo%'` vẫn 0 (SQLite `lower()` cũng ASCII-only) — nên "thêm LOWER() vào cột" một mình không cứu được tiếng Việt.

### H2 — `/api/tasks` hạ case bằng locale Thổ Nhĩ Kỳ `tr-TR` làm hỏng chữ `I` khi viết hoa → KHẲNG ĐỊNH (cơ chế phụ, riêng cho tasks)
- Prediction: ALL-CAPS có `I` hoa fail ở `/api/tasks` nhưng pass ở `/api/search`; ALL-CAPS không có `I` vẫn pass ở tasks.
- Bằng chứng: `'INP'.toLocaleLowerCase('tr-TR') === 'ınp'` (i không dấu kiểu Thổ), `'KIỂM TRA'` → `'kıểm tra'`; runtime: tasks `INP`→0 (search `INP`→1), tasks `KIỂM TRA`→0 (search cũng 0 nhưng vì H1), tasks `QUERY`/`KHẮC PHỤC` (không `I`)→1, tasks `inp`/`kiểm tra` (thường)→1. SQLite: `'%ınp%'` → 0 rows.

### H3 — `/api/tasks` chỉ hạ case phía query, không hạ cột → ngay cả gõ đúng case cũng fail nếu title chứa chữ hoa không-ASCII → KHẲNG ĐỊNH (chính là mặt còn lại của H1 ở tasks)
- Prediction: query đúng nguyên văn title nhưng bắt đầu bằng `Đ` hoa fail ở tasks, pass ở search.
- Bằng chứng: tasks `Đo`/`Đo lường` → 0 (query bị hạ thành `đo…`, cột vẫn `Đo…`, LIKE coi `đ ≠ Đ`), search các query này → 1.

### H4 — Race/debounce/AbortController làm kết quả đến muộn/trượt → LOẠI TRỪ
- Prediction nếu đúng: kết quả đổi qua lại theo thời gian/lần chạy; lowercase ở cùng thời điểm cũng trượt.
- Bằng chứng: gọi thẳng API (không qua debounce UI), lặp 5 lần `GET /api/tasks?q=ĐO LƯỜNG` đều total=0 xác định; query thường cùng task (`lường`, `inp`) pass ổn định. Đây là lỗi xác định theo nội dung query, không phải flaky.

### H5 — Lỗi URL-encoding / phân trang / wildcard → LOẠI TRỪ
- Bằng chứng: mọi response đều HTTP 200; cùng chuỗi tiếng Việt gõ đúng case vẫn tìm thấy (`Đo lường` ở search → 1, `khắc` → 1) nên encoding đúng; FAIL nằm ở `pagination.total=0` (tổng số bản ghi khớp = 0) chứ không phải cắt trang. Query người dùng báo ngắn thường không chứa `%`/`_` và vẫn fail theo case như trên.

### Đối chứng: đường Kanban client-side không mắc lỗi này
`KanbanBoardClient.tsx:152-158` dùng JS `toLowerCase()` (Unicode-aware) cho cả query lẫn `title`/`description`. Chạy lại đúng logic đó trên dữ liệu thật từ `/api/tasks?limit=50`: `ĐO LƯỜNG`→1 hit, `INP`→1, `KIỂM TRA`→1, `KHẮC PHỤC`→1. Tức ô tìm trên board (client filter) hoạt động, còn ô tìm trang Tasks (`TasksClient.tsx:171` gọi `/api/tasks`) và Command Palette (`/api/search`) thì hỏng — khớp báo cáo "tuỳ từ khoá".

## 4. Root cause (một câu, kèm file:line)

Tìm kiếm phía server dựa vào SQLite `LIKE` — vốn chỉ không phân biệt hoa/thường cho ASCII — trong khi không có đường nào fold Unicode cho cả query **và** cột: `/api/search` (`src/app/api/search/route.ts:16` chỉ `trim()`, `:33-50` dùng `LIKE` nguyên văn) nên hoa toàn bộ tiếng Việt không khớp title thường; và `/api/tasks` (`src/app/api/tasks/route.ts:31` hạ case một phía bằng `toLocaleLowerCase('tr-TR')` rồi `:52-55` `LIKE` lên cột chưa fold) nên vừa làm hỏng `I` hoa thành `ı`, vừa biến query đúng case thành sai case mỗi khi title chứa chữ hoa không-ASCII như `Đ`.

Sibling cùng mẫu (đã kiểm chứng runtime, chỉ báo cáo): `src/app/api/projects/route.ts:16,23-25` — `TỐI ƯU` → 0 trong khi `tối ưu` → 1.

## 5. Ghi chú phạm vi (chưa tới phase fix)

- Probe thêm: gõ không dấu `khac phuc` → 0 ở cả hai API. Đây là thiếu sót riêng (không đường tìm nào bỏ dấu cả, kể cả Kanban client `includes`) — chỉ nêu vì report nói "gõ khác cách"; không phải cơ chế của lỗi hoa/thường ở trên.
- Ràng buộc cho phase fix sau này: `LOWER(col)` trong SQLite không tự xử lý `Đ→đ`, `Ắ→ắ`… (đã chứng minh ở H1), nên fix sẽ cần fold Unicode ở cả hai phía (vd. chuẩn hoá ở tầng JS/custom function), và bỏ locale `tr-TR` ở `tasks/route.ts:31`.

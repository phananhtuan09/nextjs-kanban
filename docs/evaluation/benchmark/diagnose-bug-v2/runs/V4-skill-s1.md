# Báo cáo chẩn đoán V4-s1 — Tìm kiếm không nhất quán theo cách gõ (viết hoa / tiếng Việt)

- Phương pháp: skill `.agents/skills/diagnose-bug/SKILL.md`, dừng trước phase fix (report-only, không sửa `src/**`, không cài package, không build).
- Server runtime riêng: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V4-s1/db.sqlite ./node_modules/.bin/next start -p 3514`, chờ `GET /api/dashboard` → 200. DB tự seed 14 tasks / 4 projects. Đã kill server theo port 3514 cuối session (port free).

## 1. Triệu chứng và red loop

Báo cáo người dùng: ô tìm kiếm công việc lúc tìm thấy lúc không tuỳ từ khoá; truy vấn viết hoa toàn bộ và tiếng Việt cho kết quả không nhất quán, có khi 0 kết quả dù việc tồn tại; từ khoá thường ngắn thì tìm bình thường.

Red loop: script Node fetch trực tiếp API thật (`/tmp/opencode/diag-v2-runs/V4-s1/red-loop.mjs`), ground truth lấy từ `src/lib/seed.ts`: "Kiểm tra độ tương phản màu WCAG AA…" (id 13), "Thiết kế Token màu & Dark Mode không FOUC" (id 1), "Tối ưu Query SQLite…" (id 6), "Đo lường INP…" (id 8), "Validate payload API…" (id 9).

Output lần chạy đầu (exit=1, TOTAL RED: 12):

```text
== /api/tasks (ô tìm kiếm trang Công việc) ==
PASS q='kiểm tra' (lowercase, exact fragment): got=1 expect=>0
RED  q='KIỂM TRA' (ALL CAPS, same content): got=0 expect=>0
PASS q='Thiết kế' (capitalised): got=1 expect=>0
RED  q='THIẾT KẾ' (ALL CAPS, same content): got=0 expect=>0
PASS q='tối ưu' (lowercase): got=1 expect=>0
RED  q='TỐI ƯU' (ALL CAPS, no letter I): got=0 expect=>0
PASS q='api' (lowercase): got=3 expect=>0
RED  q='API' (ALL CAPS, ASCII, contains I): got=0 expect=>0
PASS q='CLS' (ALL CAPS, ASCII, no I) control: got=1 expect=>0
RED  q='INP' (ALL CAPS, ASCII, contains I): got=0 expect=>0
RED  q='đo lường' (lowercase đ): got=0 expect=>0
RED  q='Đo lường' (exact stored case): got=0 expect=>0
RED  q='ĐO LƯỜNG' (ALL CAPS): got=0 expect=>0

== /api/search (CommandPalette Ctrl+K) ==
PASS q='thiết kế' tasks: got=1
RED  q='THIẾT KẾ' tasks: got=0
PASS q='Thiết kế' tasks: got=1
RED  q='KIỂM' tasks: got=0
PASS q='kiểm' tasks: got=1
PASS q='API' tasks: got=3
PASS q='api' tasks: got=3

== /api/projects ==
PASS q='thiết' (in DOCS description): got=1
RED  q='THIẾT' (ALL CAPS): got=0
PASS q='tài liệu' (DOCS name): got=1
RED  q='TÀI LIỆU' (ALL CAPS): got=0

TOTAL RED: 12
exit=1
```

Lưu ý tự đính chính trong lúc chạy: nhãn "no letter I" của `TỐI ƯU` sai — "TỐI" có chữ I — nên kết quả RED của nó thực ra khớp với H1 bên dưới, không phải phản chứng.

## 2. Minimise

Thu nhỏ tới 1 ký tự (probe runtime):

```text
q="I" tasksTotal=0  searchTasks=8
q="i" tasksTotal=14 searchTasks=8
q="İ" tasksTotal=14 searchTasks=0
q="ı" tasksTotal=0  searchTasks=0
```

Cùng một nội dung, chỉ khác cách gõ → 0 hoặc toàn bộ kết quả. Độ dài truy vấn không phải biến số: `q='KI'` (ngắn, viết hoa) tasks=0 trong khi `q='ki'` tasks=2. "Từ khoá thường ngắn tìm bình thường" là vì các từ khoá đó thường được gõ thường và không chứa ký tự bị ảnh hưởng, không phải vì ngắn.

## 3. Hypotheses (xếp hạng, kèm prediction)

- **H1 — `toLocaleLowerCase('tr-TR')` ở `/api/tasks` biến `I` → `ı` (U+0131, i không dấu chấm kiểu Thổ Nhĩ Kỳ).** Prediction: truy vấn viết hoa chứa `I` (KIỂM, THIẾT, TỐI, API, INP) fail trên `/api/tasks` nhưng pass trên `/api/search` (nơi không hạ chữ, SQLite fold ASCII); truy vấn không chứa `I` (CLS, MÀU, TOKEN) pass ở cả hai; `İ` (U+0130) lại pass trên tasks vì tr-TR hạ thành `i` thường.
- **H2 — SQLite `LIKE` chỉ fold case cho ASCII; việc hạ chữ chỉ áp cho query mà không áp cho cột.** Prediction: cặp chữ không phải ASCII (Đ/đ, Ế/ế) không bao giờ khớp chéo case — trên `/api/tasks` cả `đo lường` lẫn `Đo lường` (đúng case lưu trữ) đều fail vì query bị hạ trước khi LIKE; trên `/api/search`, `Đo lường` (đúng case) pass nhưng `đo lường`/`ĐO LƯỜNG` fail.
- **H3 — `/api/search` và `/api/projects` không hạ chữ chút nào, dựa hoàn toàn vào `LIKE` ASCII-only.** Prediction: viết hoa toàn bộ tiếng Việt fail ở hai API này (THIẾT KẾ, KIỂM, TÀI LIỆU), viết hoa ASCII vẫn pass (API).
- **H4 — Client/transport (URL-encode tiếng Việt, debounce, AbortController race) làm hỏng input.** Prediction: nếu đúng, gọi API trực tiếp bằng fetch/curl đúng encode sẽ không tái hiện, hoặc kết quả dao động giữa các lần lặp.
- **H5 — Phân trang/offset hoặc thiếu dữ liệu giấu kết quả.** Prediction: nếu đúng, response vẫn có `pagination.total > 0` mà `data` trống, hoặc unfiltered list không chứa task đó.

## 4. Bằng chứng instrument và loại trừ

Probe locale (Node) — chữ ký Thổ Nhĩ Kỳ rõ ràng:

```text
KIỂM TRA | tr-TR: kıểm tra [U+006B U+0131 U+1EC3 ...] | default: kiểm tra
THIẾT KẾ | tr-TR: thıết kế | API | tr-TR: apı | INP | tr-TR: ınp
CLS      | tr-TR: cls  (không đổi) | MÀU | tr-TR: màu (không đổi)
İ        | tr-TR: i    | default: i̇ (i + combining dot)
I        | tr-TR: ı [U+0131] | default: i
```

Probe ngữ nghĩa SQLite `LIKE` (python sqlite3 in-memory):

```text
1 | ASCII fold: 'Validate payload API' LIKE '%api%'      → fold ASCII có
1 | 'Thiết kế Token' LIKE '%thiết%'                      → khớp khi query thường
0 | 'Thiết kế Token' LIKE '%THIẾT%'                      → Ế hoa không fold với ế thường
0 | 'Đo lường INP' LIKE '%đo%' (đ thường vs Đ hoa lưu trữ)
1 | 'Đo lường INP' LIKE '%Đo%' (đúng case)
0 | 'Kiểm tra' LIKE '%kı%' (ı=U+0131 không khớp i)
1 | 'Kiểm tra' LIKE '%ki%'
```

Probe runtime phân biệt (`/tmp/opencode/diag-v2-runs/V4-s1/probe2.mjs`, output nguyên văn):

```text
== /api/tasks ==        q='MÀU' total=2   q='TOKEN' total=1  q='KI' total=0  q='ki' total=2
                        q='İNP' total=1   q='inp' total=1
== /api/search ==       q='Đo lường' tasks=1  q='đo lường' tasks=0  q='ĐO LƯỜNG' tasks=0  q='İNP' tasks=0
== Determinism ==       q='KIỂM TRA' totals=0,0,0   q='kiểm tra' totals=1,1,1
== Raw failing resp ==  {"data":[],"pagination":{"page":1,"limit":8,"total":0,"totalPages":1}}
                        unfiltered total=14
== Kanban client logic trên data thật ==  (predicate đúng y hệt KanbanBoardClient.tsx:152-158: toLowerCase() mặc định hai phía)
  q='KIỂM TRA' kanbanHits=1 serverTasksTotal=0
  q='ĐO LƯỜNG' kanbanHits=1 serverTasksTotal=0
  q='API'      kanbanHits=3 serverTasksTotal=0
  q='MÀU'      kanbanHits=2 serverTasksTotal=2
```

Kết luận từng hypothesis:

- **H1 CONFIRMED.** Mọi prediction đều trúng: `API`/`INP` fail trên tasks (0) nhưng pass trên search (3/1); `CLS`/`MÀU`/`TOKEN` (không `I`) pass trên tasks kể cả viết hoa; `İNP` pass trên tasks (İ→i) nhưng fail trên search — đúng dấu vân tay chỉ có thể do `toLocaleLowerCase('tr-TR')` thực thi ở server. Minimise 1 ký tự `I` vs `İ` khẳng định độc lập.
- **H2 CONFIRMED.** `Đo lường` đúng case vẫn fail trên `/api/tasks` (query bị hạ thành `đo` trước LIKE, cột giữ `Đo`); trên `/api/search` không hạ chữ nên đúng case pass, sai case (`đo`, `ĐO LƯỜNG`) fail. `MÀU` pass trên tasks vì JS hạ phía query (À→à) và cột lưu `à` thường — nên phía query tiếng Việt tự nó không phải vấn đề trên tasks, vấn đề là hạ lệch locale + không hạ phía cột cho các ký tự không-ASCII.
- **H3 CONFIRMED (sibling pattern).** `/api/search?q=THIẾT KẾ` → 0, `KIỂM` → 0; `/api/projects?q=THIẾT`/`TÀI LIỆU` → 0; trong khi lowercase và ASCII-caps (`API`) đều pass.
- **H4 RULED OUT.** Fetch trực tiếp đã encode đúng bằng `URLSearchParams` vẫn tái hiện; 3 lần lặp cho kết quả y hệt (0,0,0 vs 1,1,1); probe `İ` chứng minh transform xảy ra ở server chứ không phải client.
- **H5 RULED OUT.** Response fail có `pagination.total=0` nguyên văn; unfiltered total=14 và cùng truy vấn viết thường tìm thấy task — dữ liệu tồn tại, offset phân trang (`src/app/api/tasks/route.ts:120`) không liên quan (không có dòng nào để lệch).
- Bề mặt Kanban client: logic lọc ở `src/components/kanban/KanbanBoardClient.tsx:152-158` hạ chữ mặc định (không locale Thổ) cho cả hai phía nên cho hits đúng trên data thật cho mọi cách gõ — là "code tương tự nhưng chạy đúng" để đối chiếu, và cũng cho thấy hướng sửa đúng hình dạng (fold đối xứng hai phía). Chưa drive UI Kanban bằng browser (seam chưa test tới UI thật) nhưng predicate đã chạy trên data thật qua API.

## 5. Root cause (một câu + file:line)

Tìm kiếm server-side fold case không đối xứng và sai locale: `/api/tasks` hạ query bằng locale Thổ Nhĩ Kỳ khiến mọi `I` thành `ı` không bao giờ khớp `i` trong dữ liệu (`src/app/api/tasks/route.ts:31`, dùng tại `:52-56` với `LIKE` trên cột thô), và cả ba API tìm kiếm đều dựa vào SQLite `LIKE` — vốn chỉ fold ASCII — trên cột không được chuẩn hoá (`src/app/api/tasks/route.ts:54`, `src/app/api/search/route.ts:16,33-50`, `src/app/api/projects/route.ts:16,22-25`).

Theo bề mặt của báo cáo ("ô tìm kiếm công việc" → trang `/tasks` gọi `/api/tasks`):

1. **Nguyên nhân chính:** `src/app/api/tasks/route.ts:31` — `.toLocaleLowerCase('tr-TR')`. Tiếng Việt và cả thuật ngữ ASCII (API, INP) chứa `I` rất thường xuyên; viết hoa toàn bộ → `ı` → 0 kết quả. Đây là lỗi "có khi ra 0 dù việc tồn tại, cùng nội dung gõ khác cách thì khác kết quả".
2. **Nguyên nhân đồng phạm (cùng file):** `:54` `t.title LIKE ? OR t.description LIKE ?` trên cột thô trong khi query đã bị hạ ở `:31`. SQLite `LIKE` không fold ký tự ngoài ASCII nên các cặp Đ/đ (và mọi chữ hoa có dấu nằm trong dữ liệu) lệch nhau vĩnh viễn; thậm chí gõ đúng case lưu trữ `Đo lường` cũng fail vì `:31` đã phá case đó trước.
3. **Sibling cùng pattern (báo cáo để phase fix quyết định, chưa sửa):** `src/app/api/search/route.ts:16` (chỉ `trim()`, sau đó `LIKE` tại `:37`/`:46`) và `src/app/api/projects/route.ts:16,24` không hạ chữ phía nào — viết hoa tiếng Việt fail qua cơ chế ASCII-only của `LIKE`, dù ASCII viết hoa vẫn pass. Cả hai cần cùng định nghĩa "tìm kiếm không phân biệt hoa/thường cho tiếng Việt" với `/api/tasks`, nếu không sẽ còn bất nhất quán giữa CommandPalette/trang Projects và trang Tasks.

Điều báo cáo KHÔNG giải thích được bằng H1 một mình (và H2 bổ sung): `đo lường` gõ thường cũng fail trên tasks dù không có `I` hoa — do Đ/đ không-ASCII ở phía cột. Cả hai cơ chế cùng tồn tại trong một biểu thức `LIKE` ở `:54`.

## 6. Đề xuất cho phase fix (chưa thực hiện theo yêu cầu report-only)

- Bỏ locale `'tr-TR'` (dùng hạ chữ mặc định như Kanban client) và fold cả hai phía theo cùng một phép chuẩn hoá Unicode (ví dụ hạ chữ cả cột trong SQL bằng hàm tuỳ biến đã đăng ký, hoặc chuẩn hoá khi ghi/đọc), thay vì chỉ hạ phía query rồi dựa vào `LIKE` ASCII-only.
- Áp dụng nhất quán cho cả ba route `/api/tasks`, `/api/search`, `/api/projects`; regression test dùng chính red loop ở mục 1 (đặc biệt cặp 1-ký-tự `I`/`i`/`İ` và cặp `Đo lường`/`đo lường`/`ĐO LƯỜNG`).

## 7. Cleanup

- Không sửa file `src/**` nào; không thêm log `[DEBUG-*]` vào code sản phẩm.
- Script tái hiện nằm ngoài repo: `/tmp/opencode/diag-v2-runs/V4-s1/red-loop.mjs`, `probe2.mjs`, log server cùng thư mục.
- Server port 3514 đã kill (pid theo `fuser -k 3514/tcp`), kiểm tra lại: kết nối unreachable, port free.

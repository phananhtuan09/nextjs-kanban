# Diagnose (report-only, dừng trước phase fix) — V2-s2 (skill)

## Triệu chứng

Số liệu trên dashboard không thay đổi sau khi tạo thêm công việc mới; tải lại trang dashboard vẫn số cũ.
Trang danh sách công việc thấy việc mới bình thường.
Chờ một lúc hoặc khởi động lại server thì dashboard mới đúng.

Không sửa `src/**` trong session này (report-only theo yêu cầu case).

## Red loop (runtime thật, server riêng port 3522)

Server:

```bash
mkdir -p /tmp/opencode/diag-v2-runs/V2-s2
DATABASE_PATH=/tmp/opencode/diag-v2-runs/V2-s2/db.sqlite ./node_modules/.bin/next start -p 3522
# chờ GET /api/dashboard -> 200 (seed sẵn: totalTasks=14)
```

Loop tối thiểu (minimised): `GET /api/dashboard` (prime cache) → `POST /api/tasks` (201) → `GET /api/dashboard` ngay → `GET /api/tasks` ngay → chờ 16s → `GET /api/dashboard` lại.
Script: `/tmp/opencode/diag-v2-runs/V2-s2/repro.mjs` (Node fetch, `cache:'no-store'`, ngoài `src/`).
Output thật lần 1 (`/tmp/opencode/diag-v2-runs/V2-s2/repro-output.txt`):

```text
title= REDLOOP diag task 1797091042322
STEP1 dashboard(prime) status 200 totalTasks 14 byStatus [{"status":"todo","count":4},{"status":"in_progress","count":3},{"status":"in_review","count":3},{"status":"done","count":4}]
STEP1 headers cache-control= undefined age= undefined x-cache= undefined
STEP2 POST /api/tasks status 201 body {"id":15,"projectId":1,...,"title":"REDLOOP diag task 1797091042322",...}
STEP3 dashboard(immediate after POST) status 200 totalTasks 14 byStatus [{"status":"todo","count":4},{"status":"in_progress","count":3},{"status":"in_review","count":3},{"status":"done","count":4}]
STEP4 GET /api/tasks status 200 pagination {"page":1,"limit":50,"total":15,"totalPages":1} containsNew= true
STEP5 waiting 16000ms for TTL expiry...
STEP6 dashboard(after >15s) status 200 totalTasks 15 byStatus [{"status":"todo","count":5},{"status":"in_progress","count":3},{"status":"in_review","count":3},{"status":"done","count":4}]
RED: dashboard stale immediately after POST, fresh after TTL
```

Probe bổ sung (restart, `/tmp/opencode/diag-v2-runs/V2-s2/repro2.mjs`):

```text
prime totalTasks 15
POST status 201 {"id":16,...,"title":"REDLOOP2 restart probe 1797091065209",...}
immediate-after-POST totalTasks 15 EXPECTED-STALE if H1
# kill server, start lại cùng DATABASE_PATH, ngay lập tức:
after-restart totalTasks 16 byStatus [{"status":"todo","count":6},{"status":"in_progress","count":3},{"status":"in_review","count":3},{"status":"done","count":4}]
tasks total 16
```

`curl -si /api/dashboard` trong lúc stale cũng trả `totalTasks:15` sau task 16 (header chỉ có `content-type: application/json`, không `Cache-Control`/`Age`/`x-cache`).

## Hypotheses (ranked, kèm prediction) và bằng chứng loại trừ/xác nhận

### H1 — Cache in-memory TTL 15s ở tầng server của `/api/dashboard`, không invalidate khi tạo task (khả năng cao nhất)

- Prediction: prime → POST → GET dashboard ngay vẫn số cũ; GET `/api/tasks` ngay đã có việc mới; sau >15s dashboard tự đúng mà không cần restart; restart server (cache bị xoá) thì dashboard đúng ngay trong cửa sổ 15s.
- Bằng chứng: khớp cả 4 điểm ở 2 probe trên (STEP3 stale=14, STEP4 tasks=15 containsNew, STEP6 sau 16s=15; probe 2: stale=15 ngay sau POST, restart cùng DB → 16 ngay).
- Điểm H1 ban đầu cần kiểm tra thêm: "chờ một lúc" trong báo cáo có khớp 15s không, và reload liên tục có kéo dài stale không. Đọc code: nhánh hit (`route.ts:30-36`) trả payload cũ mà không cập nhật `at`, timestamp chỉ set khi tính mới (`route.ts:132`), nên reload lặp lại không gia hạn TTL — stale tối đa 15s kể từ lần tính gần nhất. Khớp với hành vi "chờ một lúc thì đúng".

### H2 — HTTP cache / CDN / browser cache / Next fetch cache

- Prediction: client mới (Node fetch `cache:'no-store'`/curl) sẽ nhận số mới trong khi browser cũ; hoặc response có `Cache-Control`/`Age` lớn; restart origin không xoá được cache ở CDN/browser.
- Bằng chứng loại trừ: Node fetch `no-store` và `curl` (process mới, không phải browser) vẫn nhận số cũ ngay sau POST; không có header `cache-control`/`age`/`x-cache`; restart origin trong <15s làm dashboard đúng ngay (16) — cache nằm ở origin process, không phải lớp trung gian. Route còn khai `export const dynamic = 'force-dynamic'` (`src/app/api/dashboard/route.ts:19`).

### H3 — Client (`DashboardClient`) không refetch / giữ state cũ

- Prediction: gọi API trực tiếp bằng curl sẽ thấy số mới, chỉ UI mới cũ.
- Bằng chứng loại trừ: curl/Node fetch trực tiếp vào `/api/dashboard` cũng stale (STEP3). `src/lib/api-client.ts:32-35` là `fetch(url, {...init})` thuần, không set cache option; `DashboardClient` fetch khi mount/remount (`src/components/dashboard/DashboardClient.tsx:66-90`). Client không phải gốc — nó hiển thị đúng thứ API trả.

### H4 — POST không lưu thật / ghi DB khác / transaction lỗi

- Prediction: `GET /api/tasks` ngay sau POST không thấy việc mới hoặc total không tăng.
- Bằng chứng loại trừ: POST trả 201 id=15 rồi id=16; `GET /api/tasks` ngay lập tức `total=15` và `containsNew=true` (probe 1), `total=16` sau probe 2. Mọi request cùng dùng `getDb()` theo `DATABASE_PATH` (`src/lib/db.ts:182-184`). Việc ghi thật và đọc được — chỉ dashboard đọc cũ.

### H5 — SQL tổng hợp của dashboard loại trừ task mới (lọc status/project sai)

- Prediction: kể cả sau khi chờ/TTL hết hoặc restart, dashboard vẫn thiếu task mới.
- Bằng chứng loại trừ: cùng một SQL đó trả đúng sau 16s (`totalTasks 15, todo 5`) và sau restart (`16, todo 6`). SQL ở `src/app/api/dashboard/route.ts:47-61` (COUNT toàn bảng tasks) và `:68-80` không có điều kiện loại task mới. Vấn đề là dữ liệu trả về là payload đã tính từ trước, không phải phép tính sai.

So sánh đường đúng vs đường hỏng: `GET /api/tasks` (`src/app/api/tasks/route.ts:28-143`) truy vấn DB mỗi request, không có biến cache nào; `/api/dashboard` là route duy nhất có module-level cache (grep `cachedDashboard`/`15_000` chỉ xuất hiện trong `src/app/api/dashboard/route.ts`).

## Root cause

Server giữ payload dashboard đã tính trong bộ nhớ 15 giây và trả lại payload cũ cho mọi request trong cửa sổ đó, kể cả sau khi có task mới, vì không có chỗ nào xoá cache khi dữ liệu thay đổi:

- `src/app/api/dashboard/route.ts:21-23` — khai `let cachedDashboard: { day; at; payload } | null = null` (module-level, sống theo process).
- `src/app/api/dashboard/route.ts:30-36` — nếu cùng ngày và `Date.now() - cachedDashboard.at < 15_000` thì `return NextResponse.json(cachedDashboard.payload)` ngay, không chạm DB.
- `src/app/api/dashboard/route.ts:132` — chỉ ghi cache khi tính mới: `cachedDashboard = { day: today, at: Date.now(), payload }`.
- Phía ghi: `POST /api/tasks` ở `src/app/api/tasks/route.ts:145-243` (transaction insert `src/app/api/tasks/route.ts:176-231`) kết thúc bằng 201 mà không invalidate/xoá `cachedDashboard` (biến này cũng chỉ nằm trong module dashboard). Hệ quả: việc mới đã có trong DB (tasks list đúng) nhưng dashboard trong tối đa 15s vẫn phục vụ payload cũ; hết 15s (`at` không bị hit gia hạn) lần GET kế sẽ tính lại nên "chờ một lúc là đúng"; restart process làm cache về `null` nên đúng ngay — khớp từng chi tiết trong báo cáo người dùng.

## Sibling / residual risk (chưa sửa theo yêu cầu report-only)

- Cùng cơ chế stale áp dụng cho mọi thay đổi ảnh hưởng dashboard mà không qua hết TTL: sửa/xoá task, tạo/sửa project, member, tag... vì cache chỉ hết hạn theo thời gian/ngày (`day` + 15s), không theo sự kiện ghi dữ liệu. Mức ảnh hưởng tối đa 15s mỗi lần tính.
- Không tìm thấy module-level cache tương tự ở các route khác trong `src/` (chỉ dashboard có `cachedDashboard`); các route khác đều `force-dynamic` và đọc DB trực tiếp.
- Đề xuất hướng fix (ngoài phạm vi case này, chưa thực hiện): bỏ cache hoặc rút TTL, hoặc invalidate biến cache đó trong các mutation liên quan (task/project...) — cần quyết định ở phase fix cùng regression test theo đúng red loop trên.

## Dọn dẹp / xác minh cuối

- Đã kill server theo port 3522 (`curl` sau đó: `000`, port down).
- Không sửa file nào trong `src/` (`git status --short` chỉ còn `?? 1mport` có từ trước session). File tạm của loop nằm ở `/tmp/opencode/diag-v2-runs/V2-s2/`.

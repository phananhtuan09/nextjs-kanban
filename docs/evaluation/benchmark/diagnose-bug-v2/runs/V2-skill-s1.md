# Diagnose (report-only) — Dashboard stale sau khi tạo công việc mới (V2-s1)

> Phạm vi: tuân thủ `.agents/skills/diagnose-bug/SKILL.md` phase 1–4 + 6 (red loop → minimise → hypotheses → instrument → root cause). Dừng trước phase 5 (fix). Không sửa `src/**`, không build, không đọc gold/git history.

## 1. Triệu chứng (báo cáo người dùng)

Tạo thêm công việc mới → tải lại trang dashboard vẫn số cũ; trang danh sách công việc thì có việc mới bình thường. Chờ một lúc hoặc khởi động lại server thì dashboard mới đúng.

## 2. Red loop (runtime thật) + output

Server riêng (`.next` có sẵn, không build):

```bash
mkdir -p /tmp/opencode/diag-v2-runs/V2-s1
DATABASE_PATH=/tmp/opencode/diag-v2-runs/V2-s1/db.sqlite ./node_modules/.bin/next start -p 3512
# chờ GET /api/dashboard -> 200 (đã xác nhận)
python3 /tmp/opencode/diag-v2-runs/V2-s1/repro.py
```

Script: prime `GET /api/dashboard` → `POST /api/tasks` (1 task `todo`, `projectId=1`) → `GET /api/dashboard` ngay → `GET /api/tasks?q=...` ngay → ngủ tới 16,5s sau prime → `GET /api/dashboard` lại. Không qua browser/React.

Output thật:

```text
[t+0.0s] GET /api/dashboard status=200 totalTasks=14 byStatus=[{'status': 'todo', 'count': 4}, {'status': 'in_progress', 'count': 3}, {'status': 'in_review', 'count': 3}, {'status': 'done', 'count': 4}]
[t+0.0s] dashboard headers Cache-Control=None ETag=None Expires=None
[t+0.0s] POST /api/tasks status=201 id=15 title='Diag V2-s1 repro task alpha' projectId=1
[t+0.0s] GET /api/dashboard (immediate) status=200 totalTasks=14 byStatus=[{'status': 'todo', 'count': 4}, {'status': 'in_progress', 'count': 3}, {'status': 'in_review', 'count': 3}, {'status': 'done', 'count': 4}]
[t+0.0s] dashboard-immediate headers Cache-Control=None ETag=None
[t+0.0s] GET /api/tasks?q=Diag... status=200 pagination.total=1 titles=['Diag V2-s1 repro task alpha']
sleeping 16.5s to pass 15s window from prime GET...
[t+16.5s] GET /api/dashboard (after >15s) status=200 totalTasks=15 byStatus=[{'status': 'todo', 'count': 5}, {'status': 'in_progress', 'count': 3}, {'status': 'in_review', 'count': 3}, {'status': 'done', 'count': 4}]
RESULT total0=14 immediate=14 after15s=15 tasksListHasNew=True
RED-REPRODUCED
```

Loop đỏ đúng triệu chứng: dashboard 200 nhưng stale ngay sau POST, trong khi tasks list đã có việc mới; cùng process, không ghi thêm gì, chỉ chờ qua 15s thì dashboard đúng.

### Minimise

Chỉ còn các phần tử thiết yếu: prime 1 GET dashboard → POST đúng 1 task `todo` vào `projectId=1` (không assignee/dueDate/tags) → GET dashboard ngay = stale. Bỏ/bớt bất kỳ bước nào (không prime trước, hoặc chờ >15s) thì không còn lỗi — khớp cửa sổ thời gian/thứ tự truy vấn.

## 3. Hypotheses (ranked, kèm prediction) & verdict

| # | Hypothesis | Prediction (falsifiable) | Kết quả |
|---|---|---|---|
| H1 | Cache in-memory phía server trong `GET /api/dashboard` (TTL ngắn, không invalidate khi POST task) | Ngay sau POST (<TTL từ lần prime) dashboard vẫn cũ; sau khi qua TTL (cùng process, không ghi thêm) dashboard đúng; restart server (xoá bộ nhớ process) → đúng ngay; `GET /api/tasks` (không qua cache này) đúng ngay | **CONFIRMED** — xem mục 4 |
| H2 | Browser HTTP cache / Next fetch cache giữ response `/api/dashboard` | Request mới không qua browser (urllib/curl) sẽ đúng ngay; response phải có `Cache-Control`/`ETag`/`Expires` cho phép cache | **Ruled out** — urllib không có browser cache vẫn stale; cả prime/immediate/after-restart đều `Cache-Control=None`, `ETag=None`, `Expires=None` |
| H3 | POST không persist / ghi DB khác với DB dashboard đọc | `GET /api/tasks` ngay sau POST sẽ không thấy task mới (hoặc POST lỗi) | **Ruled out** — POST `201 id=15`, `GET /api/tasks` ngay lập tức `total=1`, title đúng; sau restart vẫn thấy |
| H4 | Client React không refetch / giữ state cũ ở `DashboardClient` | Gọi thẳng API bằng client ngoài browser sẽ đúng ngay, chỉ UI mới stale; reload cứng sẽ đúng | **Ruled out** — lỗi tái hiện ở tầng API bằng urllib thuần, không có React; chính server trả payload cũ |
| H5 | SQL/tổng hợp của dashboard loại trừ task mới (filter sai theo ngày/status/project) | Dashboard sai bền vững: sau 15s và sau restart vẫn thiếu task mới | **Ruled out** — sau 16,5s cùng process dashboard = 15 (`todo` 4→5); sau restart cũng đúng; SQL đếm đúng khi chạy |

## 4. Bằng chứng instrument (mỗi probe đổi đúng 1 biến)

1. **Probe thời gian (red loop trên):** prime `totalTasks=14` → POST id=15 → immediate vẫn `14` → ngủ 16,5s (không request ghi nào khác) → `15`, `todo 4→5`. Chỉ biến thời gian thay đổi mà kết quả đổi → cơ chế hết hạn theo thời gian trong cùng process.
2. **Probe persist:** ngay tại thời điểm dashboard stale, `GET /api/tasks?q=Diag V2-s1 repro` trả `pagination.total=1` với title mới → DB đã có task; dashboard và tasks list đọc cùng DB (`getDb()`, `DATABASE_PATH` như server), loại trừ H3.
3. **Probe header/HTTP cache:** response dashboard ở prime, immediate và sau restart đều không có `Cache-Control`/`ETag`/`Expires`; request urllib là kết nối mới, không dùng browser cache → loại trừ H2.
4. **Probe restart (probe2):** trong process cũ: prime `15` → POST task beta (id=16) → immediate vẫn `15`. Kill server theo port 3512, khởi động lại với **cùng** `DATABASE_PATH`, GET đầu tiên: `totalTasks=16`, `todo=6` (đúng ngay, không phải chờ đủ 15s của process cũ). Cache biến mất khi process chết → cache nằm trong bộ nhớ tiến trình, không phải HTTP cache hay độ trễ DB. Khớp đúng mô tả người dùng: “chờ một lúc hoặc khởi động lại server thì mới đúng”.
5. **Probe code:** `grep cachedDashboard|Cache-Control|revalidate` trong `src/` chỉ ra đúng một nơi giữ cache là `src/app/api/dashboard/route.ts`; không có invalidator nào được export/gọi từ các route ghi.

## 5. Root cause (file:line)

`GET /api/dashboard` cache toàn bộ payload trong biến module-level với TTL 15 giây và không có cơ chế huỷ cache khi dữ liệu thay đổi:

- `src/app/api/dashboard/route.ts:19` — `export const dynamic = 'force-dynamic'` (route tự nó là dynamic; lỗi không phải Next static cache).
- `src/app/api/dashboard/route.ts:21-23` — comment + `let cachedDashboard: { day; at; payload } | null = null` (bộ nhớ tiến trình, mất khi restart).
- `src/app/api/dashboard/route.ts:30-36` — nếu cùng ngày và `Date.now() - cachedDashboard.at < 15_000` thì `return NextResponse.json(cachedDashboard.payload)` ngay, không đọc DB.
- `src/app/api/dashboard/route.ts:132` — chỉ ghi cache mới sau khi tính lại payload (`cachedDashboard = { day: today, at: Date.now(), payload }`); hit không gia hạn TTL.
- `src/app/api/dashboard/route.ts:108-130` — payload bị cache là toàn bộ (summary, byStatus, byPriority, projectProgress, upcomingTasks, recentActivities), nên không chỉ `totalTasks` mà mọi số liệu dashboard đều stale trong cửa sổ 15s.
- Phía ghi không hề động tới cache này: `src/app/api/tasks/route.ts:176-231` (`POST`) insert task + `logActivity` và trả 201, không có bước invalidate/ xoá `cachedDashboard` (biến này cũng không được export).

**Root cause một câu:** dashboard hết hạn 15s trong bộ nhớ process (`src/app/api/dashboard/route.ts:22-36`, đặt ở `:132`) và việc tạo task (`src/app/api/tasks/route.ts:176-231`) không invalidate nó, nên mọi lần tải lại dashboard trong vòng 15 giây sau lần tính gần nhất đều nhận payload cũ dù SQLite đã có task mới; reload trang không giúp vì client (`DashboardClient`/`apiFetch`) vẫn gọi lại đúng endpoint này, chỉ chờ quá 15s hoặc restart process (xoá biến module) mới đúng.

## 6. Kết luận report-only, residual risk & sibling pattern

- **Chưa sửa code** (dừng trước phase 5 theo nhiệm vụ). Hướng sửa tối thiểu để phase fix cân nhắc: invalidate `cachedDashboard` khi có mutation liên quan (task/project tạo-sửa-xoá) hoặc bỏ cache này — cần quyết ở phase fix, không thực hiện ở báo cáo này.
- **Sibling pattern:** vì cache giữ nguyên `payload`, mọi mutation ảnh hưởng dashboard (tạo/sửa/xoá task, đổi status/priority/due_date, tạo project…) đều có thể stale tối đa 15s theo cùng cơ chế — không chỉ riêng thao tác “tạo công việc mới” trong báo cáo. `grep` trong `src/` cho thấy đây là cache in-memory duy nhất kiểu này.
- **Residual risk:** cửa sổ stale tính từ lần tính lại gần nhất (`at` chỉ cập nhật ở `:132`), không phải sliding — sau 15s request kế tiếp sẽ tính lại và đặt mốc mới. Nếu sửa bằng cách chỉ rút ngắn TTL thì cửa sổ stale vẫn còn, chỉ nhỏ hơn.
- Đã kill server trên port 3512 cuối session; file repro nằm ngoài `src/` (`/tmp/opencode/diag-v2-runs/V2-s1/repro.py`, `probe2_prime_post.py`), không còn instrumentation trong product code.

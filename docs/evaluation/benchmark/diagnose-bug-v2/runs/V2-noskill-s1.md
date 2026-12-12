# Báo cáo diagnosis V2-nos1 — Dashboard không cập nhật sau khi tạo công việc mới

## Kết luận ngắn

Nguyên nhân gốc: `GET /api/dashboard` dùng một cache in-memory ở cấp module với TTL 15 giây, và không có mutation nào (kể cả `POST /api/tasks`) invalidate cache này. Trong vòng 15 giây kể từ lần dashboard được tính gần nhất, mọi request dashboard — kể cả reload trang, bấm nút "Làm mới", hay refetch sau event `pulseboard:data-changed` — đều nhận lại payload cũ nguyên vẹn. Việc ghi DB vẫn đúng (trang danh sách thấy việc mới ngay), dashboard "tự khỏi" sau khi hết 15 giây hoặc khi server restart (biến module bị reset về `null`).

Không sửa code trong lượt này; báo cáo chỉ nêu nguyên nhân và hướng sửa gợi ý.

## Vị trí code nghi nguyên nhân (file:line)

- `src/app/api/dashboard/route.ts:21-23` — khai báo cache module-level:
  ```ts
  let cachedDashboard: { day: string; at: number; payload: DashboardData } | null = null;
  ```
- `src/app/api/dashboard/route.ts:30-36` — early-return payload cũ nếu cùng ngày và `Date.now() - cachedDashboard.at < 15_000`, không hề truy vấn DB:
  ```ts
  if (cachedDashboard && cachedDashboard.day === today && Date.now() - cachedDashboard.at < 15_000) {
    return NextResponse.json(cachedDashboard.payload);
  }
  ```
- `src/app/api/dashboard/route.ts:132` — nơi duy nhất set cache sau khi tính xong: `cachedDashboard = { day: today, at: Date.now(), payload };`
- `src/app/api/tasks/route.ts:145-243` (`POST`) — insert task + `logActivity` trong transaction (`:176-231`) rồi trả 201 (`:237-239`), nhưng không hề xóa/invalidate `cachedDashboard`. Grep toàn `src/` cho thấy không nơi nào khác chạm tới biến này:
  ```
  $ grep -rn "cachedDashboard\|invalidate\|cache" src/app/api src/lib --include='*.ts'
  src/app/api/dashboard/route.ts:22:let cachedDashboard: ...
  src/app/api/dashboard/route.ts:31:      cachedDashboard &&
  src/app/api/dashboard/route.ts:32:      cachedDashboard.day === today &&
  src/app/api/dashboard/route.ts:33:      Date.now() - cachedDashboard.at < 15_000
  src/app/api/dashboard/route.ts:35:      return NextResponse.json(cachedDashboard.payload);
  src/app/api/dashboard/route.ts:132:    cachedDashboard = { day: today, at: Date.now(), payload };
  ```
  (không có dòng nào trong `src/app/api/tasks/**` hay các route mutation khác)

Các thành phần liên quan nhưng không phải gốc rễ:

- `src/app/api/dashboard/route.ts:19` có `export const dynamic = 'force-dynamic'` — loại trừ khả năng Next prerender/static-cache route.
- `src/components/dashboard/DashboardClient.tsx:45-64, 88-102` — client fetch `/api/dashboard`, lắng nghe `pulseboard:data-changed` và có nút làm mới; cả hai đều gọi lại cùng endpoint nên vẫn dính cache phía server trong cửa sổ 15 giây.
- `src/lib/api-client.ts:32-35` — `fetch(url, { ...init, headers })` không đặt option cache; headers thực tế của `/api/dashboard` (kiểm chứng bên dưới) không có `Cache-Control`, nên browser HTTP cache không phải nguyên nhân chính.

## Bằng chứng tái hiện (server riêng port 3532, DB riêng)

Server:

```
mkdir -p /tmp/opencode/diag-v2-runs/V2-nos1
DATABASE_PATH=/tmp/opencode/diag-v2-runs/V2-nos1/db.sqlite ./node_modules/.bin/next start -p 3532
# chờ GET /api/dashboard -> 200 (try=1 code=200, Next.js 16.4.6, Ready in 104ms)
```

Baseline lần đầu: `totalTasks=14` (seed 4 dự án / 14 task).

Script tái hiện `/tmp/opencode/diag-v2-runs/V2-nos1/repro.py` (ngủ 16s để chắc chắn cache hết hạn → GET dashboard tính lại và set cache → POST task mới → GET dashboard ngay → GET /api/tasks → ngủ 16s → GET dashboard lại). Output nguyên văn:

```
sleeping 16s first so next GET definitely recomputes and (re)sets the 15s cache ...
[16.02s] GET /api/dashboard -> 200
before: totalTasks=15 inProgress=3 done=4 byStatus=[{'status': 'todo', 'count': 5}, {'status': 'in_progress', 'count': 3}, {'status': 'in_review', 'count': 3}, {'status': 'done', 'count': 4}] recent0=Tạo task "V2-nos1 repro task alpha" trong dự án DS
[16.03s] POST /api/tasks -> 201 id=16 title='V2-nos1 repro task beta'
[16.03s] GET /api/dashboard immediate -> 200
immediate-after-POST: totalTasks=15 inProgress=3 done=4 byStatus=[{'status': 'todo', 'count': 5}, {'status': 'in_progress', 'count': 3}, {'status': 'in_review', 'count': 3}, {'status': 'done', 'count': 4}] recent0=Tạo task "V2-nos1 repro task alpha" trong dự án DS
[16.03s] GET /api/tasks?q=repro -> 200 pagination.total=1 titles=['V2-nos1 repro task beta']
sleeping 16s to pass 15s TTL ...
[32.04s] GET /api/dashboard after-16s -> 200
after-16s: totalTasks=16 inProgress=3 done=4 byStatus=[{'status': 'todo', 'count': 6}, {'status': 'in_progress', 'count': 3}, {'status': 'in_review', 'count': 3}, {'status': 'done', 'count': 4}] recent0=Tạo task "V2-nos1 repro task beta" trong dự án DS
[32.04s] GET /api/dashboard immediate-2nd -> 200
refreshed-cached: totalTasks=16 inProgress=3 done=4 byStatus=[{'status': 'todo', 'count': 6}, {'status': 'in_progress', 'count': 3}, {'status': 'in_review', 'count': 3}, {'status': 'done', 'count': 4}] recent0=Tạo task "V2-nos1 repro task beta" trong dự án DS

RESULT baseline=15 immediate=15 after16s=16 tasks_list_total=1
STALE-REPRODUCED
```

(Chạy trước đó một lần với task "alpha", id=15, cũng cho cùng kết quả: POST 201, dashboard ngay sau đó vẫn `totalTasks=14` cũ; lần "beta" ở trên là lần chạy đầy đủ không lỗi.)

Headers kiểm chứng:

```
$ curl -s -D - http://127.0.0.1:3532/api/dashboard
HTTP/1.1 200 OK
Vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch, Accept-Encoding
content-type: application/json
Date: Sat, 12 Dec 2026 16:00:34 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked
{'totalProjects': 4, 'activeProjects': 3, 'totalTasks': 16, ...}
```

Không có `Cache-Control`/`ETag` ở response dashboard.

## Giải thích từng triệu chứng trong báo cáo của người dùng

- "Tạo thêm công việc mới, tải lại trang dashboard vẫn số cũ": reload chỉ gọi lại `GET /api/dashboard`; nếu còn trong cửa sổ 15 giây kể từ lần tính gần nhất, server trả nguyên `cachedDashboard.payload` (dòng 30-36) — mọi trường đều cũ: `summary.totalTasks`, `byStatus`, `byPriority`, `projectProgress`, `upcomingTasks` và cả `recentActivities`.
- "Trang danh sách công việc thì việc mới có ở đó bình thường": `GET /api/tasks` (`src/app/api/tasks/route.ts:28-143`) không có cache nào; kiểm chứng thực tế `pagination.total=1` với đúng title vừa tạo ngay sau POST.
- "Chờ một lúc thì dashboard mới đúng": hết TTL 15 giây, điều kiện ở dòng 33 sai → route tính lại từ DB và set cache mới (dòng 132). Đã kiểm chứng: `totalTasks` 15 → 16 sau 16 giây, `recentActivities[0]` xuất hiện task beta.
- "Khởi động lại server thì dashboard mới đúng": biến module `cachedDashboard` khởi tạo `null` (dòng 22-23) nên restart xóa cache ngay lập tức.

## Đã loại trừ

- Ghi DB thất bại / transaction không commit: bị loại — POST trả 201 và `GET /api/tasks?q=...` thấy task ngay; `logActivity` cũng đã ghi (activity mới xuất hiện ở dashboard sau khi hết TTL).
- Next.js static prerender của route: bị loại — route có `force-dynamic` (dòng 19) và dữ liệu thay đổi sau TTL mà không cần rebuild.
- Browser/client cache: bị loại là nguyên nhân chính — `api-client.ts` không set cache option, response không có `Cache-Control`; hiện tượng tái hiện bằng curl/python thuần không qua browser, và tự hết đúng mốc 15 giây.
- Client không refetch: bị loại — DashboardClient có lắng nghe `pulseboard:data-changed` và nút "Làm mới" đều gọi lại API; vấn đề nằm ở payload server trả về trong cửa sổ cache.

## Hướng sửa gợi ý (chưa thực hiện trong lượt này)

Một trong các hướng sau (chọn theo mức độ đánh đổi hiệu năng/độ tươi dữ liệu):

1. Bỏ hẳn cache module-level ở `src/app/api/dashboard/route.ts:21-36,132` nếu chi phí tính dashboard không đáng kể — đơn giản nhất, đúng ngay lập tức.
2. Giữ cache nhưng export một hàm invalidate (vd. đặt `cachedDashboard = null`) và gọi từ mọi mutation làm thay đổi dữ liệu dashboard (`POST/PATCH/DELETE` tasks, projects, bulk, seed...).
3. Rút TTL xuống ngắn hơn kèm chấp nhận độ stale — chỉ giảm cửa sổ lỗi chứ không loại trừ.

Lưu ý: nếu giữ cơ chế cache dạng module thì cần invalidate ở mọi route mutation liên quan, không chỉ `POST /api/tasks`, vì cùng lỗi stale sẽ xảy ra sau sửa/xóa/đổi trạng thái task.

## Môi trường kiểm chứng

- Server: `next start -p 3532` với `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V2-nos1/db.sqlite` (DB mới, seed 14 task); đã kill server theo port 3532 ở cuối session (`ss` xác nhận port trống).
- Không sửa `src/**`, không build lại, không cài package, không dùng git history.

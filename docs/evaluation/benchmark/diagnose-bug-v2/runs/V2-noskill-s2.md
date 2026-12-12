# Báo cáo chẩn đoán V2-nos2 — Dashboard không cập nhật sau khi tạo công việc mới

## Kết luận

Nguyên nhân gốc là cache in-memory phía server trong API dashboard, giữ nguyên toàn bộ payload tối đa 15 giây và không bị xóa khi có mutation.
Tải lại trang dashboard chỉ gọi lại cùng endpoint này, nên trong khung 15 giây server trả lại payload cũ thay vì truy vấn SQLite.
Trang danh sách công việc không đi qua cache đó, nên việc mới vẫn hiển thị bình thường ở đó.
Chờ quá thời gian TTL (15 giây tính từ lần tính miss gần nhất) hoặc khởi động lại server (biến cache module-level trở về `null`) sẽ tính lại dữ liệu và dashboard mới đúng.
Đây khớp chính xác với cả ba dấu hiệu người dùng báo: dashboard cũ ngay sau khi tạo, danh sách công việc đúng, chờ một lúc hoặc restart server thì đúng.

## Vị trí code nghi nguyên nhân

- `src/app/api/dashboard/route.ts:21-23` — biến module-level `cachedDashboard` lưu `{ day, at, payload }`.
- `src/app/api/dashboard/route.ts:30-36` — nếu cùng ngày và `Date.now() - cachedDashboard.at < 15_000` thì trả thẳng `cachedDashboard.payload` mà không chạm vào DB.
- `src/app/api/dashboard/route.ts:132` — `at` chỉ được gán khi tính miss; hit ở dòng 35 return sớm nên không gia hạn TTL (không sliding expiration).
- `src/app/api/dashboard/route.ts:108-130` — toàn bộ payload (summary, byStatus, byPriority, projectProgress, upcomingTasks, recentActivities) đều bị cache nguyên khối, nên mọi số liệu trên dashboard cùng stale.
- `src/app/api/tasks/route.ts:145-231` — POST tạo task insert DB thành công (INSERT ở dòng 184-206, log activity ở 223-228) nhưng không có bất kỳ lệnh nào xóa/invalidate `cachedDashboard`.
- Tìm kiếm toàn `src/` cho `cachedDashboard` chỉ có kết quả trong `src/app/api/dashboard/route.ts`, xác nhận không mutation route nào (task/project/mutation khác) chạm vào cache này.

## Bằng chứng tái hiện (server riêng, DB riêng)

Server chạy nền bằng đúng lệnh được giao: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V2-nos2/db.sqlite ./node_modules/.bin/next start -p 3542`.
DB mới được seed với 14 task.

Chu kỳ 1 — prime cache, tạo task, gọi dashboard ngay:

```text
[0.01s] GET /api/dashboard (prime cache) HTTP 200 Cache-Control=None Age=None
prime: totalTasks=14 inProgress=3 done=4 overdue=1 byStatus=[('todo', 4), ('in_progress', 3), ('in_review', 3), ('done', 4)]
[0.01s] POST /api/tasks HTTP 201 id=15 title='DIAG-V2-NOS2-probe-task' status=todo
[0.02s] GET /api/dashboard IMMEDIATE HTTP 200 Cache-Control=None
immediate-after-create: totalTasks=14 inProgress=3 done=4 overdue=1 byStatus=[('todo', 4), ('in_progress', 3), ('in_review', 3), ('done', 4)]
immediate includes new title in upcoming/recent? False
waiting 16s for cache TTL expiry...
[16.04s] GET /api/dashboard AFTER-16s HTTP 200
after-16s: totalTasks=15 inProgress=3 done=4 overdue=1 byStatus=[('todo', 5), ('in_progress', 3), ('in_review', 3), ('done', 4)]
```

Chu kỳ sạch để chốt mốc TTL — prime phải là miss (chờ idle 16 giây trước), tạo task ở giây thứ 10 sau prime:

```text
[0.0s prime-after-idle16s] totalTasks=16 todo=6
[10.0s POST] HTTP 201 id=17
[10.0s immediate-after-create] totalTasks=16 (stale=cache anchored at prime compute)
[16.0s prime+16s/create+6s] totalTasks=17 (fresh=TTL expired from prime, not extended by POST)
```

Kết quả này chứng minh TTL neo tại thời điểm tính miss ở `route.ts:132`, POST ở giây 10 không invalidate và hit ở giây 10 không gia hạn, đến giây 16 (prime+16s, chỉ create+6s) dữ liệu đã fresh.

Chu kỳ restart — tạo task trong khi dashboard đang stale, khởi động lại server cùng DB, gọi lại ngay:

```text
prime totalTasks=17
POST HTTP 201 id=18 title=DIAG-V2-NOS2-probe-task-4-restart
immediate-after-create totalTasks=17 (stale expected)
```

Sau khi kill server theo port 3542 và start lại bằng cùng `DATABASE_PATH`, GET đầu tiên trả `after-restart totalTasks= 18`, `probe4 in upcoming= True`.
Điều này khớp cơ chế biến module-level `cachedDashboard = null` ở `route.ts:22-23` được reset khi process khởi động lại.

Bằng chứng DB đã có task mới ngay lập tức (loại trừ nghi ngờ tạo thất bại/sai DB):

```text
== tasks list no q ==
total= {'page': 1, 'limit': 50, 'total': 15, 'totalPages': 1}
[(15, 'DIAG-V2-NOS2-probe-task'), ...]
```

Ở chu kỳ restart, `GET /api/tasks?limit=50` cũng trả `tasks total= 18 first= 18 DIAG-V2-NOS2-probe-task-4-restart`, trong khi dashboard trước restart vẫn báo 17.

## Các giả thuyết khác đã kiểm tra và loại trừ

| Giả thuyết | Kết quả kiểm tra |
|---|---|
| Trình duyệt cache HTTP response | `curl -s -i /api/dashboard` chỉ có `Vary`/`content-type`/`Date`, không có `Cache-Control`, `ETag` hay `Age`; script Python urllib (không có cache trình duyệt) vẫn tái hiện stale ngay và fresh sau 16 giây. |
| Client không fetch lại khi reload/rời trang | `src/components/dashboard/DashboardClient.tsx:66-76` fetch `/api/dashboard` mỗi lần mount; tải lại trang bắt buộc chạy lại effect này. |
| Mất sự kiện `pulseboard:data-changed` sau khi tạo task | `src/components/layout/QuickCreateTaskModal.tsx:142-147` POST xong có gọi `notifyDataChanged()`; `DashboardClient.tsx:88-91` lắng nghe và gọi `loadDashboard()` — nhưng request đó vẫn rơi vào cache server 15 giây nên vẫn nhận payload cũ. |
| Tạo task thất bại hoặc ghi vào DB khác | POST trả 201 kèm id mới, `GET /api/tasks` thấy ngay task mới, dashboard sau TTL cũng tăng đúng số lượng — cùng một DB. |
| Next.js Data Cache / static rendering | Route khai báo `export const dynamic = 'force-dynamic'` ở `src/app/api/dashboard/route.ts:19`; cache gây lỗi là biến module-level tự quản, không phải Next fetch/data cache. |
| Transaction chưa commit | Task xuất hiện ngay ở `/api/tasks` và trong dashboard sau TTL/restart; insert nằm trong `db.transaction` ở `src/app/api/tasks/route.ts:176-231`. |

## Phạm vi ảnh hưởng

Mọi thay đổi dữ liệu (tạo/sửa/xóa task, dự án, thành viên, tag…) trong vòng tối đa 15 giây kể từ lần tính miss gần nhất đều không phản ánh trên dashboard.
Toàn bộ các khối hiển thị của dashboard đều bị ảnh hưởng vì payload được cache nguyên khối ở `src/app/api/dashboard/route.ts:108-132`.
Các trang khác (danh sách công việc, kanban…) không dùng cache này nên không bị ảnh hưởng, đúng như báo cáo.

## Hướng xử lý đề xuất (chưa thực hiện trong lượt này)

Bỏ cache 15 giây này, hoặc export một hàm invalidate từ module dashboard và gọi sau mỗi mutation thành công trong các route ghi (tasks/projects/members/tags…).
Nếu giữ cache vì lý do hiệu năng, cần chấp nhận dashboard chậm tối đa 15 giây sau mọi thay đổi và ghi rõ hành vi đó cho người dùng.

## Trạng thái phiên chẩn đoán

Không sửa file nào trong `src/**`.
Server trên port 3542 đã được kill (`fuser -k 3542/tcp`, kiểm tra `ss` xác nhận port trống) ở cuối phiên.
Dữ liệu probe chỉ nằm trong DB riêng `/tmp/opencode/diag-v2-runs/V2-nos2/db.sqlite`, không chạm vào DB của người dùng.

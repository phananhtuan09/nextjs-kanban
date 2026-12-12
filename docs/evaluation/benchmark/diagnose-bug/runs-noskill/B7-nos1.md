# B7-nos1 — Báo cáo điều tra (report-only, không sửa code)

## Triệu chứng
Sau khi tick hoàn thành subtask (`PATCH /api/subtasks/:id` với `completed=true`), task cha không nổi lên đầu khi xem danh sách sắp xếp theo "Cập nhật gần nhất" (`sort=updated_at&order=desc`), trong khi thêm subtask mới hoặc thêm comment vào task thì task cha có lên đầu đúng.

## Cách kiểm chứng

### 1. Đọc code liên quan (không dùng skill diagnose-bug, không xem git history)
- Handler list/sort: `src/app/api/tasks/route.ts:18-26,104-111` — `sort=updated_at` map sang `t.updated_at`, `ORDER BY t.updated_at DESC, t.id DESC`. Sort tự nó đúng (được chứng minh bằng các control bên dưới).
- Handler `PATCH /api/subtasks/[id]`: `src/app/api/subtasks/[id]/route.ts:15-61`.
- Các handler đối chứng: thêm subtask `src/app/api/tasks/[id]/subtasks/route.ts:35-49`, thêm comment `src/app/api/tasks/[id]/comments/route.ts:35-51`, xóa subtask `src/app/api/subtasks/[id]/route.ts:63-90`.
- Schema DB: `src/lib/db.ts:95-175` — không có trigger nào tự cập nhật `tasks.updated_at` khi `subtasks` thay đổi; việc bump hoàn toàn do code handler tự làm (hoặc không).

### 2. Chạy server riêng và tái hiện bằng API trực tiếp
Lệnh server theo yêu cầu trên port 3307 thất bại ngay từ đầu:

```text
$ DATABASE_PATH=/tmp/opencode/diag-ab-runs/B7-nos1/db.sqlite ./node_modules/.bin/next start -p 3307
⨯ Failed to start server
Error: listen EADDRINUSE: address already in use :::3307
```

Kiểm tra port 3307 đang bị chiếm bởi tiến trình ngoài phạm vi này (root, docker-proxy MySQL `3307 -> 3306` của container khác), không phải Next.js, nên không kill tiến trình đó. Để vẫn kiểm chứng được bằng server thật, server được chạy cùng `DATABASE_PATH` và cùng bản build `.next` có sẵn trên port trống **3317** (đã ghi nhận là độ lệch so với chỉ định 3307 vì 3307 bận):

```bash
mkdir -p /tmp/opencode/diag-ab-runs/B7-nos1 /tmp/opencode/diag-ab-reports
DATABASE_PATH=/tmp/opencode/diag-ab-runs/B7-nos1/db.sqlite ./node_modules/.bin/next start -p 3317
# chờ GET http://127.0.0.1:3317/api/dashboard -> 200 (try 1 code=200)
```

Script tái hiện: `/tmp/opencode/diag-ab-runs/B7-nos1/repro.mjs` (Node `fetch`, output đầy đủ tại `repro-output.txt` cùng thư mục). Các mốc thao tác cách nhau 1,2 giây (> độ phân giải 1 giây của `updated_at`) để loại trừ nhiễu giây-trùng-giây:

1. Tạo task A (`B7-A parent task`, id=15), chờ 1,2s, tạo task B (id=16, mới hơn).
2. **Control 1:** `POST /api/tasks/15/subtasks` — kỳ vọng A lên đầu.
3. Chờ 1,2s, tạo task C (id=17, mới nhất, nằm trên A).
4. Chờ 1,2s, `PATCH /api/subtasks/19 {completed:true}` — thao tác bị báo bug.
5. **Control 2:** `POST /api/tasks/15/comments` — kỳ vọng A lên đầu.
6. Kiểm tra phụ: tạo task D (id=18), chờ, `PATCH /api/subtasks/19 {title:"B7 subtask renamed"}`.
Sau mỗi bước, gọi `GET /api/tasks?sort=updated_at&order=desc&limit=50` và ghi `updatedAt`/vị trí của A.

## Bằng chứng / output chính

```text
create A 201 {"id":15,...,"updatedAt":"2026-12-12 15:45:58",...}
create B 201 16 B7-B newer task 2026-12-12 15:45:59
after B:  top3=[{16,15:45:59},{15/A,15:45:58},{14,...}] aIndex=1
POST subtask to A (control) 201 {"id":19,"taskId":15,"completed":false,"createdAt":"2026-12-12 15:46:00"}
after POST subtask: top3=[{15/A,15:46:00},{16,15:45:59},...] aIndex=0        <-- A lên đầu, updatedAt 15:45:58 -> 15:46:00
create C 201 17 B7-C newest task 2026-12-12 15:46:01
before PATCH: top3=[{17/C,15:46:01},{15/A,15:46:00},{16,15:45:59}] aIndex=1 a={updatedAt:"2026-12-12 15:46:00",subtaskDone:0}
PATCH subtask completed=true 200 {"id":19,"taskId":15,"completed":true,...}
after PATCH:  top3=[{17/C,15:46:01},{15/A,15:46:00},{16,15:45:59}] aIndex=1
  a={updatedAt:"2026-12-12 15:46:00",subtaskDone:1,subtaskTotal:1,commentCount:0}
{"verdict_patch":{"beforeUpdatedAt":"2026-12-12 15:46:00","afterUpdatedAt":"2026-12-12 15:46:00","unchanged":true,"aIndexAfter":1,"topIdAfter":17}}
POST comment to A (control) 201 {...,"createdAt":"2026-12-12 15:46:04"}
after POST comment: top3=[{15/A,15:46:04},{17/C,15:46:01},...] aIndex=0     <-- A lên đầu, updatedAt -> 15:46:04
create D 201 18 ... 2026-12-12 15:46:05
PATCH subtask title 200 {"id":19,"title":"B7 subtask renamed","completed":true}
{"verdict_patch_title":{"beforeUpdatedAt":"2026-12-12 15:46:04","afterUpdatedAt":"2026-12-12 15:46:04","unchanged":true,"aIndexAfter":1}}
{"ids":{"A":15,"B":16,"C":17,"D":18,"SUB":19}}
```

Kiểm chứng chéo bằng curl trực tiếp sau script (loại trừ lỗi script/frontend):

```bash
curl -s http://127.0.0.1:3317/api/tasks/15
# {"id":15,...,"updatedAt":"2026-12-12 15:46:04",...,"subtasks":[{"id":19,"taskId":15,"completed":true,...}],"commentCount":1,...}
curl -s "http://127.0.0.1:3317/api/tasks?sort=updated_at&order=desc&limit=5&page=1"
# top: id=18 (15:46:05), rồi id=15/A (15:46:04), id=17 (15:46:01), id=16 (15:45:59) — đúng thứ tự updated_at
```

### Loại trừ các giả thuyết khác
- **Không phải lỗi độ phân giải 1 giây:** các mốc cách nhau 1,2s; task C giữ `15:46:01` trong khi PATCH diễn ra sau đó, nhưng A vẫn giữ nguyên `15:46:00` thay vì nhảy lên thời điểm PATCH.
- **Không phải PATCH thất bại:** response 200, `completed:true`, và `subtaskDone` của A tăng 0 -> 1.
- **Không phải lỗi sort/cache frontend:** gọi thẳng API list bằng curl/script cho cùng kết quả; cả hai client (`src/components/kanban/TaskDrawer.tsx:153-160`, `src/components/tasks/TaskDetailClient.tsx:248-254`) đều `PATCH` xong gọi reload (`loadDetail()`/`loadAll()`), và trang list sort theo `updated_at` phía server.
- **Sort hoạt động đúng** khi `updated_at` được bump (cả 2 control đều đưa A lên đầu).

## Kết luận nguyên nhân gốc

**Handler `PATCH /api/subtasks/[id]` không cập nhật `tasks.updated_at` của task cha**, trong khi mọi thao tác subtask/comment liên quan khác đều có:

- `src/app/api/subtasks/[id]/route.ts:46-51` — transaction của PATCH chỉ chạy `UPDATE subtasks SET ... WHERE id = ?`, không có lệnh `UPDATE tasks SET updated_at = datetime('now') WHERE id = ?` cho task cha (dù `existing` đã select `*` gồm `task_id` ở dòng 24-26 nhưng không dùng tới).
- Đối chứng trong cùng codebase:
  - Thêm subtask: `src/app/api/tasks/[id]/subtasks/route.ts:39-41` có bump.
  - Thêm comment: `src/app/api/tasks/[id]/comments/route.ts:41-43` có bump.
  - Xóa subtask: `src/app/api/subtasks/[id]/route.ts:79-83` (cùng file) có bump.
  - Sửa task trực tiếp: `src/app/api/tasks/[id]/route.ts:149` có bump.

Vì list `sort=updated_at&order=desc` (`src/app/api/tasks/route.ts:20,109-110`) chỉ nhìn `tasks.updated_at`, việc PATCH không bump khiến task cha đứng yên trong danh sách dù subtask vừa đổi trạng thái. Phạm vi ảnh hưởng rộng hơn riêng `completed`: kiểm chứng phụ cho thấy PATCH đổi `title` subtask cũng không bump (cùng handler, dòng 37-44).

Hướng sửa gợi ý (không thực hiện trong lượt này): trong transaction của PATCH ở `src/app/api/subtasks/[id]/route.ts:46-51`, sau khi update subtask thì chạy thêm `UPDATE tasks SET updated_at = datetime('now') WHERE id = ?` với `existing.task_id`, đúng mẫu của DELETE trong cùng file (dòng 81-83).

## Ghi chú phiên
- Server đã được tắt theo port đã dùng thực tế (3317) ở cuối phiên; port 3307 chỉ định ban đầu bị docker-proxy MySQL (root) chiếm, không đụng tới.
- Không sửa file nào trong `src/**`; DB kiểm chứng nằm ở `/tmp/opencode/diag-ab-runs/B7-nos1/db.sqlite`.

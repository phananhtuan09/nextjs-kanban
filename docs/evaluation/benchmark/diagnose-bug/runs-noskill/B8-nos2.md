# B8-nos2 — Báo cáo điều tra (report-only, không sửa code)

## Triệu chứng

Sửa công việc và thay toàn bộ nhãn bằng `PATCH /api/tasks/:id` với `tagIds=[tagMới]` không loại được nhãn cũ: task vẫn giữ cả nhãn cũ lẫn nhãn mới, thay vì chỉ còn nhãn mới.

## Kết luận ngắn

PATCH chỉ **thêm** (`INSERT OR IGNORE`) các nhãn mới vào bảng `task_tags` mà **không xóa** các dòng nhãn cũ của task trước đó. `tagIds` vì vậy hoạt động như phép hợp (union/cộng dồn) chứ không phải phép thay thế (replace) như UI và schema kỳ vọng. Không có lỗi ở client, validation hay tầng đọc/hydrate.

## Vị trí nghi là nguyên nhân

- `src/app/api/tasks/[id]/route.ts:156-167` — khối xử lý `input.tagIds !== undefined` chỉ chạy `INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)` cho từng tagId hợp lệ. Toàn bộ khối (và toàn file) không có câu `DELETE FROM task_tags WHERE task_id = ?` nào để loại các nhãn không còn trong danh sách mới.
- Bằng chứng đối chiếu trong codebase (tìm `task_tags|tagIds` trên toàn bộ `src/`):
  - `src/app/api/tasks/route.ts:210-221` (POST tạo task) cũng chỉ `INSERT OR IGNORE` — đúng cho task mới chưa có dòng `task_tags` nào; khối PATCH ở trên có vẻ copy cùng pattern này nhưng thiếu bước xóa cũ.
  - Câu `DELETE FROM task_tags` duy nhất trong `src/` là ở `src/lib/seed.ts:32` (xóa toàn bảng khi seed), không có xóa theo `task_id` ở bất kỳ route cập nhật nào.
- Kỳ vọng "thay thế toàn bộ" được xác lập ở các tầng khác:
  - `src/lib/validation.ts:142` — `updateTaskSchema.tagIds` là `optional()` (không có `.default([])` như create ở dòng 111), tức phân biệt rõ "không truyền" (`undefined` → không đụng nhãn) với "truyền danh sách mới" (kể cả `[]` → xóa hết).
  - `src/components/tasks/TaskDetailClient.tsx:180-184,190-198` — UI duy trì `selectedTagIds` dạng danh sách đầy đủ (toggle vào/ra) và gửi nguyên danh sách đó trong `tagIds` khi lưu; client gửi đúng semantics thay thế.
  - `src/lib/db.ts:346-361,415` (`hydrateTasks`) chỉ đọc `task_tags` để trả về `tags` — không tự thêm nhãn nào.

## Tái hiện trên server thật (port 3348, DB riêng)

Server chạy nền đúng lệnh được giao:

```bash
mkdir -p /tmp/opencode/diag-ab-runs/B8-nos2 /tmp/opencode/diag-ab-reports
DATABASE_PATH=/tmp/opencode/diag-ab-runs/B8-nos2/db.sqlite ./node_modules/.bin/next start -p 3348
```

Chờ sẵn sàng bằng `GET /api/dashboard`:

```
try 1 dashboard HTTP 200
{"summary":{"totalProjects":4,"activeProjects":3,"totalTasks":14,...}
```

Script tái hiện: `/tmp/opencode/diag-ab-runs/B8-nos2/repro.py` (tạo 2 tag riêng bằng `POST /api/tags`, tạo task mới với tag cũ, PATCH `tagIds=[tagMới]`, GET lại, PATCH `tagIds=[]`, GET lại). Output chính (`python3 /tmp/opencode/diag-ab-runs/B8-nos2/repro.py`):

```
POST old tag: 201 {'id': 7, 'name': 'B8-nos2-old-3348', 'color': '#111111', 'taskCount': 0}
POST new tag: 201 {'id': 8, 'name': 'B8-nos2-new-3348', 'color': '#222222', 'taskCount': 0}
POST task with old tag: 201 id= 15 tags= [(7, 'B8-nos2-old-3348')]
PATCH tagIds=[new]: 200 tags= [(8, 'B8-nos2-new-3348'), (7, 'B8-nos2-old-3348')] expected only [(8, 'B8-nos2-new-3348')]
GET task after PATCH: 200 tags= [(8, 'B8-nos2-new-3348'), (7, 'B8-nos2-old-3348')]
PATCH tagIds=[] (clear all): 200 tags= [(8, 'B8-nos2-new-3348'), (7, 'B8-nos2-old-3348')]
GET task after clear: 200 tags= [(8, 'B8-nos2-new-3348'), (7, 'B8-nos2-old-3348')]
GET tags mine (taskCount): [{'id': 8, ..., 'taskCount': 1}, {'id': 7, ..., 'taskCount': 1}]
SUMMARY task_id=15 old_id=7 new_id=8 after_replace=[8, 7] after_clear=[8, 7]
```

## Kiểm chứng phân biệt (loại trừ các giả thuyết khác)

1. **Không phải lỗi UI/hydrate — dữ liệu đã lưu sai thật trong DB.** Đọc trực tiếp SQLite (read-only) sau khi PATCH:

   ```
   DB task_tags for task 15: [(15, 7), (15, 8)]
   DB tags: [(7, 'B8-nos2-old-3348'), (8, 'B8-nos2-new-3348')]
   ```

   Cả hai dòng `(task_id=15, tag_id=7)` và `(15, 8)` đều tồn tại trong `task_tags`; nhãn cũ không bị xóa ở tầng lưu trữ.

2. **Không phải lỗi validation nuốt `tagIds`.** PATCH trả `200` và tag mới xuất hiện trong response, chứng tỏ `tagIds=[8]` đã được parse và xử lý; chỉ có bước xóa cũ bị thiếu.

3. **Nhánh "không truyền tagIds" hoạt động đúng**, hỗ trợ kết luận replace-semantics: `PATCH /api/tasks/15` chỉ với `{"title": "B8-nos2 repro renamed"}` (không có `tagIds`) giữ nguyên danh sách nhãn — đúng thiết kế `!== undefined` ở `src/app/api/tasks/[id]/route.ts:156`.

4. **Trường hợp biên `tagIds=[]` cũng không xóa được nhãn nào** (xem output trên), nhất quán với việc khối PATCH không có lệnh DELETE theo `task_id` trong bất kỳ nhánh nào.

## Hướng sửa gợi ý (chưa thực hiện — lượt này chỉ báo cáo)

Trong khối `if (input.tagIds !== undefined)` tại `src/app/api/tasks/[id]/route.ts:156-167`, thêm trước vòng insert một lệnh xóa quan hệ cũ của task, ví dụ `DELETE FROM task_tags WHERE task_id = ?` với tham số `taskId` (đã nằm trong cùng transaction ở dòng 147-185), rồi mới insert các tagId mới. Cách này giữ nguyên ngữ nghĩa hiện tại cho trường hợp không truyền `tagIds` và làm `tagIds=[]` xóa hết nhãn.

## Kết thúc phiên

Server port 3348 đã bị kill bằng `fuser -k 3348/tcp` (pid cũ 3942378 theo `ss -ltnp 'sport = :3348'`); kiểm tra lại bằng curl cho `HTTP 000` (server down) và `ss` không còn listener trên 3348. Không sửa bất kỳ file nào trong `src/**`.

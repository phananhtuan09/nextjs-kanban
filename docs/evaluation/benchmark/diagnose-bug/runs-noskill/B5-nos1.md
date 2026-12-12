# B5-nos1 — Dashboard overdueTasks tăng/không giảm sau khi task done

## Triệu chứng
Dashboard — số "quá hạn" (`overdueTasks`) không giảm (vẫn tính) sau khi một công việc đã quá hạn được đánh dấu Hoàn thành (`done`). Việc đã xong không nên còn bị tính là quá hạn.

## Cách kiểm chứng (server riêng, DB riêng, không sửa code)
- Thư mục DB: `/tmp/opencode/diag-ab-runs/B5-nos1/` (xoá `db.sqlite*` cũ trước khi chạy).
- Chạy server nền:
  ```bash
  mkdir -p /tmp/opencode/diag-ab-runs/B5-nos1 /tmp/opencode/diag-ab-reports
  DATABASE_PATH=/tmp/opencode/diag-ab-runs/B5-nos1/db.sqlite ./node_modules/.bin/next start -p 3305
  ```
- Chờ `GET http://127.0.0.1:3305/api/dashboard` trả 200 (đạt ở attempt 1).
- Script kiểm chứng: `python3 /tmp/opencode/diag-ab-runs/B5-nos1/repro.py`
  1. `GET /api/dashboard` (baseline, DB mới seed).
  2. `POST /api/tasks` tạo task `status=todo`, `dueDate=` hôm qua (`2026-12-11`, hôm nay `2026-12-12`), `projectId=1`.
  3. `GET /api/dashboard` lần 2.
  4. `PATCH /api/tasks/{id}` với `{"status":"done"}`.
  5. `GET /api/dashboard` lần 3 + `GET /api/tasks/{id}` kiểm tra status.
  6. Đọc trực tiếp SQLite (read-only) đếm overdue theo status.

## Bằng chứng / output chính
```text
today=2026-12-12 yesterday=2026-12-11
baseline dashboard status=200 summary={'totalProjects': 4, 'activeProjects': 3, 'totalTasks': 14, 'inProgressTasks': 3, 'doneTasks': 4, 'completionRate': 29, 'overdueTasks': 5}
create task status=201 id=15 status_field=todo dueDate=2026-12-11
after create (todo, due yesterday) dashboard summary={'totalProjects': 4, 'activeProjects': 3, 'totalTasks': 15, 'inProgressTasks': 3, 'doneTasks': 4, 'completionRate': 27, 'overdueTasks': 6}
patch done status=200 id=15 status_field=done dueDate=2026-12-11
after mark done dashboard summary={'totalProjects': 4, 'activeProjects': 3, 'totalTasks': 15, 'inProgressTasks': 3, 'doneTasks': 5, 'completionRate': 33, 'overdueTasks': 6}
GET task after done: status=done dueDate=2026-12-11
RESULT overdue: baseline=5 afterCreate=6 afterDone=6
Expected if correct: afterCreate=baseline+1, afterDone=baseline. Bug if afterDone==afterCreate (done still counted)
DB overdue by status: ('done', 5)
DB overdue by status: ('in_progress', 1)
DB overdue AND done count = 5
DB overdue AND not done count = 1
DB repro task row: (15, 'B5 repro overdue task', 'done', '2026-12-11')
```

Đọc kết quả:
- Tạo task todo quá hạn: `overdueTasks 5 -> 6` (đúng kỳ vọng).
- Đánh dấu `done`: `doneTasks 4 -> 5` và task thật sự `status=done` (PATCH thành công, dueDate giữ nguyên), nhưng `overdueTasks` vẫn `6` — không giảm về `5` như kỳ vọng. Nói cách khác số quá hạn hiển thị tăng 1 so với đúng (và các task done quá hạn khác cũng đang bị cộng vào ngay từ baseline).
- DB trực tiếp: tổng overdue theo SQL hiện tại = 6, gồm `done=5` + `in_progress=1`; số quá hạn đúng (không done) chỉ = 1. Baseline 5 cũng đã gồm 4 task done quá hạn trong seed nên bị thổi phồng ngay từ đầu.
- Loại trừ các giả thuyết khác: PATCH cập nhật status thành công (GET task + DB row xác nhận), dueDate không bị xoá, lỗi tái hiện trực tiếp qua API `curl`/HTTP nên không phải cache/hiển thị phía client.

## Kết luận nguyên nhân gốc
- **Vị trí lỗi: `src/app/api/dashboard/route.ts:41`**
  ```sql
  SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
  ```
  Câu truy vấn đếm quá hạn chỉ xét `due_date < today`, **không loại trừ task đã `done`**, rồi gán thẳng vào `overdueTasks` ở `src/app/api/dashboard/route.ts:54` và trả về ở `:105` (`DashboardClient` chỉ hiển thị số này).
- Bằng chứng tính không nhất quán trong cùng codebase (chuẩn đúng đã có sẵn):
  - Helper dùng cho badge quá hạn ở UI, `src/lib/constants.ts:173-174` (`isOverdue`): `if (!dueDate || status === 'done') return false;` — task done không bao giờ bị coi là quá hạn.
  - Chính route dashboard, truy vấn "sắp tới" ở `src/app/api/dashboard/route.ts:83-90` có `WHERE status != 'done' AND due_date IS NOT NULL` — nhưng truy vấn đếm `overdue_tasks` ở dòng 41 lại thiếu điều kiện `status != 'done'` tương đương.
- Hướng sửa (chỉ nêu, không sửa theo yêu cầu report-only): thêm điều kiện loại trừ done vào biểu thức đếm ở dòng 41, ví dụ `status != 'done' AND due_date IS NOT NULL AND due_date < ?`, để khớp với `isOverdue()` và với truy vấn upcoming.

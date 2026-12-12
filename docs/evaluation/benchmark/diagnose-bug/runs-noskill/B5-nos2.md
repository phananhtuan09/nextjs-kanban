# B5-nos2 — Dashboard `overdueTasks` vẫn tính task `done` quá hạn

## Kết luận gốc rễ

`src/app/api/dashboard/route.ts:41` — câu SQL tổng hợp `overdue_tasks` chỉ kiểm tra ngày hạn, không loại trạng thái `done`:

```sql
SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
```

Trong cùng file, query `upcomingTasks` ở `src/app/api/dashboard/route.ts:86` đã lọc đúng `status != 'done'`, và helper UI `isOverdue()` ở `src/lib/constants.ts:173-174` cũng trả `false` khi `status === 'done'`. Chỉ số tổng hợp ở dashboard thiếu điều kiện này nên mọi task `done` có `due_date` trong quá khứ vẫn bị đếm là quá hạn.

Hướng sửa (không thực hiện trong lượt report-only): thêm điều kiện loại `done` vào `CASE` ở dòng 41, ví dụ `status != 'done' AND due_date IS NOT NULL AND due_date < ?`.

## Bằng chứng runtime

Server riêng:

```bash
mkdir -p /tmp/opencode/diag-ab-runs/B5-nos2
DATABASE_PATH=/tmp/opencode/diag-ab-runs/B5-nos2/db.sqlite ./node_modules/.bin/next start -p 3345
curl http://127.0.0.1:3345/api/dashboard   # try=1 code=200
```

Script kiểm chứng: `python3 /tmp/opencode/diag-ab-runs/B5-nos2/repro.py` — tạo task mới `dueDate=2020-01-01, status=todo` (id=15), đọc dashboard, rồi `PATCH /api/tasks/15 {"status":"done"}`, đọc lại dashboard. Output chính:

```text
BEFORE create: overdueTasks=5 doneTasks=4 totalTasks=14
  overdue_non_done=1 ids=[5]
  overdue_done=4 ids=[(13,'2026-12-11'),(9,'2026-12-08'),(6,'2026-12-10'),(1,'2026-12-09')]
CREATE: http=201 id=15 status=todo dueDate=2020-01-01
AFTER create todo overdue: overdueTasks=6 doneTasks=4
  overdue_non_done=2 ids=[15,5]  overdue_done=4
PATCH done: http=200 id=15 status=done dueDate=2020-01-01
AFTER PATCH done: overdueTasks=6 doneTasks=5
  overdue_non_done=1 ids=[5]
  overdue_done=5 ids=[(15,'2020-01-01'),(13,...),(9,...),(6,...),(1,...)]
RESULT delta_create=+1 delta_after_done_vs_create=0 expected_after_done=5 (tính trên số đã inflated, kỳ vọng đúng=1)
```

Đọc DB trực tiếp (read-only) khớp 1-1 với API, bác bỏ giả thuyết cache/client tự cộng:

```text
sql_buggy_all_statuses (điều kiện như dòng 41) = 6
sql_expected_not_done  (thêm status != 'done')  = 1
rows due_date < 2026-12-12 = [(1,done,2026-12-09),(5,in_progress,2026-12-11),(6,done,2026-12-10),(9,done,2026-12-08),(13,done,2026-12-11),(15,done,2020-01-01)]
```

## Giả thuyết đã loại trừ

- PATCH không lưu `status=done`: bị loại — response PATCH và SQL trực tiếp đều ghi id=15 là `done`, `doneTasks` tăng 4→5.
- Client tự tính/cộng sai: bị loại — `src/components/dashboard/DashboardClient.tsx:276` chỉ render thẳng `summary.overdueTasks` từ API.
- Helper quá hạn dùng chung bị sai: bị loại — `isOverdue()` (`src/lib/constants.ts:174`) đã loại `done`; per-task badge đúng, chỉ aggregate SQL sai.

## Lưu ý về cách diễn đạt triệu chứng

Đo thực tế: `overdueTasks` không tăng thêm tại đúng thời điểm PATCH (delta PATCH = 0, 6→6) mà tăng khi tạo task quá hạn (5→6) và **không giảm** khi chuyển `done`, giữ nguyên giá trị đã bị thổi phồng bởi các task `done`. Nói cách khác, số quá hạn cao hơn kỳ vọng (6 thay vì 1) sau khi task được đánh dấu Hoàn thành — đúng bản chất bug ở dòng 41.

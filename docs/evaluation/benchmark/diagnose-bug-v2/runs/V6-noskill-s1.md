# Báo cáo chẩn đoán V6-nos1 — Mục “sắp đến hạn” trên dashboard thiếu việc gấp nhất

## Triệu chứng người dùng

Mục “sắp đến hạn” trên dashboard thiếu những việc sắp tới hạn nhất khi có nhiều công việc chưa hoàn thành có hạn chót. Toàn thấy các việc còn xa hạn hiện lên trước, còn việc sắp đến hạn thật thì không thấy trong danh sách đó.

## Kết luận gốc rễ

Truy vấn lấy `upcomingTasks` trong `src/app/api/dashboard/route.ts:95-102` sắp xếp giảm dần theo hạn chót rồi mới cắt `LIMIT 6`:

```sql
SELECT * FROM tasks
WHERE status != 'done' AND due_date IS NOT NULL
ORDER BY due_date DESC, id ASC   -- src/app/api/dashboard/route.ts:99
LIMIT 6                          -- src/app/api/dashboard/route.ts:100
```

`DESC` + `LIMIT 6` chọn 6 việc có `due_date` xa nhất trong tương lai, không phải 6 việc đến hạn sớm/đã quá hạn nhất. Đây không chỉ là sai thứ tự hiển thị: tập 6 task được chọn đã sai ngay từ SQL, nên các việc gấp nhất bị loại khỏi kết quả trước khi tới client.

Hướng sửa đúng (chỉ nêu, không thực hiện trong lượt này): đổi `DESC` thành `ASC` ở `src/app/api/dashboard/route.ts:99`, giữ `LIMIT 6` và tie-breaker `id ASC`.

## Bằng chứng tái hiện (server riêng port 3536)

Cách chạy theo yêu cầu benchmark:

```bash
mkdir -p /tmp/opencode/diag-v2-runs/V6-nos1
DATABASE_PATH=/tmp/opencode/diag-v2-runs/V6-nos1/db.sqlite ./node_modules/.bin/next start -p 3536
# chờ GET /api/dashboard -> 200 ở attempt 1
```

DB mới tự seed khi `projects` rỗng (`src/lib/db.ts:198-200`), ngày kiểm tra 2026-12-12. Seed có 10 task chưa `done` và có `due_date` (`src/lib/seed.ts`, các offset -1, 0, 1, 2, 3, 4, 5, 6, 7, 9 ngày), tức > `LIMIT 6` nên lỗi lộ rõ.

Lệnh trích `upcomingTasks` từ response thật của `GET /api/dashboard`:

```bash
curl -s http://localhost:3536/api/dashboard -o dashboard.json
python3 -c "import json; d=json.load(open('dashboard.json')); [print(t['id'], t['dueDate'], t['status'], t['title']) for t in d['upcomingTasks']]"
```

Output:

```text
summary {'totalTasks': 14, 'doneTasks': 4, 'overdueTasks': 1, ...}
upcomingTasks count 6
8 2026-12-21 todo        Đo lường INP khi kéo thả Kanban 100+ cards
4 2026-12-19 todo        Chuẩn hóa Badge, Button & Skeleton loading states
12 2026-12-18 todo       Thêm Error Boundary & trang 404 thân thiện
14 2026-12-17 todo       Viết tài liệu ôn tập Frontend gắn với từng file trong repo
11 2026-12-16 in_review  Triển khai Optimistic UI & Rollback trên Kanban
3 2026-12-15 in_progress Bổ sung Command Palette (Ctrl + K) tìm kiếm nhanh
```

Danh sách giảm dần 2026-12-21 → 2026-12-15: toàn việc xa hạn nhất, đúng như báo cáo.

Đối chiếu trực tiếp với DB (`/tmp/opencode/diag-v2-runs/V6-nos1/db.sqlite`):

```bash
python3 -c "
import sqlite3
db=sqlite3.connect('/tmp/opencode/diag-v2-runs/V6-nos1/db.sqlite')
rows=db.execute(\"SELECT id,due_date,status,title FROM tasks WHERE status!='done' AND due_date IS NOT NULL ORDER BY due_date ASC, id ASC\").fetchall()
print('total incomplete with due_date:', len(rows))
for r in rows: print(r)
"
```

Output (10 task chưa done có hạn, xếp ASC — đúng thứ tự ưu tiên “sắp đến hạn”):

```text
total incomplete with due_date: 10
(5,  '2026-12-11', 'in_progress', 'Sửa lỗi CLS nhảy layout khi load bảng công việc')      <- quá hạn, bị thiếu
(10, '2026-12-12', 'in_progress', 'Khắc phục lỗi race condition khi gõ search nhanh')      <- hôm nay, bị thiếu
(2,  '2026-12-13', 'in_review',   'Xây dựng Modal & Drawer hỗ trợ Focus Trap và Escape')   <- +1 ngày, bị thiếu
(7,  '2026-12-14', 'in_review',   'Tách Client Islands để giữ Server Components nhẹ')      <- +2 ngày, bị thiếu
(3,  '2026-12-15', 'in_progress', 'Bổ sung Command Palette (Ctrl + K) tìm kiếm nhanh')
(11, '2026-12-16', 'in_review',   'Triển khai Optimistic UI & Rollback trên Kanban')
(14, '2026-12-17', 'todo',        'Viết tài liệu ôn tập Frontend gắn với từng file trong repo')
(12, '2026-12-18', 'todo',        'Thêm Error Boundary & trang 404 thân thiện')
(4,  '2026-12-19', 'todo',        'Chuẩn hóa Badge, Button & Skeleton loading states')
(8,  '2026-12-21', 'todo',        'Đo lường INP khi kéo thả Kanban 100+ cards')
```

Chạy đúng hai câu ORDER BY:

```text
--- DESC LIMIT 6 (query trong route.ts:99-100) ---     -> ids (8,4,12,14,11,3)  == upcomingTasks thật của API
--- ASC LIMIT 6 (kỳ vọng cho "Sắp đến hạn") ---        -> ids (5,10,2,7,3,11)
```

Khớp 1-1 giữa output query `DESC LIMIT 6` trên SQLite và `upcomingTasks` của API. Bốn task gấp nhất (id 5 quá hạn 2026-12-11, id 10 hôm nay 2026-12-12, id 2 +1, id 7 +2) vắng mặt, trong khi summary vẫn báo `overdueTasks: 1` — nhất quán với việc task quá hạn tồn tại nhưng bị truy vấn loại khỏi top-6.

## Loại trừ các giả thuyết khác

1. **Thiếu dữ liệu / task chưa được tạo?** Không. `GET /api/tasks?sort=due_date&order=asc` trả HTTP 200 và các task id 5 (2026-12-11), 10 (2026-12-12) xuất hiện đầu danh sách ASC. Dữ liệu có thật trong DB.
2. **Bộ lọc `WHERE status != 'done' AND due_date IS NOT NULL` sai?** Không. Cả 4 task bị thiếu đều thỏa mãn điều kiện này (đã liệt kê ở trên).
3. **Client sắp xếp lại sai?** Không. `src/components/dashboard/DashboardClient.tsx:517` chỉ `.map()` trực tiếp `upcomingTasks` theo thứ tự API trả; grep `sort` trong file chỉ thấy link “Xem tất cả” (`sort=due_date&order=asc`, dòng 504) — client không hề re-sort. `hydrateTasks` (`src/lib/db.ts:392`) cũng giữ nguyên thứ tự mảng đầu vào (`rawTasks.map(...)`).
4. **Cache dashboard (15 giây) gây stale?** Không phải nguyên nhân gốc. Cache ở `src/app/api/dashboard/route.ts:21-36` chỉ giữ payload tối đa 15 giây trong cùng một ngày; response đầu tiên ngay sau khi server khởi động (cache rỗng) đã sai thứ tự DESC như trên, và lần gọi thứ hai vẫn cho cùng kết quả DESC. Cache có thể che thay đổi dữ liệu trong 15 giây nhưng không tạo ra thứ tự ngược này.
5. **Chỉ sai thứ tự hiển thị, chỉ cần reverse ở client?** Không. Vì `LIMIT 6` áp dụng sau `ORDER BY ... DESC` trong SQL, tập task được chọn đã là 6 task xa hạn nhất. Đảo ngược ở client vẫn thiếu 4 task gấp nhất. Phải sửa hướng sắp xếp trong chính truy vấn trước `LIMIT`.

## Điều kiện kích hoạt

Lỗi chỉ nhìn thấy khi số task chưa `done` có `due_date` lớn hơn 6 (kích thước `LIMIT`). Với ≤6 task, `DESC` chỉ làm sai thứ tự hiển thị nhưng không task nào bị mất; với >6 task, các task đến hạn sớm nhất bị đẩy ra khỏi danh sách. Seed mặc định có 10 task như vậy nên tái hiện ngay trên dữ liệu mẫu.

## Vị trí code nghi nguyên nhân (duy nhất)

- `src/app/api/dashboard/route.ts:99` — `ORDER BY due_date DESC, id ASC` (cùng khối 95-102).
- Luồng liên quan nhưng không có lỗi: `src/app/api/dashboard/route.ts:128` (`upcomingTasks: hydrateTasks(db, upcomingRaw)`) → `src/components/dashboard/DashboardClient.tsx:517-518` render đúng thứ tự nhận được, tiêu đề mục là “Sắp đến hạn & Quá hạn” (dòng 500).

## Dọn dẹp phiên

Server riêng đã bị kill theo port 3536 (`kill` PID 3994191 của `next-server` lắng nghe 3536; kiểm tra lại `ss -ltnp 'sport = :3536'` không còn listener, `curl` nhận lỗi kết nối). Không sửa file `src/**` nào trong lượt này.

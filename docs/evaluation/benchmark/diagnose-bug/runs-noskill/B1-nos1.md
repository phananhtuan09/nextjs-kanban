# Báo cáo chẩn đoán B1-nos1 — Sai thứ tự sắp xếp theo Độ ưu tiên

## Triệu chứng

`GET /api/tasks?sort=priority&order=asc` trả công việc ưu tiên `low` trước `urgent`, trong khi `asc` đáng lẽ phải bắt đầu bằng `urgent`.

## Cách kiểm chứng

Chạy server riêng trên DB tạm bằng `DATABASE_PATH=/tmp/opencode/diag-ab-runs/B1-nos1/db.sqlite ./node_modules/.bin/next start -p 3301` và chờ `GET /api/dashboard` trả 200 (kiểm chứng ngay lần thử đầu tiên, DB tự seed 14 task, 4 dự án).
Kiểm chứng lần 1 bằng dữ liệu seed: `curl 'http://127.0.0.1:3301/api/tasks?sort=priority&order=asc&limit=50'`.
Kiểm chứng lần 2 (sạch, cách ly) bằng 4 task tự tạo qua `POST /api/tasks` với marker duy nhất `B1NOS1-mk7`, mỗi priority một task, thuộc project 1, rồi lọc bằng `q=B1NOS1-mk7` ở cả `order=asc` và `order=desc`.
Kiểm chứng lần 3 bằng truy vấn SQLite trực tiếp trên file DB tạm, áp dụng nguyên văn biểu thức CASE trong code lên 4 task marker.
Đã đọc code đường đi liên quan gồm `src/app/api/tasks/route.ts`, `src/lib/db.ts` (`hydrateTasks`), `src/lib/constants.ts` và `src/components/tasks/TasksClient.tsx` để loại trừ các giả thuyết thay thế.
Cuối phiên đã kill server theo port 3301 (`fuser -k 3301/tcp`, tiến trình 3926991) và xác nhận port trống, curl trả exit 7.
Không sửa bất kỳ file nào trong `src/**` (report-only), không chạy build, không xem git history.

## Bằng chứng / output chính

Dữ liệu seed, `order=asc`:

```text
ASC seeded priorities: ['low', 'high', 'high', 'high', 'high', 'high', 'medium', 'medium', 'medium', 'medium', 'medium', 'urgent', 'urgent', 'urgent']
```

Task marker tự tạo (tạo thành công 201 cho cả 4 priority, id 15–18, giá trị priority lưu trong DB đúng như đã tạo):

```text
created low 201 15 low
created medium 201 16 medium
created high 201 17 high
created urgent 201 18 urgent
stored: [(15, 'B1NOS1-mk7 low task', 'low'), (16, 'B1NOS1-mk7 medium task', 'medium'), (17, 'B1NOS1-mk7 high task', 'high'), (18, 'B1NOS1-mk7 urgent task', 'urgent')]
```

Kết quả API trên 4 task marker:

```text
ASC priorities= ['low', 'high', 'medium', 'urgent']
DESC priorities= ['urgent', 'medium', 'high', 'low']
final ASC: [('low', 15), ('high', 17), ('medium', 16), ('urgent', 18)]
final DESC: [('urgent', 18), ('medium', 16), ('high', 17), ('low', 15)]
```

Truy vấn SQLite trực tiếp với nguyên văn biểu thức CASE cho kết quả trùng khớp 1-1 với API:

```text
raw CASE ASC: [('low', 1), ('high', 2), ('medium', 3), ('urgent', 4)]
raw CASE DESC: [('urgent', 4), ('medium', 3), ('high', 2), ('low', 1)]
expected-rank ASC would be: ['urgent', 'high', 'medium', 'low']
```

## Kết luận nguyên nhân gốc

Nguyên nhân nằm tại `src/app/api/tasks/route.ts:22-23`, trong `SORT_EXPRESSION_MAP['priority']`:

```sql
CASE t.priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 1 ELSE 5 END
```

Biểu thức này gán hạng số `low=1, high=2, medium=3, urgent=4`, rồi `route.ts:104` đổi `order=asc` thành `ASC` và `route.ts:109-110` áp dụng `ORDER BY <CASE> ASC` nên `asc` tất yếu xếp `low` trước và `urgent` cuối cùng, ngược với kỳ vọng của bug report.
Hướng `desc` cũng sai ở cặp giữa: kết quả thực tế là `urgent, medium, high, low`, tức `high` và `medium` bị đổi hạng cho nhau (đáng lẽ theo thứ tự mức độ chuẩn `urgent > high > medium > low` thì desc phải là `low` cuối cùng như hiện tại nhưng cặp giữa phải là `high` trước `medium` khi xếp từ cao xuống thấp trong hệ hạng "asc = urgent trước").
Thứ tự mức độ chuẩn của ứng dụng được định nghĩa tại `src/lib/constants.ts:54-59` là `TASK_PRIORITY_LIST = ['urgent', 'high', 'medium', 'low']`, tương ứng hạng đúng cho `asc` (bắt đầu bằng urgent) phải là `urgent=1, high=2, medium=3, low=4`.
Nói cách khác, trong biểu thức hiện tại cặp `urgent`/`low` bị gán ngược đầu-cuối so với `TASK_PRIORITY_LIST` (4 và 1 thay vì 1 và 4), và việc này tự nó đã giải thích triệu chứng `low` đứng trước `urgent` ở `asc`.
(Cặp `high=2, medium=3` vô tình trùng với cả hai cách đánh hạng, nên dấu hiệu `high` trước `medium` ở asc và `medium` trước `high` ở desc là hệ quả của việc toàn bộ thang hạng bị đảo đầu-cuối, không phải lỗi riêng của một cặp.)
Các giả thuyết thay thế đã bị loại trừ: giá trị priority lưu trong DB đúng (output `stored` ở trên), `hydrateTasks` tại `src/lib/db.ts:392` dùng `rawTasks.map(...)` và không sắp xếp lại, client tại `src/components/tasks/TasksClient.tsx:174` chỉ `setTasks(res.data)` mà không sort lại, nên việc gọi thẳng API bằng curl đã tái hiện nguyên vẹn lỗi.
Hướng sửa gợi ý (chưa thực hiện theo yêu cầu report-only): đổi biểu thức tại `src/app/api/tasks/route.ts:23` thành `CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5 END` để `asc` cho `urgent, high, medium, low` và `desc` cho thứ tự ngược lại.

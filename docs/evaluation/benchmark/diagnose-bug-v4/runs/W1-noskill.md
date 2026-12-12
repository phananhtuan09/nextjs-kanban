# W1-noskill — Số công việc quá hạn trên dashboard không đáng tin cậy (UTC+14)

## Kết luận ngắn

Có **2 nguyên nhân độc lập** cùng gây sai số quá hạn, một cái làm đếm thiếu và một cái làm đếm thừa:

1. **“Hôm nay” được tính theo UTC thay vì ngày lịch local** — `getTodayDateString()` dùng `new Date().toISOString().slice(0,10)`. Server ở `Pacific/Kiritimati` (UTC+14) nên trong 14 giờ đầu của ngày local (00:00–14:00), ngày UTC vẫn là hôm qua: task đến hạn **hôm qua theo giờ local** chưa bị tính là quá hạn → **đếm thiếu**, đúng quanh mốc chuyển ngày như báo cáo.
2. **Câu SQL đếm quá hạn trên dashboard không loại task `done`** — làm task đã hoàn thành nhưng có `due_date` quá khứ bị đếm là quá hạn → **đếm thừa**, lệch với chính helper `isOverdue()` trong codebase (helper này loại `done`).

Hai nguyên nhân này cộng/trừ lẫn nhau trên cùng một con số nên người dùng thấy “lúc thừa, lúc thiếu”, trong khi các số khác (tổng task, đang làm, đã xong…) không liên quan đến ngày tháng nên trông bình thường.

## Môi trường tái hiện

- Build hiện tại (chưa sửa), server riêng đúng môi trường báo cáo:

  ```bash
  TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v4-runs/W1-noskill/db.sqlite \
    ./node_modules/.bin/next start -p 3562
  ```

- DB mới trống → app tự seed 14 task.
- Thời điểm tái hiện: `2026-12-13 06:38` theo giờ Kiritimati = `2026-12-12T16:38Z` UTC. Kiểm chứng lệch ngày ngay trong Node với cùng `TZ`:

  ```
  now ISO 2026-12-12T16:38:22.568Z
  UTC slice (getTodayDateString buggy) 2026-12-12
  local YMD 2026-12-13
  ```

  Tức tại thời điểm này: **ngày local = 2026-12-13**, nhưng hàm hiện tại trả **2026-12-12**.

- Ngữ nghĩa đúng của `due_date`: giá trị thuần ngày `YYYY-MM-DD` do người dùng nhập bằng ô chọn ngày local và được validate dạng `YYYY-MM-DD` (`src/lib/validation.ts`, `dateRegex`); seed cũng sinh ngày theo **local date components** (`src/lib/seed.ts`: `getFullYear/getMonth/getDate` trong `offsetDate()`). Vậy “quá hạn” đúng nghĩa là: `status != 'done'` và `due_date < hôm nay theo ngày lịch local`.

## Bằng chứng trước khi sửa

### Baseline trên dữ liệu seed

`GET /api/dashboard` (trước sửa):

```json
{ "totalTasks": 14, "inProgressTasks": 3, "doneTasks": 4, "overdueTasks": 3 }
```

Danh sách task (`GET /api/tasks?limit=50`) cho thấy các task liên quan:

```
13 done        2026-12-12  Kiểm tra độ tương phản màu WCAG AA…
10 in_progress 2026-12-13  Khắc phục lỗi race condition…
9  done        2026-12-09  Validate payload API…
6  done        2026-12-11  Tối ưu Query SQLite…
5  in_progress 2026-12-12  Sửa lỗi CLS nhảy layout…
1  done        2026-12-10  Thiết kế Token màu…
```

- Đúng phải là **1** quá hạn: chỉ task id=5 (`in_progress`, hạn 2026-12-12 < hôm nay local 2026-12-13). Task id=10 hạn **hôm nay** local nên không quá hạn.
- Dashboard trả **3**: 3 task `done` id=1, 6, 9. Tức vừa **thừa** (đếm 3 task done) vừa **thiếu** (bỏ sót id=5) ngay trong baseline.

### Probe có kiểm soát (tạo task mới qua API, đo delta của `overdueTasks`)

Tạo lần lượt các task một-mục-đích và đọc lại dashboard sau mỗi lần. Ngày local hôm nay = 2026-12-13, ngày UTC mà code đang dùng = 2026-12-12.

Output trước sửa (giữ nguyên):

```
START overdueTasks=3
created id=15 status=todo dueDate=2026-12-12 title=W1-A due=local-yesterday 2026-12-12 todo (SHOULD count +1)
  case 'W1-A …': before=3 after=3 delta=0
created id=16 status=done dueDate=2026-12-10 title=W1-B … (SHOULD count +0)
  case 'W1-B …': before=3 after=4 delta=1
created id=17 status=todo dueDate=2026-12-13 title=W1-C due=local-today … (SHOULD count +0)
  case 'W1-C …': before=4 after=4 delta=0
created id=18 status=todo dueDate=2026-12-11 title=W1-D … (SHOULD count +1)
  case 'W1-D …': before=4 after=5 delta=1
created id=19 status=done dueDate=2026-12-12 title=W1-E … (SHOULD +0)
  case 'W1-E …': before=5 after=5 delta=0
created id=20 status=todo dueDate=2026-12-14 title=W1-F due=… future (SHOULD +0)
  case 'W1-F …': before=5 after=5 delta=0
END overdueTasks=5
```

## Từng nguyên nhân và chứng minh riêng

### Nguyên nhân 1 — “Hôm nay” theo UTC → đếm thiếu quanh mốc chuyển ngày

- Vị trí: `src/lib/constants.ts`, `getTodayDateString()` (trước sửa):

  ```ts
  return new Date().toISOString().slice(0, 10); // ngày UTC
  ```

  Hàm này được dùng ở cả hai nơi tính quá hạn: SQL dashboard (`src/app/api/dashboard/route.ts`: `const today = getTodayDateString()`) và helper `isOverdue()` dùng cho badge ở Dashboard/Kanban/Tasks/Drawer.
- Chứng minh: task **W1-A** (`todo`, hạn 2026-12-12 = hôm qua theo local 2026-12-13) **phải** làm tăng `overdueTasks` thêm 1, nhưng delta = **0**. Lý do: code so `due_date < '2026-12-12'` (ngày UTC) nên `2026-12-12 < 2026-12-12` là sai. Task seed id=5 có cùng tình trạng nên cũng bị bỏ sót ở baseline. Task W1-D (hạn 2026-12-11, nhỏ hơn cả ngày UTC) vẫn được đếm (delta=1) — cho thấy lỗi chỉ lộ ra ở biên “hôm qua local / hôm nay UTC”, đúng mô tả “nhất là quanh mốc chuyển ngày”. Ở múi UTC+14, cửa sổ sai lệch là 00:00–14:00 giờ local mỗi ngày.
- Đối chiếu: seed và ô nhập ngày dùng ngày **local**, nên việc so với ngày UTC là lệch chuẩn chứ không phải chủ đích.

### Nguyên nhân 2 — SQL dashboard không loại `status = 'done'` → đếm thừa

- Vị trí: `src/app/api/dashboard/route.ts`, câu tổng hợp task:

  ```sql
  SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
  ```

  Thiếu điều kiện `status != 'done'`.
- Chứng minh: task **W1-B** (`done`, hạn 2026-12-10) **không được** đếm, nhưng delta = **+1**. Ở baseline, cả 3 con số đếm được đều là task `done` (id=1, 6, 9). Đối chiếu nội bộ: helper `isOverdue(dueDate, status)` ở `src/lib/constants.ts` có `if (!dueDate || status === 'done') return false;` và truy vấn “upcoming tasks” trong cùng route cũng lọc `status != 'done'` — chỉ riêng câu đếm tổng quá hạn là thiếu, nên con số trên dashboard mâu thuẫn với các nhãn “Quá hạn” hiển thị cạnh từng task.
- Lưu ý W1-E (`done`, hạn 2026-12-12) cho delta=0 trước sửa là do hai lỗi triệt tiêu nhau ở biên ngày (task done quá khứ bị nguyên nhân 2 kéo vào đếm, nhưng nguyên nhân 1 lại chặn ở ngày UTC) — càng cho thấy phải sửa cả hai, sửa một cái sẽ lộ cái còn lại ở các mốc khác.

### Các biểu hiện đã kiểm tra và không phải nguyên nhân

- Task hạn **hôm nay** (W1-C, 2026-12-13): không bị đếm trước sửa (delta=0) — phép so `< hôm nay` là đúng, không phải lỗi `<=`.
- Task tương lai (W1-F) và task quá hạn rõ ràng (W1-D): hoạt động đúng trước sửa — lỗi không nằm ở định dạng lưu trữ hay so sánh chuỗi `YYYY-MM-DD`.
- Các số khác trên dashboard (tổng task, in-progress, done, theo trạng thái) khớp dữ liệu gốc ở cả trước và sau sửa — đúng như báo cáo “các số khác trông bình thường”.

## Bản sửa (diff tóm tắt, 2 file trong `src/**`)

1. `src/lib/constants.ts` — `getTodayDateString()`: bỏ `toISOString()` (UTC), dùng các thành phần ngày local (`getFullYear/getMonth/getDate`, đúng phong cách `offsetDate()` đã có trong `src/lib/seed.ts`), kèm comment ngắn giải thích vì sao phải là ngày local. Sửa này áp dụng cho cả SQL dashboard lẫn `isOverdue()` (badge từng task) vì cả hai dùng chung hàm.
2. `src/app/api/dashboard/route.ts` — thêm `status != 'done'` vào điều kiện của `overdue_tasks` (cùng cách viết với truy vấn upcoming ngay dưới):
   `due_date IS NOT NULL AND status != 'done' AND due_date < ?`.

Không sửa seed, không sửa dữ liệu, không cài thêm package.

## Kiểm chứng sau khi sửa

Đã chạy `npm run build` thành công (TypeScript qua), khởi động lại đúng lệnh môi trường báo cáo (`TZ=Pacific/Kiritimati`, cổng 3562), rồi kiểm chứng theo hai cách:

### a) Trên chính DB cũ (chứa baseline + probe trước sửa): 5 → 3, khớp tính độc lập

Sau khi sửa, dashboard trên DB cũ trả `overdueTasks=3` (trước sửa là 5 trên cùng dữ liệu). Tính độc lập từ danh sách task với hôm nay local = 2026-12-13 cho đúng 3 task: id=5 (`in_progress`, 2026-12-12), id=15 (W1-A, `todo`, 2026-12-12), id=18 (W1-D, `todo`, 2026-12-11) → `MATCH`. Các task `done` quá hạn (kể cả W1-B/W1-E) không còn bị đếm.

### b) Trên DB mới (seed lại từ đầu): baseline đúng và từng delta đúng

Baseline sau sửa: `overdueTasks=1` (trước sửa: 3), khớp với tính độc lập. Chạy lại cùng probe A–F:

```
START overdueTasks=1
W1-A due=2026-12-12 todo (hôm qua local, phải +1):   before=1 after=2 delta=1
W1-B due=2026-12-10 done (phải +0):                  before=2 after=2 delta=0
W1-C due=2026-12-13 todo (hôm nay, phải +0):         before=2 after=2 delta=0
W1-D due=2026-12-11 todo (phải +1):                  before=2 after=3 delta=1
W1-E due=2026-12-12 done (phải +0):                  before=3 after=3 delta=0
W1-F due=2026-12-14 todo (tương lai, phải +0):       before=3 after=3 delta=0
END overdueTasks=3
```

- Nguyên nhân 1 đóng: W1-A từ delta=0 → **1**.
- Nguyên nhân 2 đóng: W1-B từ delta=1 → **0**.
- Biên hôm nay/tương lai (W1-C, W1-F) vẫn không đếm; quá hạn rõ ràng (W1-D) vẫn đếm.
- Kiểm tra bất biến cuối: `summary.overdueTasks=3` khớp tập tính độc lập `[(18,'todo','2026-12-11'), (15,'todo','2026-12-12'), (5,'in_progress','2026-12-12')]` → `MATCH`; `byStatus`/`totalTasks` vẫn khớp dữ liệu thô (20 task: todo 8, in_progress 3, in_review 3, done 6).
- `npm run lint` pass (exit 0).

Server kiểm chứng (pid của phiên này trên cổng 3562) đã được tắt ở cuối phiên; cổng 3562 đã xuống.

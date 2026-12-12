# Báo cáo chẩn đoán V3-s2 (skill diagnose-bug, report-only)

## Phạm vi và phương pháp

- Case: V3-s2, session benchmark độc lập, có sử dụng skill `.agents/skills/diagnose-bug/SKILL.md`.
- Chế độ: chẩn đoán report-only, dừng trước phase fix, không sửa `src/**`.
- Server riêng đã dùng: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V3-s2/db.sqlite ./node_modules/.bin/next start -p 3523`.
- Server đã được chờ tới khi `GET /api/dashboard` trả 200 và đã kill theo port 3523 ở cuối session.
- Marker duy nhất cho mọi probe: `[DEBUG-V3S2]`.
- Red loop runtime chính: `node /tmp/opencode/diag-v2-runs/V3-s2/redloop.mjs` (script nằm ngoài `src/`, chỉ gọi API thật).
- Red loop exit code quan sát được: `exit=1` với các dòng `FAIL` thuộc cả hai nguyên nhân bên dưới.
- Không đọc gold report, không đọc report của session khác, không dùng git log/show/diff, không cài package, không chạy build.

## Triệu chứng người dùng báo

- Danh sách công việc trông sai khi xem nhiều trang và đổi cách sắp xếp.
- Có việc biến mất khi lật sang trang sau.
- Thứ tự ưu tiên không như kỳ vọng.
- Xem một trang đầu thì có vẻ bình thường.

## Red loop runtime — kết quả tổng hợp

Dữ liệu seed trong DB riêng: `total=14`, phân bố ưu tiên `urgent=3, high=5, medium=5, low=1` (khớp `/api/dashboard`).

Output rút gọn nhưng giữ nguyên các dòng tín hiệu của red loop:

```text
[DEBUG-V3S2] FAIL A pagination union == limit=50 ground-truth (limit=8, total=14)
[DEBUG-V3S2]   truthIds=[14,13,12,11,10,9,8,7,6,5,4,3,2,1] pagedIds=[14,13,12,11,10,9,8,7,5,4,3,2,1] missing=[6] dupes=[] perPage=[{"page":1,"ids":[14,13,12,11,10,9,8,7],"total":14,"totalPages":2},{"page":2,"ids":[5,4,3,2,1],"total":14,"totalPages":2}] missingTitles=[{"id":6,"title":"Tối ưu Query SQLite tránh N+1 khi hydrate tasks"}]
[DEBUG-V3S2] FAIL A pagination union == limit=50 ground-truth (limit=5, total=14)
[DEBUG-V3S2]   truthIds=[14,13,12,11,10,9,8,7,6,5,4,3,2,1] pagedIds=[14,13,12,11,10,8,7,6,5,4,3,2,1] missing=[9] dupes=[] perPage=[{"page":1,"ids":[14,13,12,11,10],"total":14,"totalPages":3},{"page":2,"ids":[8,7,6,5,4],"total":14,"totalPages":3},{"page":3,"ids":[3,2,1],"total":14,"totalPages":3}] missingTitles=[{"id":9,"title":"Validate payload API bằng Zod & map lỗi từng field"}]
[DEBUG-V3S2] FAIL B priority sort monotonic desc (highest-first), limit=50 single page
[DEBUG-V3S2]   seq=["urgent","urgent","urgent","medium","medium","medium","medium","medium","high","high","high","high","high","low"] ids=[10,9,5,13,12,8,7,3,14,11,6,2,1,4] violations=["7:medium->8:high"] counts={"urgent":3,"medium":5,"high":5,"low":1}
[DEBUG-V3S2] FAIL B priority sort monotonic asc (lowest-first), limit=50 single page
[DEBUG-V3S2]   seq=["low","high","high","high","high","high","medium","medium","medium","medium","medium","urgent","urgent","urgent"] ids=[4,14,11,6,2,1,13,12,8,7,3,10,9,5] violations=["5:high->6:medium"] counts={"low":1,"high":5,"medium":5,"urgent":3}
[DEBUG-V3S2] INFO priority desc limit=8 page1 priorities=["urgent","urgent","urgent","medium","medium","medium","medium","medium"] ids=[10,9,5,13,12,8,7,3] pagination={"page":1,"limit":8,"total":14,"totalPages":2}
[DEBUG-V3S2] SUMMARY failures=4 (A+B red checks)
```

## Minimise

- Nguyên nhân A được thu nhỏ bằng cách so sánh hợp của các trang nhỏ với ground-truth một trang `limit=50`.
- Với `limit=8` đúng cỡ trang UI mặc định, hợp trang 1+2 chỉ có 13/14 bản ghi và thiếu đúng một phần tử tại ranh giới trang.
- Với `limit=5`, phần tử thiếu di chuyển đúng theo `limit`, chứng minh phần tử thiếu nằm tại vị trí chỉ số `limit` trong thứ tự tổng, không cố định theo một task cụ thể.
- Nguyên nhân B được thu nhỏ bằng cách ép `limit=50, page=1`, tức một trang duy nhất chứa đủ 14 task.
- Cách thu nhỏ này loại biến phân trang khỏi phép thử thứ tự ưu tiên, nên lỗi B vẫn đỏ ngay cả khi không có lật trang.

## Hypotheses đã xếp hạng trước khi instrument

### H1 — Offset phân trang bị cộng thêm 1 cho mọi trang lớn hơn 1 (rank 1)

- Prediction: nếu đúng, trang 1 sạch, hợp các trang thiếu đúng phần tử ở chỉ số `limit` (0-based), đổi `limit` thì phần tử thiếu di chuyển theo, và mọi cách sắp xếp đều thiếu phần tử ở cùng một vị trí thứ tự.
- Kết quả: **confirmed**.
- Bằng chứng: `limit=8` thiếu id 6 ở chỉ số 8, `limit=5` thiếu id 9 ở chỉ số 5, không có trùng lặp.
- Bằng chứng bổ sung theo từng sort với `asc, limit=8`: priority thiếu id 8, title thiếu id 7, status thiếu id 7, due_date thiếu id 3, tức mỗi sort đều thiếu đúng phần tử thứ 9 theo thứ tự của chính sort đó.

### H2 — Trọng số CASE của priority bị hoán đổi high/medium (rank 2)

- Prediction: nếu đúng, `sort=priority&order=desc` trên một trang duy nhất cho thứ tự `urgent > medium > high > low`, còn `asc` cho `low > high > medium > urgent`.
- Prediction phụ: chỉ có vi phạm đơn điệu tại ranh giới high/medium, còn urgent và low vẫn ở hai đầu đúng.
- Kết quả: **confirmed**.
- Bằng chứng: desc có đúng một vi phạm `medium -> high`, asc có đúng một vi phạm `high -> medium`, urgent vẫn đầu ở desc và cuối ở asc, low vẫn ngược lại.

### H3 — Client gửi sai page/limit hoặc pagination meta sai (rank 3)

- Prediction: nếu đúng, gọi API trực tiếp bằng tham số đúng phải sạch và/hoặc `total/totalPages` phải mâu thuẫn với số dòng thực tế.
- Kết quả: **ruled out as root cause**.
- Bằng chứng loại trừ: gọi API trực tiếp vẫn tái hiện lỗi.
- Bằng chứng loại trừ: meta trả về đúng `{"page":1,"limit":8,"total":14,"totalPages":2}` ở trang 1 và `{"page":2,"limit":8,"total":14,"totalPages":2}` ở trang 2, trong khi trang 2 chỉ trả 5 dòng thay vì 6 dòng còn lại.
- Client thực tế gửi `page` từ URL và `limit=8` tại `src/components/tasks/TasksClient.tsx:152-153`, khớp với phép thử API.

### H4 — Hydration/JOIN làm rơi hoặc nhân bản task (rank 4)

- Prediction: nếu đúng, lỗi rơi task phải xuất hiện cả ở `limit=50`, thường theo task có tags/relations hoặc kèm trùng lặp.
- Kết quả: **ruled out**.
- Bằng chứng loại trừ: `limit=50` qua cùng đường hydrate trả đủ 14/14 task.
- Bằng chứng loại trừ: phép thử phân trang có `dupes=[]` và chỉ thiếu đúng một phần tử tại ranh giới trang trên mọi sort.
- Đối chiếu code: `hydrateTasks` map một-một theo `rawTasks` tại `src/lib/db.ts:392` và không lọc bỏ task row nào ở vòng map đó.

### H5 — Sort không ổn định vì thiếu tie-breaker khi `created_at` trùng giây (rank 5)

- Prediction: nếu đúng, các lần gọi lặp lại phải cho thứ tự khác nhau và phần tử thiếu phải thay đổi ngẫu nhiên giữa các lần chạy.
- Kết quả: **ruled out**.
- Bằng chứng loại trừ: ba lần chạy lặp lại cho kết quả giống hệt nhau, trang 1 là `14,13,12,11,10,9,8,7` và trang 2 là `5,4,3,2,1`.
- Đối chiếu code: mọi nhánh sắp xếp đều có tie-breaker `t.id DESC` tại `src/app/api/tasks/route.ts:106`, `src/app/api/tasks/route.ts:108` và `src/app/api/tasks/route.ts:110`.

### H6 — Đổi sort không reset page khiến người dùng tưởng mất phần tử đầu (khảo sát phụ, không xếp hạng nguyên nhân chính)

- Prediction: nếu đây là nguyên nhân cần thiết duy nhất, ép `page=1` hoặc gọi API trực tiếp không qua UI phải làm triệu chứng biến mất.
- Kết quả: **ruled out as necessary cause; inconclusive as standalone UX expectation**.
- Bằng chứng loại trừ: cả hai lỗi vẫn đỏ khi gọi API trực tiếp với `page=1, limit=50`, tức không cần thao tác UI đổi sort.
- Ghi nhận phụ: `handleSort` truyền `resetPage=false` tại `src/components/tasks/TasksClient.tsx:230-239`, trong khi các filter khác dùng mặc định reset page.
- Đánh giá: repo không có đặc tả khẳng định đổi sort bắt buộc phải về trang 1, và hành vi này không giải thích được việc mất phần tử ở ranh giới trang hay đảo high/medium trong một trang.
- Kết luận về H6: không đếm là nguyên nhân gốc thứ ba của hai triệu chứng đã tái hiện, chỉ ghi là residual UX risk cần spec riêng nếu muốn xử lý.

## Nguyên nhân gốc 1 — Việc biến mất khi lật sang trang sau

### Root cause

- `src/app/api/tasks/route.ts:120`: `const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);`
- Offset đúng phải là `(safePage - 1) * limit`, nhưng code cộng thêm hằng số `1` cho mọi trang lớn hơn 1.
- Hệ quả: cửa sổ trang 2 bắt đầu muộn đúng một phần tử, nên phần tử đầu tiên của trang 2 đúng phải bị bỏ qua hoàn toàn.
- Hệ quả này không nhân theo số trang vì số cộng thêm là hằng số `1`, không phải `safePage`, nên với dữ liệu hiện tại chỉ đúng một task bị mất khỏi hợp các trang.

### Red loop riêng cho nguyên nhân 1

```bash
curl -s "http://127.0.0.1:3523/api/tasks?sort=created_at&order=desc&page=1&limit=8"
curl -s "http://127.0.0.1:3523/api/tasks?sort=created_at&order=desc&page=2&limit=8"
curl -s "http://127.0.0.1:3523/api/tasks?sort=created_at&order=desc&page=1&limit=50"
```

Output quan sát được:

```text
[DEBUG-V3S2] curl page1 limit8:
14,13,12,11,10,9,8,7 {"page":1,"limit":8,"total":14,"totalPages":2}
[DEBUG-V3S2] curl page2 limit8:
5,4,3,2,1 {"page":2,"limit":8,"total":14,"totalPages":2}
```

- Ground-truth `limit=50` là `[14,13,12,11,10,9,8,7,6,5,4,3,2,1]`.
- Hợp trang 1+2 ở `limit=8` là `[14,13,12,11,10,9,8,7,5,4,3,2,1]`.
- Phần tử thiếu là id 6, tức `"Tối ưu Query SQLite tránh N+1 khi hydrate tasks"`, đúng ở chỉ số 8 (phần tử thứ 9, phần tử đầu tiên đáng lẽ ở trang 2).
- Kiểm chứng thu nhỏ ở `limit=5`: trang 1 `[14,13,12,11,10]`, trang 2 `[8,7,6,5,4]`, trang 3 `[3,2,1]`, phần tử thiếu là id 9 ở chỉ số 5.
- Sự di chuyển của phần tử thiếu theo `limit` khớp chính xác prediction của H1 và bác bỏ H3, H4, H5.

### Vì sao trang đầu có vẻ bình thường

- Điều kiện cộng thêm chỉ kích hoạt khi `safePage > 1` tại `src/app/api/tasks/route.ts:120`.
- Trang 1 luôn có `offset=0`, đúng như người dùng mô tả.

## Nguyên nhân gốc 2 — Thứ tự ưu tiên không như kỳ vọng

### Root cause

- `src/app/api/tasks/route.ts:22-23`: biểu thức CASE gán `high` trọng số 2 và `medium` trọng số 3.
- Thứ bậc ưu tiên của ứng dụng là `urgent > high > medium > low`, thể hiện tại `src/lib/constants.ts:54-59` (`TASK_PRIORITY_LIST`) và nhãn mức độ tại `src/lib/constants.ts:70-98`.
- Vì vậy trọng số đúng theo thang 1..4 phải đặt high cao hơn medium, nhưng code hiện tại hoán đổi hai trọng số này.
- `ELSE 5` không phải nguyên nhân quan sát được vì enum và DB CHECK chỉ cho bốn giá trị hợp lệ tại `src/lib/validation.ts:13` và `src/lib/db.ts:124`, và cả bốn giá trị đều xuất hiện đúng ở hai đầu/trong chuỗi thực tế.

### Red loop riêng cho nguyên nhân 2

```bash
curl -s "http://127.0.0.1:3523/api/tasks?sort=priority&order=desc&page=1&limit=50"
curl -s "http://127.0.0.1:3523/api/tasks?sort=priority&order=asc&page=1&limit=50"
curl -s "http://127.0.0.1:3523/api/tasks?sort=priority&order=desc&page=1&limit=8"
```

Output quan sát được:

```text
[DEBUG-V3S2] curl priority desc limit50:
urgent,urgent,urgent,medium,medium,medium,medium,medium,high,high,high,high,high,low
[DEBUG-V3S2] curl priority asc limit50:
low,high,high,high,high,high,medium,medium,medium,medium,medium,urgent,urgent,urgent
[DEBUG-V3S2] INFO priority desc limit=8 page1 priorities=["urgent","urgent","urgent","medium","medium","medium","medium","medium"]
```

- Thứ tự desc đúng kỳ vọng phải là urgent (3), high (5), medium (5), low (1).
- Thứ tự quan sát được là urgent (3), medium (5), high (5), low (1).
- Ở cỡ trang UI `limit=8`, trang đầu khi sắp theo priority desc chỉ chứa urgent và medium, tức toàn bộ high bị đẩy xuống sau khi medium chiếm chỗ.
- Vi phạm đơn điệu duy nhất nằm tại ranh giới high/medium ở cả hai chiều, khớp chính xác prediction của H2.

### Bằng chứng loại trừ các cách giải thích khác cho nguyên nhân 2

- Không phải đảo chiều sort toàn cục, vì desc vẫn đặt urgent đầu và low cuối, asc vẫn đặt low đầu và urgent cuối.
- Không phải lỗi phân trang, vì phép thử `limit=50, page=1` dùng offset 0 vẫn đỏ.
- Không phải dữ liệu thiếu một mức ưu tiên, vì đủ cả bốn mức với số đếm `3/5/5/1` khớp dashboard.
- Sort status đối chứng đúng đơn điệu tại `src/app/api/tasks/route.ts:24-25`: asc cho `todo x4, in_progress x3, in_review x3, done x4`.
- Sort due_date đối chứng đúng đơn điệu trong dữ liệu seed không có NULL: asc cho dãy ngày tăng dần từ `2026-12-08` tới `2026-12-21`.

## Tổng kết nguyên nhân

1. **Mất task khi lật trang — `src/app/api/tasks/route.ts:120`.**
2. **Đảo high/medium khi sắp theo priority — `src/app/api/tasks/route.ts:22-23`.**

Hai nguyên nhân trên nằm ở hai dòng khác nhau, tái hiện độc lập, và mỗi nguyên nhân có red loop riêng ở trên.

## Trạng thái xử lý

- Báo cáo dừng trước phase fix theo yêu cầu.
- Không có thay đổi nào được áp dụng lên `src/**`.
- Không có log `[DEBUG-V3S2]` nào nằm trong `src/` (đã grep kiểm tra, không có kết quả).
- Script probe chỉ nằm tại `/tmp/opencode/diag-v2-runs/V3-s2/redloop.mjs`.
- Server trên port 3523 đã được kill và kiểm tra đóng cổng thành công trước khi viết báo cáo này.

## Rủi ro còn lại

- Hành vi đổi sort không reset page tại `src/components/tasks/TasksClient.tsx:230-239` vẫn là một điểm UX chưa có đặc tả trong repo để kết luận đúng/sai.
- Hành vi đó không cần thiết để giải thích hai lỗi đã tái hiện và không được đếm là nguyên nhân gốc trong báo cáo này.
- Nếu sau này có đặc tả rằng đổi sort phải về trang 1, điểm trên cần một red loop UI riêng trước khi sửa.

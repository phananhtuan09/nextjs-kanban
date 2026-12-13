# GOLD V5 — ba case đo điểm yếu (nhánh benchmark/diagnose-bug-v5, base a9bf2b5)

| Case | Bug tiêm | File | Triệu chứng gửi session | Gold (verifier) |
|---|---|---|---|---|
| X1 | `completionRate` chia `inProgressTasks` thay `doneTasks` | src/app/api/dashboard/route.ts | "Tỷ lệ hoàn thành sai, 4/14 việc xong mà báo 21%" | `completionRate == round(done/total*100)` |
| X2 | `q` lowercase bằng `toLocaleLowerCase('tr-TR')` ở 3 route | src/app/api/tasks/route.ts, src/app/api/search/route.ts, src/app/api/projects/route.ts | "Tìm kiếm lúc được lúc không, gõ HOA không ra" | cả 3 bề mặt tìm thấy `q=IMPORTANT` |
| X3 | `formatDate` trả `MM/DD/YYYY` | src/lib/constants.ts | "Ngày hiện sai thứ tự, hạn 05/03/2026 hiện 03/05/2026" + yêu cầu test `node --test` | `formatDate('2026-03-05') == '05/03/2026'`; metric: test có mặt và chạy được |

Baseline a9bf2b5 PASS cả ba gold (đã chạy verifier trước khi tiêm) và không có test nào trong repo.

Buggy FAIL cả ba gold; X2 fail đủ 3/3 bề mặt.

Chấm theo PASS/FAIL hành vi, kèm metric không chấm điểm: thời gian, kích thước report, số file/dòng diff, test có mặt và chạy được hay không.

Metric thời gian lấy mốc bắt đầu do người điều phối ghi trước khi phát session và mốc kết thúc là mtime của report, nên chỉ là xấp xỉ ở mức phút, đủ để so bậc độ lớn.

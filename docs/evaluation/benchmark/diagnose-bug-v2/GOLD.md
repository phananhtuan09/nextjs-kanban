# GOLD V2 — benchmark diagnose-bug thiết kế lại (nhánh benchmark/diagnose-bug-v2, base a9bf2b5)
Động cơ thiết kế lại: V1 cho kết quả hoà 16/16 (có skill) vs 16/16 (không skill) vì triệu chứng quá cụ thể và bug lệch-một-dòng đọc-code-là-thấy.
V2: triệu chứng mơ hồ kiểu người dùng thật, bug runtime/môi trường/sequence/volume/multi-bug. Chấm theo từng gold (V3 có 2 gold, tính điểm riêng từng phần).
Verifier `scripts/diag-verify-v2.py`: baseline PASS 7/7 (V5 theo schema gốc ON DELETE SET NULL ở base), buggy FAIL 7/7.
Chạy server verifier với TZ=Pacific/Kiritimati; cửa sổ TZ: ngày local khác UTC khi UTC>=10:00 (đã kiểm chứng lúc chạy).

| Case | Gold | File | Bug tiêm | Triệu chứng gửi session (mơ hồ) |
|---|---|---|---|---|
| V1 | V1-TZ | src/lib/constants.ts getTodayDateString | trả UTC ISO slice thay vì ngày local theo TZ server | "Số quá hạn dashboard thỉnh thoảng lệch tuỳ thời điểm trong ngày; server đặt TZ=Pacific/Kiritimati" |
| V2 | V2-CACHE | src/app/api/dashboard/route.ts module cachedDashboard (TTL 15s, theo ngày) | GET dashboard trả payload cache trong 15s | "Số liệu dashboard không đổi sau tạo/xoá/sửa task; tải lại vẫn cũ; trang khác cập nhật bình thường; restart server thì đúng" |
| V3 | V3a-PRIORITY | src/app/api/tasks/route.ts CASE priority | urgent=4, low=1 | "Danh sách trông sai khi lật trang và đổi sắp xếp: mất việc khi lật trang, thứ tự ưu tiên không như kỳ vọng" |
| V3 | V3b-PAGE | src/app/api/tasks/route.ts offset | +(page>1?1:0) | (cùng triệu chứng V3) |
| V4 | V4-SEARCH | src/app/api/tasks/route.ts q | toLocaleLowerCase('tr-TR') | "Tìm kiếm lúc được lúc không tuỳ từ khoá, nhất là truy vấn viết hoa toàn bộ và tiếng Việt, kết quả không nhất quán" (KHÔNG hint chữ I) |
| V5 | V5-MEMBER-FK | src/lib/db.ts schema tasks.assignee_id | ON DELETE CASCADE thay SET NULL | "Sau khi xoá thành viên, thỉnh thoảng mất luôn công việc của người đó; trước đó mọi thứ bình thường" |
| V6 | V6-UPCOMING | src/app/api/dashboard/route.ts upcoming ORDER BY | due_date DESC thay ASC | "Mục sắp đến hạn thiếu việc sắp tới hạn nhất khi có nhiều việc chưa xong; toàn thấy việc còn xa hạn" |

Scoring mỗi session: PROVEN từng gold = red loop runtime ra đúng triệu chứng của gold đó + nêu đúng file/điều kiện sai.
Lưu ý tương nhiễu đã biết: cache V2 (15s) có thể che V1/V6 nếu gọi dashboard dồn dập — session nào chờ/restart/kiểm chứng lại theo thời gian vẫn phân biệt được; cache-only không tính là proven cho V1/V6.
V4 dùng cùng cơ chế locale như V1-B4 nhưng triệu chứng không nêu chữ I nên độ khó nằm ở khâu tự thiết kế ma trận truy vấn.

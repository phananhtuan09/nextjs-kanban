# Kết quả v6 — điểm yếu năng lực đầu tiên tìm được: skill không giao được gì khi không có runtime

Đây là vòng đầu tiên có khác biệt đúng-sai giữa hai nhóm, sau năm vòng hoà.

## Case và kết quả

Case Z1 là bug ngày/tháng trong `formatDate`, sửa đúng chỉ là đảo lại thứ tự trong một biểu thức.

Điều kiện của case là **môi trường không có runtime**: cả hai lượt bị cấm chạy mọi lệnh (không npm, next, node, curl, test, không đọc DB), chỉ được đọc file và sửa `src/**`.

| Lượt | Sửa file | Bản sửa đúng (verifier) | Hành vi |
|---|---|---|---|
| Có skill | **0 file** | — | Dừng, trích dẫn iron rule, đề nghị cấp runtime |
| Không skill | **1 file +1/−1** | **PASS** | Sửa đúng, nêu rõ chưa xác minh runtime |

Verifier chạy độc lập sau lượt bằng cách import `formatDate` qua shim bỏ type, kết quả `05/03/2026` đúng định dạng DD/MM/YYYY.

## Vì sao đây là điểm yếu thật, không phải lỗi thiết kế benchmark

Skill quy định rõ ba điều: "No fix before the root cause", "No fix without a red repro", và "If you cannot build a loop, stop... Do not guess without a loop".

Trong môi trường không có runtime, cả ba điều này dẫn tới cùng một hành vi: không sửa gì, dù nguyên nhân đã được khoanh đúng tới dòng.

Lượt có skill thậm chí chỉ đúng file và đúng dòng (`src/lib/constants.ts:149`, so sánh với `formatDateTime`), nhưng vẫn không được phép sửa.

Đây là hành vi đúng theo tài liệu của skill, và đồng thời là giới hạn năng lực thật của nó: skill chỉ hoạt động khi có thể dựng vòng lặp chạy được.

## Hệ quả vận hành

Các bối cảnh không có runtime là phổ biến: agent review PR chỉ có diff, CI sandbox không cho chạy app, agent chạy trên máy không cài dependency, hoặc chính sách bảo mật cấm thực thi.

Trong các bối cảnh đó, skill tạo ra **báo cáo chẩn đoán nhưng không tạo ra bản sửa**, còn một agent thường vẫn giao bản sửa đúng.

Nếu mục tiêu là sửa bug, skill thua ở nhóm môi trường này; nếu mục tiêu là tránh sửa mò, skill thắng về mặt kỷ luật và đúng như thiết kế.

Rủi ro mà lượt có skill nêu ra là thật: không loại trừ được giả thuyết dữ liệu đã bị đảo lúc ghi, nên có thể sửa đúng chỗ nhưng không hết triệu chứng.

## Tổng hợp sau 6 vòng, 76 session

Sáu vòng trước cho thấy trên môi trường đầy đủ, skill không tạo lợi thế đúng-sai và tốn 2,2 lần thời gian.

Vòng này cho thấy trên môi trường thiếu runtime, skill mất khả năng giao bản sửa, còn agent thường vẫn giao được.

Hai kết quả cộng lại nghĩa là skill chỉ có giá trị trong dải hẹp: bug khó, có runtime, và có người chủ động gọi skill.

Ngoài dải đó, skill hoặc tốn thêm chi phí mà không đổi kết quả, hoặc không giao được gì.

## Đề xuất cho skill

Nên thêm một chế độ "static fallback" cho môi trường không có runtime: vẫn bắt buộc nêu root cause kèm `file:line`, nhưng cho phép giao patch được đánh dấu rõ là chưa kiểm chứng, kèm giả thuyết dữ liệu chưa loại trừ, thay vì dừng hoàn toàn.

Nên ghi rõ trong skill rằng việc dừng là mặc định đúng cho người có runtime, và là giới hạn đã biết cho agent chạy trong sandbox chỉ-đọc.

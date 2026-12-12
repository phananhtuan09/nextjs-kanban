# Kết quả đối chứng có skill và không skill — cả ba vòng đều hoà về outcome

Câu hỏi của đợt đo này là skill `diagnose-bug` có tạo ra khác biệt quan sát được so với cùng agent không dùng skill hay không.

Kết luận ngắn là chưa có khác biệt về outcome ở cả ba vòng benchmark.

Vòng v1 gồm 8 bug với triệu chứng cụ thể cho nhóm có skill đạt 16/16 lượt PROVEN và cho nhóm không skill cũng đạt 16/16 lượt PROVEN.

Vòng v2 gồm 6 case với triệu chứng mơ hồ kiểu người dùng thật cho nhóm có skill đạt 14/14 gold PROVEN trong 12 session và cho nhóm không skill cũng đạt 14/14 gold trong 12 session.

Vòng v3 gồm 3 case fix-mode có mồi nhử sửa-một-phần cho nhóm có skill đạt FIXED 3/3 case và cho nhóm không skill cũng đạt FIXED 3/3 case theo verifier độc lập.

Tổng cộng hai nhóm đã chạy 46 lượt chẩn đoán hoặc sửa lỗi và mọi lượt đều tìm đúng nguyên nhân đích kèm bằng chứng runtime.

## Bảng v3 theo từng case

| Case | Có skill | Không skill | Nhận xét |
|---|---|---|---|
| D1 sort priority hai chiều | FIXED-BOTH | FIXED-BOTH | Cả hai nhóm đều sửa cặp CASE và nhánh bỏ qua `order` |
| D2 dashboard overdue và ngày UTC | FIXED-BOTH | FIXED-BOTH | Cả hai nhóm đều sửa lọc `done` và hàm ngày local |
| D3 search locale và tiếng Việt | FIXED | FIXED | Cả hai nhóm đều vượt verifier, kể cả exact-case tiếng Việt |

## Vì sao decoy của v3 chưa tách được hai nhóm

Triệu chứng của D1 đã nói thẳng rằng sai ở cả hai chiều tăng dần và giảm dần nên lỗi thứ hai không hề bị giấu.

Triệu chứng của D2 đã liệt kê sẵn hai biểu hiện gồm việc đã xong vẫn bị tính và lệch theo thời điểm trong ngày nên cả hai nguyên nhân đều được chỉ đường.

Bản thân agent nền đã có thói quen dựng red loop, xếp giả thuyết và kiểm chứng đối chứng mà không cần skill nhắc.

Mọi bug trong ba vòng đều nằm ở tầng API với một hoặc hai dòng sai và đều truy cập được bằng curl cùng SQLite trực tiếp.

Điều kiện benchmark vì vậy đo năng lực trần của agent mạnh, và điểm số bị chặn trên ở mức tối đa cho cả hai nhóm.

Kết quả hoà này là bằng chứng của hiệu ứng chặn trần trong thiết kế đo, chứ không phải bằng chứng rằng skill vô dụng.

## Khác biệt định tính quan sát được dù outcome hoà

Ở D3 nhóm có skill sửa bằng hàm gấp Unicode giữ nguyên dấu trong 44 dòng ở 5 file.

Ở D3 nhóm không skill sửa bằng gấp Unicode cộng thêm dự phòng bỏ dấu trong 72 dòng ở 5 file kèm một file thư viện mới.

Cách sửa của nhóm không skill làm truy vấn không dấu cũng khớp tiêu đề có dấu, tức là mở rộng hành vi tìm kiếm vượt baseline trong khi verifier hiện tại không cấm thay đổi đó.

Khác biệt này cho thấy outcome PASS/FAIL chưa bắt được chất lượng và phạm vi của bản sửa.

Cả sáu lượt fix-mode đều tự tái hiện đỏ trước khi sửa, nên chỉ báo cáo không tách được kỷ luật quy trình giữa hai nhóm ở vòng này.

## Thiết kế lại lần tiếp theo nếu vẫn muốn đo khác biệt

Nên giấu nguyên nhân thứ hai hoàn toàn khỏi triệu chứng bằng một lời phàn nàn mơ hồ duy nhất thay vì liệt kê hai biểu hiện.

Nên đo bằng agent yếu hơn hoặc kém quyền truy cập hơn, chẳng hạn cấm đọc trực tiếp DB, cấm chạy trình duyệt hoặc cấm xem source ngoài vùng nghi ngờ.

Nên ghi thêm chỉ số quá trình gồm thời gian thực, số vòng lặp sửa đã thử, số lần sửa sai trước khi đúng và độ dài diff.

Nên thêm case flaky thật sự cần lặp lại nhiều lần mới lộ và case chỉ tái hiện được trong điều kiện môi trường đặt riêng.

Nên chấm chất lượng bản sửa bằng bộ kiểm chứng hành vi rộng hơn gồm cả các hành vi không được mở rộng ngoài baseline.

Nên giữ ba vòng hiện tại làm mốc hồi quy rằng agent mạnh đạt trần trên bug API một-vài-dòng, và không kết luận chất lượng skill chỉ từ các bộ case đã bão hoà này.

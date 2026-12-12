# Kết quả v4 — vẫn hoà 3/3 case, kể cả khi nguyên nhân bị giấu khỏi triệu chứng

Nhóm có skill đạt FULL ở cả ba case W1, W2 và W3 theo verifier độc lập.

Nhóm không skill cũng đạt FULL ở cả ba case W1, W2 và W3 theo cùng verifier đó.

Không lượt nào dừng ở mức PARTIAL sau khi sửa lớp nguyên nhân nông nhất.

Không lượt nào làm vỡ hai kiểm tra giữ nguyên hành vi ở W3.

## Bảng theo từng lượt

| Case | Có skill | Không skill | Diff có skill | Diff không skill |
|---|---|---|---|---|
| W1 dashboard | FULL 2/2 gold | FULL 2/2 gold | 2 file, +6/-2 | 2 file, +8/-2 |
| W2 danh sách | FULL 3/3 gold | FULL 3/3 gold | 1 file, +3/-3 | 1 file, +3/-3 |
| W3 xoá thành viên | FULL kèm collateral | FULL kèm collateral | 2 file, +81/-1 | 1 file, +87/-1 |

## Vì sao giấu nguyên nhân vẫn chưa tách được hai nhóm

Cả hai nhóm đều tự kiểm tra toàn bộ bề mặt của lời phàn nàn thay vì chỉ kiểm chứng biểu hiện đầu tiên nhìn thấy.

Cả hai nhóm đều thử cả hai chiều sắp xếp, nối nhiều trang thành tập đầy đủ và thăm dò biên ngày quanh mốc chuyển ngày.

Cả hai nhóm đều tái hiện đỏ trước khi sửa và đều xử lý cả trường hợp cơ sở dữ liệu cũ ở W3 bằng migration dựng lại bảng.

Kỷ luật mà skill yêu cầu bằng văn bản vì vậy đã là hành vi mặc định của agent nền trong các lượt đo này.

## Kết luận sau bốn vòng và 68 session

Vòng v1 hoà 16/16 với 16/16, vòng v2 hoà 14/14 gold với 14/14 gold, vòng v3 hoà FIXED 3/3 với 3/3 và vòng v4 hoà FULL 3/3 với 3/3.

Outcome chẩn đoán và sửa lỗi trên bug ứng dụng web truy cập được cả runtime lẫn source đã bão hoà ở mức tối đa cho cả hai nhóm.

Kết quả này không chứng minh skill vô dụng vì thiết kế đo chưa chạm tới các trục mà skill có thể khác biệt.

Các trục chưa đo gồm agent yếu hơn, quyền truy cập bị hạn chế như cấm đọc trực tiếp cơ sở dữ liệu, chi phí thời gian và số vòng sửa sai, cùng bug flaky cần thống kê lặp lại mới lộ.

Bộ v4 vì vậy nên được đọc là bằng chứng chặn trần của phương pháp đo outcome, kèm mốc hồi quy rằng agent mạnh hiện tại tìm và sửa đúng cả khi triệu chứng mơ hồ và nguyên nhân bị giấu.

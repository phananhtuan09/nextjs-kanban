# Đối chứng có skill và không skill trên bộ v1 — hoà 16/16

Nhóm có skill đạt 16/16 lượt PROVEN như đã công bố trong `RESULTS.md` cùng thư mục.

Nhóm không skill chạy thêm 16 lượt độc lập trên đúng 8 bug và đúng triệu chứng cũng đạt 16/16 lượt PROVEN.

Mọi lượt không skill đều nêu đúng root cause kèm `file:line` và đều có bằng chứng runtime tự dựng.

Chênh lệch outcome giữa hai nhóm trên bộ v1 là 0.

Bộ v1 vì vậy không đủ sức khẳng định giá trị riêng của skill.

Bộ v2 với triệu chứng mơ hồ và bug runtime cũng cho kết quả hoà 14/14 gold ở cả hai nhóm tại nhánh `benchmark/diagnose-bug-v2`.

Bộ v3 với fix-mode và mồi nhử sửa-một-phần cũng cho kết quả hoà FIXED 3/3 ở cả hai nhóm tại nhánh `benchmark/diagnose-bug-v3`.

Báo cáo gốc của 16 lượt không skill nằm tại `runs-noskill/` cùng thư mục này.

Phân tích vì sao cả ba vòng đều bão hoà và hướng thiết kế tiếp theo nằm trong `RESULTS.md` của thư mục `diagnose-bug-v3` ở nhánh v3.

# Benchmark diagnose-bug v4 — một lời phàn nàn mơ hồ, nguyên nhân ẩn hoàn toàn

Benchmark v4 là vòng thiết kế lại thứ ba, sửa các điểm yếu đã chỉ ra ở ba vòng trước.

Nhánh này được tách từ commit cài skill `a9bf2b5` và tiêm ba case W1–W3 trong commit `b2add15`.

Skill được đo là `diagnose-bug` từ PR #121 của `phananhtuan09/ai-agent-workflow`, cài tại `.agents/skills/diagnose-bug/`.

Khác biệt cốt lõi của v4 là triệu chứng gửi cho session chỉ là một lời phàn nàn mơ hồ duy nhất.

Triệu chứng không liệt kê biểu hiện, không nêu chiều sắp xếp, không nêu điều kiện kích hoạt và không gợi ý số lượng nguyên nhân.

W1 giấu nguyên nhân ngày UTC sau lời phàn nàn đếm thừa đếm thiếu quanh mốc chuyển ngày.

W2 giấu cả ba nguyên nhân gồm cặp hạng hoán đổi, nhánh bỏ qua chiều sắp xếp và lệch phân trang sau lời phàn nàn danh sách không đáng tin.

W3 giấu cơ chế khoá ngoại sau lời phàn nàn mất dữ liệu sau thao tác quản trị thành viên.

Mỗi case chạy một lượt có skill và một lượt không skill ở chế độ fix-mode tuần tự trên cùng một cây thư mục.

Cây được reset về đúng commit buggy sau mỗi lượt và patch của từng lượt được lưu tại `patches/`.

Kết quả được chấm lại bằng verifier độc lập `scripts/diag-verify-v4.py`, kèm bộ kiểm tra hành vi phải giữ nguyên ở W3 và thống kê diff của từng bản sửa.

Gold chi tiết nằm ở `GOLD.md` và kết quả nằm ở `RESULTS.md`.

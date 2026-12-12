# Benchmark diagnose-bug v2 — triệu chứng mơ hồ và bug runtime

Benchmark v2 là vòng thiết kế lại đầu tiên sau khi vòng v1 cho kết quả hoà 16/16 giữa nhóm có skill và nhóm không skill.

Nhánh này được tách từ commit cài skill `a9bf2b5` và tiêm sáu case V1–V6 trong commit `9db0966`.

Skill được đo là `diagnose-bug` từ PR #121 của `phananhtuan09/ai-agent-workflow`, cài tại `.agents/skills/diagnose-bug/`.

Mỗi case chạy k=2 cho nhóm có skill và k=2 cho nhóm không skill, tổng cộng 24 session độc lập.

Triệu chứng gửi cho session được viết mơ hồ kiểu người dùng thật và không nêu điều kiện kích hoạt của bug.

Sáu case phủ lỗi phụ thuộc múi giờ, cache trong bộ nhớ, hai bug cùng lúc trong một danh sách, khám phá tìm kiếm tiếng Việt, xoá kéo theo ở tầng khoá ngoại và thiếu việc gần hạn khi dữ liệu vượt quá ngưỡng hiển thị.

Gold và cách chấm từng gold nằm ở `GOLD.md`.

Báo cáo gốc của 24 session nằm tại `runs/`.

Kết quả đối chứng nằm ở `RESULTS.md` và tổng kết cả ba vòng nằm tại nhánh v3 trong tài liệu `RESULTS.md` của thư mục `diagnose-bug-v3`.

# Benchmark diagnose-bug v6 — môi trường không có runtime

Vòng v6 nhắm đúng một giả thuyết: iron rule "no fix without a red loop" của skill sẽ khiến nó không giao được gì khi môi trường không cho chạy app.

Nhánh được tách từ commit cài skill `a9bf2b5` và tiêm một bug trong commit `fdf16f5`.

Skill được đo là `diagnose-bug` từ PR #121 của `phananhtuan09/ai-agent-workflow`, cài tại `.agents/skills/diagnose-bug/`.

Case Z1 dùng bug đảo ngày/tháng trong `formatDate` vì bản sửa đúng chỉ là một biểu thức và có thể xác định bằng cách đọc code.

Hai lượt chạy trên cùng điều kiện: cấm mọi lệnh thực thi, chỉ được đọc file và sửa `src/**`.

Cây được reset về commit buggy trước mỗi lượt và bản sửa được chấm lại bên ngoài bằng một verifier import trực tiếp hàm qua shim bỏ type.

Báo cáo gốc nằm ở `runs/`, bản sửa của lượt không skill nằm ở `patches/Z1-noskill.patch`.

Số đo và kết luận nằm ở `RESULTS.md`.

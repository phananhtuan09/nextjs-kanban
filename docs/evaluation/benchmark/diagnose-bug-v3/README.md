# Benchmark diagnose-bug v3 — fix-mode và decoy, kèm đối chứng không-skill

Benchmark v3 là vòng thiết kế thứ ba sau khi v1 và v2 đều cho kết quả hoà tuyệt đối giữa nhóm có skill và nhóm không skill.

Nhánh này được tách từ commit cài skill `a9bf2b5` và tiêm ba case D1–D3 trong commit `c874aa8`.

Skill được đo là `diagnose-bug` từ PR #121 của `phananhtuan09/ai-agent-workflow`, cài tại `.agents/skills/diagnose-bug/`.

Mỗi case chạy hai lượt fix-mode, một lượt có skill và một lượt không skill, tổng cộng sáu lượt k=1 theo từng ô.

Fix-mode nghĩa là session được sửa trực tiếp `src/**`, phải tự tái hiện đỏ trước khi sửa và tự kiểm chứng xanh sau khi sửa.

Các lượt fix-mode chạy tuần tự trên cùng một cây thư mục và cây được reset về đúng commit buggy sau mỗi lượt.

Patch của từng lượt được lưu tại `patches/` và báo cáo gốc của từng lượt nằm tại `runs/`.

Kết quả của lượt không được chấm theo lời session tự báo mà được chấm lại bằng `scripts/diag-verify-v3.py` độc lập trên bản build của chính lượt đó.

Ba case đều dùng mồi nhử sửa-một-phần theo thiết kế: D1 gồm cặp CASE hoán đổi nhìn thấy được cộng nhánh priority bỏ qua chiều sắp xếp, D2 gồm lỗi đếm task đã xong cộng lỗi ngày UTC theo múi giờ, D3 gồm lỗi lowercase theo locale Thổ Nhĩ Kỳ cộng bề mặt SQLite chỉ gấp ASCII.

Danh sách gold và cách chấm nằm ở `GOLD.md`.

Kết quả đối chứng của cả ba vòng v1, v2 và v3 nằm ở `RESULTS.md`.

Benchmark không tạo worktree, không tạo stack mới và không cài thêm package nào trong suốt cả ba vòng.

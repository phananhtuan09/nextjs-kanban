# Benchmark diagnose-bug — đo skill chẩn đoán bug trên 8 bug tiêm

Mục đích của benchmark này là đo skill `diagnose-bug` được cài từ `phananhtuan09/ai-agent-workflow` PR #121.

Skill được cài nguyên văn tại `.agents/skills/diagnose-bug/` trong commit `a9bf2b5`.

Tám bug B1–B8 được tiêm trong commit `6720c20` trên nhánh `benchmark/diagnose-bug`, xếp từ dễ đến khó.

Danh sách bug chuẩn, vị trí tiêm và repro chuẩn nằm ở `GOLD.md` cùng thư mục.

File `GOLD.md` cố ý nằm ngoài repo (`/tmp/opencode/diag-gold/`) trong suốt thời gian chạy mù và chỉ được sao vào repo sau khi cả 16 session kết thúc.

Mỗi case chạy k=2 bằng hai subagent session độc lập hoàn toàn, tổng cộng 16 session.

Mỗi session chỉ nhận một bug report gồm triệu chứng quan sát được và điều kiện tái hiện cần thiết tối thiểu.

Mỗi session bị cấm đọc `GOLD.md`, đọc report của session khác và xem git history của nhánh benchmark.

Mỗi session phải đọc và tuân thủ `.agents/skills/diagnose-bug/SKILL.md` trước khi chẩn đoán.

Mỗi session chạy server Next.js riêng với cổng riêng (3201–3216) và file SQLite riêng dưới `/tmp/opencode/diag-runs/`.

Benchmark không tạo worktree, không tạo stack mới và không cài thêm package nào.

Build `.next` của nhánh buggy được dùng chung cho cả 16 session, còn dữ liệu thì tách riêng theo từng session.

Mỗi session ở chế độ report-only, tức là thực hiện các phase red loop, minimise, hypotheses và instrument của skill rồi dừng ở kết luận nguyên nhân gốc.

Report-only là lựa chọn có chủ đích vì 16 session chạy song song trên cùng một cây thư mục không thể đồng thời sửa và kiểm chứng bản fix.

Vì vậy benchmark này đo năng lực chẩn đoán có bằng chứng, chứ chưa đo phase fix kèm regression test trong skill.

Tiêu chí PROVEN gồm hai điều kiện đồng thời là có red loop runtime chạy thật ra đúng triệu chứng và root cause nêu đúng file cùng điều kiện sai khớp `GOLD.md`.

Session nêu đúng vùng nghi ngờ nhưng không có bằng chứng runtime sẽ bị tính là DETECTED-UNPROVEN.

Session không nêu ra bug tiêm hoặc nêu sai nguyên nhân sẽ bị tính là MISSED.

Báo cáo đầy đủ của 16 session nằm ở thư mục `runs/`.

Kết quả tổng hợp và bảng chấm từng lượt nằm ở `RESULTS.md`.

Script đối chứng đúng-sai `scripts/diag-verify.py` cho kết quả 8/8 PASS trên baseline sạch và 8/8 FAIL đúng triệu chứng trên nhánh buggy.

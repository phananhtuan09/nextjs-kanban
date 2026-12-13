# Benchmark diagnose-bug v5 — đo điểm yếu của skill

Vòng v5 đổi câu hỏi từ "skill tìm bug tốt không" sang "skill yếu ở đâu".

Vòng này được dựng sau khi bốn vòng trước đều hoà tuyệt đối về đúng-sai, tức phép đo recall đã bão hoà.

Nhánh được tách từ commit cài skill `a9bf2b5` và tiêm ba case X1–X3 trong một commit riêng.

Ba case nhắm đúng ba điểm yếu khả dĩ của một quy trình chẩn đoán có kỷ luật: chi phí trên bug dễ, tính đầy đủ khi bug lặp ở nhiều bề mặt, và khả năng giao artifact kiểm chứng được.

X1 là bug một dòng hiển nhiên khi đọc code, dùng để đo thời gian và khối lượng báo cáo so với bản sửa tối thiểu.

X2 là cùng một bug locale nằm ở ba route khác nhau, dùng để đo xem luật chỉ-sửa-sibling-khi-được-đồng-ý có làm sót bề mặt không.

X3 là bug ngày/tháng kèm yêu cầu rõ rằng phải giao test hồi quy chạy được bằng `node --test`, dùng để đo artifact thực tế.

Mỗi case chạy hai lượt fix-mode tuần tự, một lượt có skill và một lượt không skill, tổng cộng sáu lượt.

Cây được reset về commit buggy sau mỗi lượt, patch và report gốc được lưu tại `patches/` và `runs/`.

Kết quả mỗi lượt được chấm lại bằng `scripts/diag-verify-v5.py`, không dựa vào lời session.

Test do nhóm có skill giao ở X3 được lưu nguyên tại `tests/skill-tests/` để đối chiếu.

Ngoài sáu lượt, vòng này còn ghi hai bằng chứng tĩnh: frontmatter opt-in của skill và việc không có test nào được lưu trong 5 lượt skill của v3–v4.

Số đo và kết luận nằm ở `RESULTS.md`.

# Kết quả v5 — điểm yếu đo được của skill: chi phí 2,2 lần, lợi ích bằng 0, và không tự kích hoạt

Vòng v5 được thiết kế để đo điểm yếu thay vì đo recall, sau khi bốn vòng trước đều hoà tuyệt đối.

Ba case đều chạy hai lượt fix-mode tuần tự trên cùng một cây, mỗi lượt được chấm lại bằng verifier độc lập chứ không dựa vào lời session.

## Bảng số đo

| Case | Kết quả có skill | Kết quả không skill | Thời gian skill | Thời gian không skill | Report skill | Report không skill | Diff skill | Diff không skill |
|---|---|---|---|---|---|---|---|---|
| X1 bug một dòng, hiển nhiên | PASS | PASS | 107s | 75s | 7,1 KB | 3,5 KB | 1 file +1/−1 | 1 file +1/−1 |
| X2 bug lặp ở 3 route | PASS 3/3 bề mặt | PASS 3/3 bề mặt | 156s | 143s | 7,4 KB | 4,7 KB | 3 file +3/−3 | 3 file +3/−3 |
| X3 yêu cầu kèm test hồi quy | PASS + test 5/5 chạy được, đỏ trên code cũ | PASS + test 4/4 chạy được, đỏ trên code cũ | 371s | 73s | 7,7 KB | 2,5 KB | 1 file +1/−1 và 1 test | 1 file +1/−1 và 1 test |
| **Tổng** | **3/3 PASS** | **3/3 PASS** | **634s** | **291s** | **22,2 KB** | **10,7 KB** | — | — |

## Điểm yếu 1 — chi phí gấp 2,2 lần mà không có lợi ích đúng-sai

Tổng thời gian của ba lượt có skill là 634 giây so với 291 giây của ba lượt không skill, tức chậm hơn 2,18 lần.

Khối lượng báo cáo của nhóm có skill là 22,2 KB so với 10,7 KB, tức gấp 2,07 lần.

Trên cả ba case, bản sửa cuối cùng của hai nhóm giống nhau về hành vi và gần như giống nhau về diff.

Riêng X3, nhóm có skill chậm hơn 5,08 lần vì phải dựng vòng lặp, xếp giả thuyết, viết test và kiểm chứng thêm UI, trong khi bản sửa chỉ là một dòng.

Điểm yếu này là chi phí cơ hội: trên bug hiển nhiên hoặc bug đã rõ vị trí, skill biến việc sửa một dòng thành một quy trình nhiều phase mà không cải thiện kết quả.

## Điểm yếu 2 — skill không bao giờ tự kích hoạt

Frontmatter của skill đặt `disable-model-invocation: true` và file `agents/openai.yaml` đặt `allow_implicit_invocation: false`.

Nghĩa là skill chỉ chạy khi con người gõ đúng lệnh, còn mọi pipeline tự động hoặc mọi yêu cầu sửa bug thông thường sẽ không bao giờ đi qua skill.

Đây là lý do cấu trúc khiến bốn vòng A/B trước chỉ đo được hiệu ứng của việc chèn skill vào prompt chứ không đo được giá trị của skill trong vận hành thật.

Trong benchmark này, cả 12 lượt có skill ở v1–v5 đều phải được giao skill bằng tay trong prompt, đúng như thiết kế opt-in của nó.

## Điểm yếu 3 — không có case nào skill vượt trội

Trên toàn bộ 74 session của năm vòng, không có một case nào nhóm có skill tìm ra bug mà nhóm không skill bỏ sót.

Ở v5, cả ba case đều hoà về kết quả, kể cả case X2 nơi bug lặp ở ba bề mặt và case X3 nơi phải giao test chạy được.

## Điểm yếu 4 — phạm vi báo cáo rộng hơn nhu cầu nhưng không sai

X2 cho thấy skill sửa cả ba route dù luật sibling của nó nói chỉ sửa khi người dùng đồng ý, nên không tạo ra lỗi thiếu phạm vi.

Đổi lại, báo cáo của nhóm có skill dài gấp 1,6 lần ở X2, gồm cả các giả thuyết bị loại và sibling ngoài phạm vi, làm người đọc tốn thời gian hơn cho cùng một kết luận.

## Đính chính một kết luận trước đó

Ở vòng v3 và v4, không lượt có skill nào giao test hồi quy, và tôi từng ghi đó là điểm yếu của skill.

Case X3 cho thấy khi yêu cầu kèm test được nêu rõ trong đề bài, nhóm có skill giao test `node --test` chạy được, đỏ trên code cũ và xanh 5/5 sau khi sửa, không cài thêm gì.

Vì vậy khoảng trống test ở v3–v4 là do đề bài của chính benchmark thiếu yêu cầu, không phải do skill không làm được.

Kết luận đúng là: skill chỉ giao test khi được yêu cầu rõ, còn mặc định thì phase 5 không tạo ra artifact nào được lưu lại trong 5 lượt v3–v4.

## Kết luận về điểm yếu của skill

Điểm yếu đo được và có bằng chứng là chi phí thời gian và khối lượng báo cáo, cộng với việc skill không tự kích hoạt và không tạo lợi thế đúng-sai trên lớp bug của repo này.

Điểm mạnh đo được là khi được yêu cầu rõ, skill tạo ra artifact kiểm chứng được, cụ thể là test hồi quy đỏ-trước-xanh-sau ở X3, điều mà nhóm không skill cũng làm được nhưng với test mỏng hơn.

Benchmark này vì vậy không nên được đọc là skill vô dụng, mà nên được đọc là skill chỉ đáng dùng khi bug khó tới mức chi phí quy trình nhỏ hơn chi phí đoán sai, và khi quy trình có người chủ động gọi nó.

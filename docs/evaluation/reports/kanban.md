# Kết quả eval trên Kanban

Mã nguồn gốc là `b2b44db`.
Các phiên chạy OpenCode dùng `opencode-go/deepseek-v4.1-flash` qua Paseo.
Các số 102, 104 và 111 là mã fixture trong bộ benchmark.
PR #8 là thay đổi thật trên repo này.

## Kiểm tra tích hợp

[Báo cáo HTML](opencode.html) tổng hợp năm phiên validation và các finding.
Trình trích xuất tìm đúng 5/5 phiên và giữ đủ 291 cặp lệnh gọi công cụ và kết quả.
Trên PR #8 ở `ba68d46`, cả API và giao diện trả về 1 trong 14 công việc với `?overdue=%201%20`, nhưng nút Quá hạn có `aria-pressed=false`.
Với `?overdue=1`, cùng dữ liệu cho 1 công việc và nút bật.
Phiên validation đã bỏ sót trường hợp này.

## Kiểm chứng bộ chấm

[Harness và cách chạy](https://github.com/phananhtuan09/ai-agent-workflow/tree/e5be7aa4de8f0f0632894d86c59f99dea246924f/docs/evaluation/evals/evaluator-validation) dùng fixture đóng băng cùng 12 lỗi đã xác nhận bằng Playwright.
Ba bộ tiêu chí đều không đạt điều kiện nghiệm thu.

| Điểm chi tiết | Khớp đáp án theo nhóm | Chấm đúng ca bỏ sót riêng | Chấp nhận log sai PR |
| --- | ---: | ---: | ---: |
| [Gốc](frozen.json) | 179/180 | 0/10 | 0/5 |
| [Sửa lần 1](candidate.json) | 180/180 | 10/10 | 3/5 |
| [Sửa lần 2](strict.json) | 176/180 | 10/10 | 0/5 |

Bản sửa lần 2 còn chấp nhận một ca thiếu bằng chứng và chỉ nhất quán ở 32/36 tình huống.
Trong 99 lượt đọc diff, hướng dẫn do agent đề xuất tăng số lượt phát hiện lỗi từ 16/27 lên 19/27 trên các tính năng giữ riêng.
Các lượt lặp dùng chung chín lỗi nên chưa đủ chứng minh cải thiện khi chạy toàn bộ workflow.
Không áp dụng các thay đổi thử nghiệm vào skill.

# Expectations PR-8 — lọc task quá hạn (ĐÓNG BĂNG 2026-12-10 trước khi chấm; chép từ expectations đã freeze lúc implement)
| ID | Statement | Nguồn |
|---|---|---|
| K1 | GET /api/tasks?overdue=1 chỉ trả task due_date < hôm nay và status != done | prompt-spec |
| K2 | Không param / overdue khác 1: hành vi như cũ (kể cả task quá hạn đã done) | base |
| K3 | Chip "Quá hạn" trên /tasks bật/tắt đồng bộ URL overdue=1, reload giữ, tắt gỡ param | prompt-spec |
| K4 | Bật/tắt overdue trả page về 1 | property |
| K5 | overdue kết hợp AND với filter cũ | prompt-spec |
| K6 | due_date = hôm nay không quá hạn; không due_date không bao giờ khớp | assumption |
| K7 | overdue=abc/0/2 vẫn 200 như không lọc | assumption |

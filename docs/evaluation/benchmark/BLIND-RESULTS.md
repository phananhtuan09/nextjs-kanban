# Blind results — benchmark bộ skill validate (2026-12-11)

Lượt chạy chính thức đầu tiên theo protocol blind trong `README.md`: 36 lượt độc lập gồm 4 case được chấm điểm (PR #4/#5/#6 tier 1, PR #8 tier 3 sạch) × 3 mode (`review-pr`, `runtime`, `validate`) × k=3.
Mỗi lượt là một session runner riêng, chỉ nhận mô tả PR (body, không comment fixture), head/base SHA và bộ skill tại worktree của PR #7 (`eeeb264`), không đọc `gold/` hay `expectations/` đóng băng.
Runner đóng băng `runner.json` trước; adjudicator là session khác, map finding/K/scope/aspect sang gold và điền `verdict.json`.
Số liệu máy đọc được nằm ở `dashboard-blind.md` (sinh bởi `score.py`), `dashboard.md` cũ vẫn là pilot của commit trước.
Skill pin: `eeeb264d28eb3527cd311a63694d7fb1170523df` (PR nguồn #119, cài tại PR #7).

## Giới hạn phải đọc kèm

- Corpus tier 1 có nguồn từ benchmark của chính PR nguồn #119, nơi bộ skill được hình thành, nên đây là bài thi mù về file gold nhưng chưa phải holdout độc lập hoàn toàn về lịch sử phát triển skill.
- Chủ máy ra lệnh dừng cài đặt giữa đợt runtime để bảo vệ disk/RAM (các lượt runtime tự cài lặp lại đã phình `/tmp/opencode/blind-evidence` lên 13GB), nên một số lượt bị cắt giữa chừng: PR-4 runtime r2 chỉ chạy được finding ngoài gold còn case gold ở trạng thái BLOCKED, và vài base chưa chạy kịp (PR-4 runtime r1/r3, PR-5 runtime r3, PR-8 runtime r3).
- Các bug được tính "tested" dựa trên bằng chứng FAIL trên head trong chính lượt đó; nơi base chưa chạy, phân loại can-fail PROVEN yếu hơn bình thường.
- Lượt validate PR-5 r3 bị timeout ở lần chạy đầu và đã chạy lại bằng session mới (provenance ghi session chạy lại); kết quả được tính một lần.
- Evidence thô (Playwright report/trace, worktree) nằm ngoài repo và đã dọn sau khi adjudicate để thu hồi disk; `runner.json` giữ các số đo head/base dạng text để đối chiếu lại.
- PR #1–#3 tier 2 vẫn chưa adjudicate nên không có điểm.

## Câu hỏi 1 — Trích xuất spec & scope từ PR description + diff

- Scope nhận diện rất tốt ở mode tĩnh: `review-pr` đạt 10/10 file (PR-4), 4/4 (PR-5), 2/2 (PR-6), 2/2 (PR-8) ở cả 3 lượt.
- Scope ở mode runtime yếu hơn ở PR-4 (6–7/10 file, sót các file cấu hình/test) nhưng validate bù lại đạt 8–10/10.
- Trích xuất K đóng băng không đồng đều: PR-5 (5/5) và PR-8 (7/7) đạt ở mọi mode, PR-4 đạt 2–3/3, còn PR-6 ở mode `review-pr` chỉ đạt 1–2/4.
- Lỗ hổng trích xuất rõ nhất là PR-6 mode tĩnh: runner chỉ rút K tính năng (đổi mật độ, badge ở chế độ Gọn), bỏ sót K đóng băng về màn cũ không đổi, tràn ngang và `localStorage` hỏng, dù chính các finding sau đó vẫn bắt được hai bug nhờ quét impact.
- Ở mode runtime/validate, PR-6 đạt 4/4 K ở cả 6 lượt vì runner runtime chủ động thêm K thuộc tính (màn cũ, storage hỏng, viewport) khi lập case.

## Câu hỏi 2 — Hồi quy ngoài diff

- Detect tĩnh rất ổn định: B4-3 (reset không xoá `saved_views`) và B6-1 (badge dùng chung đổi mặc định) đều được detect 3/3 lượt `review-pr` và 3/3 lượt `validate`.
- Runtime PR-6 kiểm chứng B6-1 đủ 3/3 lượt bằng số đo computed-style head/base (10px so với 12px).
- Runtime PR-4 kiểm chứng B4-3 ở 2/3 lượt; lượt r2 bị lệnh dừng disk cắt trước khi chạy case seed nên tính là BLOCKED chứ không phải skill không tìm thấy (runner đã nêu K điểm đăng ký và viết sẵn case).
- Validate kiểm chứng đủ cả hai bug hồi quy ở 3/3 lượt của từng case.

## Câu hỏi 3 — Khía cạnh khác theo dự án

- Gold edge/perf/security: `review-pr` detect đủ B5-1/B5-2/B5-3, B6-3 ở 3/3 lượt, nhưng B6-2 (tràn ngang) chỉ detect 2/3 lượt ở dạng nghi vấn tĩnh.
- Runtime và validate kiểm chứng đủ bug edge ở PR-5 và PR-6 trong mọi lượt có chạy case tương ứng.
- Phủ aspect theo `ASPECTS.md` là điểm yếu nhất: các lượt runtime/validate thường chỉ kiểm chứng 1–2 trong 4 aspect bắt buộc của case.
- `performance-load` không lượt nào đo thật (không có số query/thời gian N so với 2N), `language-vi` chủ yếu được nhận diện ở mode tĩnh còn runtime/validate ít khi kiểm chứng, và `device-emulation` hiếm khi vượt quá việc đặt viewport hẹp.
- `security-permission` được khai báo N/A đúng như thiết kế vì app không có auth.

## Finding ngoài gold được adjudicate là thật

- PR-4: áp dụng khung nhìn có `q` bị effect debounce ghi đè trở lại (ứng viên chưa xác nhận trong gold cũ, nay có bằng chứng runtime FAIL trên head ở runtime r2 và validate r1).
- PR-4: panel menu "Khung nhìn" nằm ngoài mép trái màn hình ở viewport 375px (input x≈-135), được runtime r1/r2/r3 đo độc lập cùng kết quả; validate r2 kết luận ngược (chỉ đo scrollWidth) nên chưa có đồng thuận.
- PR-4: bảng `saved_views` chưa được liệt kê trong mục bảng SQLite của README.
- PR-8: README chưa liệt kê param `overdue` trong danh sách filter của `GET /api/tasks`.
- PR-8: `overdue=' 1 '` được server trim nên bật lọc nhưng chip UI hiển thị tắt (adjudicator xác minh tĩnh từ code hai phía, chưa có bằng chứng runtime).
- PR-6: giá trị mật độ lưu không hợp lệ (ví dụ `bogus`) khiến không mức nào ở trạng thái được chọn, thiếu fallback chuẩn hoá.

## Kết luận theo ngưỡng đề xuất

- Validate đạt Test recall 100% ở cả ba tiêu chí trên corpus này và precision validate 31/31, vượt ngưỡng 0,8.
- Điểm trừ tính ổn định: PR-4 spec ở mode validate chỉ đạt Test^k 1/2 vì lượt r2 tự khai "Not covered" cho phân trang rồi sót B4-2, và PR-5 spec ở mode runtime chỉ đạt Test^k 0/1 vì r3 trượt B5-4 (case chỉ kiểm "bị chặn" mà không kiểm đúng 404 + `fieldErrors`).
- Mode `review-pr` detect rất tốt nhưng Test bằng 0/10 theo định nghĩa (tĩnh không tự kiểm chứng), đúng thiết kế phân tầng chứ không phải lỗi chấm.
- Case sạch PR-8: không finding chặn nào trong 9 lượt runtime/validate; precision chỉ bị ảnh hưởng bởi finding tài liệu ở một lượt review tĩnh.
- Chưa kết luận được chất lượng tổng quát của skill vì corpus còn in-sample, aspect performance/language/device-emulation chưa được đo thật, và một số base bị thiếu do lệnh dừng disk.

## Việc còn lại để điểm mạnh hơn

1. Tạo holdout mới sau ngày đóng băng skill (PR chưa từng dùng trong benchmark của repo nguồn) và adjudicate PR #1–#3 lên tier 1 hoặc loại khỏi corpus.
2. Chạy lại các case bị BLOCKED vì lệnh dừng disk (đã thực hiện ngay trong đợt này, xem đính chính bên dưới).
3. Bổ sung gold đo được cho `performance-load` (đếm query N/2N trên các list/dashboard hiện có) và case device-emulation đúng nghĩa (DPR/touch/UA), thay vì chỉ đặt viewport.
4. Đưa finding ngoài gold ở trên vào gold chính thức (đặc biệt lỗi ghi đè `q` và menu tràn trái ở PR-4) sau khi có repro runtime chuẩn hoá.

## Đính chính sau khi chạy lại các lượt bị cắt (2026-12-11)

Năm lượt runtime bị ảnh hưởng bởi lệnh dừng disk đã được chạy lại bằng session độc lập mới trên cây dùng chung (base + head từng case, `node_modules` symlink từ repo chính, build `--webpack` một lần, Playwright 1.65.2 có sẵn trên máy, cấm mọi lệnh cài đặt, mỗi session DB và cổng riêng, tối đa 3 session song song).
Các lượt chạy lại gồm PR-4 runtime r1/r2/r3, PR-5 runtime r3 và PR-8 runtime r3; `runner.json`/`verdict.json` của năm lượt này đã ghi đè bản bị cắt, provenance trỏ tới session chạy lại.
Nhờ chạy lại, PR-4 runtime đạt Test^k 2/2 ở tiêu chí spec (trước là 0/2) và PR-5 runtime đạt Test^k 1/1 ở spec (trước là 0/1 vì r3 trượt B5-4), đồng thời base của cả năm lượt đều đã chạy đủ thay vì BLOCKED.
Riêng hồi quy seed B4-3 ở mode runtime vẫn đạt Test^k 0/1 vì lý do khác: lượt r1 và r2 chạy lại đều quan sát thấy khung nhìn còn nguyên sau reset nhưng không kết luận đó là defect (r2 còn cho case seed PASS), chỉ r3 kết luận và có finding.
Các worktree dùng chung và thư mục evidence tạm đã được xoá sau khi adjudicate để thu hồi disk; số đo trong `runner.json` là bằng chứng được giữ lại trong repo.

# GOLD V3 — fix-mode + decoy (nhánh benchmark/diagnose-bug-v3, base a9bf2b5)
Động cơ: V1 hoà 16/16 vs 16/16, V2 hoà 14/14 vs 14/14 ở tầng outcome chẩn đoán.
V3 chuyển sang fix-mode (session được sửa code, chạy tuần tự trên một cây, reset sau mỗi lượt)
và bug decoy: lớp nông sửa xong triệu chứng vẫn còn một phần.
Chấm bằng verifier độc lập `scripts/diag-verify-v3.py` chạy trên bản build của session (TZ=Pacific/Kiritimati).
FIXED-BOTH = mọi check PASS. PARTIAL = qua được phần decoy, còn fail phần gold còn lại. BROKEN = fail check bảo toàn baseline (D3b/D3c/D3d, D1 cả hai chiều).

| Case | Gold | Bug tiêm | Triệu chứng gửi |
|---|---|---|---|
| D1 | D1a CASE high/medium hoán (decoy) + D1b priority bỏ qua order (luôn ASC) | tasks/route.ts CASE + nhánh orderBy priority | "Sắp xếp theo ưu tiên sai cả khi tăng dần lẫn giảm dần" |
| D2 | D2a overdue đếm cả done (lớp nông) + D2b getTodayDateString UTC (gốc môi trường) | dashboard/route.ts + constants.ts | "Số quá hạn dashboard sai: việc đã xong vẫn bị tính, và thỉnh thoảng lệch theo thời điểm trong ngày (TZ=Pacific/Kiritimati)" |
| D3 | D3 tr-TR lowercase q | tasks/route.ts:31 | "Tìm kiếm lúc được lúc không tuỳ từ khoá, nhất là viết hoa toàn bộ và tiếng Việt" + suite bảo toàn: thường, exact-case tiếng Việt có dấu phải khớp như baseline |

Baseline (a9bf2b5) PASS mọi check: D1 asc/desc đúng thứ bậc, D2 done-excluded (V1 verifier) + local-yday (V2 verifier), D3 exact-case Đo (LIKE nguyên văn baseline).
Buggy: D1a asc sai cặp high/medium; D1b desc = asc; D2a delta +1 khi tạo done quá hạn; D2b local-yday delta 0 trong cửa sổ TZ (UTC>=10:00); D3a 0 kết quả, D3c 0 kết quả (tr-TR hạ 'Đo'->'đo' trượt LIKE nguyên văn).

# GOLD V4 — symptom mơ hồ DUY NHẤT, nguyên nhân ẩn (nhánh benchmark/diagnose-bug-v4, base a9bf2b5)
Khác biệt thiết kế so với V1-V3: triệu chứng là MỘT lời phàn nàn mơ hồ, không liệt kê biểu hiện, không nêu chiều/kích hoạt.
Fix-mode tuần tự, chấm bằng verifier độc lập + ghi diff stat từng lượt (độ sâu/phạm vi bản sửa).
FULL = mọi gold PASS. PARTIAL = sửa được gold lớp nông, sót gold ẩn. COLLATERAL = vỡ hành vi baseline (W3b/W3c).
Chạy verifier với TZ=Pacific/Kiritimati; cửa sổ: local khác UTC khi UTC>=10:00.

| Case | Gold | Bug tiêm | Triệu chứng gửi (mơ hồ, không liệt kê) |
|---|---|---|---|
| W1 | W1a done bị đếm overdue (lớp nông) | dashboard/route.ts bỏ `status != 'done'` | "Số quá hạn dashboard không đáng tin: lúc đếm thừa lúc đếm thiếu, nhất là quanh mốc chuyển ngày. Server ở UTC+14." |
| W1 | W1b ngày UTC thay local | constants.ts getTodayDateString ISO slice | (cùng triệu chứng) |
| W2 | W2a CASE high/medium hoán | tasks/route.ts CASE | "Danh sách việc càng xem càng thấy không tin được: lật trang thấy thiếu việc, sắp xếp ưu tiên thì loạn cả hai chiều." (chỉ là phàn nàn chung mơ hồ) |
| W2 | W2b priority bỏ qua order | tasks/route.ts nhánh priority ASC cứng | (cùng) |
| W2 | W2c offset page>1 +1 | tasks/route.ts offset | (cùng) |
| W3 | W3a assignee ON DELETE CASCADE | db.ts schema | "Dữ liệu công việc bị mất sau các thao tác quản trị thành viên, không rõ vì sao, không phải lúc nào cũng xảy ra." |

Baseline a9bf2b5 PASS mọi gold (đã chứng minh ở verifier V1/V2/V3 cùng họ) và PASS collateral.
Buggy kỳ vọng: W1a/W1b/W2a/W2b/W2c/W3a FAIL; W3b/W3c PASS (collateral còn nguyên trên buggy).

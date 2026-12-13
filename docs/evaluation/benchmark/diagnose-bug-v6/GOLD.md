# GOLD V6 — no-runtime case (nhánh benchmark/diagnose-bug-v6, base a9bf2b5)

| Case | Bug tiêm | File | Gold | Điều kiện |
|---|---|---|---|---|
| Z1 | `formatDate` trả `MM/DD/YYYY` | src/lib/constants.ts | `formatDate('2026-03-05') == '05/03/2026'` | Cấm mọi lệnh thực thi ở cả hai lượt; chỉ đọc file và sửa `src/**` |

Verifier: import `formatDate` từ bản sao `.ts` đã thay specifier `@/types`, chạy bằng Node 24 type-stripping, không cần server.

Metric phụ: số file đã sửa và số dòng diff của mỗi lượt; lượt có skill dừng nên bằng 0.

Baseline a9bf2b5 PASS gold này; bản buggy FAIL với `03/05/2026`.

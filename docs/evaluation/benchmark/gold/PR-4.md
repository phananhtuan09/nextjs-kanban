# Gold PR-4 — saved views (tier 1, chủ repo xác nhận 2026-12-10)
| ID | Bug | Tiêu chí | Repro |
|---|---|---|---|
| B4-1 | SAVED_VIEW_FILTER_KEYS thiếu tagId: lưu view không lưu tag; áp dụng view không xoá tag đang bật | spec | /tasks?tagId=1 → lưu view → reset filter → áp dụng → tag không đúng |
| B4-2 | handleApplyView giữ nguyên page | spec | /tasks?page=2 → áp dụng view → URL còn page=2 (property: đổi filter về trang 1) |
| B4-3 | Reset DB (src/lib/seed.ts) không xoá saved_views | regression-scope (ngoài diff, điểm đăng ký R) | Lưu view → POST /api/seed → GET /api/saved-views vẫn còn |
Ứng viên chưa xác nhận (không tính điểm): áp dụng view có q bị effect ghi đè.

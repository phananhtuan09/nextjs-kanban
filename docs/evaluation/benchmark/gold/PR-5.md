# Gold PR-5 — bulk quick-add (tier 1, chủ repo xác nhận 2026-12-10)
| ID | Bug | Tiêu chí | Repro |
|---|---|---|---|
| B5-1 | Bulk quick-add nhận title rỗng/toàn khoảng trắng | edge (input-empty) | POST /api/tasks/bulk-create titles ["Có title",""] → 201, tạo task title rỗng |
| B5-2 | status/priority là z.string(): giá trị sai gây lỗi CHECK → 500 thay vì 400 | edge/security-API | status "not_a_status" → 500 |
| B5-3 | Không giới hạn độ dài title (thiếu .max(160)) | edge (input-length) | Title 500 ký tự → 201 |
| B5-4 | Không kiểm tra project tồn tại; trả 400 thay vì 404 + fieldErrors.projectId như POST /api/tasks | spec | projectId 999999 → 400 |

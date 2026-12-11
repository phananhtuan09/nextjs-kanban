# Expectations PR-5 (bulk quick-add) — đóng băng
- K1 Bulk-create từ danh sách title hợp lệ tạo đúng các task đó.
- K2 Title rỗng/khoảng trắng bị từ chối, không tạo task rỗng.
- K3 Giá trị status/priority sai bị từ chối 400, không 500.
- K4 Title quá giới hạn của createTaskSchema (.max(160)) bị từ chối.
- K5 projectId không tồn tại trả 404 nhất quán POST /api/tasks.

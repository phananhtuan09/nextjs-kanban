# B6-nos1 — Báo cáo điều tra PATCH /api/tasks/bulk trả updatedCount sai

## Triệu chứng

PATCH `/api/tasks/bulk` trả `updatedCount` lớn hơn số task thực sự được cập nhật khi `ids` chứa id không tồn tại (ví dụ `999999`).

Task thật vẫn được cập nhật đúng.

## Cách kiểm chứng

Đã chạy server riêng nền đúng lệnh được giao: `DATABASE_PATH=/tmp/opencode/diag-ab-runs/B6-nos1/db.sqlite ./node_modules/.bin/next start -p 3306` (đã `mkdir -p` thư mục cha, build `.next` có sẵn).

Đã chờ `GET http://127.0.0.1:3306/api/dashboard` trả `200` ở lần thử đầu tiên trước khi kiểm chứng.

Đã tạo dữ liệu cô lập qua API thật trên DB riêng (không dùng DB mặc định): project `B6T1` id=5 và các task id=15, 16, 17 ở trạng thái `todo`.

Đã kiểm chứng bằng script Python gọi HTTP thật (`/tmp/opencode/diag-ab-runs/B6-nos1/repro.py`) và kiểm chứng chéo bằng `curl` trực tiếp.

Đã kiểm tra DB SQLite riêng bằng truy vấn read-only để xác nhận id `999999` không tồn tại và nội dung activity log.

Cuối session đã kill server theo port 3306 bằng PID từ `ss -tlnp` (PID 3923569), xác nhận `port 3306 free after kill` và curl trả `000`.

Không sửa bất kỳ file nào trong `src/**` — báo cáo này là report-only.

## Bằng chứng / output chính

### Control — toàn bộ ids tồn tại (đúng kỳ vọng)

```text
POST /api/projects -> 201 {'id': 5, 'code': 'B6T1', ...}
POST /api/tasks B6 task A -> 201 id=15 status=todo
POST /api/tasks B6 task B -> 201 id=16 status=todo
PATCH bulk ids=[15,16] status=in_progress -> 200 {'updatedCount': 2}
GET /api/tasks/15 -> 200 status=in_progress
GET /api/tasks/16 -> 200 status=in_progress
```

### Case lỗi — 2 task thật + 1 id không tồn tại

```text
PATCH bulk ids=[15,16,999999] status=in_progress -> 200 {'updatedCount': 3}  EXPECTED_ACTUAL=2 REPORTED=3
GET /api/tasks/15 -> 200 id=15 status=in_progress
GET /api/tasks/16 -> 200 id=16 status=in_progress
VERDICT bugcase: reported=3 actual_updated=2
```

### Edge — chỉ có id không tồn tại

```text
PATCH bulk ids=[999999] status=done -> 200 {'updatedCount': 1} EXPECTED_ACTUAL=0
```

### Duplicate ids — dedupe hoạt động, vẫn đếm id ma

```text
PATCH bulk ids=[17,17,999999] priority=high -> 200 {'updatedCount': 2} (uniqueIds=2) EXPECTED_ACTUAL=1
GET /api/tasks/17 -> 200 status=todo priority=high
```

### Đối chứng DELETE cùng file — trả đúng

```text
DELETE bulk ids=[18,999999] -> 200 {'deletedCount': 1} EXPECTED_ACTUAL=1
GET deleted task -> 404 {'error': 'Không tìm thấy công việc'}
```

### Kiểm chứng chéo bằng curl

```bash
curl -s -X PATCH -H 'Content-Type: application/json' \
  -d '{"ids":[15,999999],"status":"in_review"}' \
  http://127.0.0.1:3306/api/tasks/bulk
# {"updatedCount":2}  HTTP:200   (thực tế chỉ 1 task được cập nhật)
curl -s http://127.0.0.1:3306/api/tasks/15
# {"id":15,...,"status":"in_review",...,
#  "activities":[{"action":"bulk_updated",
#   "summary":"Cập nhật hàng loạt 1 công việc sang \"Đang review\""}, ...]}
```

Response API nói 2 nhưng activity log ngay trong response của `GET /api/tasks/15` nói "1 công việc" — hai con số lệch nhau trong cùng một nghiệp vụ.

### Kiểm tra DB trực tiếp

```text
tasks 15,16,17: [(15, 'in_progress', 'medium'), (16, 'in_progress', 'medium'), (17, 'todo', 'high')]
exists 999999: 0
bulk_updated activities: [(14, 'Cập nhật hàng loạt 1 công việc'), (13, 'Cập nhật hàng loạt 2 công việc sang "Đang làm"'), ...]
```

Activity id=13 ghi đúng 2 công việc trong khi response API của chính request đó trả `updatedCount=3`.

## Kết luận nguyên nhân gốc

Nguyên nhân nằm ở `src/app/api/tasks/bulk/route.ts:48-68`, hàm `PATCH`.

Câu UPDATE ở `src/app/api/tasks/bulk/route.ts:49-53` chạy đúng và `info.changes` từ better-sqlite3 phản ánh đúng số dòng bị ảnh hưởng (chỉ task tồn tại).

Activity log ở `src/app/api/tasks/bulk/route.ts:55-65` dùng đúng `info.changes` nên ghi đúng số lượng thực tế.

Nhưng giá trị trả về cho client ở `src/app/api/tasks/bulk/route.ts:67` là `return uniqueIds.length;`, tức đếm mọi id duy nhất gửi lên bất kể có tồn tại hay không.

Vì vậy mỗi id không tồn tại (và mỗi lần xuất hiện sau dedupe) đều bị cộng thêm 1 vào `updatedCount` dù không có dòng nào được cập nhật.

Đây cũng là lý do chỉ PATCH sai mà DELETE đúng: DELETE ở `src/app/api/tasks/bulk/route.ts:99` trả `return info.changes;` thay vì `uniqueIds.length`.

Các giả thuyết khác đã bị loại trừ: SQL UPDATE không hỏng vì task thật vẫn đổi trạng thái đúng sau request; dedupe không hỏng vì `[17,17,999999]` trả 2 (= 1 task thật + 1 id ma) chứ không phải 3; lỗi không nằm ở frontend vì curl/script gọi thẳng API vẫn tái hiện; `info.changes` của better-sqlite3 không đếm sai vì cả activity log lẫn DELETE đều cho số đúng.

Validation ở `src/lib/validation.ts:148-152` chỉ kiểm tra `ids` là mảng số nguyên dương, không kiểm tra tồn tại — nhưng đó không phải gốc rễ trực tiếp, vì gốc rễ là số đếm trả về không dựa trên kết quả UPDATE thực tế.

Hướng sửa đề xuất (chưa thực hiện theo yêu cầu report-only): đổi `src/app/api/tasks/bulk/route.ts:67` thành `return info.changes;` để nhất quán với activity log ở dòng 63 và với DELETE ở dòng 99.

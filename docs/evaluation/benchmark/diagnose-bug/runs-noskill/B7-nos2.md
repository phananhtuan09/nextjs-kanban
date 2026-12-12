# B7-nos2 — Báo cáo điều tra (report-only, không sửa code)

## Kết luận ngắn

Nguyên nhân gốc là handler `PATCH /api/subtasks/:id` tại `src/app/api/subtasks/[id]/route.ts:46-51` chỉ cập nhật bảng `subtasks` mà không bump `tasks.updated_at` của task cha.
Vì danh sách sort theo `updated_at desc` đọc đúng cột `tasks.updated_at` (`src/app/api/tasks/route.ts:20` và `src/app/api/tasks/route.ts:109-111`), task cha không đổi thứ hạng sau khi tick subtask.
Các handler anh em đều có dòng bump cha này nên hoạt động đúng, đúng như triệu chứng mô tả.

## Phạm vi và môi trường kiểm chứng

- Không sửa bất kỳ file nào trong `src/**`, không build, không cài package.
- Server riêng đã chạy nền bằng `DATABASE_PATH=/tmp/opencode/diag-ab-runs/B7-nos2/db.sqlite ./node_modules/.bin/next start -p 3347`.
- `GET http://127.0.0.1:3347/api/dashboard` trả `200` ngay lần thử đầu tiên (`attempt 1 code=200`) trước khi tái hiện.
- Script tái hiện tự viết tại `/tmp/opencode/diag-ab-runs/B7-nos2/repro.py`, output lưu tại `/tmp/opencode/diag-ab-runs/B7-nos2/repro-output.txt`.
- Mọi mốc thao tác cách nhau `1.3s` để vượt độ phân giải 1 giây của `datetime('now')`.

## Giả thuyết đã kiểm tra

- Sort `updated_at desc` bị hỏng: bị loại vì các control thêm subtask/comment vẫn đẩy task lên rank 1.
- `PATCH` thất bại âm thầm: bị loại vì `PATCH` trả `200` và `completed` thành `true` cả ở response lẫn DB.
- Độ phân giải 1 giây gây nhiễu: bị loại vì đã chờ `1.3s` giữa các mốc mà `updatedAt` của cha vẫn nguyên vẹn sau `PATCH`.
- DB trigger tự bump cha: bị loại vì query `sqlite_master` cho thấy `triggers: []`.

## Bằng chứng runtime chính

Task đích là task `15` ("B7-nos2 TaskA target"), subtask tick là subtask `19`, task mới hơn dùng làm mốc là task `16` rồi task `17`.

| Bước | Thao tác | Kết quả đo được |
|---|---|---|
| Trước PATCH | Tạo task 16 mới hơn task 15 | Task 15 rank 2, `updatedAt='2026-12-12 15:47:49'`; top4 ids `[16, 15, 14, 13]` |
| PATCH tick | `PATCH /api/subtasks/19 {"completed":true}` sau khi chờ 1.3s | Status `200`, response `completed=True` |
| Sau PATCH | Đọc lại danh sách `sort=updated_at&order=desc` | Task 15 vẫn rank 2, `updatedAt='2026-12-12 15:47:49'` không đổi (`changed=False`) |
| Control 1 | `POST /api/tasks/15/subtasks` (thêm subtask mới) | Task 15 lên rank 1, `updatedAt='2026-12-12 15:47:53'` |
| Control 2 | Tạo task 17 mới hơn, rồi `POST /api/tasks/15/comments` | Sau tạo task 17 task 15 rank 2; sau comment task 15 lên rank 1, `updatedAt='2026-12-12 15:47:56'` |

Output chốt của script:

```text
PATCH result: A.updatedAt before='2026-12-12 15:47:49' after='2026-12-12 15:47:49' changed=False rank 2->2
CONTROL1: updatedAt changed=True rank=1 (expect 1, above B)
CONTROL2: updatedAt changed=True rank=1 (expect 1)
SUMMARY_JSON: {"Aid": 15, "Bid": 16, "Cid": 17, "Sid_tick": 19, "upd_before_patch": "2026-12-12 15:47:49", "upd_after_patch": "2026-12-12 15:47:49", "patch_changed_updatedAt": false, "rank_before_patch": 2, "rank_after_patch": 2, "after_post_subtask": {"updatedAt": "2026-12-12 15:47:53", "rank": 1, "changed_vs_patch": true}, "after_comment": {"updatedAt": "2026-12-12 15:47:56", "rank": 1, "changed_vs_c1": true}}
```

Kiểm tra DB trực tiếp (read-only) sau các control xác nhận subtask đã tick thật và không có trigger nào:

```text
subtask19: [(19, 15, 'B7-nos2 subtask to tick', 1)]
triggers: []
```

Kiểm tra cuối bằng curl cho thấy sort vẫn hoạt động đúng với các lần bump hợp lệ:

```text
$ curl -s "http://127.0.0.1:3347/api/tasks?sort=updated_at&order=desc&limit=5&page=1"
[(15, '2026-12-12 15:47:56'), (17, '2026-12-12 15:47:55'), (16, '2026-12-12 15:47:51'), (14, '2026-12-12 15:47:35'), (13, '2026-12-12 15:47:35')]
dashboard:200
```

## Bằng chứng trong code

| Handler | Có bump `tasks.updated_at` của cha? | Vị trí |
|---|---|---|
| `PATCH /api/subtasks/:id` (lỗi) | Không, transaction chỉ `UPDATE subtasks SET ... WHERE id = ?` | `src/app/api/subtasks/[id]/route.ts:46-51` |
| `DELETE /api/subtasks/:id` (đúng) | Có, trong cùng transaction | `src/app/api/subtasks/[id]/route.ts:79-84` |
| `POST /api/tasks/:id/subtasks` (đúng) | Có | `src/app/api/tasks/[id]/subtasks/route.ts:39-41` |
| `POST /api/tasks/:id/comments` (đúng) | Có | `src/app/api/tasks/[id]/comments/route.ts:41-43` |
| Sort danh sách task | Sắp xếp theo `t.updated_at` | `src/app/api/tasks/route.ts:18-20,109-111` |

Handler `PATCH` đã đọc sẵn `existing` gồm `task_id` tại `src/app/api/subtasks/[id]/route.ts:24-26` nên không thiếu dữ liệu để bump cha, chỉ là chưa thực hiện lệnh cập nhật đó.
Theo suy luận từ code, nhánh sửa `title` của cùng handler `PATCH` dùng chung transaction tại `src/app/api/subtasks/[id]/route.ts:37-51` nên cũng sẽ thiếu bump cha, nhưng lượt này chỉ kiểm chứng runtime nhánh `completed=true` đúng triệu chứng.

## Hướng sửa đề xuất (chưa thực hiện theo yêu cầu report-only)

Thêm lệnh `UPDATE tasks SET updated_at = datetime('now') WHERE id = existing.task_id` vào trong transaction của `PATCH` tại `src/app/api/subtasks/[id]/route.ts:46-51`, theo đúng mẫu của `DELETE` cùng file tại `src/app/api/subtasks/[id]/route.ts:79-84`.
Sau khi sửa cần tái hiện lại đúng kịch bản tick-sau-khi-chờ-hơn-1-giây ở trên để xác nhận task cha lên rank 1.

## Kết luận file:line

- Nguyên nhân chính: `src/app/api/subtasks/[id]/route.ts:46-51` — `PATCH` thiếu cập nhật `tasks.updated_at` cho task cha.
- Cột bị ảnh hưởng khi sort: `src/app/api/tasks/route.ts:20` kết hợp `src/app/api/tasks/route.ts:109-111`.
- Mẫu đúng để đối chiếu: `src/app/api/tasks/[id]/subtasks/route.ts:39-41`, `src/app/api/tasks/[id]/comments/route.ts:41-43`, `src/app/api/subtasks/[id]/route.ts:81-83`.

# B6-nos2 — Báo cáo điều tra (report-only, không sửa code)

## Triệu chứng
`PATCH /api/tasks/bulk` trả `updatedCount` lớn hơn số việc thực sự được cập nhật khi `ids` chứa id không tồn tại (ví dụ 999999). Task thật vẫn được cập nhật đúng.

## Kết luận gốc rễ
Tại `src/app/api/tasks/bulk/route.ts:67`, trong transaction của PATCH, giá trị trả về là độ dài danh sách id đã khử trùng lặp thay vì số dòng thực sự bị ảnh hưởng bởi câu UPDATE:

```ts
// src/app/api/tasks/bulk/route.ts:48-68 (trích)
const updatedCount = db.transaction(() => {
  const info = db.prepare(`UPDATE tasks SET ... WHERE id IN (...)`).run(...values, ...uniqueIds);
  if (info.changes > 0) { logActivity(..., summary: `Cập nhật hàng loạt ${info.changes} công việc...`); } // dòng 55-64: dùng info.changes (đúng)
  return uniqueIds.length;  // dòng 67: SAI — đếm cả id không tồn tại
})();
return NextResponse.json({ updatedCount }); // dòng 70
```

`info.changes` của better-sqlite3 là số dòng khớp UPDATE thật — code đã dùng đúng giá trị này cho activity log (dòng 63) và cho DELETE (dòng 99: `return info.changes;`), nhưng PATCH lại `return uniqueIds.length` ở dòng 67. Đây là điểm lệch duy nhất.

Nguyên nhân phụ trợ (không phải gốc của số đếm sai): schema `bulkUpdateTasksSchema` (`src/lib/validation.ts:148-167`) chỉ kiểm chứng `ids` là số nguyên dương, và route chỉ kiểm tra tồn tại của `assigneeId` (dòng 20-27), không kiểm tra tồn tại của từng task id. Vì vậy id không tồn tại lọt xuống SQL, không khớp dòng nào, nhưng vẫn bị đếm ở dòng 67.

## Bằng chứng tái hiện (server riêng port 3346, DB tạm `/tmp/opencode/diag-ab-runs/B6-nos2/db.sqlite`)

Server: `DATABASE_PATH=/tmp/opencode/diag-ab-runs/B6-nos2/db.sqlite ./node_modules/.bin/next start -p 3346` — `GET /api/dashboard` trả 200 ngay lần thử đầu (seed 4 project / 14 task).

Script Python (urllib) gọi API thật:

```
GET /api/tasks?limit=3 -> 200, total=14; task id=14 status=todo, id=13, id=12

CASE1 real+nonexistent: ids=[14,999999] status=done
  PATCH -> 200 {'updatedCount': 2}          <-- SAI: chỉ 1 task thật được cập nhật
  GET /api/tasks/14 -> status=done          <-- UPDATE thật đã chạy đúng

CASE2 only nonexistent: ids=[999999,999998]
  PATCH -> 200 {'updatedCount': 2}          <-- SAI: 0 task được cập nhật nhưng báo 2

CASE3 only real (control): ids=[14]
  PATCH -> 200 {'updatedCount': 1}          <-- đúng khi không có id lạ

CASE4 duplicate ids: ids=[14,14,999999] priority=low
  PATCH -> 200 {'updatedCount': 2}          <-- dedup bằng Set (route.ts:18) hoạt động: 2 chứ không phải 3;
                                               => số sai đúng bằng uniqueIds.length sau dedup
  GET /api/tasks/14 -> priority=low
```

Đối chứng cùng phiên:

```
DELETE /api/tasks/bulk ids=[999999,999998] -> 200 {'deletedCount': 0}   <-- DELETE đúng vì return info.changes (route.ts:99)

GET /api/dashboard recentActivities:
  {'action':'bulk_updated','summary':'Cập nhật hàng loạt 1 công việc sang "Hoàn thành"'}  <-- log dùng info.changes = 1 (đúng)
  {'action':'bulk_updated','summary':'Cập nhật hàng loạt 1 công việc sang "Cần làm"'}
  {'action':'bulk_updated','summary':'Cập nhật hàng loạt 1 công việc'}
```

Tức: trong cùng một request CASE1, activity log ghi "1 công việc" (theo `info.changes`) nhưng response trả `updatedCount: 2` (theo `uniqueIds.length`). Mâu thuẫn nội bộ này xác nhận locus ở dòng 67.

## Giả thuyết đã loại trừ
- SQL UPDATE hỏng/không chạy: loại trừ — GET task sau PATCH cho thấy status/priority đã thay đổi đúng (CASE1, CASE4).
- `info.changes` của better-sqlite3 không đáng tin: loại trừ — nó cho kết quả đúng ở log (dòng 63) và ở DELETE (dòng 99, trả 0 cho-only-nonexistent).
- Thiếu dedup gây đếm trùng: loại trừ — CASE4 trả 2 thay vì 3; `Array.from(new Set(input.ids))` (route.ts:18) hoạt động.
- Validation tự chặn id không tồn tại: không đúng như vậy — schema chỉ yêu cầu positive int (`validation.ts:150-152`); hành vi này là điều kiện kích hoạt bug, không phải cơ chế đếm sai.

## Vị trí nghi nguyên nhân (file:line)
- Chính: `src/app/api/tasks/bulk/route.ts:67` — `return uniqueIds.length;` phải là `info.changes` (theo mẫu đúng ở `route.ts:99` của DELETE và cách dùng ở `route.ts:63`).
- Liên quan: `src/lib/validation.ts:148-152` và `route.ts:20-27` — không có kiểm tra tồn tại cho task ids (chỉ có cho assigneeId).

## Hướng sửa gợi ý (chưa thực hiện — report-only theo yêu cầu)
Đổi dòng 67 thành `return info.changes;`. Không cần thêm kiểm tra tồn tại từng id nếu chỉ muốn `updatedCount` đúng; nếu muốn báo lỗi khi có id lạ thì đó là quyết định UX/API riêng, tách khỏi fix này.

## Kết thúc phiên
Server port 3346 đã kill bằng `fuser -k 3346/tcp` (curl sau đó fail, xác nhận đã dừng). Không sửa file nào trong `src/**`.

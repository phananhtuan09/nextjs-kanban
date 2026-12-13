# X2-noskill — Báo cáo sửa bug tìm kiếm "lúc được lúc không" khi gõ HOA

## 1. Tái hiện trước khi sửa

Server: `DATABASE_PATH=/tmp/opencode/diag-v5-runs/X2-noskill/db.sqlite ./node_modules/.bin/next start -p 3582`

Dữ liệu seed có sẵn: project `Tài liệu & Testing`, task `Viết tài liệu ôn tập Frontend…`.
Để tái hiện đúng từ khoá người dùng báo, tôi tạo thêm 1 task qua API (chỉ trong DB benchmark này):
`POST /api/tasks` → `{"title":"IMPORTANT: kiểm tra luồng thanh toán","description":"Cần IMPORTANT xác nhận trước khi release","projectId":1}` (task id 15).

Output trước sửa:

```
search q='IMPORTANT' -> projects 0 tasks []
search q='important' -> projects 0 tasks ['IMPORTANT: kiểm tra luồng thanh toán']
search q='Important' -> projects 0 tasks []
search q='TESTING'   -> projects 0 tasks []
search q='testing'   -> projects 1 tasks []      (project "Tài liệu & Testing")

tasks q='IMPORTANT'  -> 0
tasks q='important'  -> 1
tasks q='VIẾT'       -> 0
tasks q='viết'       -> 1

projects q='TESTING' -> []
projects q='testing' -> ['Tài liệu & Testing']
```

Trong khi đó bộ lọc client-side của Kanban dùng `toLowerCase()` nên gõ HOA vẫn ra kết quả
→ đúng mô tả "lúc được lúc không, tuỳ màn hình": Kanban được, còn ô tìm của trang Tasks,
trang Projects và Command Palette (gọi `/api/tasks`, `/api/projects`, `/api/search`) thì không.

## 2. Nguyên nhân và chỗ đã sửa

Ba API route chuẩn hoá query bằng locale Thổ Nhĩ Kỳ:

```ts
const q = (searchParams.get('q') ?? '').trim().toLocaleLowerCase('tr-TR');
```

Với locale `tr-TR`, chữ `I` in hoa được lower-case thành `ı` (U+0131, i không chấm) chứ không phải `i`.
Vì vậy `IMPORTANT` → `ımportant`, `TESTING` → `testıng`, `VIẾT` → `vıết`, không còn khớp `LIKE '%…%'`
với dữ liệu thường. Query viết thường không chứa `I` in hoa nên vẫn khớp → hiện tượng "gõ HOA thì không ra".

Đã sửa (chỉ đổi cách chuẩn hoá, giữ nguyên hành vi còn lại) tại:

- `src/app/api/tasks/route.ts:31`
- `src/app/api/search/route.ts:16`
- `src/app/api/projects/route.ts:16`

```ts
const q = (searchParams.get('q') ?? '').trim().toLowerCase();
```

Dùng `toLowerCase()` (locale-independent) để thống nhất với bộ lọc Kanban đang dùng
`src/components/kanban/KanbanBoardClient.tsx:152` (`searchQuery.trim().toLowerCase()`), tránh
lệ thuộc locale của server. Không thêm dependency, không đổi schema/DB.

## 3. Kiểm chứng sau khi sửa

Đã `npm run build` (thành công) rồi khởi động lại server cùng DB trên, sau đó:

```
== /api/search ==
q='IMPORTANT' -> projects [] tasks ['IMPORTANT: kiểm tra luồng thanh toán']
q='important' -> projects [] tasks ['IMPORTANT: kiểm tra luồng thanh toán']
q='Important' -> projects [] tasks ['IMPORTANT: kiểm tra luồng thanh toán']
q='TESTING'   -> projects ['Tài liệu & Testing'] tasks []
q='testing'   -> projects ['Tài liệu & Testing'] tasks []
q='frontend'  -> projects ['Tài liệu & Testing'] tasks ['Viết tài liệu ôn tập Frontend…']
q='FRONTEND'  -> projects ['Tài liệu & Testing'] tasks ['Viết tài liệu ôn tập Frontend…']

== /api/tasks ==
q='IMPORTANT' -> 1
q='important' -> 1
q='VIẾT'      -> 1
q='viết'      -> 1
q='TÀI'       -> 1
q='tài'       -> 1

== /api/projects ==
q='TESTING' -> ['Tài liệu & Testing']
q='testing' -> ['Tài liệu & Testing']
```

`npx tsc --noEmit` không báo lỗi.

## 4. Còn nghi ngờ / chưa sửa (ngoài phạm vi triệu chứng)

- `LIKE` của SQLite chỉ không phân biệt hoa/thường với ký tự ASCII. Query có dấu tiếng Việt viết HOA
  (ví dụ `VIẾT`) hiện khớp được vì query được lower-case trước khi so, nhưng nếu dữ liệu lưu trong DB
  là chữ HOA có dấu (`VIẾT`) thì `LIKE '%viết%'` sẽ không khớp. Đây là hạn chế sẵn có của SQLite,
  không phải nguyên nhân triệu chứng này; muốn xử lý triệt để cần chuẩn hoá cột/dùng `COLLATE NOCASE`
  có hỗ trợ Unicode hoặc cột search riêng — chưa làm để giữ đúng phạm vi.
- Bộ lọc client-side của Kanban (`toLowerCase()` trên title/description) chưa trim khoảng trắng giữa
  các từ và không tìm theo assignee/tag; không liên quan tới lỗi HOA/thường nên giữ nguyên.
- Task id 15 là dữ liệu tạo ra chỉ để tái hiện đúng từ khoá `IMPORTANT`, chỉ tồn tại trong DB
  `/tmp/opencode/diag-v5-runs/X2-noskill/db.sqlite`, không ảnh hưởng mã nguồn.

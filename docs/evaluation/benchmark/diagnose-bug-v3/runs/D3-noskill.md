# D3-noskill — Sửa tìm kiếm công việc không nhất quán theo hoa/thường và tiếng Việt

## Cách tái hiện trước khi sửa

Server được khởi động bằng bản build hiện tại trên port `3552` với `DATABASE_PATH=/tmp/opencode/diag-v3-runs/D3-noskill/db.sqlite`.
Các truy vấn được gọi qua `GET /api/tasks?q=...&limit=50` (trang Tìm kiếm công việc) và đối chiếu `GET /api/search?q=...` (Command Palette).
Kết quả trước sửa trên `/api/tasks` như sau.

| Truy vấn | Trước sửa (`/api/tasks` total) | Kết quả đúng phải có |
| --- | ---: | --- |
| `INP` / `Inp` | 0 / 0 | 1 — `Đo lường INP khi kéo thả Kanban 100+ cards` |
| `inp` | 1 | 1 (vẫn đúng) |
| `API` | 0 | 3 |
| `api` | 3 | 3 (vẫn đúng) |
| `UI` | 0 | 3 |
| `ui` | 3 | 3 (vẫn đúng) |
| `SQLITE` | 0 | 2 |
| `sqlite` | 2 | 2 (vẫn đúng) |
| `CLS` / `cls` | 1 / 1 | 1 (vẫn đúng, không có chữ `I`) |
| `SEARCH` / `search` | 3 / 3 | 3 (vẫn đúng, không có chữ `I`) |
| `Đo`, `đo`, `ĐO`, `Đo lường`, `đo lường`, `ĐO LƯỜNG` | đều 0 | đều 1 — `Đo lường INP ...` |
| `Thiết kế`, `thiết kế` | 1 / 1 | 1 (vẫn đúng) |
| `THIẾT KẾ` | 0 | 1 |
| `Tối ưu`, `tối ưu` | 1 / 1 | 1 (vẫn đúng) |
| `TỐI ƯU` | 0 | 1 |

Output rút gọn trước sửa (chạy bằng script Python gọi `/api/tasks` như trên):

```text
'INP' tasks= (0, [])
'inp' tasks= (1, ['Đo lường INP khi kéo thả Kanban 100+ cards'])
'API' tasks= (0, [])
'api' tasks= (3, [...])
'UI' tasks= (0, [])
'ui' tasks= (3, [...])
'SQLITE' tasks= (0, [])
'sqlite' tasks= (2, [...])
'Đo' tasks= (0, [])
'đo' tasks= (0, [])
'ĐO LƯỜNG' tasks= (0, [])
'THIẾT KẾ' tasks= (0, [])
'Thiết kế' tasks= (1, ['Thiết kế Token màu & Dark Mode không FOUC'])
'KHẮC PHỤC' tasks= (1, ['Khắc phục lỗi race condition khi gõ search nhanh'])
'TỐI ƯU' tasks= (0, [])
```

Trên `/api/search` trước sửa, chữ ASCII hoa/thường đều tìm được nhờ `LIKE` của SQLite, nhưng tiếng Việt thì lệch theo hướng ngược lại: `Đo` exact ra 1 còn `đo` ra 0, `ĐO LƯỜNG` ra 0, `THIẾT KẾ` ra 0, `KHẮC PHỤC` ra 0, `Độ` ra 0 trong khi `độ` ra 2.
Cùng một nội dung, mỗi endpoint và mỗi cách gõ cho một kết quả khác nhau, đúng như triệu chứng.

## Nguyên nhân

Nguyên nhân 1 nằm ở `src/app/api/tasks/route.ts`, dòng truy vấn cũ dùng `.toLocaleLowerCase('tr-TR')` theo locale tiếng Thổ Nhĩ Kỳ.
Trong locale `tr-TR`, chữ `I` hoa bị hạ thành `ı` (i không dấu chấm), nên `INP` thành `ınp`, `API` thành `apı`, `UI` thành `uı`, `SQLITE` thành `sqlıte`, và cả những từ tiếng Việt viết hoa có chữ `I` như `THIẾT`, `TỐI` cũng bị biến đổi tương tự.
Đây là lý do các truy vấn viết hoa toàn bộ có chữ `I` đều trả 0, trong khi `CLS`, `SEARCH`, `KHẮC PHỤC` (không có `I`, và các chữ có dấu trong tiêu đề sẵn ở dạng thường) lại vẫn tìm được — tạo cảm giác "lúc được lúc không".

Nguyên nhân 2 là `LIKE` (và `lower()`) của SQLite chỉ phân biệt hoa/thường ở bảng mã ASCII.
Mã cũ hạ truy vấn bằng JavaScript theo Unicode (ví dụ `Đ` thành `đ`, `Ế` thành `ế`) nhưng cột trong DB không được gấp (fold) bằng cùng một hàm Unicode, nên `đ` không khớp `Đ`, `ế` không khớp `Ế`, `ư` không khớp `Ư`.
Các route `/api/search` và `/api/projects` cũng chỉ dùng `LIKE` thô nên dính cùng lỗi với các chữ có dấu ngoài ASCII.

Lưu ý quan trọng khi sửa là không thể chỉ đắp `LOWER(cột)` của SQLite vào, vì `LOWER()` của SQLite cũng chỉ hạ ASCII: trúng vào đúng các truy vấn tiếng Việt gõ đúng nguyên văn đang tìm được (ví dụ `Thiết kế`, `Đo`) và làm chúng hỏng theo chiều ngược lại.
Cả hai phía của phép so sánh bắt buộc phải được gấp bằng cùng một hàm Unicode-aware.

## Bản sửa

Tạo mới `src/lib/search-text.ts` chứa hàm gấp văn bản dùng chung cho cả server lẫn client.
Hàm chính `foldSearchText` dùng `toLowerCase()` mặc định theo Unicode (không theo locale, nên `I` → `i`, `İ` → `i` sau khi bỏ dấu chấm tổ hợp, `ı` → `i`), giữ nguyên dấu tiếng Việt và chuẩn hoá `NFC` để truy vấn dạng dựng sẵn (NFD) vẫn khớp dữ liệu NFC.
Hàm phụ `foldSearchTextAscii` hạ thêm dấu (NFD + bỏ dấu tổ hợp + `đ` → `d`).
Cả hai đều đi kèm hàm escape các ký tự đặc biệt của `LIKE` (`\`, `%`, `_`).

Trong `src/lib/db.ts`, khi mở kết nối SQLite, đăng ký hai hàm SQL tuỳ biến `search_fold` và `search_fold_ascii` từ đúng hai hàm trên.
Nhờ vậy điều kiện tìm kiếm chạy ngay trong SQL và phép phân trang cùng đếm tổng vẫn nguyên vẹn.

Ba endpoint tìm kiếm (`src/app/api/tasks/route.ts`, `src/app/api/search/route.ts`, `src/app/api/projects/route.ts`) đều chuyển từ `cột LIKE ?` sang `search_fold(cột) LIKE ? ESCAPE '\'` với pattern được gấp bằng cùng hàm ở phía truy vấn, và bỏ hẳn `.toLocaleLowerCase('tr-TR')`.
Điều kiện tìm có thêm nhánh fallback bỏ dấu: nếu cách gấp chính (giữ dấu) không tìm thấy kết quả nào trên toàn tập (`NOT EXISTS`), mới dùng `search_fold_ascii` để khớp truy vấn gõ không dấu hoặc gõ lẫn dấu.
Cơ chế ưu tiên này giữ độ chính xác của truy vấn có dấu (ví dụ `Đo` vẫn chỉ ra 1 việc, `Độ` vẫn ra 2 việc như trước sửa) trong khi vẫn cứu được truy vấn không dấu.
Bộ lọc nhanh trên bảng Kanban ở client (`src/components/kanban/KanbanBoardClient.tsx`) được chuyển sang dùng cùng hai hàm gấp với cùng cơ chế fallback, thay cho `toLowerCase()` tự phát.

## Bằng chứng sau khi sửa

Sau khi sửa, chạy `npm run typecheck`, `npm run lint` và `npm run build` đều thành công, rồi khởi động lại server trên port `3552` với cùng file DB để kiểm chứng.
Tập truy vấn đa dạng (hoa toàn bộ, thường, hoa/thường lẫn lộn, có dấu, không dấu, gõ lẫn dấu, exact-case nguyên văn, không có kết quả, rỗng) cho kết quả nhất quán trên cả ba endpoint.
Output rút gọn sau sửa trên `/api/tasks`:

```text
'INP' (1, ['Đo lường INP khi kéo thả Kanban 100+ cards'])
'inp' (1, ['Đo lường INP khi kéo thả Kanban 100+ cards'])
'Inp' (1, ['Đo lường INP khi kéo thả Kanban 100+ cards'])
'API' (3, [...])   'api' (3, [...])
'UI' (3, [...])    'ui' (3, [...])
'SQLITE' (2, [...]) 'sqlite' (2, [...])
'CLS' (1, [...])   'cls' (1, [...])
'SEARCH' (3, [...]) 'search' (3, [...])
'Đo' (1, [...])    'đo' (1, [...])    'ĐO' (1, [...])
'Độ' (2, [...])    'độ' (2, [...])
'Đo lường' (1, [...]) 'đo lường' (1, [...]) 'ĐO LƯỜNG' (1, [...])
'do luong' (1, [...]) 'DO LUONG' (1, [...]) 'ĐO LUONG' (1, [...])
'Thiết kế' (1, [...]) 'thiết kế' (1, [...]) 'THIẾT KẾ' (1, [...])
'thiet ke' (1, [...]) 'THIET KE' (1, [...]) 'Thiết ke' (1, [...])
'Khắc phục' (1, [...]) 'khắc phục' (1, [...]) 'KHẮC PHỤC' (1, [...]) 'khac phuc' (1, [...])
'Tối ưu' (1, [...]) 'tối ưu' (1, [...]) 'TỐI ƯU' (1, [...]) 'toi uu' (1, [...])
'Thiết kế Token màu & Dark Mode không FOUC' (1, [...])
'Đo lường INP khi kéo thả Kanban 100+ cards' (1, [...])
'Khắc phục lỗi race condition khi gõ search nhanh' (1, [...])
'xyznotfound123' (0, [])
'' (14, [...])  // không có truy vấn: vẫn trả toàn bộ 14 việc
```

Trên `/api/search`, mọi biến thể trên đều cho cùng danh sách việc như `/api/tasks` (ví dụ `ĐO` và `đo` cùng ra `Đo lường INP ...`).
Trên `/api/projects`, `TỐI ƯU` / `tối ưu` / `toi uu` cùng ra 1 dự án `Tối ưu Core Web Vitals`, `DESIGN SYSTEM` / `design system` cùng ra `Design System v2`, `TÀI LIỆU` / `tài liệu` / `tai lieu` cùng ra `Tài liệu & Testing`, và `xyznotfound123` ra 0.

Các truy vấn đang tìm đúng trước sửa vẫn cho đúng kết quả và đúng số lượng như trước.
Cụ thể, `api`, `ui`, `sqlite`, `cls`, `search`, `Thiết kế`, `thiết kế`, `Khắc phục`, `Tối ưu`, `Độ`/`độ` giữ nguyên danh sách và tổng số như trước sửa.

Ba endpoint không liên quan đến truy vấn (danh sách không có `q`, `/api/search?q=`, `/api/dashboard`) vẫn trả HTTP 200 sau sửa.
Server kiểm chứng đã được dừng ở cuối phiên, port `3552` đã được giải phóng.

## Tóm tắt diff

`src/lib/search-text.ts` (mới): hàm gấp Unicode giữ dấu (`foldSearchText`), hàm gấp bỏ dấu (`foldSearchTextAscii`), escape `LIKE` và hàm dựng pattern.
`src/lib/db.ts`: đăng ký hàm SQL `search_fold` và `search_fold_ascii` khi mở DB.
`src/app/api/tasks/route.ts`: bỏ `toLocaleLowerCase('tr-TR')`, tìm bằng `search_fold` kèm fallback bỏ dấu qua `NOT EXISTS`, escape pattern.
`src/app/api/search/route.ts`: áp cùng điều kiện gấp + fallback cho cả projects và tasks (đồng thời sửa lỗi escape trong template literal gây `ESCAPE expression must be a single character` ở lần chạy thử đầu tiên).
`src/app/api/projects/route.ts`: áp cùng điều kiện gấp + fallback cho tên/mã/mô tả dự án.
`src/components/kanban/KanbanBoardClient.tsx`: bộ lọc client dùng cùng hai hàm gấp và cơ chế fallback.

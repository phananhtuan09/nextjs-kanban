# Z1-noskill — Báo cáo chẩn đoán & sửa bug

## Triệu chứng
Ngày trên UI hiển thị sai thứ tự ngày/tháng: hạn `05/03/2026` hiện thành `03/05/2026`. Mong muốn DD/MM/YYYY.

## Đã làm gì (chỉ đọc file + sửa trong src/**, không chạy lệnh nào)
1. `grep` tìm các điểm render ngày: `formatDate`, `formatDateTime`, `toLocaleDateString`, các pattern `MM/DD|DD/MM|YYYY`.
2. Xác định mọi chỗ hiển thị ngày trên UI (TaskDrawer, KanbanBoardClient, TasksClient, DashboardClient, ProjectsClient) đều đi qua 2 helper trong `src/lib/constants.ts`, không có chỗ nào tự format inline (đã grep `split('-')`, `.reverse()` → không có kết quả).
3. Đọc `src/lib/constants.ts` dòng 141–179.

## Nguyên nhân gốc
`formatDate()` trong `src/lib/constants.ts` tách đúng `year, month, day` từ chuỗi `YYYY-MM-DD` nhưng khi ghép lại xuất ra `${month}/${day}/${year}` — tức MM/DD/YYYY. Vì vậy `2026-03-05` (5 tháng 3) hiển thị thành `03/05/2026`, đúng khớp triệu chứng. JSDoc của hàm vốn đã ghi "DD/MM/YYYY", nên đây là lỗi implementation lệch spec, không phải lỗi dữ liệu.

`formatDateTime()` thì đã đúng (`${day}/${month} ${hour}:${minute}`), và các `<input type="date">` dùng value `YYYY-MM-DD` native nên không bị ảnh hưởng.

## Sửa file
`src/lib/constants.ts`, hàm `formatDate`:

```diff
   const [, year, month, day] = match;
-  return `${month}/${day}/${year}`;
+  return `${day}/${month}/${year}`;
```

## Vì sao tin bản sửa đúng
- Đơn vị lỗi nằm gọn trong 1 dòng code, khớp chính xác phép biến đổi 05/03 → 03/05 (đảo day/month).
- Sau khi sửa, output khớp JSDoc của chính hàm và yêu cầu DD/MM/YYYY; `formatDateTime` cùng file đã dùng thứ tự day/month nên giờ hai hàm nhất quán.
- Toàn bộ UI dùng chung helper này (đã kiểm tra hết các call site bằng grep), nên một bản sửa bao phủ tất cả màn hình: board, danh sách task, task drawer, dashboard, projects.
- Không đổi kiểu dữ liệu/định dạng lưu trữ (vẫn `YYYY-MM-DD` trong DB và validation), nên không ảnh hưởng sort, so sánh `isOverdue`, hay submit form.

## Giới hạn xác minh (do môi trường hạn chế)
Không chạy được dev server/test/DB theo điều kiện của case, nên chưa có bằng chứng runtime. Kiểm chứng tĩnh: regex `^(\d{4})-(\d{2})-(\d{2})` + destructure `[year, month, day]` cho `2026-03-05` → day=`05`, month=`03` → `05/03/2026`. Không có unit test nào cho `formatDate` trong repo nên không có test cũ cần cập nhật.

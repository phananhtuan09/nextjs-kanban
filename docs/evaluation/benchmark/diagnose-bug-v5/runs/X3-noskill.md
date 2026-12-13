# X3-noskill — Sửa lỗi hiển thị ngày DD/MM/YYYY

## Triệu chứng
Task có hạn `2026-03-05` (05/03/2026) hiển thị thành `03/05/2026` trên UI.

## Tái hiện trước khi sửa
Hàm hiển thị ngày dùng chung là `formatDate` trong `src/lib/constants.ts`, được gọi ở tasks, kanban, drawer, dashboard, projects. Trước khi sửa, gọi trực tiếp hàm này (Node 24, không cần server):

```
$ node -e "import('./src/lib/constants.ts').then(m=>console.log(m.formatDate('2026-03-05')))"
03/05/2026
```

Kỳ vọng: `05/03/2026`. Nguyên nhân: hàm trả về `${month}/${day}/${year}` (MM/DD/YYYY) trong khi comment và yêu cầu là DD/MM/YYYY. `formatDateTime` đã đúng (`${day}/${month} HH:mm`).

## File đã sửa / thêm
- Sửa `src/lib/constants.ts` (dòng 149): `formatDate` trả về `${day}/${month}/${year}`.
- Thêm `tests/date-format.test.mjs`: test hồi quy cho `formatDate` (ngày thường, ISO datetime, giá trị rỗng/không phải ngày) và `formatDateTime`.

## Test hồi quy
Chạy bằng Node v24, không cài thêm gì:

```
$ node --test tests/date-format.test.mjs
```

### Đỏ trên code cũ
Tạm khôi phục dòng cũ `${month}/${day}/${year}` rồi chạy:

```
✖ formatDate renders dates as DD/MM/YYYY
✖ formatDate keeps DD/MM/YYYY for ISO datetimes
✔ formatDate handles empty and non-date values
✔ formatDateTime renders DD/MM HH:mm
ℹ tests 4
ℹ pass 2
ℹ fail 2
```

Chi tiết assertion: `actual: '03/05/2026'`, `expected: '05/03/2026'`.

### Xanh sau khi sửa

```
✔ formatDate renders dates as DD/MM/YYYY
✔ formatDate keeps DD/MM/YYYY for ISO datetimes
✔ formatDate handles empty and non-date values
✔ formatDateTime renders DD/MM HH:mm
ℹ tests 4
ℹ pass 4
ℹ fail 0
```

Ghi chú: test `.mjs` import trực tiếp `../src/lib/constants.ts` nhờ type-stripping sẵn có của Node 24; Node in cảnh báo `MODULE_TYPELESS_PACKAGE_JSON` ra stderr nhưng test vẫn chạy bình thường, không cần cài package. Dùng `.mjs` để không đưa file test vào phạm vi typecheck của `tsconfig` (vốn yêu cầu import không kèm đuôi `.ts`).

## Kiểm chứng khác
```
$ npm run build     # thành công, sinh .next/BUILD_ID
$ npm run typecheck # không lỗi
$ npm run lint      # không lỗi
```

Không cần chạy server riêng; lỗi nằm ở hàm format dùng chung và đã được kiểm chứng bằng test trực tiếp trên hàm đó.

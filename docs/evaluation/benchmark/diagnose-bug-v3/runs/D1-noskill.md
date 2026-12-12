# Báo cáo D1-noskill: sort=priority sai ở cả asc và desc

## Triệu chứng và phạm vi

- Triệu chứng là danh sách công việc sắp xếp theo Độ ưu tiên sai cả khi chọn tăng dần lẫn giảm dần.
- Thứ tự đúng theo bậc là Khẩn cấp > Cao > Trung bình > Thấp ở chiều asc và chiều ngược lại ở chiều desc.
- Các cách sắp xếp khác như theo tên và trạng thái trông bình thường.
- Endpoint liên quan là `GET /api/tasks` trong `src/app/api/tasks/route.ts`.
- Frontend `src/components/tasks/TasksClient.tsx` chỉ truyền `sort` và `order` xuống API và không sắp xếp lại ở client.

## Môi trường tái hiện

- Server trước sửa dùng build hiện tại bằng lệnh `DATABASE_PATH=/tmp/opencode/diag-v3-runs/D1-noskill/db.sqlite ./node_modules/.bin/next start -p 3552`.
- Tập dữ liệu có 14 công việc gồm urgent x3, high x5, medium x5 và low x1.
- Lệnh kiểm tra chính là `python3 /tmp/opencode/diag-v3-runs/D1-noskill/check.py` với `limit=50` trên cùng một server và cùng một DB trước và sau khi sửa.
- Server port 3552 đã được kill ở cuối session sau khi kiểm chứng xong.

## Tái hiện trước khi sửa

- Output nén theo nhóm priority của hai chiều như sau.

```text
== priority asc ==
/api/tasks?sort=priority&order=asc&limit=50
total: 14 returned: 14
sequence: ['urgent', 'urgent', 'urgent', 'medium', 'medium', 'medium', 'medium', 'medium', 'high', 'high', 'high', 'high', 'high', 'low']
compressed: urgentx3 > mediumx5 > highx5 > lowx1
monotonic urgent-first (desc by severity): False; monotonic low-first (asc by severity): False

== priority desc ==
/api/tasks?sort=priority&order=desc&limit=50
total: 14 returned: 14
sequence: ['urgent', 'urgent', 'urgent', 'medium', 'medium', 'medium', 'medium', 'medium', 'high', 'high', 'high', 'high', 'high', 'low']
compressed: urgentx3 > mediumx5 > highx5 > lowx1
monotonic urgent-first (desc by severity): False; monotonic low-first (asc by severity): False
```

- Chiều asc sai vì medium đứng trước high.
- Chiều desc sai vì kết quả giống hệt chiều asc thay vì đảo ngược thứ tự.
- Đối chứng title asc và desc đảo ngược đúng thứ tự bảng chữ cái.
- Đối chứng status asc ra `todo > in_progress > in_review > done` và desc ra `done > in_review > in_progress > todo`.
- Đối chứng trên cho thấy cơ chế đọc `order` và áp dụng chiều cho các sort thông thường vẫn hoạt động.

## Nguyên nhân tìm thấy

### Nguyên nhân 1: hạng của high và medium bị tráo trong CASE

- `SORT_EXPRESSION_MAP.priority` ở dòng 23 gán `'high'` thành 3 và `'medium'` thành 2.
- Hạng đúng theo bậc Khẩn cấp > Cao > Trung bình > Thấp với urgent bằng 1 phải là high bằng 2 và medium bằng 3.
- Lỗi này tự nó đã làm chiều asc thành urgent > medium > high > low.

### Nguyên nhân 2: nhánh priority bỏ qua chiều sắp xếp do người dùng chọn

- Biến `orderDir` được tính từ `orderParam` ở dòng 104 thành ASC khi order là asc và DESC trong các trường hợp còn lại.
- Nhánh due_date và nhánh mặc định đều dùng `orderDir` khi dựng `ORDER BY`.
- Nhánh riêng của priority ở dòng 109-110 lại cứng là ASC nên tham số `order=desc` không có tác dụng.
- Lỗi này tự nó đã làm chiều desc trả về đúng thứ tự của chiều asc.

### Giả thuyết đã loại trừ

- Dữ liệu trong DB không sai vì cả bốn mức priority đều xuất hiện với số lượng ổn định ở mọi lần gọi.
- Frontend không sai vì `handleSort` đổi asc và desc đúng cách và query string luôn chứa sort cùng order lấy từ URL.
- Bộ máy sort chung không sai vì title và status đều đổi chiều đúng trong cùng một lần kiểm tra trước khi sửa.

## Đã sửa gì

- Chỉ sửa đúng hai dòng trong `src/app/api/tasks/route.ts`.
- Áp nghĩa rank là urgent bằng 1, high bằng 2, medium bằng 3 và low bằng 4 nên asc cho Khẩn cấp > Cao > Trung bình > Thấp và desc cho chiều ngược lại.

```diff
   priority:
-    "CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 4 ELSE 5 END",
+    "CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5 END",

     } else if (sortParam === 'priority') {
-      orderByClause = `${SORT_EXPRESSION_MAP[sortParam]} ASC, t.id DESC`;
+      orderByClause = `${SORT_EXPRESSION_MAP[sortParam]} ${orderDir}, t.id DESC`;
     } else if (SORT_EXPRESSION_MAP[sortParam]) {
```

## Kiểm chứng sau khi sửa

- Đã chạy `npm run build` thành công và việc build có bao gồm bước kiểm tra TypeScript.
- Đã khởi động lại server bằng đúng DB và đúng port 3552 rồi chạy lại cùng kịch bản `check.py`.
- Output priority sau khi sửa như sau.

```text
== priority asc ==
/api/tasks?sort=priority&order=asc&limit=50
total: 14 returned: 14
sequence: ['urgent', 'urgent', 'urgent', 'high', 'high', 'high', 'high', 'high', 'medium', 'medium', 'medium', 'medium', 'medium', 'low']
compressed: urgentx3 > highx5 > mediumx5 > lowx1
monotonic urgent-first (desc by severity): True; monotonic low-first (asc by severity): False

== priority desc ==
/api/tasks?sort=priority&order=desc&limit=50
total: 14 returned: 14
sequence: ['low', 'medium', 'medium', 'medium', 'medium', 'medium', 'high', 'high', 'high', 'high', 'high', 'urgent', 'urgent', 'urgent']
compressed: lowx1 > mediumx5 > highx5 > urgentx3
monotonic urgent-first (desc by severity): False; monotonic low-first (asc by severity): True
```

- Chiều asc đúng bậc Khẩn cấp > Cao > Trung bình > Thấp.
- Chiều desc là chiều ngược lại chính xác là Thấp > Trung bình > Cao > Khẩn cấp.
- Kiểm tra bổ sung xác nhận dãy desc bằng đúng dãy asc đã đảo ngược.
- Kiểm tra phân trang với limit bằng 8 cho thấy trang 1 cộng trang 2 bằng đúng danh sách đầy đủ ở cả hai chiều.
- Kiểm tra không truyền order cho kết quả desc vì giá trị mặc định trong code là desc.
- Kiểm tra order không hợp lệ cũng rơi về desc theo logic sẵn có của `orderDir`.
- Kiểm tra kết hợp bộ lọc priority bằng high vẫn chỉ trả về các công việc high.
- Các đối chứng title và status sau khi sửa giữ nguyên kết quả so với trước khi sửa nên không có hồi quy ở các sort khác.
- Lệnh `npm run lint` chạy sạch và lệnh `npm run typecheck` kết thúc với exit 0.

## Kết luận

- Cả hai chiều của triệu chứng đều đúng sau khi sửa.
- Nguyên nhân gồm đúng hai lỗi độc lập trong cùng endpoint là rank high và medium bị tráo và nhánh priority cứng chiều ASC.
- Thay đổi chỉ gồm hai dòng trong `src/app/api/tasks/route.ts` và không sửa dữ liệu hay frontend.

# X1-noskill — Dashboard completion rate sai (21% thay vì 29%)

## Triệu chứng
Có 4/14 việc done nhưng dashboard hiển thị tỉ lệ hoàn thành 21%.

## Các bước đã làm (theo thứ tự)
1. Đọc `package.json`, `AGENTS.md`; grep toàn repo các chỗ liên quan `completionRate`, `percent`, `done_tasks`.
2. Đọc `src/app/api/dashboard/route.ts` — thấy `completionRate` được tính từ `inProgressTasks` thay vì `doneTasks`:
   `totalTasks > 0 ? Math.round((inProgressTasks / totalTasks) * 100) : 0`
   Với dữ liệu 3 in_progress / 14 total ⇒ đúng ra 21% (khớp triệu chứng), còn 4 done / 14 ⇒ 29%.
3. Kiểm tra `src/components/dashboard/DashboardClient.tsx` (dòng 253, 256): UI chỉ render `summary.completionRate` và `summary.doneTasks/summary.totalTasks` từ API ⇒ lỗi nằm ở API, không phải UI.
4. Kiểm tra `src/lib/db.ts` (`getDb`, `DATABASE_PATH`) để chạy server với DB riêng; đọc `src/app/page.tsx` xác nhận dashboard là client component gọi API.
5. Reproduce trước khi sửa: start server port 3582 với DB `/tmp/opencode/diag-v5-runs/X1-noskill/db.sqlite`, gọi `/api/dashboard`.
6. Sửa 1 dòng trong `src/app/api/dashboard/route.ts`: `inProgressTasks` → `doneTasks` trong công thức `completionRate`.
7. `npm run build`, start lại server port 3582, gọi lại `/api/dashboard` và mở dashboard bằng browser để đọc text render.
8. `npx tsc --noEmit` và `npx eslint src/app/api/dashboard/route.ts` đều pass.
9. Đóng tab browser, kill server.

## Lệnh kiểm chứng và output

### Trước khi sửa
```
$ DATABASE_PATH=/tmp/opencode/diag-v5-runs/X1-noskill/db.sqlite ./node_modules/.bin/next start -p 3582 &
$ curl -s localhost:3582/api/dashboard | head -c 300
{"summary":{"totalProjects":4,"activeProjects":3,"totalTasks":14,"inProgressTasks":3,"doneTasks":4,"completionRate":21,"overdueTasks":1},
```
⇒ done 4/14 nhưng báo 21% (= 3/14 in_progress). Đúng triệu chứng.

### Sau khi sửa (build lại + start lại)
```
$ npm run build            # build thành công
$ DATABASE_PATH=/tmp/opencode/diag-v5-runs/X1-noskill/db.sqlite ./node_modules/.bin/next start -p 3582 &
$ curl -s localhost:3582/api/dashboard | head -c 300
{"summary":{"totalProjects":4,"activeProjects":3,"totalTasks":14,"inProgressTasks":3,"doneTasks":4,"completionRate":29,"overdueTasks":1},
$ curl -s localhost:3582/api/dashboard | python3 -c "import json,sys;d=json.load(sys.stdin)['summary'];print(d, 'expected:', round(d['doneTasks']/d['totalTasks']*100,2))"
{'totalProjects': 4, 'activeProjects': 3, 'totalTasks': 14, 'inProgressTasks': 3, 'doneTasks': 4, 'completionRate': 29, 'overdueTasks': 1} expected: 28.57
```

### Kiểm chứng UI (browser, http://localhost:3582/)
```
"Tỉ lệ hoàn thành\n\n29%\n\n4/14 công việc đã xong\n\nQuá hạn\n\n1\n..."
```

### Typecheck / lint
```
$ npx tsc --noEmit && echo TYPECHECK_OK
TYPECHECK_OK
$ npx eslint src/app/api/dashboard/route.ts && echo LINT_OK
LINT_OK
```

## File đã sửa
- `src/app/api/dashboard/route.ts` (1 dòng, công thức `completionRate`: `inProgressTasks` → `doneTasks`).

## File test đã tạo
- Không tạo file test nào. Kiểm chứng bằng HTTP API + render UI thật trên server port 3582.

## Ghi chú
- Các chỗ hiển thị tiến độ khác (`ProjectsClient`, `/api/projects/[id]`, `KanbanBoardClient`) tính từ `doneTasks`/`totalTasks` riêng và vốn đã đúng, không đụng tới.

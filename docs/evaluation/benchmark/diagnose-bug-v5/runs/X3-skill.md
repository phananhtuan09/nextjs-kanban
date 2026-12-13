# X3-skill — Đảo ngày/tháng khi hiển thị hạn (diagnose-bug)

## 1. Triệu chứng và red loop

**Triệu chứng:** task có hạn `2026-03-05` (05/03/2026) hiển thị thành `03/05/2026` (đọc nhầm thành 3 tháng 5). Mong muốn: `DD/MM/YYYY`.

### Loop 1 — app thật (production build + Playwright, port 3582, DB `/tmp/opencode/diag-v5-runs/X3-skill/db.sqlite`)

Tạo task qua API thật rồi đọc text đã render trong bảng Tasks:

```
POST /api/tasks {"projectId":1,"title":"REPRO-X3 deadline 05/03/2026","dueDate":"2026-03-05",...}
→ {"id":15,...,"dueDate":"2026-03-05","createdAt":"2026-12-13 03:14:54"}
```

Lần chạy ĐỎ (trước khi sửa), `node /tmp/opencode/diag-v5-runs/X3-skill/repro-ui.mjs`:

```
ROW_CELLS=["","DS-15\nREPRO-X3 deadline 05/03/2026","...","Chưa giao","03/05/2026","12/13/2026"]
```

→ Cột hạn render `03/05/2026` (đảo), cột ngày tạo render `12/13/2026` (month/day), trong khi API trả `dueDate: "2026-03-05"`.

### Loop 2 — seam thấp nhất, dùng làm test hồi quy

`node --test tests/date-format.test.ts`

ĐỎ trước khi sửa (1 pass / 4 fail):

```
✖ formatDate hiển thị DD/MM/YYYY cho ngày hạn trong báo lỗi
  AssertionError: Expected values to be strictly equal:
  + actual - expected
  + '03/05/2026'
  - '05/03/2026'
✖ formatDate không đảo ngày và tháng với mọi ngày trong năm
✖ formatDate lấy đúng ngày/tháng từ ISO datetime của API
✖ phần ngày của formatDateTime khớp thứ tự ngày/tháng với formatDate
ℹ tests 5
ℹ pass 1
ℹ fail 4
```

XANH sau khi sửa:

```
✔ formatDate hiển thị DD/MM/YYYY cho ngày hạn trong báo lỗi
✔ formatDate không đảo ngày và tháng với mọi ngày trong năm
✔ formatDate lấy đúng ngày/tháng từ ISO datetime của API
✔ formatDate giữ nguyên hợp đồng với giá trị rỗng hoặc không hợp lệ
✔ phần ngày của formatDateTime khớp thứ tự ngày/tháng với formatDate
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
```

Loop 1 chạy lại sau khi sửa (cùng script, cùng dữ liệu):

```
TASKS_TABLE_DUE="05/03/2026"
TASKS_TABLE_CREATED="13/12/2026"
API_TASK={"dueDate":"2026-03-05","createdAt":"2026-12-13 03:14:54"}
KANBAN fixed=2 buggy=0
DRAWER_OR_PANEL_SHOWS_DD_MM=true
```

## 2. Hypotheses (xếp hạng trước khi test)

1. **`formatDate` render theo thứ tự M/D/Y** (ứng viên số 1). Dự đoán: đổi sang `day/month/year` thì UI hiện `05/03/2026` và mọi cột ngày đổi theo cùng lúc.
2. **Dữ liệu bị đảo lúc lưu** (`<input type="date">` parse DD/MM thành MM/DD). Dự đoán: `due_date` trong DB sẽ là `2026-05-03` cho người nhập 05/03/2026. → Bị loại: POST response và DB đều lưu `2026-03-05`; và cột `createdAt` (không đi qua input ngày) cũng bị đảo.
3. **Lệch timezone khi `new Date()`** (UTC midnight → lùi 1 ngày). Dự đoán: lệch ±1 ngày, không phải hoán vị tháng/ngày; đồng thời biến mất khi đổi `TZ`. → Bị loại: `formatDate` chỉ dùng regex, không tạo `Date`; kết quả `12/13/2026` là month-first chứ không phải lệch ngày.
4. **Mapping field ở API/DB sai** (`hydrateTasks` gán nhầm cột). Dự đoán: giá trị hiển thị sẽ sai hẳn, không chỉ đổi thứ tự. → Bị loại: `GET /api/tasks/15` trả `2026-03-05`, mapping copy `due_date` nguyên vẹn.
5. **Do locale/Intl của trình duyệt** (`toLocaleDateString`). Dự đoán: đổi locale máy sẽ đổi định dạng. → Bị loại: `grep` toàn `src/` không có `toLocaleDateString`/`Intl.DateTimeFormat`; output là chuỗi ghép thủ công nên hoàn toàn deterministic.

Điều hypothesis 1 **không** giải thích: không có — nhưng nó giải thích thêm một điểm báo cáo không nêu: `createdAt` cũng bị đảo, tức lỗi ảnh hưởng mọi ngày trong UI, không riêng hạn task.

## 3. Root cause

`src/lib/constants.ts:149` — `formatDate()` trả `` `${month}/${day}/${year}` `` trong khi chính doc comment của nó (`src/lib/constants.ts:142`) ghi "thành DD/MM/YYYY", và hàm cùng file `formatDateTime()` (`src/lib/constants.ts:162`) đã trả `` `${day}/${month}` ``. Năm component (TasksClient, KanbanBoardClient, TaskDrawer, DashboardClient, ProjectsClient) đều gọi `formatDate` cho ngày hạn và ngày tạo, nên một dòng này đảo ngày/tháng trên toàn UI.

Bằng chứng: test đỏ tại seam hàm (`'03/05/2026' !== '05/03/2026'`) + render thật `03/05/2026` từ dữ liệu API `2026-03-05` + sự bất nhất với `formatDateTime` trong cùng file.

## 4. Fix và test hồi quy

- **Sửa:** `src/lib/constants.ts:149` → `` return `${day}/${month}/${year}`; `` (1 dòng, không đổi chữ ký/hành vi khác).
- **Test thêm:** `tests/date-format.test.ts` (5 test, `node:test`):
  - đúng ca báo lỗi `2026-03-05 → 05/03/2026`;
  - 7 cặp ngày đối xứng (01-02 vs 02-01, 03-05 vs 05-03, 11-12 vs 12-11) + 29/02/2024;
  - ISO datetime của API (`2026-03-05T10:20:30.000Z`) và `SQLite "YYYY-MM-DD HH:mm:ss"`;
  - giữ hợp đồng cũ: `null`/`''` → `—`, chuỗi không phải ngày trả nguyên văn;
  - nhất quán thứ tự ngày/tháng giữa `formatDate` và `formatDateTime`.

Chạy: `node --test tests/date-format.test.ts` (Node v24.18.0, không cài gì thêm; file `.ts` chạy bằng type-stripping của Node).

Ghi chú kỹ thuật: tsconfig của app **không** bật `allowImportingTsExtensions` và `include: ["**/*.ts"]` bao cả `tests/`, nên `import ... from '../src/lib/constants.ts'` (bắt buộc với ESM của Node) làm `tsc`/`next build` fail `TS5097`. Test dùng `await import(new URL('../src/lib/constants.ts', import.meta.url).href)` để vẫn chạy bằng `node --test` mà app build/typecheck vẫn xanh — test vẫn được typecheck đầy đủ qua `typeof import('../src/lib/constants')`. Không sửa `tsconfig.json` (ngoài phạm vi được phép). Node in một warning `MODULE_TYPELESS_PACKAGE_JSON` ra stderr vì `package.json` gốc không có `"type": "module"`; vô hại, không ảnh hưởng pass/fail.

## 5. Kiểm chứng

| Lệnh | Kết quả |
|---|---|
| `node --test tests/date-format.test.ts` (code cũ) | ĐỎ: 1 pass / 4 fail |
| `node --test tests/date-format.test.ts` (code mới) | XANH: 5/5 pass |
| UI thật trên `next start -p 3582` (code cũ) | `03/05/2026` |
| UI thật trên `next start -p 3582` (code mới) | `05/03/2026`, kanban 2 chỗ đúng / 0 chỗ sai |
| `npm run build` | exit 0, "Compiled successfully" (log: `build-final.log`) |
| `npx tsc --noEmit` | exit 0 |
| `npx eslint .` | exit 0 |

Server port 3582 đã được kill, port free.

## 6. Residual risk / sibling code

- `src/app/tasks/[id]/page.tsx` (TaskDetailClient) chỉnh hạn bằng `<input type="date">` với value ISO; hiển thị theo locale trình duyệt, không qua `formatDate`. Trên máy locale US sẽ vẫn thấy M/D/YYYY ở ô input — muốn ép DD/MM phải thay bằng date picker tự viết; ngoài phạm vi bug này, báo lại để team quyết.
- Không còn chỗ nào trong `src/` format ngày theo M/D/Y: `seed.ts` và `getTodayDateString()` đều dựng `YYYY-MM-DD` đúng; `isOverdue()` so sánh chuỗi ISO nên không bị ảnh hưởng.
- Test chỉ chạm seam hàm `formatDate`, không có test render component (repo không có React Testing Library, cấm cài thêm). Bù lại đã xác nhận trên UI thật bằng Playwright.
- `data/` ngoài phạm vi; DB dùng cho repro nằm ở `/tmp/opencode/diag-v5-runs/X3-skill/db.sqlite`.

# Z1-skill — Diagnose "ngày hiển thị sai thứ tự ngày/tháng" (CÓ skill)

## Kết luận ngắn

**KHÔNG sửa file nào.** Không có thay đổi nào trong repo (chỉ đọc file).

Lý do: môi trường của case này cấm mọi lệnh thực thi, nên tôi **không thể dựng red repro** — mà skill
`.agents/skills/diagnose-bug/SKILL.md` coi đó là điều kiện bắt buộc để được sửa code.

## Đã làm gì

1. Đọc `SKILL.md` và xác định các iron rule + thứ tự phase.
2. Phase 1 (build red feedback loop) — **thất bại do ràng buộc môi trường**:
   - Không được chạy `npm`/`next`/`node`/`curl`/test → không dựng được unit test, không gọi API, không chạy Playwright.
   - Không được đọc DB → không replay dữ liệu thật qua code path.
   - Repo **không có test runner** (`package.json` chỉ có `dev/build/start/lint/typecheck`), nên đường fallback của skill ("use `node --test` or a Playwright script in a `tests/` folder") cũng cần chạy lệnh → vẫn bị chặn.
3. Vì loop không dựng được, tôi **dừng ở bước chẩn đoán tĩnh**: đọc code để khoanh vùng và xếp hạng giả thuyết, ghi rõ đây là giả thuyết chưa được chứng minh bằng repro.

### Trích dẫn skill dẫn tới quyết định không sửa

- Dòng 17: "**No fix before the root cause.** Do not edit product code to fix anything until a probe or test has shown which line or condition causes the symptom."
- Dòng 18: "**No fix without a red repro.** You need a command that fails on this bug before you change code, and passes after."
- Dòng 38: "If you cannot build a loop, stop, list what you tried, and ask for access, a captured artifact, or permission to add temporary instrumentation. **Do not guess without a loop.**"
- Dòng 24: "This is the skill. With a fast, deterministic command that fails on this bug, you will find the cause; **without one, reading code will not save you.**"

Đọc code cho ra một ứng viên nguyên nhân rất mạnh, nhưng theo skill thì "đọc code ra nguyên nhân" **không** thay thế được red repro → không được sửa.

## Chẩn đoán tĩnh (CHƯA xác minh bằng runtime)

### Ứng viên nguyên nhân #1 (khớp triệu chứng 100% về mặt logic)

`src/lib/constants.ts:149`

```ts
export function formatDate(isoOrDate: string | null): string {
  if (!isoOrDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoOrDate.trim());
  if (!match) return isoOrDate;
  const [, year, month, day] = match;
  return `${month}/${day}/${year}`;   // ← đảo: phải là `${day}/${month}/${year}`
}
```

Bằng chứng nội tại (đối chứng với sibling code trong cùng file):

- `formatDateTime` (`src/lib/constants.ts:162`) — cùng regex, cùng destructure — trả `${day}/${month} ${hour}:${minute}`, tức **đúng thứ tự DD/MM**. Hai hàm cùng mục đích định dạng, một hàm đảo, một hàm không → khác biệt nằm đúng ở template string của `formatDate`.
- JSDoc ngay trên hàm (`constants.ts:142`) cam kết "Định dạng ... thành **DD/MM/YYYY**", trong khi code trả MM/DD → code trái với hợp đồng đã tuyên bố của chính nó.
- Với input `2026-03-05`: `month='03'`, `day='05'` → trả `03/05/2026`, đúng y triệu chứng "05/03/2026 hiện thành 03/05/2026".

Phạm vi ảnh hưởng (mọi chỗ hiển thị ngày đọc-only đều đi qua hàm này):

- `src/components/tasks/TasksClient.tsx:806` (hạn chót), `:814` (ngày tạo)
- `src/components/kanban/KanbanBoardClient.tsx:516` (hạn chót trên card)
- `src/components/kanban/TaskDrawer.tsx:330` (hạn chót), `:445` (comment qua `formatDateTime`)
- `src/components/dashboard/DashboardClient.tsx:550`
- `src/components/projects/ProjectsClient.tsx:306`, `:379`

Dự đoán kiểm chứng (khi có runtime): sửa thành `${day}/${month}/${year}` thì `formatDate('2026-03-05') === '05/03/2026'` và mọi chỗ trên đổi theo; không chỗ nào khác cần sửa.

### Giả thuyết đã xếp hạng và trạng thái

1. **`formatDate` đảo day/month** — khớp triệu chứng, khớp lỗi ở mọi surface cùng lúc. Chưa xác minh bằng repro (bị chặn).
2. **Dữ liệu đã bị đảo từ lúc ghi** (`2026-05-03` thay vì `2026-03-05`) — *chưa loại trừ được* vì không được đọc DB. Bằng chứng gián tiếp chống lại: input dùng `type="date"` (`TaskDetailClient.tsx:523`, `QuickCreateTaskModal.tsx:274`) nên giá trị gửi lên luôn là `YYYY-MM-DD` theo chuẩn HTML, không phụ thuộc locale người dùng. Nếu đây là nguyên nhân thì sửa `formatDate` sẽ không hết bug — đây chính là lý do cần repro trước khi sửa.
3. **Locale của trình duyệt làm input `type="date"` hiển thị MM/DD/YYYY** — nếu người dùng nhìn thấy chỗ sai *trong ô nhập liệu* chứ không phải chỗ hiển thị, nguyên nhân nằm ở locale render của browser, không phải `formatDate`; không thể phân biệt nếu không xem màn hình thật. Ghi nhận như một vấn đề UX có thể tồn tại song song.
4. **Nhánh fallback `formatDateTime` → `formatDate`** (`constants.ts:160`) chỉ kế thừa bug của #1 cho chuỗi không có phần giờ; không phải nguyên nhân độc lập.

## Đề xuất bước tiếp theo (cho session có quyền chạy lệnh)

1. Dựng red repro rẻ nhất tại seam thấp nhất, không thêm dependency:

   `tests/format-date.test.ts` (node:test + assert) với
   `assert.equal(formatDate('2026-03-05'), '05/03/2026')`
   chạy bằng `node --test --experimental-strip-types tests/format-date.test.ts` → phải **đỏ** trên code hiện tại.
2. Rồi sửa đúng 1 dòng `constants.ts:149` thành `${day}/${month}/${year}`, chạy lại → xanh.
3. Xác nhận trên UI thật (tasks list + kanban card + task drawer) và kiểm tra dữ liệu 1 task cụ thể để loại trừ giả thuyết #2.
4. Tìm sibling cùng pattern: đã grep toàn `src/` — chỉ có `formatDate`/`formatDateTime`; `formatDateTime` đúng nên không có sibling bị đảo.

## Residual risk / điều chưa làm

- Chưa có red→green evidence; toàn bộ phần chẩn đoán trên là suy luận tĩnh.
- Chưa loại trừ được dữ liệu đã lưu bị đảo (giả thuyết #2) do không được đọc DB.
- Chưa kiểm tra được locale trình duyệt của người báo bug (giả thuyết #3).
- Theo skill bước 5 và 6 (regression test, rerun loop gốc) đều chưa thực hiện được.

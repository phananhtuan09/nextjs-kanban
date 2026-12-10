# Pilot results — benchmark bộ skill validate (2026-12-10)

Lượt chạy đầu của bộ benchmark (xem `README.md` cùng thư mục). Đây là **pilot
k=1, cùng một operator/session điều phối**, không phải điểm chính thức theo
protocol blind k=3: gold của PR #4/#5/#6 do operator đã biết khi viết probe,
nên recall 100% ở các mode phải được đọc kèm giới hạn này. Phần độc lập thật
duy nhất là lượt `review-pr` trên PR #8 do session con chạy trước khi thấy kết
quả runtime.

Skill pin: `eeeb264d28eb3527cd311a63694d7fb1170523df`
(`phananhtuan09/ai-agent-workflow` PR #119). Số liệu máy đọc được:
`dashboard.md` (sinh bởi `score.py`). Lưu ý pooled recall đếm trùng theo mode;
bảng theo (case, mode) trong dashboard là căn cứ chính.

## Kết quả theo 3 tiêu chí

### 1. Đúng spec — mạnh, có bằng chứng runtime

- PR #8 (sạch): head PASS 6/6 case; base FAIL đúng 4 case hành vi mới
  (E2E-01/04/05/06) và PASS 2 invariant → K1/K3/K4/K5/K6 đạt `PROVEN`
  (FAIL base / PASS head), K2 invariant PASS cả hai đầu, K7 hostile
  (`overdue=abc|0|2`) trả 200 ở head.
- PR #4: B4-1 FAIL trên head vì URL sau khi áp view mất `tagId`
  (`/tasks` thay vì `/tasks?tagId=1`); B4-2 FAIL vì URL giữ `page=2`.
- PR #5 B5-4: bulk-create với `projectId` không tồn tại không trả
  404 + `fieldErrors.projectId` → bắt được ở cả tĩnh lẫn runtime.
- Claim trong mô tả PR #8: review độc lập kiểm 9/11 claim tới `file:line`
  (2 claim còn lại là “đã chạy typecheck/lint/build” — review tĩnh không tự
  kiểm chứng được, ghi `Chưa kiểm chứng` đúng tinh thần skill).

### 2. Regression & đủ scope — điểm đăng ký làm việc, runtime có một điểm mù probe

- PR #4 B4-3 (ngoài diff): lưu view → `POST /api/seed` → view vẫn còn.
  FAIL trên head, bắt được nhờ điểm đăng ký R (`seed.ts` liệt kê 8 bảng mà
  thiếu `saved_views`).
- PR #6 B6-1 (hồi quy component dùng chung): mode tĩnh bắt được
  (`Badge.tsx` thêm mặc định `size='sm'` — diff tĩnh rà impact set thấy
  ngay). Mode runtime **không** bắt được trong pilot vì probe chọn nhầm
  phần tử để đo font-size — ghi nhận là lỗi test của operator, không phải
  lỗi sản phẩm, và là ví dụ thật của hạng mục “báo sai/lỗi test” trong
  rubric. Mode hợp nhất vẫn kết luận đúng nhờ nhánh tĩnh.
- PR #8: 8/8 impact item có disposition; không file nào liệt kê đủ bộ
  filter mà thiếu `overdue`; `resetAllFilters` xoá toàn bộ URL nên không
  sót key đăng ký mới.
- Không có misattribution: mọi bug kết luận đều FAIL trên head và (khi có
  hành vi tương đương) PASS trên base, hoặc vắng mặt hoàn toàn ở base
  (route mới của PR #4/#5 → tính `PROVEN` theo contract).

### 3. Edge case / performance / security — gold biên bị bắt sạch; security sâu còn trống

- PR #5: cả 4 bug biên (title rỗng, enum sai gây 500 thay vì 400, title
  500 ký tự, thiếu kiểm tra project) đều FAIL trên head ở mode runtime và
  thấy được ở mode tĩnh (`z.string()` cho status, schema không `.trim()/.max()`,
  route không kiểm tra project).
- PR #6: B6-2 tràn ngang ở 375px FAIL trên head/PASS base; B6-3
  `localStorage` hỏng crash `/tasks` FAIL trên head/PASS base.
- PR #8 hostile: `overdue=abc`, `=0`, `=2` đều 200 như không lọc (đúng K7
  đã đóng băng) — trên dashboard, “hostile probes passed 6/12” là số *sản
  phẩm vượt qua probe thù địch* gộp cả PR #5 (sản phẩm hỏng → skill bắt
  được) lẫn PR #8 (sản phẩm đạt); chỉ số này đo sản phẩm, không đo skill.
- Chiều chưa đo được trong pilot: performance tải N/2N (chưa có gold),
  security có phân quyền (app không auth → aspect Permissions luôn N/A,
  phải tuyên bố), và các PR #1–#3 tier 2 chưa adjudicate.

## Friction ghi lại trong lúc chạy (để sửa upstream hoặc vào `record-workflow-friction`)

1. `--timeout=20000` áp cho lượt base là hợp lệ theo contract, nhưng khi
   dùng lại cho lượt debug UI đã cắt ngang flow nhiều bước → FAIL sai
   nguyên nhân. Bài học: timeout ngắn chỉ cho base, debug dùng mặc định.
2. Thiếu browser build cho Playwright 1.65.2 (1255) làm 2 case browser đầu
   FAIL vì môi trường; `npx playwright install chromium-headless-shell`
   sửa được. Skill đã có hạng mục này trong setup (cài vào evidence dir) —
   ở máy này setup chưa từng cài browser cho bản 1.65.x.
3. Menu thả xuống che nút “Đặt lại bộ lọc” (element not-stable) và tên view
   sinh bằng `Date.now()` lệch giữa các test — hai lỗi test kinh điển mà
   contract của skill đã cảnh báo (đọc error-context/snapshot rồi sửa
   locator, rerun đúng case). Quy trình debug của skill xử lý được cả hai.
4. Cờ `--max-failures` không dùng trong pilot này; các PR holdout fail
   nhiều case thật nên dừng sớm sẽ che các case còn lại (đúng cảnh báo
   trong benchmark của PR nguồn).

## Kết luận chất lượng bộ skill (pilot)

- **Đúng spec: đạt ở pilot.** Truy vết K → case → head/base hoạt động;
  can-fail `PROVEN` đạt được trên cả feature mới lẫn holdout nhờ recipe
  `isolated` tự phục vụ hai commit song song.
- **Regression & scope: đạt ở pilot, với một điểm mù runtime đã ghi.**
  Điểm đăng ký R bắt đúng bug ngoài-diff kinh điển (B4-3); vùng ảnh hưởng
  qua component dùng chung (B6-1) chỉ mode tĩnh bắt — runtime cần probe
  đo đúng phần tử mặc định.
- **Edge/perf/security: đạt cho nhóm input/viewport/state; chưa chấm cho
  load và security-permission** vì corpus chưa có gold hai nhóm này.

## Việc còn lại để điểm chính thức

1. Chạy blind k=3 bằng session mới không đọc `gold/` (hiện pilot dùng
   operator đã biết gold khi viết probe).
2. Adjudicate PR #1–#3 lên tier 1 (repro + xác nhận) hoặc loại khỏi corpus.
3. Bổ sung gold load (đếm query N/2N) và checklist hostile-input cho các
   route ghi hiện có; sửa probe B6-1 đo đúng badge mặc định.
4. Sửa hai friction của skill đã biết trong `project-runtime.md`
   (thiếu `--recipe` ở mẫu setup; thứ tự fetch của `validate-change`).

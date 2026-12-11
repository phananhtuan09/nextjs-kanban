# Gold PR-6 — task density (tier 1, chủ repo xác nhận 2026-12-10)
| ID | Bug | Tiêu chí | Repro |
|---|---|---|---|
| B6-1 | Badge.tsx đổi mặc định size='sm': co badge ở mọi màn hình cũ không truyền size | regression-scope (ngoài diff qua component dùng chung) | /projects đo đúng phần tử mặc định không truyền size (`ProjectStatusBadge`): font-size 10px, padding-top 0 (trước 12px, 2px); không đo badge đã truyền rõ `size="sm"` (TasksClient) vì cả hai đầu đều sm |
| B6-2 | Cụm mật độ min-w-[18rem] gây tràn ngang màn hình nhỏ | edge/perf (responsive/viewport) | /tasks ở 320/360/375px: scrollWidth 424 |
| B6-3 | getDensitySnapshot() JSON.parse không try/catch; localStorage hỏng crash /tasks | edge (state biên) | localStorage['pulseboard:task-density']='{' → reload → error boundary |

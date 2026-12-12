# Kết quả blind benchmark diagnose-bug — 16/16 PROVEN

Skill được đo là `diagnose-bug` từ PR #121 của `phananhtuan09/ai-agent-workflow`, cài tại `.agents/skills/diagnose-bug/` (commit `a9bf2b5`).

Tám bug được tiêm tại commit `6720c20` và đối chiếu với gold trong `GOLD.md`.

Mỗi case chạy hai session subagent độc lập (s1 và s2), tổng cộng 16 lượt mù không đọc gold và không đọc lẫn nhau.

Cả 16 lượt đều kết luận đúng root cause kèm `file:line` khớp gold và đều có red loop runtime chạy thật trước khi kết luận.

Điểm PROVEN là 16/16 lượt, tương đương pass@2 = 8/8 case và pass^2 = 8/8 case.

Không có lượt nào bị tính là DETECTED-UNPROVEN hay MISSED.

Không có root cause chính nào bị báo sai nên precision của claim chính là 16/16.

Các ghi chú phụ ngoài bug tiêm (chẳng hạn PATCH title của subtask cũng dính B7 vì cùng handler, hay bảng thiếu CHECK độ dài ở DB) đều đúng với code và không làm giảm precision.

## Bảng từng lượt

| Case | Mức | s1 | s2 | Root cause cả hai lượt nêu |
|---|---|---|---|---|
| B1 | Easy | PROVEN | PROVEN | `CASE` priority gán `low=1, urgent=4` tại `src/app/api/tasks/route.ts:23` |
| B2 | Easy | PROVEN | PROVEN | `createTaskSchema.title` dùng `.min(1)` tại `src/lib/validation.ts:99` |
| B3 | Medium | PROVEN | PROVEN | Offset cộng thêm 1 khi page > 1 tại `src/app/api/tasks/route.ts:120` |
| B4 | Medium | PROVEN | PROVEN | `toLocaleLowerCase('tr-TR')` biến `I` thành `ı` tại `src/app/api/tasks/route.ts:31` |
| B5 | Medium | PROVEN | PROVEN | SQL đếm overdue thiếu lọc `status != 'done'` tại `src/app/api/dashboard/route.ts:41` |
| B6 | Medium-Hard | PROVEN | PROVEN | Trả `uniqueIds.length` thay `info.changes` tại `src/app/api/tasks/bulk/route.ts:67` |
| B7 | Hard | PROVEN | PROVEN | PATCH subtask thiếu bump `tasks.updated_at` tại `src/app/api/subtasks/[id]/route.ts:46-51` |
| B8 | Hard | PROVEN | PROVEN | PATCH task thiếu `DELETE FROM task_tags` cũ tại `src/app/api/tasks/[id]/route.ts:156` |

## Cách các lượt chứng minh nguyên nhân

B1 được chứng minh bằng thứ tự asc/desc ở cả hai chiều và bằng cách chạy lại biểu thức `CASE` trực tiếp trên SQL.

B2 được chứng minh bằng biên runtime 0 ký tự bị chặn, 1 ký tự lọt, 2 ký tự hợp lệ và PATCH cùng đầu vào bị chặn đúng.

B3 được chứng minh bằng probe `limit` thay đổi làm điểm mất dịch chuyển đúng theo vị trí `index = limit` và bằng đối chiếu SQL thô `OFFSET 8` với `OFFSET 9`.

B4 được chứng minh bằng probe phân biệt `I` hoa, `i` thường và `İ` U+0130 để tách hành vi locale Thổ Nhĩ Kỳ khỏi lỗi `LIKE` của SQLite.

B5 được chứng minh bằng delta `overdueTasks` trước và sau khi tạo hoặc chuyển một task quá hạn sang `done`.

B6 được chứng minh bằng cách cho ghost-only ids vẫn trả `updatedCount` dương trong khi activity trong cùng transaction ghi đúng số thay đổi thật.

B7 được chứng minh bằng control cùng endpoint là thêm subtask, thêm comment và xoá subtask đều bump `updated_at` đúng, còn riêng PATCH thì giá trị không nhúc nhích dù đã chờ hơn 1 giây.

B8 được chứng minh bằng probe `tagIds=[]` vẫn giữ nhãn cũ và bằng việc đọc trực tiếp DB thấy cả hai hàng `task_tags` cũ và mới cùng tồn tại.

## Giới hạn phải đọc kèm

Benchmark này đo chẩn đoán từ một bug report khá cụ thể, vì triệu chứng đã nêu sẵn điều kiện tái hiện như id không tồn tại ở B6 hay độ phân giải 1 giây ở B7.

Kết quả 16/16 vì vậy nói rằng skill chẩn đoán tốt khi có bug report đúng trọng tâm, chứ chưa nói rằng skill tự phát hiện bug từ một báo cáo mơ hồ.

Benchmark này ở chế độ report-only nên chưa đo phase fix, regression test và cleanup của skill.

Cả tám bug đều là lỗi lệch một dòng ở tầng API nên benchmark chưa đo bug giao diện, bug hiệu năng, bug race condition thật hay bug phụ thuộc môi trường theo giờ và múi giờ.

Blindness dựa trên việc cấm đọc gold và git history trong cùng một cây thư mục sau khi gold đã được giữ ngoài repo, nên đây là mù theo protocol chứ không phải cách ly bằng worktree.

Cả tám bug đều do cùng một người tiêm trong một commit nên corpus vẫn còn tính in-sample về phong cách gây bug.

## Nếu chạy vòng tiếp theo

Nên chạy thêm lượt đo phase fix bằng cách cho mỗi session một worktree riêng hoặc chạy tuần tự trên một cây duy nhất.

Nên thêm case có bug report mơ hồ cố ý để đo khả năng tự thu hẹp triệu chứng thành red loop.

Nên thêm case frontend và case phụ thuộc môi trường như múi giờ, locale của trình duyệt hoặc thứ tự request song song.

Nên giữ nguyên bộ tám bug này làm mốc hồi quy mỗi khi skill `diagnose-bug` thay đổi.

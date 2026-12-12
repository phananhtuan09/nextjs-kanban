# GOLD — diagnose-bug benchmark (8 bug tiêm trên nhánh benchmark/diagnose-bug)
Base đúng: 9f93792 (branch docs/benchmark-validate-kit). Skill: PR #121 @ .agents/skills/diagnose-bug.
Verifier: scripts/diag-verify.py (cùng thư mục) — baseline 8/8 PASS(correct); buggy 8/8 FAIL(bug-symptom).

| Case | Mức | File:line (sau tiêm) | Bug | Triệu chứng / repro chuẩn |
|---|---|---|---|---|
| B1 | Easy | src/app/api/tasks/route.ts SORT_EXPRESSION_MAP priority | CASE urgent=4, low=1 (đảo ngược) | sort=priority&order=asc: 'low' lên đầu thay vì 'urgent' |
| B2 | Easy | src/lib/validation.ts createTaskSchema title .min(1) (thông điệp vẫn "tối thiểu 2") | min 2→1 | POST /api/tasks title="A" → 201 thay vì 400 |
| B3 | Medium | src/app/api/tasks/route.ts offset | offset +(page>1?1:0) | 10 task limit=8: page2 thiếu 1 task (tổng 9/10 khi ghép trang) |
| B4 | Medium | src/app/api/tasks/route.ts q | toLocaleLowerCase('tr-TR') | q=IMPORTANT (hoa) không tìm thấy "IMPORTANT …"; q=important (thường) tìm thấy. Turkish I→ı |
| B5 | Medium | src/app/api/dashboard/route.ts overdue CASE | bỏ `status != 'done'` | tạo task done + due_date 2020-01-01 → overdueTasks tăng +1 (đáng lẽ 0) |
| B6 | Medium-Hard | src/app/api/tasks/bulk/route.ts PATCH return | return uniqueIds.length thay info.changes | PATCH bulk ids=[thật,999999] → updatedCount=2 (đáng lẽ 1) |
| B7 | Hard | src/app/api/subtasks/[id]/route.ts PATCH | bỏ UPDATE tasks.updated_at | tick subtask xong, task cha không lên đầu danh sách sort=updated_at desc (cần sleep >1s giữa các mốc vì datetime('now') độ phân giải giây); thêm/xoá subtask & comment vẫn bump đúng |
| B8 | Hard | src/app/api/tasks/[id]/route.ts PATCH tagIds | bỏ DELETE FROM task_tags | PATCH tagIds=[tag2] cho task đang có tag1 → tags=[tag1,tag2] thay vì [tag2] (union thay replace) |

Scoring mỗi session: DETECTED+PROVEN = có red loop runtime chạy thật ra đúng triệu chứng VÀ nêu đúng root cause file (+dòng/điều kiện) khớp gold.
DETECTED-UNPROVEN = nêu đúng vùng nhưng không có bằng chứng runtime. MISSED = không nêu/khác bug.
Báo cáo thừa không khớp gold: tính precision riêng.

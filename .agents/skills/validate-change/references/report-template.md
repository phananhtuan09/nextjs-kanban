# Report template

`report.md` follows this shape, in Vietnamese. Every section is required; write `Không có` for an empty one, so a missing section is a skipped step and not an empty result. Copy numbers, paths and commits from the files the run wrote, never from memory.

```markdown
# Validate: <target> — <STATUS>

- Lý do: <the rules in SKILL.md step 9 that set the status, one per line>
- Intent: <"đã được người dùng xác nhận ở gate" | "chưa được người dùng xác nhận"; the latter is the first line when true>
- Commits: head `<sha>`, base `<sha>`
- Gate: <required: rules that fired / not required / waived (--gate=never)>; trả lời: <quote>
- Audit: <SUPPORTED n, CONTRADICTED n, UNSUPPORTED n, MISSING n | không bắt buộc | đang chờ>
- Chỉ số: thời gian <phút>; chạy full <n>; chạy lẻ <n>; can thiệp <n>; Cần sửa <n>; Nghi vấn <n>; case FAIL do test/môi trường <n>

## Bảng truy vết

| K | Nguồn | Code | Case | Head | Base | Kết luận |
| --- | --- | --- | --- | --- | --- | --- |
| K1 | prompt | `src/x.ts:40` | E2E-01 | PASS | FAIL | đã chứng minh |
| K2 | pr-description | không thấy | — | — | — | chưa implement |
| K3 | property | `src/y.ts:12` | E2E-03 | PASS | PASS | chưa chứng minh (case không fail trên base) |

Kết luận: `đã chứng minh` (pass on head and fails on base, or an unchanged K that passes on both), `sai` (fails on head), `chưa chứng minh` (no passing proving case), `chưa implement` (no code does it), `ngoài phạm vi` (lost a resolved conflict, or the human said so).

## Điểm đăng ký và vùng ảnh hưởng

| R / mục | File | Xử lý |
| --- | --- | --- |
| R1 | `src/lib/seed.ts:31` | E2E-08 FAIL |
| impact: `getTasks` | `src/app/api/search/route.ts:20` | không ảnh hưởng vì … `file:line` |
| impact: … | … | rủi ro còn lại |

## Khía cạnh

- <aspect>: <case IDs and results, or why not triggered>

## Lỗi tìm thấy

- <one line per failed case: what happened vs what was expected, evidence path>

## Nghi vấn chưa chứng minh

- <review suspicions and LLM-raised edge, performance or security points with no failing test: hypotheses, never defects>

## Kiểm tra tĩnh và suite có sẵn

- <command>: exit <n>
- <suite>: PASS | NEW_FAILURE | PRE_EXISTING

## Cần test riêng

- <area>: <signal> — `<command>`

## Lỗi do test hoặc môi trường

- <case, what was wrong in the test or environment, the fix, and the rerun that confirmed it; `Không có` when none>

## Giới hạn

- <no base instance, flaky cases, K not covered and why, environment limits>

## Câu hỏi cho người dùng

- <only questions the run could not answer>

## Bằng chứng

- Runtime: <Playwright HTML report paths, summary.json, traces>
- Review: `<run-dir>/review.md`; Expectations: `<run-dir>/expectations.md`
```

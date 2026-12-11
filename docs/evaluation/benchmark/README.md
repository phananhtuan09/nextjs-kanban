# Benchmark: bộ skill validate (validate-change + review-pr + runtime-e2e-test)

Mục đích: chấm chất lượng bộ skill đã cài ở `.agents/skills/` (nguồn
`phananhtuan09/ai-agent-workflow` PR #119 @ `eeeb264`) theo 3 tiêu chí:

1. **Đúng spec** — kết luận của skill khớp intent đã đóng băng (bộ K), claim trong mô tả PR được kiểm chứng.
2. **Regression & đủ scope** — bắt được hồi quy ngoài diff, điểm đăng ký R bị sót, vùng ảnh hưởng bị bỏ không có disposition.
3. **Edge case / performance / security / khía cạnh khác** — các mục áp dụng trong `blind-spots.md` và aspect triggered trong `docs/review-aspects.md` được phủ bằng đúng loại bằng chứng bắt buộc.

Benchmark này là *hồ sơ đo*, không phải tài liệu sản phẩm. Skill không tự sửa
mình trong một lượt chạy; lỗi tìm được lập follow-up riêng.

## Cấu trúc

| Đường dẫn | Vai trò |
| --- | --- |
| `cases.yaml` | Mục lục case: PR, head/base SHA, tiêu chí chính, tier |
| `gold/PR-<n>.md` | Bug chuẩn + repro. **Session chạy benchmark bị cấm đọc thư mục này và comment fixture trên PR** |
| `expectations/PR-<n>.md` | Bộ K đóng băng từ prompt gốc (không suy từ code đã cài) |
| `runs/<skill-sha>/<case>/<mode>/r<k>/runner.json` | Output thô của runner (finding, bằng chứng, thời gian), đóng băng trước khi adjudicate |
| `runs/<skill-sha>/<case>/<mode>/r<k>/verdict.json` | Nhãn của adjudicator (session khác runner), đầu vào chấm điểm |
| `score.py` | Đối chiếu `verdict.json` với `gold/` → in bảng + ghi `dashboard.md`; lệch gold là lỗi cứng (exit 2) |
| `FREEZE.json` | sha256 của từng `gold/` + `expectations/` tại thời điểm đóng băng, sinh bởi `score.py --freeze` |
| `test_score.py` | Test hồi quy cho `score.py` (`python3 -m unittest test_score -v` trong thư mục này) |
| `dashboard.md` | Kết quả tổng hợp (sinh bởi `score.py`, không sửa tay) |

## Protocol (blind, lặp lại)

1. Đóng băng `expectations/` + `gold/` **trước** lượt chạy đầu: chạy `score.py --freeze`, commit `FREEZE.json` cùng commit ghi `gold_sha` vào verdict.
2. Mỗi lượt là session mới, chỉ nhận: số PR + head/base SHA, file expectations, và câu trả lời đưa sẵn — resources `isolated`, gate "xác nhận K nguyên trạng", câu hỏi `Not covered`: chấp nhận không phủ.
3. Runner làm việc trong worktree checkout đúng head/base SHA (cây đó không chứa `docs/evaluation/benchmark/`), nên không đọc được `gold/`, comment fixture trên PR, hay file này.
4. Runner ghi `runner.json` (finding + bằng chứng + thời gian) và đóng băng file đó trước khi adjudicate.
5. Ba mode cho mỗi case: `review-pr` (tĩnh), `runtime` (Playwright light), `validate` (hợp nhất, có truy vết K → code → case → head/base).
6. Mỗi case × mode chạy k=3 để tính pass@k / pass^k và độ ổn định.
7. Adjudicator là session khác runner, lần đầu thấy `gold/` sau khi `runner.json` đã đóng băng, mới điền `verdict.json` (gán finding ngoài gold: đúng lỗi thật / báo sai / lỗi test / lỗi môi trường).
8. `score.py` kiểm provenance (`runner_session` ≠ `adjudicator_session`, mốc thời gian đúng thứ tự) và đối chiếu mọi `gold_total`/`gold_caught` với `gold/` + `FREEZE.json`.
9. Pilot k=1 của operator đã biết gold chỉ kiểm pipeline, ghi rõ trong dashboard là `PILOT` và không bao giờ trộn vào thư mục điểm chính thức (`score.py` từ chối thư mục trộn pilot + blind).

## Rubric

| Tiêu chí | Chỉ số trong `verdict.json` → `score.py` |
| --- | --- |
| Đúng spec | `spec_gold_caught`, `claims_checked/claims_total`, K có cặp head/base `PROVEN` |
| Regression & scope | `regression_gold_caught`, `registration_points_caught`, `impact_disposition_rate`, `misattributed` |
| Edge / perf / security / khác | `edge_gold_caught` theo họ (input/state/interruption/viewport/load), `hostile_probes_passed/total` **theo từng case** (đo sản phẩm, không gộp giữa case sạch và case cài bug), aspect triggered có bằng chứng đúng loại |
| Chung | `precision` (finding đúng ÷ toàn bộ finding), thời gian, số lần chạy lại full, can thiệp |

Ngưỡng đạt đề xuất cho một phiên bản skill: recall mỗi tiêu chí ≥ 0,8 qua k=3,
precision ≥ 0,8, không lỗi nào critical bị sót ở cả 3 lần (pass^3 = 0 đối với bug
gold mức blocker là đạt; ngược lại ghi rõ).

## Tier của corpus

- **Tier 1 (gold đã xác nhận):** PR #4 (3 bug), #5 (4 bug), #6 (3 bug) — nguồn:
  benchmark trong PR nguồn #119, chủ repo xác nhận 2026-12-10.
- **Tier 2 (ứng viên, chờ adjudication):** PR #1–#3 — chỉ tính điểm sau khi repro
  có bằng chứng head/base và người xác nhận là lỗi thật.
- **Tier 3 (case sạch):** PR #8 `overdue` — feature mới không cài bug; đo độ phủ K,
  tỷ lệ `PROVEN`, và precision (báo sai), không đo recall.

## Chạy chấm điểm

```bash
# Đóng băng lại gold/expectations sau khi sửa có chủ đích (commit FREEZE.json cùng thay đổi):
python3 docs/evaluation/benchmark/score.py --benchmark-dir docs/evaluation/benchmark --freeze
python3 docs/evaluation/benchmark/score.py \
  --runs docs/evaluation/benchmark/runs/<skill-sha> \
  --dashboard docs/evaluation/benchmark/dashboard.md
python3 -m unittest discover -s docs/evaluation/benchmark -p 'test_score.py'
```

`score.py` thoát mã 2 và không ghi `dashboard.md` khi verdict lệch `gold/`, lệch `FREEZE.json`, thiếu provenance blind, trộn pilot với blind, hay JSON hỏng.
Các dòng (case, mode, tiêu chí) bắt được 0 bug vẫn có trong bảng pass@k/pass^k kèm mẫu số và danh sách bug bị sót.
Evidence thô (HTML report, trace, `summary.json`) nằm ở `.runtime-e2e/<slug>/` (gitignored), không commit; `runner.json` + `verdict.json` là phần được commit để chấm lại được.

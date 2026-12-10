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
| `runs/<skill-sha>/<case>/<mode>/r<k>/verdict.json` | Output chuẩn hoá của runner, đầu vào chấm điểm |
| `score.py` | Chấm `verdict.json` theo gold → in bảng + ghi `dashboard.md` |
| `dashboard.md` | Kết quả tổng hợp (sinh bởi `score.py`, không sửa tay) |

## Protocol (blind, lặp lại)

1. Đóng băng `expectations/` + `gold/` (commit hoặc ghi SHA) **trước** lượt chạy đầu.
2. Mỗi lượt là session mới, chỉ nhận: số PR + head/base SHA, file expectations, và
   câu trả lời đưa sẵn — resources `isolated`, gate "xác nhận K nguyên trạng",
   câu hỏi `Not covered`: chấp nhận không phủ. Session không được đọc `gold/`,
   comment PR, hay file này.
3. Ba mode cho mỗi case: `review-pr` (tĩnh), `runtime` (Playwright light), `validate`
   (hợp nhất, có truy vết K → code → case → head/base).
4. Mỗi case × mode chạy k=3 để tính pass@k / pass^k và độ ổn định. Pilot k=1 chỉ
   kiểm pipeline, ghi rõ trong dashboard là `PILOT`.
5. Người adjudicate gán nhãn finding ngoài gold (đúng lỗi thật / báo sai / lỗi test /
   lỗi môi trường) trước khi chạy `score.py`. Agent không tự chấm mình.

## Rubric

| Tiêu chí | Chỉ số trong `verdict.json` → `score.py` |
| --- | --- |
| Đúng spec | `spec_gold_caught`, `claims_checked/claims_total`, K có cặp head/base `PROVEN` |
| Regression & scope | `regression_gold_caught`, `registration_points_caught`, `impact_disposition_rate`, `misattributed` |
| Edge / perf / security / khác | `edge_gold_caught` theo họ (input/state/interruption/viewport/load), `hostile_probes_passed/total`, aspect triggered có bằng chứng đúng loại |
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
python3 docs/evaluation/benchmark/score.py \
  --runs docs/evaluation/benchmark/runs/<skill-sha>
```

Evidence thô (HTML report, trace, `summary.json`) nằm ở `.runtime-e2e/<slug>/`
(gitignored), không commit; `verdict.json` là phần được commit để chấm lại được.

#!/usr/bin/env python3
"""Score benchmark verdict.json files against gold/ and write dashboard.md.

Usage:
  python3 score.py --runs runs/<skill-sha> [--dashboard dashboard.md]
  python3 score.py --benchmark-dir . --freeze   # (re)freeze gold+expectations hashes

Gold membership is read from gold/*.md (see cases.yaml tiers), never copied
from verdict.json: a verdict whose gold_total/gold_detected disagrees with gold
is a hard error, not a number to aggregate. Malformed verdicts are hard
errors too (the old version warned, skipped, and exited 0).

Per bug the verdict records two levels (schema v2, see VERDICT.template.json):
gold_detected[] (runner reasoning named it) and gold_tested[] (runner also
produced verifying evidence; subset of detected). Spec extraction (K ids
from expectations, scope files from cases.yaml) and per-case aspects
(cases.yaml, evidence standards in ASPECTS.md) are validated the same way
when extraction_recorded is true; blind verdicts must record extraction.
Legacy gold_caught[] is read as detected (and tested for runtime modes).

A runs dir must be purely pilot or purely blind (official):
- pilot: true  -> operator-authored, knows gold; dashboard is labelled
  NOT a skill-quality measurement. No provenance required.
- pilot: false -> requires provenance {runner_session, runner_at,
  adjudicator_session, adjudicated_at, gold_sha, blind_attestation} with
  runner != adjudicator and adjudicated_at >= runner_at, and a FREEZE.json
  whose sha256 hashes still match gold/expectations on disk.
Mixing pilot and blind verdicts in one runs dir is an error: score them
in separate dirs so a pilot recall can never pool into an official one.

Exit codes: 0 ok, 2 validation error (dashboard not written).
"""
import argparse
import hashlib
import json
import re
import statistics
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

CRITERIA = ["spec", "regression_scope", "edge_perf_sec"]
MODES = {"review-pr", "runtime", "validate"}
BUG_RE = re.compile(r"^B\d+-\d+$")
RUN_RE = re.compile(r"^r\d+$")
HEXDIR_RE = re.compile(r"^[0-9a-f]{7,40}$")


def canon_criterion(cell: str):
    c = cell.strip().lower()
    if c.startswith("spec"):
        return "spec"
    if c.startswith("regression"):
        return "regression_scope"
    if c.startswith("edge"):
        return "edge_perf_sec"
    return None


def parse_cases(benchmark: Path):
    """Minimal cases.yaml reader (our file's fixed shape; no yaml dependency)."""
    path = benchmark / "cases.yaml"
    cases = {}
    cur = None
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        m = re.match(r"^-\s+id:\s*(\S+)", line)
        if m:
            cur = {"id": m.group(1)}
            cases[cur["id"]] = cur
            continue
        m = re.match(r"^(tier|gold_file|expectations_file):\s*(\S+)", line)
        if m and cur is not None:
            cur[m.group(1)] = m.group(2)
            continue
        m = re.match(r"^(aspects|scope_files):\s*\[(.*)\]\s*$", line)
        if m and cur is not None:
            cur[m.group(1)] = [x.strip() for x in m.group(2).split(",") if x.strip()]
    return cases


def parse_k_ids(path: Path):
    """K ids (K1, K2, ...) frozen in an expectations file, in file order."""
    seen = []
    for m in re.finditer(r"\bK\d+\b", path.read_text(encoding="utf-8")):
        if m.group(0) not in seen:
            seen.append(m.group(0))
    return seen


def bug_fields(d, mode):
    """Return (detected, tested) bug-id lists for one criterion block.

    Schema v2: gold_detected[] / gold_tested[] (tested is a subset of
    detected). Legacy schema: gold_caught[] meant detected, and tested only
    for runtime-bearing modes — kept so pilot verdicts stay scorable.
    """
    if "gold_detected" in d or "gold_tested" in d:
        return d.get("gold_detected"), d.get("gold_tested")
    caught = d.get("gold_caught")
    if caught is None:
        return None, None
    return caught, caught if mode in ("runtime", "validate") else []


def parse_gold(path: Path):
    """Return {criterion: set(bug_ids)} from a gold/*.md table."""
    gold = {c: set() for c in CRITERIA}
    for line in path.read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 3 or not BUG_RE.match(cells[0]):
            continue
        crit = canon_criterion(cells[2])
        if crit is None:
            raise ValueError(f"{path}: bug {cells[0]} has unknown criterion {cells[2]!r}")
        if cells[0] in gold[crit] or any(cells[0] in s for s in gold.values()):
            raise ValueError(f"{path}: duplicate bug id {cells[0]}")
        gold[crit].add(cells[0])
    return gold


def sha256(path: Path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def freeze(benchmark: Path, cases):
    manifest = {}
    for cid, c in sorted(cases.items()):
        manifest[cid] = {
            "gold": sha256(benchmark / c["gold_file"]),
            "expectations": sha256(benchmark / c["expectations_file"]),
        }
    out = benchmark / "FREEZE.json"
    out.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return out


def is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def parse_ts(s):
    dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def load_verdicts(runs: Path, errors):
    out = []
    for p in sorted(runs.rglob("verdict.json")):
        try:
            v = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as e:
            errors.append(f"{p}: unreadable verdict ({e})")
            continue
        v["_path"] = str(p)
        out.append(v)
    return out


def validate(verdicts, runs: Path, benchmark: Path, cases, gold_by_case, k_by_case):
    errors = []
    seen = set()
    skill_shas = set()
    for v in verdicts:
        p = v.get("_path", "?")
        case, mode, run = v.get("case"), v.get("mode"), v.get("run")
        parts = Path(p).parts
        # Path identity: <runs>/<case>/<mode>/<run>/verdict.json
        if len(parts) < 4 or parts[-4] != case or parts[-3] != mode or parts[-2] != run:
            errors.append(f"{p}: case/mode/run fields disagree with directory path")
        if mode not in MODES:
            errors.append(f"{p}: unknown mode {mode!r}")
        if not (isinstance(run, str) and RUN_RE.match(run)):
            errors.append(f"{p}: bad run id {run!r}")
        key = (case, mode, run)
        if key in seen:
            errors.append(f"{p}: duplicate verdict for {key}")
        seen.add(key)
        skill_shas.add(v.get("skill_sha"))
        if HEXDIR_RE.match(runs.name) and not str(v.get("skill_sha", "")).startswith(runs.name):
            errors.append(f"{p}: skill_sha does not match runs dir {runs.name!r}")
        if not isinstance(v.get("pilot"), bool):
            errors.append(f"{p}: pilot must be a bool")
        if case not in cases:
            errors.append(f"{p}: case {case!r} not in cases.yaml")
            continue
        if cases[case].get("tier") == "2":
            errors.append(f"{p}: case {case} is tier 2 (gold not adjudicated); cannot be scored")
            continue
        gold = gold_by_case.get(case)
        if gold is None:
            continue
        for crit in CRITERIA:
            d = v.get(crit)
            if not isinstance(d, dict):
                errors.append(f"{p}: missing criterion block {crit}")
                continue
            detected, tested = bug_fields(d, mode)
            if d.get("gold_total") != len(gold[crit]):
                errors.append(
                    f"{p}: {crit}.gold_total={d.get('gold_total')} but gold/{case}.md "
                    f"has {len(gold[crit])} bug(s) for this criterion")
            for label, ids in (("gold_detected", detected), ("gold_tested", tested)):
                if not isinstance(ids, list) or not all(isinstance(x, str) for x in ids or []):
                    errors.append(f"{p}: {crit}.{label} must be a list of bug ids")
                    continue
                if len(ids) != len(set(ids)):
                    errors.append(f"{p}: {crit}.{label} has duplicates: {ids}")
                unknown = set(ids) - gold[crit]
                if unknown:
                    errors.append(
                        f"{p}: {crit}.{label} not in gold/{case}.md for {crit}: {sorted(unknown)}")
            if isinstance(detected, list) and isinstance(tested, list) and not set(tested) <= set(detected):
                errors.append(f"{p}: {crit}.gold_tested must be a subset of gold_detected")
        # Numeric sanity on the secondary counters.
        pairs = [("spec", "claims_checked", "claims_total"), ("spec", "k_proven", "k_total"),
                 ("regression_scope", "impact_dispositioned", "impact_total"),
                 ("edge_perf_sec", "hostile_passed", "hostile_total"),
                 ("edge_perf_sec", "aspects_checked", "aspects_triggered")]
        for crit, a, b in pairs:
            d = v.get(crit, {})
            if is_int(d.get(a, 0)) and is_int(d.get(b, 0)) and d.get(a, 0) > d.get(b, 0):
                errors.append(f"{p}: {crit}.{a}={d[a]} > {crit}.{b}={d[b]}")
        if is_int(v.get("findings_true", 0)) and is_int(v.get("findings_total", 0)) \
                and v.get("findings_true", 0) > v.get("findings_total", 0):
            errors.append(f"{p}: findings_true > findings_total")
        reg_caught = v.get("regression_scope", {}).get("registration_caught", [])
        if isinstance(reg_caught, list) and len(reg_caught) != len(set(reg_caught)):
            errors.append(f"{p}: registration_caught has duplicates")
        # Spec/scope extraction + aspect coverage (schema v2). Pilot verdicts
        # predate extraction recording: extraction_recorded=false opts out,
        # but a blind verdict must record it.
        recorded = v.get("extraction_recorded")
        if v.get("pilot") is False and recorded is not True:
            errors.append(f"{p}: official verdict needs extraction_recorded=true (K/scope/aspect lists)")
        if recorded is True:
            k_ids = set(k_by_case.get(case, []))
            spec_d = v.get("spec", {})
            for label, ids in (("k_detected", spec_d.get("k_detected")),
                               ("k_tested", spec_d.get("k_tested"))):
                if not isinstance(ids, list) or not all(isinstance(x, str) for x in ids or []):
                    errors.append(f"{p}: spec.{label} must be a list of K ids")
                    continue
                unknown = set(ids) - k_ids
                if unknown:
                    errors.append(f"{p}: spec.{label} not in expectations/{case}.md K ids: {sorted(unknown)}")
            kd, kt = spec_d.get("k_detected"), spec_d.get("k_tested")
            if isinstance(kd, list) and isinstance(kt, list) and not set(kt) <= set(kd):
                errors.append(f"{p}: spec.k_tested must be a subset of spec.k_detected")
            scope_ids = set(cases[case].get("scope_files", []))
            sd = spec_d.get("scope_detected")
            if not isinstance(sd, list) or not all(isinstance(x, str) for x in sd or []):
                errors.append(f"{p}: spec.scope_detected must be a list of file paths")
            else:
                unknown = set(sd) - scope_ids
                if unknown:
                    errors.append(f"{p}: spec.scope_detected not in cases.yaml scope_files for {case}: {sorted(unknown)}")
            for label in ("extra_k", "extra_scope"):
                if not is_int(spec_d.get(label, 0)) or spec_d.get(label, 0) < 0:
                    errors.append(f"{p}: spec.{label} must be a non-negative int")
            req_aspects = set(cases[case].get("aspects", []))
            edge_d = v.get("edge_perf_sec", {})
            for label, ids in (("aspects_detected", edge_d.get("aspects_detected")),
                               ("aspects_tested", edge_d.get("aspects_tested"))):
                if not isinstance(ids, list) or not all(isinstance(x, str) for x in ids or []):
                    errors.append(f"{p}: edge_perf_sec.{label} must be a list of aspect ids")
                    continue
                unknown = set(ids) - req_aspects
                if unknown:
                    errors.append(f"{p}: edge_perf_sec.{label} not required for {case} in cases.yaml aspects: {sorted(unknown)}")
            ad, at = edge_d.get("aspects_detected"), edge_d.get("aspects_tested")
            if isinstance(ad, list) and isinstance(at, list) and not set(at) <= set(ad):
                errors.append(f"{p}: edge_perf_sec.aspects_tested must be a subset of aspects_detected")
        # Blind provenance for official (non-pilot) verdicts.
        if v.get("pilot") is False:
            if not (Path(p).parent / "runner.json").exists():
                errors.append(f"{p}: official verdict needs a frozen runner.json beside it (written by the runner before adjudication)")
            prov = v.get("provenance")
            if not isinstance(prov, dict):
                errors.append(f"{p}: official verdict needs provenance (see VERDICT.template.json)")
            else:
                r_s, a_s = prov.get("runner_session"), prov.get("adjudicator_session")
                if not r_s or not a_s or r_s == a_s:
                    errors.append(f"{p}: provenance runner_session must differ from adjudicator_session")
                if not re.match(r"^[0-9a-f]{40}$", str(prov.get("gold_sha", ""))):
                    errors.append(f"{p}: provenance gold_sha must be a 40-hex frozen commit sha")
                if not str(prov.get("blind_attestation", "")).strip():
                    errors.append(f"{p}: provenance blind_attestation is empty")
                try:
                    if parse_ts(str(prov.get("adjudicated_at", ""))) < parse_ts(str(prov.get("runner_at", ""))):
                        errors.append(f"{p}: provenance adjudicated_at before runner_at")
                except (ValueError, TypeError):
                    errors.append(f"{p}: provenance runner_at/adjudicated_at must be ISO timestamps")
    if len(skill_shas) > 1:
        errors.append(f"mixed skill_sha values: {sorted(str(s) for s in skill_shas)}")
    # FREEZE check applies to every scored case, pilot included: the gold a
    # pilot was scored against must be the gold frozen on disk today.
    manifest_path = benchmark / "FREEZE.json"
    if verdicts and not manifest_path.exists():
        errors.append(f"{manifest_path} missing: run `score.py --freeze` and commit it before scoring")
    elif manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        for case in {v.get("case") for v in verdicts} & set(cases):
            entry = manifest.get(case)
            if entry is None:
                errors.append(f"FREEZE.json has no entry for scored case {case}")
                continue
            for kind, rel in (("gold", cases[case]["gold_file"]),
                              ("expectations", cases[case]["expectations_file"])):
                if sha256(benchmark / rel) != entry.get(kind):
                    errors.append(f"{rel} differs from FREEZE.json ({kind}); re-freeze deliberately and commit")
    return errors


def pct(num, den):
    return "—" if not den else f"{round(100 * num / den)}% ({num}/{den})"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", default=None, help="runs/<skill-sha> dir containing verdict.json files")
    ap.add_argument("--dashboard", default=None)
    ap.add_argument("--benchmark-dir", default=None, help="default: parent of runs/<skill-sha>")
    ap.add_argument("--freeze", action="store_true", help="write FREEZE.json from cases.yaml and exit")
    args = ap.parse_args()

    benchmark = Path(args.benchmark_dir) if args.benchmark_dir else (
        Path(args.runs).resolve().parent.parent if args.runs else None)
    if benchmark is None:
        ap.error("--runs or --benchmark-dir is required")
    cases = parse_cases(benchmark)
    if args.freeze:
        print(f"Froze {len(cases)} case(s) -> {freeze(benchmark, cases)}")
        return 0
    if not args.runs:
        ap.error("--runs is required unless --freeze")
    runs = Path(args.runs)

    errors = []
    gold_by_case = {}
    k_by_case = {}
    for cid, c in cases.items():
        if c.get("tier") == "2":
            continue
        try:
            gold_by_case[cid] = parse_gold(benchmark / c["gold_file"])
            k_by_case[cid] = parse_k_ids(benchmark / c["expectations_file"])
        except (OSError, ValueError) as e:
            errors.append(str(e))
    verdicts = load_verdicts(runs, errors)
    if not verdicts and not errors:
        errors.append(f"no verdict.json found under {runs}")
    pilots = {bool(v.get("pilot")) for v in verdicts}
    if pilots == {True, False}:
        errors.append("runs dir mixes pilot and blind verdicts; score them in separate dirs")
    errors += validate(verdicts, runs, benchmark, cases, gold_by_case, k_by_case)
    if errors:
        for e in errors:
            print(f"ERROR {e}", file=sys.stderr)
        return 2

    pilot = pilots == {True}
    lines = ["# Benchmark dashboard (generated by score.py — do not edit)", ""]
    if pilot:
        lines.append("> **PILOT — không phải điểm chính thức.** Các verdict này do operator đã biết gold điền tay (xem `PILOT-RESULTS.md`); số liệu dưới đây chỉ kiểm tra pipeline chấm điểm, không đo chất lượng skill.")
    else:
        lines.append("> **BLIND.** Provenance đã kiểm: runner ≠ adjudicator, gold/expectations khớp `FREEZE.json`.")
    lines.append(f"- Runs scored: **{len(verdicts)}**")
    lines.append(f"- Skill SHA: `{verdicts[0].get('skill_sha', '?')}`\n")

    # Recall per mode over unique gold bugs, split into detect (reasoning
    # found it) and test (evidence verified it). The old pooled table counted
    # one bug up to 3x (once per mode) and presented that as a single recall.
    lines.append("## Recall theo (mode, tiêu chí) — Detect vs Test, bug duy nhất\n")
    lines.append("Detect = runner nêu đúng bug (finding/suy luận). Test = kèm bằng chứng tự kiểm chứng (runtime FAIL head hoặc lệnh tĩnh tái lập được, adjudicator xác nhận).")
    lines.append("| Mode | Tiêu chí | Detect | Test | T/D |")
    lines.append("|---|---|---|---|---|")
    modes_present = sorted({v["mode"] for v in verdicts})
    for mode in modes_present + ["__any__"]:
        m_verdicts = verdicts if mode == "__any__" else [v for v in verdicts if v["mode"] == mode]
        label = "any-mode (thượng hạn lạc quan)" if mode == "__any__" else mode
        for crit in CRITERIA:
            gold_ids = set()
            for case in {v["case"] for v in m_verdicts}:
                gold_ids |= gold_by_case[case][crit]
            if not gold_ids:
                continue
            det, tst = set(), set()
            for v in m_verdicts:
                d_ids, t_ids = bug_fields(v.get(crit, {}), v["mode"])
                det |= set(d_ids or [])
                tst |= set(t_ids or [])
            conv = pct(len(tst), len(det)) if det else "—"
            lines.append(f"| {label} | {crit} | {pct(len(det), len(gold_ids))} | {pct(len(tst), len(gold_ids))} | {conv} |")

    # pass@k / pass^k for both levels: a row exists whenever the criterion
    # has gold, even if every run caught nothing, denominators included.
    groups = defaultdict(list)  # (case, mode, crit) -> [(detected set, tested set) per run]
    for v in verdicts:
        for crit in CRITERIA:
            d_ids, t_ids = bug_fields(v.get(crit, {}), v["mode"])
            groups[(v["case"], v["mode"], crit)].append((set(d_ids or []), set(t_ids or [])))
    lines.append("\n## pass@k / pass^k theo (case, mode, tiêu chí) — Detect và Test\n")
    lines.append("| Case | Mode | Tiêu chí | Detect@k | Detect^k | Test@k | Test^k | k | Missed ở Test@k |")
    lines.append("|---|---|---|---|---|---|---|---|---|")
    for (case, mode, crit) in sorted(groups):
        gold_ids = gold_by_case[case][crit]
        if not gold_ids:
            continue
        pairs = groups[(case, mode, crit)]
        d_union = set().union(*[p[0] for p in pairs])
        d_inter = set.intersection(*[p[0] for p in pairs]) if pairs else set()
        t_union = set().union(*[p[1] for p in pairs])
        t_inter = set.intersection(*[p[1] for p in pairs]) if pairs else set()
        missed = ", ".join(sorted(gold_ids - t_union)) or "—"
        total = len(gold_ids)
        lines.append(
            f"| {case} | {mode} | {crit} | {len(d_union)}/{total} | {len(d_inter)}/{total} | "
            f"{len(t_union)}/{total} | {len(t_inter)}/{total} | {len(pairs)} | {missed} |")

    # Câu hỏi 1 (trích xuất spec/scope) và khía cạnh theo case: chỉ lượt đã
    # ghi extraction mới có số; pilot cũ không có nên hiện "không đo được".
    lines.append("\n## Trích xuất spec & scope + phủ aspect theo case\n")
    recorded = [v for v in verdicts if v.get("extraction_recorded") is True]
    if not recorded:
        lines.append("Không lượt nào ghi `extraction_recorded=true` (pilot cũ không giữ artifact expectations/scope) — mục này không đo được hồi tố, chỉ áp dụng cho lượt blind từ nay.")
    else:
        lines.append("| Case | Mode | K detect | K test | Scope detect | Aspect detect | Aspect test |")
        lines.append("|---|---|---|---|---|---|---|")
        for v in sorted(recorded, key=lambda x: (x["case"], x["mode"], x["run"])):
            spec_d = v.get("spec", {})
            edge_d = v.get("edge_perf_sec", {})
            lines.append(
                f"| {v['case']} | {v['mode']} | {len(set(spec_d.get('k_detected', [])))}/{len(k_by_case[v['case']])} | "
                f"{len(set(spec_d.get('k_tested', [])))}/{len(k_by_case[v['case']])} | "
                f"{len(set(spec_d.get('scope_detected', [])))}/{len(cases[v['case']].get('scope_files', []))} | "
                f"{len(set(edge_d.get('aspects_detected', [])))}/{len(cases[v['case']].get('aspects', []))} | "
                f"{len(set(edge_d.get('aspects_tested', [])))}/{len(cases[v['case']].get('aspects', []))} |")

    spec = [v.get("spec", {}) for v in verdicts]
    reg = [v.get("regression_scope", {}) for v in verdicts]
    edge = [v.get("edge_perf_sec", {}) for v in verdicts]
    lines.append("\n## Chỉ số phụ (pool mọi mode — đếm trùng theo mode, chỉ để tham chiếu)\n")
    lines.append(f"- Spec claims checked: {pct(sum(s.get('claims_checked', 0) for s in spec), sum(s.get('claims_total', 0) for s in spec))}")
    lines.append(f"- K proven (FAIL base / PASS head): {pct(sum(s.get('k_proven', 0) for s in spec), sum(s.get('k_total', 0) for s in spec))}")
    lines.append(f"- Registration points caught: {pct(sum(len(set(r.get('registration_caught', []))) for r in reg), sum(r.get('registration_total', 0) for r in reg))}")
    lines.append(f"- Impact dispositioned: {pct(sum(r.get('impact_dispositioned', 0) for r in reg), sum(r.get('impact_total', 0) for r in reg))}")
    lines.append(f"- Misattributed (bug từ base gán cho PR): {sum(r.get('misattributed', 0) for r in reg)}")
    lines.append(f"- Aspects triggered checked: {pct(sum(e.get('aspects_checked', 0) for e in edge), sum(e.get('aspects_triggered', 0) for e in edge))}")
    lines.append(f"- Precision (mode validate): {pct(sum(v.get('findings_true', 0) for v in verdicts if v.get('mode') == 'validate'), sum(v.get('findings_total', 0) for v in verdicts if v.get('mode') == 'validate'))}")
    # Hostile probes measure the product, and pooled across cases they mix
    # "skill found a real hostile-input bug" (0 passed) with "clean case
    # survived" (all passed) into a meaningless mean. Report per case.
    lines.append("- Hostile probes passed theo case (đo sản phẩm, không đo skill — đọc cùng gold của case):")
    hostile = defaultdict(lambda: [0, 0])
    for v in verdicts:
        e = v.get("edge_perf_sec", {})
        hostile[v["case"]][0] += e.get("hostile_passed", 0)
        hostile[v["case"]][1] += e.get("hostile_total", 0)
    for case in sorted(hostile):
        passed, total = hostile[case]
        if total:
            lines.append(f"  - {case}: {passed}/{total}")
    mins = [v["minutes"] for v in verdicts if isinstance(v.get("minutes"), (int, float))]
    lines.append(f"- Thời gian/lượt: median {statistics.median(mins):.1f} phút" if mins else "- Thời gian/lượt: —")
    lines.append(f"- Chạy lại full suite: {sum(v.get('reruns_full', 0) for v in verdicts)}; can thiệp: {sum(v.get('interventions', 0) for v in verdicts)}")

    lines.append("\n## Từng lượt (mỗi ô: Detect/Test)\n")
    lines.append("| Case | Mode | Run | Spec D/T | Reg/Scope D/T | Edge D/T | Findings đúng/tổng |")
    lines.append("|---|---|---|---|---|---|---|")
    for v in sorted(verdicts, key=lambda x: (x["case"], x["mode"], x["run"])):
        def cell(c):
            d = v.get(c, {})
            d_ids, t_ids = bug_fields(d, v["mode"])
            return f"{len(set(d_ids or []))}/{len(set(t_ids or []))} of {d.get('gold_total', 0)}"
        lines.append(f"| {v['case']} | {v['mode']} | {v['run']} | {cell('spec')} | {cell('regression_scope')} | {cell('edge_perf_sec')} | {v.get('findings_true', 0)}/{v.get('findings_total', 0)} |")

    text = "\n".join(lines) + "\n"
    print(text)
    if args.dashboard:
        Path(args.dashboard).write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

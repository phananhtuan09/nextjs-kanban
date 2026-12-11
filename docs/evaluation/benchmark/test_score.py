#!/usr/bin/env python3
"""Regression tests for score.py. Run: python3 -m unittest test_score -v"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCORE = HERE / "score.py"
SKILL = "abc1234" + "0" * 33

CASES_YAML = """\
base_ref: main
cases:
  - id: PR-9
    pr: 9
    head_sha: 1111111111111111111111111111111111111111
    tier: 1
    gold_file: gold/PR-9.md
    expectations_file: expectations/PR-9.md
    aspects: [hostile-input-api, responsive-viewport]
    scope_files: [src/a.ts, src/b.ts]
  - id: PR-10
    pr: 10
    head_sha: 2222222222222222222222222222222222222222
    tier: 2
    gold_file: gold/PR-10.md
    expectations_file: expectations/PR-10.md
    aspects: [hostile-input-api]
    scope_files: [src/a.ts]
"""

GOLD_9 = """\
| ID | Bug | Tiêu chí | Repro |
|---|---|---|---|
| B9-1 | spec bug | spec | repro |
| B9-2 | regression bug | regression-scope | repro |
| B9-3 | edge bug | edge (input) | repro |
"""


def verdict(mode="runtime", run="r1", pilot=True, detected=None, tested=None, provenance=None):
    detected = detected or {}
    tested = tested or {}
    v = {
        "case": "PR-9", "mode": mode, "run": run, "pilot": pilot, "skill_sha": SKILL,
        "extraction_recorded": not pilot,
        "spec": {"gold_total": 1,
                 "gold_detected": detected.get("spec", []),
                 "gold_tested": tested.get("spec", []),
                 "k_detected": ["K1"], "k_tested": [],
                 "scope_detected": ["src/a.ts"], "extra_k": 0, "extra_scope": 0,
                 "claims_checked": 0, "claims_total": 0, "k_total": 0, "k_proven": 0},
        "regression_scope": {"gold_total": 1,
                             "gold_detected": detected.get("regression_scope", []),
                             "gold_tested": tested.get("regression_scope", []),
                             "registration_total": 0, "registration_caught": [],
                             "impact_total": 0, "impact_dispositioned": 0, "misattributed": 0},
        "edge_perf_sec": {"gold_total": 1,
                          "gold_detected": detected.get("edge_perf_sec", []),
                          "gold_tested": tested.get("edge_perf_sec", []),
                          "aspects_detected": ["hostile-input-api"], "aspects_tested": [],
                          "hostile_passed": 0, "hostile_total": 0,
                          "aspects_triggered": 0, "aspects_checked": 0},
        "findings_total": 0, "findings_true": 0, "minutes": 1,
        "reruns_full": 0, "interventions": 0,
    }
    if provenance is not None:
        v["provenance"] = provenance
    return v


def official_provenance(**over):
    p = {"runner_session": "s-runner", "runner_at": "2026-12-11T00:00:00Z",
         "adjudicator_session": "s-adjudicator", "adjudicated_at": "2026-12-11T01:00:00Z",
         "gold_sha": "f" * 40, "blind_attestation": "runner never read gold/"}
    p.update(over)
    return p


class ScoreTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.bench = Path(self.tmp.name) / "benchmark"
        (self.bench / "gold").mkdir(parents=True)
        (self.bench / "expectations").mkdir()
        (self.bench / "cases.yaml").write_text(CASES_YAML, encoding="utf-8")
        (self.bench / "gold" / "PR-9.md").write_text(GOLD_9, encoding="utf-8")
        (self.bench / "gold" / "PR-10.md").write_text("| C10-1 | candidate |\n", encoding="utf-8")
        (self.bench / "expectations" / "PR-9.md").write_text("- K1 first\n- K2 second\n", encoding="utf-8")
        (self.bench / "expectations" / "PR-10.md").write_text("- K1 ...\n", encoding="utf-8")
        self.runs = self.bench / "runs" / "abc1234"
        self.dashboard = self.bench / "dashboard.md"
        r = self.run_score("--freeze")
        assert r.returncode == 0, r.stderr

    def tearDown(self):
        self.tmp.cleanup()

    def run_score(self, *extra):
        return subprocess.run(
            [sys.executable, str(SCORE), "--benchmark-dir", str(self.bench),
             "--runs", str(self.runs), "--dashboard", str(self.dashboard), *extra],
            capture_output=True, text=True)

    def write(self, v, case="PR-9"):
        p = self.runs / case / v["mode"] / v["run"] / "verdict.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(v), encoding="utf-8")
        if v.get("pilot") is False:
            (p.parent / "runner.json").write_text('{"findings": []}\n', encoding="utf-8")
        return p

    def test_missed_bug_row_shown_with_denominator(self):
        # Regression: the old scorer dropped rows catching 0 bugs and showed
        # bare counts with no denominator. Detect and Test both carry /total.
        self.write(verdict(detected={"spec": ["B9-1"]}, tested={"spec": ["B9-1"]}))
        r = self.run_score()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("| PR-9 | runtime | regression_scope | 0/1 | 0/1 | 0/1 | 0/1 | 1 | B9-2 |", r.stdout)
        self.assertTrue(self.dashboard.read_text(encoding="utf-8").endswith("|\n"))
        self.assertFalse(self.dashboard.read_text(encoding="utf-8").endswith("\n\n"))

    def test_detect_without_test_shows_conversion_gap(self):
        # Static review detects but does not test: T/D must show 0%.
        self.write(verdict(mode="review-pr", detected={"spec": ["B9-1"]}))
        r = self.run_score()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("| review-pr | spec | 100% (1/1) | 0% (0/1) | 0% (0/1) |", r.stdout)
        self.assertIn("| any-mode (thượng hạn lạc quan) | spec | 100% (1/1) | 0% (0/1) | 0% (0/1) |", r.stdout)

    def test_tested_must_be_subset_of_detected(self):
        self.write(verdict(detected={"spec": ["B9-1"]}, tested={"spec": ["B9-1"], "edge_perf_sec": ["B9-3"]}))
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("subset of gold_detected", r.stderr)

    def test_extraction_ids_validated_against_frozen_authority(self):
        cases = [
            ({"k_detected": ["K9"]}, "k_detected not in expectations"),
            ({"k_tested": ["K2"]}, "k_tested must be a subset"),
            ({"scope_detected": ["src/zzz.ts"]}, "not in cases.yaml scope_files"),
        ]
        for patch, why in cases:
            with self.subTest(why=why):
                for f in self.runs.rglob("verdict.json"):
                    f.unlink()
                v = verdict(pilot=False, provenance=official_provenance())
                v["spec"].update(patch)
                self.write(v)
                r = self.run_score()
                self.assertEqual(r.returncode, 2, r.stdout)
                self.assertIn(why, r.stderr)

    def test_aspect_must_be_required_for_case(self):
        v = verdict(pilot=False, provenance=official_provenance())
        v["edge_perf_sec"]["aspects_detected"] = ["performance-load"]  # not required for PR-9 here
        self.write(v)
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("not required for PR-9", r.stderr)

    def test_legacy_gold_caught_read_as_detected_and_runtime_tested(self):
        v = verdict(detected={"spec": ["B9-1"]})
        for crit in ("spec", "regression_scope", "edge_perf_sec"):
            d = v[crit]
            d["gold_caught"] = d.pop("gold_detected")
            d.pop("gold_tested")
        v.pop("extraction_recorded")
        self.write(v)
        r = self.run_score()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("| runtime | spec | 100% (1/1) | 100% (1/1) | 100% (1/1) |", r.stdout)

    def test_gold_total_mismatch_is_error_and_writes_nothing(self):
        v = verdict()
        v["spec"]["gold_total"] = 99
        self.write(v)
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("gold_total=99", r.stderr)
        self.assertFalse(self.dashboard.exists())

    def test_unknown_or_wrong_criterion_bug_is_error(self):
        self.write(verdict(detected={"spec": ["B9-9"]}))
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("B9-9", r.stderr)
        self.dashboard.unlink(missing_ok=True)
        self.runs.joinpath("PR-9/runtime/r1/verdict.json").write_text(
            json.dumps(verdict(detected={"spec": ["B9-2"]})), encoding="utf-8")
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("B9-2", r.stderr)

    def test_malformed_verdict_is_error_not_skip(self):
        self.write(verdict())
        p = self.runs / "PR-9/runtime/r2"
        p.mkdir(parents=True)
        (p / "verdict.json").write_text("{not json", encoding="utf-8")
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("unreadable verdict", r.stderr)

    def test_mixed_pilot_and_blind_is_error(self):
        self.write(verdict(pilot=True))
        self.write(verdict(run="r2", pilot=False, provenance=official_provenance()))
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("mixes pilot and blind", r.stderr)

    def test_official_provenance_required(self):
        for prov, why in [
            (None, "needs provenance"),
            (official_provenance(adjudicator_session="s-runner"), "must differ"),
            (official_provenance(adjudicated_at="2026-12-10T00:00:00Z"), "before runner_at"),
            (official_provenance(gold_sha="short"), "40-hex"),
        ]:
            with self.subTest(why=why):
                for f in self.runs.rglob("verdict.json"):
                    f.unlink()
                self.write(verdict(pilot=False, provenance=prov))
                r = self.run_score()
                self.assertEqual(r.returncode, 2, r.stdout)
                self.assertIn(why, r.stderr)

    def test_blind_verdict_must_record_extraction(self):
        v = verdict(pilot=False, provenance=official_provenance())
        v["extraction_recorded"] = False
        self.write(v)
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("extraction_recorded=true", r.stderr)

    def test_official_verdict_without_runner_output_is_error(self):
        p = self.write(verdict(pilot=False, provenance=official_provenance()))
        (p.parent / "runner.json").unlink()
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("runner.json", r.stderr)

    def test_official_valid_provenance_scores_as_blind(self):
        self.write(verdict(pilot=False, provenance=official_provenance(),
                           detected={"spec": ["B9-1"]}, tested={"spec": ["B9-1"]}))
        r = self.run_score()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("BLIND", r.stdout)
        self.assertIn("| PR-9 | runtime | 1/2 | 0/2 | 1/2 | 1/2 | 0/2 |", r.stdout)

    def test_tampered_gold_fails_freeze(self):
        self.write(verdict())
        (self.bench / "gold" / "PR-9.md").write_text(GOLD_9 + "tamper\n", encoding="utf-8")
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("FREEZE.json", r.stderr)

    def test_tier2_case_cannot_be_scored(self):
        v = verdict()
        v["case"] = "PR-10"
        self.write(v, case="PR-10")
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("tier 2", r.stderr)

    def test_path_field_mismatch_is_error(self):
        v = verdict(mode="runtime")
        p = self.runs / "PR-9" / "validate" / "r1" / "verdict.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(v), encoding="utf-8")  # folder says validate, field says runtime
        r = self.run_score()
        self.assertEqual(r.returncode, 2)
        self.assertIn("directory path", r.stderr)


if __name__ == "__main__":
    unittest.main()

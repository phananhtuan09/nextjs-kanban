#!/usr/bin/env python3
"""Run a Playwright command under a hard time budget and an idle watchdog.

Usage: run_tests.py --out DIR [--budget 1200] [--idle 300] [--base-url URL] -- npx playwright test [args]

Adds --reporter=list,json,html and --trace=retain-on-failure unless the command already sets them,
kills the whole process group when the budget or the idle watchdog runs out, and writes
DIR/summary.json: exit code, stop reason, duration, counts and failed test titles.
"""
import argparse
import json
import os
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path


def kill_group(proc):
    for sig, wait in ((signal.SIGTERM, 10), (signal.SIGKILL, 5)):
        try:
            os.killpg(proc.pid, sig)
        except (ProcessLookupError, PermissionError):
            return
        try:
            proc.wait(wait)
            return
        except subprocess.TimeoutExpired:
            pass


def walk(suites, path=()):
    for suite in suites or []:
        title = (*path, suite.get("title", "")) if suite.get("title") else path
        for spec in suite.get("specs", []):
            for test in spec.get("tests", []):
                yield " › ".join((*title, spec.get("title", ""))), test
        yield from walk(suite.get("suites"), title)


def summarize(report):
    data = json.loads(report.read_text(encoding="utf-8"))
    failed = []
    for title, test in walk(data.get("suites")):
        if test.get("status") in ("unexpected", "flaky"):
            last = (test.get("results") or [{}])[-1]
            error = ((last.get("error") or {}).get("message") or "").strip().splitlines()
            failed.append({"title": title, "status": test["status"], "error": error[0][:300] if error else ""})
    return data.get("stats", {}), failed


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", required=True)
    parser.add_argument("--budget", type=int, default=1200, help="seconds for the whole run")
    parser.add_argument("--idle", type=int, default=300, help="seconds without output before the run counts as stuck")
    parser.add_argument("--base-url", help="exported as BASE_URL")
    parser.add_argument("--cwd", default=".")
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    if not command:
        parser.error("give the Playwright command after --")
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    joined = " ".join(command)
    if "--reporter" not in joined:
        command.append("--reporter=list,json,html")
    if "--trace" not in joined:
        command.append("--trace=retain-on-failure")
    env = {**os.environ, "PLAYWRIGHT_JSON_OUTPUT_NAME": str(out / "report.json"),
           "PLAYWRIGHT_HTML_OUTPUT_DIR": str(out / "html"), "PLAYWRIGHT_HTML_OPEN": "never", "CI": "1"}
    if args.base_url:
        env["BASE_URL"] = args.base_url
    if "--output" not in joined:
        command.append(f"--output={out / 'test-results'}")

    started = time.monotonic()
    last_output = [started]
    log = (out / "stdout.log").open("w", encoding="utf-8")
    proc = subprocess.Popen(command, cwd=args.cwd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, errors="replace", start_new_session=True)

    def pump():
        for line in proc.stdout:
            last_output[0] = time.monotonic()
            log.write(line)
            log.flush()
            sys.stdout.write(line)
            sys.stdout.flush()

    reader = threading.Thread(target=pump, daemon=True)
    reader.start()
    stop = None
    while proc.poll() is None:
        now = time.monotonic()
        if now - started > args.budget:
            stop = f"budget: killed after {args.budget}s"
        elif now - last_output[0] > args.idle:
            stop = f"stuck: no output for {args.idle}s"
        if stop:
            kill_group(proc)
            break
        time.sleep(1)
    reader.join(5)
    log.close()

    summary = {"command": command, "exit": proc.returncode, "stopped": stop,
               "seconds": round(time.monotonic() - started, 1), "report": str(out / "report.json"),
               "html": str(out / "html"), "log": str(out / "stdout.log")}
    report = out / "report.json"
    if report.is_file():
        try:
            summary["stats"], summary["failed"] = summarize(report)
        except (ValueError, KeyError) as e:
            summary["reportError"] = str(e)
    else:
        summary["reportError"] = "no report.json: the command did not reach Playwright, or was killed"
    if stop:
        tail = (out / "stdout.log").read_text(encoding="utf-8", errors="replace").splitlines()[-5:]
        summary["lastOutput"] = tail
    (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print("\nSUMMARY " + json.dumps({k: summary.get(k) for k in ("exit", "stopped", "seconds", "stats")}))
    return 3 if stop else proc.returncode


if __name__ == "__main__":
    sys.exit(main())

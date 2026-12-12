---
name: diagnose-bug
description: Opt-in command, started only when the human invokes /diagnose-bug, to find the root cause of a bug before fixing it (something broken, failing, flaky, slow, or wrong). Builds a failing repro first, forms ranked falsifiable hypotheses, proves the cause with evidence, then fixes with a regression test. Not for reviewing a change (review-pr) or planning test cases (runtime-e2e-test).
argument-hint: "[bug report | failing test | URL]"
disable-model-invocation: true
---

# Diagnose Bug

Adapted from the `diagnosing-bugs` skill of mattpocock/skills (MIT) and the `systematic-debugging` skill of obra/superpowers (MIT).

A disciplined loop for any bug: reproduce it, prove the cause, then fix it.
Skip a phase only with a stated reason.

## Iron rules

- **No fix before the root cause.** Do not edit product code to fix anything until a probe or test has shown which line or condition causes the symptom. Guessing, "try this and see", and adding retries, timeouts, or null checks to silence the symptom are not diagnosis.
- **No fix without a red repro.** You need a command that fails on this bug before you change code, and passes after. Changing product code only to make it testable (an extra parameter, an extracted helper) must not change behavior; say so in the report, and still reproduce on the real app first.
- **Three failed fixes means stop.** When a third attempted fix fails or reveals a new problem elsewhere, do not try a fourth. Revert the attempted fixes (keep the regression test and the repro), then question the design: what shared assumption makes every fix fail? Report that to the human and ask before continuing.
- Redact secrets in everything you show: write `<REDACTED>`, and quote only the log lines that carry the signal.

## 1. Build a red feedback loop

This is the skill. With a fast, deterministic command that fails on this bug, you will find the cause; without one, reading code will not save you.
Spend most of your effort here, and build the loop from the first option that fits:

1. A failing test at the lowest seam that reaches the bug (unit, integration, API).
2. A `curl` or script against the running app.
3. A Playwright script that drives the UI and asserts the exact symptom. When `runtime-e2e-test` is installed, reuse its `scripts/serve.py` to serve the app and `references/playwright-contract.md` for the config; otherwise use the project's own Playwright setup.
4. A captured request, log, or data file replayed through the code path, or a bisect (`git bisect run <command>`) when it worked before.
5. A human-driven script only as a last resort.

When the repo has no test runner, use `node --test` or a Playwright script in a `tests/` folder and say so; do not add dependencies.
When the bug depends on the environment (time zone, locale, clock, viewport, network speed or order, data volume), reproduce it by setting that environment (`TZ=`, a Playwright `timezoneId`, `locale` or fake clock, route delays), not only in a unit test, and make the fix work for every environment, not the one in the report.

The loop is done when you have run it once and shown its output, and it is: red on the symptom the human described (not a nearby failure), deterministic, fast, and runnable unattended.
For a flaky bug, raise the reproduction rate instead of a clean repro: repeat the trigger many times, run in parallel, narrow timing windows, pin the clock or time zone, add delays at the suspected gap.
If you cannot build a loop, stop, list what you tried, and ask for access, a captured artifact, or permission to add temporary instrumentation. Do not guess without a loop.

## 2. Minimise

Cut inputs, steps, data, and config one at a time, rerunning after each cut, until every remaining element is needed for the failure. This shrinks what you must suspect and becomes the regression test.

## 3. Hypothesise

Write 3 to 5 ranked hypotheses before testing any. Each states a prediction: "If X is the cause, then changing Y makes the bug disappear, or Z makes it worse." A hypothesis without a prediction is a guess: sharpen or drop it.
When similar code works, compare it with the broken path and list the differences.
Show the ranked list to the human, and continue with your ranking if they do not answer or nobody is there to answer.
The first hypothesis that fits is often right and often wrong: before committing, name what in the report it does not explain.

## 4. Instrument

Each probe tests one prediction, and you change one variable at a time. Prefer a debugger or one targeted log at the boundary that separates two hypotheses over logging everything.
Tag temporary logs with a unique prefix such as `[DEBUG-a4f2]` so cleanup is one grep. For slowness, measure a baseline first, then bisect.
Stop when one hypothesis is confirmed by a probe or test and every other is ruled out by evidence, or marked untested in the report when reading the code could not decide it. State the root cause in one sentence with `file:line` and the evidence.

## 5. Fix with a regression test

1. Turn the minimised repro into a test at a seam that exercises the real bug pattern. If only a shallow seam exists, say so: that is a finding.
2. Watch it fail for the root cause, then fix the root cause, not the symptom, and watch it pass.
3. Rerun the original loop from step 1 on the unminimised scenario, and run the nearby existing tests.
4. If the cause is a pattern (the same mistake in other places), search for siblings and report them. Fix them only when the human agrees.

## 6. Clean up and report

Remove every tagged log and throwaway file (`grep` the prefix). Report in this order:

- Symptom and the loop command, with its red then green result.
- Root cause with `file:line`, the hypotheses ruled out, and the evidence.
- The fix and the regression test.
- Residual risk, shallow seams, and sibling code with the same pattern.

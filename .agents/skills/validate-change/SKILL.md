---
name: validate-change
description: Opt-in command, started only when the human invokes /validate-change, that validates a PR, branch, or diff in one run. It builds one expectation list from the human's prompt or spec, gates risky changes once, then runs quality-code-check, review-pr, and runtime-e2e-test light mode on that list and reports one status with a traceability table. It never modifies application code.
argument-hint: "[PR | branch | diff] [intent prompt or spec path] [--gate=always|never]"
disable-model-invocation: true
---

# Validate Change

A thin orchestrator for the Validate phase. It fixes intent once, decides whether the human must confirm it, hands the same expectation list to each specialist skill, and turns their results into one status.
There is no script: each step below is a checklist with sample commands, and the report template makes a skipped step visible.

Each underlying skill stays independently usable, and this command is never part of a required chain.

## Boundaries

- Never modify application code, tests, configuration, or the reviewed change. Fixes go back to Implement; then run this command again.
- Never commit, push, or create a branch during the run. Leave the files the run wrote (light tests, a setup update to `project-runtime.md`) and name them in the final message.
- Run every step in non-fixing mode. Never run against production, and never validate without a change set.
- Write the report in Vietnamese. Preserve identifiers, paths, commands, and quotes.

## Run directory

`<evidence root>/<slug>/validate/` (for example `.runtime-e2e/pr-12/validate/`), with the light runtime run beside it in `<slug>/light/`. It holds Markdown only: `expectations.md`, `review.md` (from `review-pr`), `audit.md` (high risk only) and `report.md`.

## 1. Scope and commits

For a PR or pushed branch, resolve both commits from the remote, never from local branch names:

```bash
git fetch origin <target>
git fetch origin <branch or pull/<n>/head>
HEAD_SHA=$(git rev-parse FETCH_HEAD)          # FETCH_HEAD names the first ref of the last fetch: fetch head alone
BASE_SHA=$(git merge-base origin/<target> "$HEAD_SHA")
git diff --stat "$BASE_SHA" "$HEAD_SHA"
```

For a change not pushed yet, head is the checkout (`git diff <target>` plus untracked files); say so in the report.
Every later step uses the same two commits.

## 2. Expectations (K)

Write one list in `expectations.md`; every later step uses it and none derives intent again. One observable behavior per line, in the prompt's language, so a case can prove it.

| ID | Statement | Change | Source | Quote or reference | Confirmed |
| --- | --- | --- | --- | --- | --- |
| K1 | A non-owner opening /orders/:id sees 404 | added | prompt | "người khác mở đơn thì báo không tìm thấy" | source |
| K2 | The order list still sorts newest first | unchanged | base | `src/orders/list.ts:40` on base | none |
| K3 | Applying a saved view restores every saved filter | added | property | saved-state round trip | none |

- **Change**: `added`, `modified`, `removed`, or `unchanged` (behavior the change must keep).
- **Source**, strongest first:
  - `prompt`, `spec`: the human's words, quoted verbatim; `Confirmed: source`.
  - `pr-description`: what the PR description claims. It speaks for the implementer, not the human: it is intent to test, never confirmed intent.
  - `base`: behavior the change does not mean to alter, whose oracle is the base commit's behavior (regression).
  - `property`: a generic property of this kind of feature, from `references/properties.md` or the project's `docs/review-aspects.md`.
  - `assumption`: a point the sources leave open, with the default you chose.
- A K that only the changed code suggests is never an oracle: what the code does is what is being tested.
- Fetch the PR description once. When `gh pr view` is refused (it uses GraphQL), use `gh api repos/<owner>/<repo>/pulls/<n> --jq .body`; when neither works, ask the human to paste it.
- Read the PR description line by line. Each line that claims behavior becomes a K (`pr-description`) or matches one; a line that claims tests exist is checked against the diff's tests in step 5; a line that contradicts a `prompt` or `spec` K is a conflict.
- When two sources expect different outcomes for the same observable state, keep both and add a conflict line (`C1: K3 vs K4 — prompt says max 10%, spec says 15%`). Never pick one silently. A difference in wording or detail that one outcome satisfies is not a conflict.
- A `pr-description` K that modifies or removes behavior users already have needs the matching `base` K and a conflict, so the gate asks.

## 3. Out-of-diff scan

Bugs outside the diff hide where the change should have registered something new. Do this before the gate so the human sees it.

1. **Registration points (R).** For each new thing the change adds (a table, route, filter or query key, permission, role, locale key, setting, event, enum value), find files that name several existing siblings but not the new one (start at three; lower it when nothing shows):

   ```bash
   # new table saved_views; siblings are the tables that already exist. Name them in the same form the code uses.
   P='(FROM|INTO|TABLE|UPDATE|JOIN)[[:space:]]+(tasks|projects|tags|comments|members)\b'
   git grep -l -E "$P" "$HEAD_SHA" -- src | sed "s/^$HEAD_SHA://" | while read -r f; do
     n=$(git show "$HEAD_SHA:$f" | grep -oE "$P" | awk '{print $2}' | sort -u | wc -l)
     [ "$n" -ge 3 ] && ! git show "$HEAD_SHA:$f" | grep -q 'saved_views' && echo "$f ($n siblings)"
   done
   ```

   Read each hit and keep only the files that list the siblings as a set (reset, seed, export, delete cascade, a key list, a menu, a permission map); a file that merely uses two of them is not a registration point.

   Each hit is R1..Rn (`R1: src/lib/seed.ts lists tasks, projects, tags in reset but not saved_views`). Each R later gets a case, or a line "không ảnh hưởng vì …" with `file:line`.
2. **Impact set.** For each changed exported symbol, route, table or config key, list its users outside the diff (`git grep -n <name> "$HEAD_SHA"`), and the files that usually change with the changed files (`git log --format= --name-only -n 200 -- <file> | sort | uniq -c | sort -rn | head`). Hand this list to `review-pr`.
3. **Aspects.** Read `docs/review-aspects.md` in the project when it exists (template: `references/review-aspects-template.md`). List each aspect the diff triggers (responsive, language, permissions, performance, security, devices) with how it will be checked. When the file does not exist, draft one from the repository and put it in the gate message (or in the report when there is no gate); create it only after the human confirms it, never on your own.
4. **Risk signals.** Apply `references/risk-rules.md` with `git diff` and `git grep`: name each rule that fires and the file or line that fired it. A `high` signal of the installed `security-performance-check` signal files whose pattern matches an added line counts as a fired `high` rule. Also note the data-writing routes the change touches (W1..Wn).

## 4. Gate

Read `Status` and `Base instance` in `runtime-e2e-test/references/project-runtime.md`. When `Status` is not `READY`, say so and suggest `/runtime-e2e-test setup`. When `Base instance` is not `READY`, say that no case can prove it fails on base.

The gate is required when any `high` or `gate` rule fired, a conflict is open, or `--gate=always`. Then stop once and send one message with: K1..Kn (source and default), the conflicts, the PR claims that contradict or go beyond the request, R1..Rn, W1..Wn, the triggered aspects (with the drafted `docs/review-aspects.md` when the project has none), the flows you plan to test, and the rules that fired. The human confirms, edits, or picks conflict resolutions in that one answer.

- Confirmed: write `Confirmed: gate` and the human's reply (quoted, with the date) in `expectations.md`; write each chosen resolution under its conflict.
- Edited: a K the human adds or rewords becomes `prompt` with their words; the rest is `gate`.
- No human can answer (headless): the status is `NEEDS_HUMAN`; stop.
- Gate not required: go on. Unconfirmed K stay `none` and the report lists them with their defaults.
- `--gate=never`: record it as a human waiver in the report.

After the answer, run steps 5 to 9 without stopping, except for the `Not covered` question in step 7.
A K that lost a resolved conflict is not intent: it gets no case and is named under `Giới hạn`.

## 5. Static checks

Load `quality-code-check` in non-fixing mode. Record each command (`build`, `lint`, `typecheck`, `test`) and its exit code for the report. Lint the project's own code: a failure only in the kit's installed files (`.claude/`, `.agents/`) is not the change's; rerun lint on the project's source paths and note it under `Giới hạn`.
A failing build stops before runtime (runtime `SKIPPED: build-failed`). Lint and type failures do not stop review or runtime.

## 6. Review

Load `review-pr` with the two commits, `expectations.md` as its intent basis, the R list, the impact set and the aspects, and ask for its composite handoff in `<run-dir>/review.md` (its section "Called From validate-change"). It also writes its normal review in the conversation.

## 7. Runtime

Load `runtime-e2e-test` in light mode with `expectations.md` and `review.md`. Cases come from:

- **Intent**: at least one case per K. A K no case can reach goes in the run's `Not covered` list; before the first run send the human one message naming each such K and the reason, and wait. Add a case for any K they ask for.
- **Registration points**: one case per R that exercises the existing operation with the new thing present (reset, then read the new table back).
- **Regression**: the `base` K, and the review's flows.
- **Edge cases and aspects**: the review's suspicions that need runtime proof, and the triggered aspects.
- **Blind spots**: the rows of `runtime-e2e-test/references/blind-spots.md` whose trigger matches a flow the change touches (input, state, interruption, viewport); each row that applies gets a case or a `Not covered` line.
- **Writing routes**: each W needs a case that writes through it the way a user saves and reads the stored result back.

A K backed only by its PR description and a passing case is `chưa chứng minh` unless a case fails on base and passes on head.
Skip this step (`SKIPPED: not-applicable`) when the change has no runtime surface the skill supports, and say why.

## 8. Independent audit (high risk only)

When a `high` rule fired, start one subagent with a fresh context. Give it only `expectations.md` and the runtime evidence paths (Playwright reports, `summary.json`, traces); never the PR description, the review, or your summary. It writes `audit.md` with one verdict per K: `SUPPORTED` (cited evidence shows it), `CONTRADICTED`, `UNSUPPORTED` (evidence exists but does not establish it) or `MISSING`, each with the file and what in it.
When you cannot start a subagent (you are one), record the audit as pending with those paths and say so in your hand-back; the agent that delegated to you runs it.

## 9. Report

Write `report.md` from `references/report-template.md`, then give its first lines (status, reasons, gate, audit) and its path in chat.

Status, worst first:

- `NEEDS_HUMAN`: the gate was required and nobody answered, or a `Not covered` question is open.
- `BLOCKED`: a required step could not run (build failed, runtime not ready) and nothing failed.
- `FAILED`: a case failed on head for a K from `prompt`, `spec` or `base`; any other failing case (an R, a W, or a K confirmed as is at the gate or sourced from `pr-description`, `property` or `assumption`) whose wrong behavior loses or corrupts data, runs or exposes content it should not, crashes, or leaves the feature's main flow unusable; a project suite has a new failure; the audit found a K `CONTRADICTED`.
- `NEEDS_REVIEW`: anything still open: any other failing case with none of those effects (a finding with its severity), a K or R `chưa chứng minh` or `chưa implement`, a non-proving case, an R without a disposition, a suspicion without a case, a flaky case, a subjective check.
- `PASSED`: every K and R is proven or confirmed out of scope, and nothing above applies.

Security and performance signals (`security-performance-check` signal files, when installed) go under `Cần test riêng` with a ready command such as `/security-performance-check security PR#12`; they never change the status, and this command never runs the full check. A runtime case that measured the problem (for example `load-query-growth` failing on head) is an ordinary case: its failure counts like any other.

A bug found later in a run that reported `PASSED` is recorded with `record-workflow-friction` (category `escaped-bug`), not by reopening this command.

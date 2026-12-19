---
name: runtime-e2e-test
description: Plan and run real web and HTTP API runtime E2E acceptance or regression tests using Playwright scripts. Use for multi-case user flows, forms, authentication, permissions, persistence, async integrations, uploads/downloads, and approved visual baselines. Produce a reviewed Markdown plan, mapped executable tests, and Playwright's own runtime evidence; never pass cases using screenshots alone, mocks, or source inspection.
argument-hint: "<scope> | plan <scope> | light <scope> | setup"
---

# Runtime E2E Test

Encode actions and assertions in native Playwright Test scripts and run them against the real running app.
Use judgment to design cases and investigate failures. Two small scripts do the parts that must be exact: `scripts/serve.py` serves the app for one commit, and `scripts/run_tests.py` runs Playwright under a time budget.
Read `.agents/skills/runtime-e2e-test/references/playwright-contract.md` before writing tests or running them.

## Modes

- **Light** (default; also when `validate-change` invokes this skill): plan, run now, report. Files go under the evidence root (for example `.runtime-e2e/<slug>/`), never in `docs/testing/`. After the report, delete the tests unless the human wants them kept.
- **Durable**, when the human asks to keep or re-run the tests, or the target is existing features with no change set: write the plan in `docs/testing/active/<slug>.md` (see `docs/testing/README.md`), stop for the human's approval of plan, tests and commands, and run only after it. Quote the approval in the plan. Any later change to tests or expected values needs approval again.
- **Setup**: prove how the project runs, once, before the first plan.

The first line of the chat report states the mode and why.

## Intent

Cases come from intent, never from what the code happens to do.
When `validate-change` invokes this skill it gives you its expectation list (K1..Kn), its registration points (R1..Rn), the review's flows and suspicions, and the aspects to check: cover each K and R with at least one case and name them in the test (`// covers K2, R1`). A K or R no case can reach goes in the report's `Not covered` list with the reason.
Run alone, derive intent from the human's request and the change, as `review-pr` does; never from the implementer's summary.

## Mode: `setup`

Only local targets. Never stop, swap or restart the human's running stack.

1. Read `package.json`, `Makefile`, compose files, `playwright.config.*`, env-file names (never values) and the README for how the app starts, what it needs, and its ready URL.
   When the project has no `@playwright/test`, install it into the evidence directory, never into the project's manifest: `npm init -y && npm install --no-save @playwright/test@<version>` there, with the version whose browser build is already installed (`npx playwright --version` of any copy on the machine, or the browsers under `PLAYWRIGHT_BROWSERS_PATH`); otherwise `npx playwright install chromium`. Put the Playwright config there too and run tests with `--cwd` that directory. Record it under `Known limitations`.
2. Ask the human once which resources a worktree instance uses, and record it as `resources` in the recipe: `shared` (the local stack's ports and data; only while the local stack is stopped) or `isolated` (fresh ports and its own data beside the running stack). Never choose for the human; without an answer, stop and report the question.
3. Write the recipe into `.agents/skills/runtime-e2e-test/references/project-runtime.md`, section `## Runtime recipe`, from what you read. Show the commands to the human before running them; never write a destructive command (drop, truncate, reset, `down -v`) into it.
   A worktree is a clean checkout with nothing installed: `setup` installs or copies dependencies the project's own way, because what works differs by language and framework (some tools refuse a symlinked dependency directory). The checkout itself needs its dependencies installed too before the first start.
4. Prove the main stack: `python3 .agents/skills/runtime-e2e-test/scripts/serve.py start --recipe <project-runtime.md> --out <evidence>/setup/main`, run the `sample` (fill any `{PORT}` in it from `instance.json` yourself), then `serve.py stop` with the same `--recipe` and `--out`.
5. Prove a worktree instance for another commit (for example the merge base with the default branch): `python3 .agents/skills/runtime-e2e-test/scripts/serve.py start --recipe <project-runtime.md> --ref <sha> --out <evidence>/setup/base`, the sample, then `serve.py stop` with the same `--recipe` and `--out`.
6. `serve.py` prints `READY` or `BLOCKED` with a reason, and writes `instance.json`, `setup.log` and `app.log` in `--out`. A start that exits, or a ready URL that keeps answering a server error, is `BLOCKED` at once: read the log, change the recipe, try again. At most 3 attempts per target; stop early when two fail the same way or the fix is not yours (a secret, system tooling, the human's running stack).
7. Fill `Status`, `Base instance`, `Last verified` and `Setup evidence` in the reference from what ran. Leave unproven fields as placeholders.

Report setup in the human's language: `Setup: READY` or `BLOCKED — <step>: <reason>`; the same for the base instance; one line per attempt with what you changed; and what only the human can do (exact variable names, files or commands).

## Plan

1. Read `.agents/skills/runtime-e2e-test/references/project-runtime.md`. When `Status` is not `READY`, say so and suggest `/runtime-e2e-test setup`; going on without it, record each missing prerequisite as a blocker.
2. Write cases from intent: observable behavior, boundaries, failures and material negative paths. Classify each as `new-behavior` (must fail on base) or `invariant` (passes on both); keep at least one invariant as a health probe for base. An invariant case uses only controls and routes that exist on base; a case that touches anything the change adds is `new-behavior`.
3. Walk `.agents/skills/runtime-e2e-test/references/blind-spots.md` for the affected flows (input, state, interruption, viewport) and add cases for the items that apply. An undecidable item (truncate or wrap) is a question for the human, never a defect.
4. For each case name the real path (user action, entrypoint, boundary request, persisted or visible outcome) and how the outcome is observed. Persistence needs a fresh read after the change; a toast or a 200 response is not enough.
5. Before any case that writes data, find from each stack's own configuration which storage it writes to, and note the counts or max IDs cleanup will check. Equal data in a read-only comparison does not prove that two stacks share storage.
6. Look at the running pages before writing browser tests (see the contract, `## Locators`), then write the tests.
7. List the project's own test suites from the reference; they run on head, and on base when it runs.
8. Write the plan as Markdown (light: in the evidence root; durable: in `docs/testing/active/`): a table of cases with ID, kind, covers, path, expected outcome; the suites; the commands; limits. Durable mode stops here for approval.

## Run

1. Serve head: `serve.py start --recipe <project-runtime.md> --ref <head sha> --out <evidence>/head-app`. Serve base the same way when any case is `new-behavior`. With `isolated` resources each `--ref` instance gets fresh ports; without `--ref`, `serve.py` serves the checkout on the recipe's own ports.
2. Tell the human in one line what runs, where its log is, and its budget.
3. Run all cases on head once through `run_tests.py` (see the contract, `## Running`).
4. Sort each failure: a test mistake (locator, timeout waiting for an element, a wrong parameter, asserting before data loaded) or a product failure. Fix the test mistakes as `## Failure debugging` describes and rerun only those cases with `--grep`; never rerun the whole suite to check a fix. Never run base or the project's suites on tests that are still broken.
5. Run the same tests on base with a short timeout, then the project's suites on head (and base when a suite fails on head, to tell new failures from earlier ones).
6. Stop every instance you served, `BLOCKED` ones included (they can leave a worktree): `serve.py stop --recipe <project-runtime.md> --out <dir>`. Anything else you built (stacks, data, helper scripts) stays until the human confirms no further runs are wanted; keep the commands as `up.sh` and `down.sh` beside the evidence.
7. Do not fix application code in this skill. Report product failures for a separate fix.

Results per case:

- `PASS`: the declared path ran and the expected outcome was observed.
- `FAIL`: the path ran and the outcome differs.
- `BLOCKED`: the path could not be exercised (say why).
- Can-fail: `PROVEN` (fails on base because the behavior under test is absent there, such as a missing route, control or outcome, and passes on head; a base failure earlier, in a fixture or setup step, is `NOT_PROVEN` with that reason), `NON_PROVING` (a new-behavior case that passes on base too: it does not prove the change), `NOT_PROVEN` (no base run; say why), `NOT_REQUIRED` (invariant).
- A project suite failing on head but not on base is a failure of the change; failing on both is `PRE_EXISTING`, reported apart and never hidden.

A retry that passes is flaky, not a clean `PASS`. Never reuse an earlier `PASS` for another commit or environment.

## Long runs

- One status line every few minutes while a run lasts; never stay silent until it ends.
- Only one runner touches shared state (database, local ports) at a time. An empty log from a background run means it is still running: check the process before starting anything else.
- Wait with a background loop on a condition (process exits, file appears), not a fixed `sleep`.
- A subagent cannot reach the human: the agent that delegated a run sends the status lines.

## Failure debugging

A full suite rerun is never a debugging step.

1. Read the whole evidence of the failing case first: the error and call log in `report.json`, the trace (`npx playwright show-trace <zip>`), the error context, the screenshot, and the app log around that time.
2. When it names the cause, fix the test or report the product failure. Then look for the same mistake in the other tests.
3. Otherwise rerun only that case once: `run_tests.py --out <new dir> -- npx playwright test --grep <ID>`.
4. Still unexplained: repeat the steps by hand with Chrome DevTools MCP or Playwright MCP in a browser of its own. On large pages query the few elements you need with a small script instead of a full snapshot.
5. Fix from what you saw, rerun that case once, then the suite.

Interactive observations explain a failure; they never make a case pass.

## Path fidelity

An alternate endpoint, a direct database write, a mock or an automation-only shortcut is not the declared path unless the case targets it. Never turn an unavailable path into `PASS`. Unit, mocked, static or build checks may support a case; list them under `Supporting checks` with their own result, never as the case's proof.

## Report

In the human's language, short, with paths:

1. Mode and why; head and base commits; `Setup` and `Base instance` status.
2. Case table: ID, covers (K/R/flow), result, can-fail, one-line evidence (report or trace path, or the observed value).
3. Project suites: per suite `PASS`, `FAIL`, `NEW_FAILURE` or `PRE_EXISTING`.
4. Not covered: each K, R or blind-spot item with no case, and why.
5. Questions for the human; limits (no base, flaky, environment); what only a human can judge (subjective UI).
6. Where the evidence is: Playwright HTML report per run, `summary.json`, traces.

Never write secrets, tokens or cookies into a plan, a test or the report.

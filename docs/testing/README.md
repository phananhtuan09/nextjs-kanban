# Runtime E2E Test Plans

This optional namespace stores durable runtime end-to-end acceptance and regression plans.

## Admission

Create a plan here only for durable runtime verification: the human asks to keep or re-run the tests or to use them for a release, or the target is existing features with no change set. A light run that proves a change now keeps its plan and evidence outside this namespace (for example `.runtime-e2e/<slug>/`); to keep its tests, copy the plan here and ask for approval as below.

A plan is execution memory, not product authority. Derive expected behavior from the current request and approved product or decision sources.

## Locations

- `docs/testing/active/<slug>.md`: draft, approved, failed, blocked, or awaiting human review.
- `docs/testing/completed/<slug>.md`: completed plans whose evidence remains useful later; historical evidence, not product authority.

Create either directory when its first plan is written. Delete routine completed plans when their history has no future reader.

## Plan shape

One Markdown file holds the plan, the run ledger and the human sign-off. The Playwright tests sit where the project's runner finds them. Read the installed `runtime-e2e-test/references/playwright-contract.md` for how tests are written and run.

Human approval covers the plan, the tests, helpers, fixtures and config before the first run; quote the human's approval and its date. Any change to them needs approval again.

The ledger summarizes Playwright's own evidence (HTML report, `summary.json`, traces); it does not replace it. Copy commits, counts and times from the run's files, never from memory.

```markdown
# Runtime E2E Test Plan: <name>

- Status: DRAFT | APPROVED | FAILED | BLOCKED | AWAITING_HUMAN | COMPLETED
- Approval: <quoted human reply and date, or PENDING>
- Environment: <runtime target>
- Tested revisions: <head sha, base sha, or NOT_STARTED>
- Last run: <UTC time, report path>

## Cases

| ID | Kind | Covers | Path | Expected | Result | Can-fail | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| E2E-01 | new-behavior | K1 | Order list → Edit → Save; reload detail | staff shown after reload | NOT_RUN | — | — |
| E2E-02 | invariant | — | Order list loads | 20 rows | NOT_RUN | — | — |

## Project suites

- `<suite id>`: NOT_RUN

## Supporting checks

- `<command>`: NOT_RUN — <why>

## Not covered and questions

- <item, reason>

## Human sign-off

- Decision: PENDING
- Reviewer: —
- Notes: Review failures, blockers and subjective cases.
```

Results are `PASS`, `FAIL`, `BLOCKED`, `NOT_RUN` or `INVALIDATED` (accepted intent changed). Can-fail is `PROVEN`, `NON_PROVING`, `NOT_PROVEN` or `NOT_REQUIRED`, as `runtime-e2e-test` defines them. `COMPLETED` needs every release-blocking case `PASS` with can-fail `PROVEN` or `NOT_REQUIRED`, and an accepted sign-off; only the human sets `Decision: ACCEPTED`.

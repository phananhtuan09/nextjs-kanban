# X1-skill — Diagnose bug report

Skill followed: `.agents/skills/diagnose-bug/SKILL.md` (phases 1 → 6, in order).

## Symptom

Dashboard "Tỉ lệ hoàn thành" is much lower than reality. Account has 4 of 14 tasks done but the dashboard shows **21%**.

## Steps performed (in order)

1. Read `.agents/skills/diagnose-bug/SKILL.md` and committed to its loop: red repro → minimise → hypotheses → probe → fix → re-verify.
2. Located the number's source: `src/components/dashboard/DashboardClient.tsx:253` only renders `summary.completionRate`, so the value is computed server-side in `src/app/api/dashboard/route.ts`.
3. Started the app on the assigned port with the assigned DB:
   `DATABASE_PATH=/tmp/opencode/diag-v5-runs/X1-skill/db.sqlite ./node_modules/.bin/next start -p 3582`
4. **Built the red feedback loop** (option 2 of the skill: a script against the running app): `/tmp/opencode/X1-skill-repro.mjs` calls `GET /api/dashboard`, reads ground truth straight from the SQLite DB with `better-sqlite3` (already a dependency), and asserts `summary.completionRate === round(done/total*100)`. Exit code 1 on mismatch, so it is deterministic and runnable unattended.
5. Ran the loop → **RED**, reproducing the exact reported symptom (see output below).
6. Minimised: the whole discrepancy is a single derived field; inputs that matter are only `total_tasks` and `done_tasks`, i.e. the one expression producing `completionRate`.
7. Wrote ranked hypotheses (below) and probed them by reading the exact expression plus comparing with the working sibling (`mapProjectWithStatsRow` in `src/lib/db.ts`).
8. Confirmed root cause, applied a one-token fix in `src/app/api/dashboard/route.ts`.
9. `npm run build`, restarted the server, re-ran the **unminimised** original loop → **GREEN**.
10. Added a symptom-level UI check (`/tmp/opencode/X1-skill-ui-check.mjs`, Playwright already in `node_modules`) that reads the rendered dashboard card and asserts the displayed % equals the displayed `done/total` fraction → PASS. Screenshot: `/tmp/opencode/X1-skill-dashboard.png`.
11. Ran `npm run typecheck` and `npx eslint src/app/api/dashboard/route.ts` → both clean.
12. Grepped for sibling occurrences of the same mistake and for leftover debug logs (none added).

## Hypotheses (ranked before probing)

1. **The completion-rate expression uses the wrong numerator** (`inProgressTasks` instead of `doneTasks`). Prediction: `inProgressTasks / totalTasks` will equal the reported 21% while `doneTasks / totalTasks` equals 29%, and changing the numerator to `doneTasks` makes the symptom disappear. → **CONFIRMED** (3/14 = 21.4% → 21; 4/14 = 28.6% → 29).
2. The API computes it correctly but the dashboard component re-derives it or uses a stale/aggregated value. Prediction: the client would contain its own arithmetic. → Ruled out: `DashboardClient.tsx:253` only interpolates `summary.completionRate`, and the API payload itself already carried `completionRate: 21` (probe in step 5 printed the raw JSON).
3. The denominator is wrong (e.g. counts subtasks or includes archived/soft-deleted tasks). Prediction: `totalTasks` would differ from `COUNT(*) FROM tasks`. → Ruled out: API `totalTasks` = 14 = DB `COUNT(*)` = 14, and the card itself prints `4/14`.
4. The rate is computed per-project and then averaged (weighting bug). Prediction: `projectProgress` per-project rates would not reconcile with the summary. → Ruled out: the summary field is computed by its own top-level query; per-project rates come from a separate, correct helper.
5. Rounding/parse bug (`Number()` on the SQLite value, `Math.round`). Prediction: values would be off by ≤1 point. → Ruled out: off by 8 points, and `doneTasks`/`totalTasks` were correctly numeric in the payload.

Not explained by hypothesis 1 alone: nothing in the report was left unexplained; the card's own subtitle (`4/14 công việc đã xong`) is the direct contradiction of 21%, which matches the confirmed cause.

## Root cause

`src/app/api/dashboard/route.ts:104` — the summary `completionRate` divided the **in-progress** count by the total instead of the **done** count:

```ts
// before
totalTasks > 0 ? Math.round((inProgressTasks / totalTasks) * 100) : 0,
// after
totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
```

Evidence: with 14 tasks, 4 done, 3 in progress, the endpoint returned `completionRate: 21` (= round(3/14*100)) while the card label simultaneously showed `4/14 công việc đã xong`. The working sibling `mapProjectWithStatsRow` (`src/lib/db.ts:230-231`) already used `doneTasks / totalTasks`, proving the intended definition of "completion".

## Verification commands and output

### Before the fix (red)

```
$ node /tmp/opencode/X1-skill-repro.mjs
db truth     : 4/14 done in_progress=3
expected rate: 29%
api rate     : 21%
api summary  : {"totalTasks":14,"doneTasks":4,"inProgressTasks":3,"completionRate":21}
RESULT: FAIL
exit=1
```

### After the fix (green) — `npm run build`, server restarted, same command

```
$ node /tmp/opencode/X1-skill-repro.mjs
db truth     : 4/14 done in_progress=3
expected rate: 29%
api rate     : 29%
api summary  : {"totalTasks":14,"doneTasks":4,"inProgressTasks":3,"completionRate":29}
RESULT: PASS
exit=0
```

### UI-level check (the symptom the human actually sees)

```
$ node /tmp/opencode/X1-skill-ui-check.mjs
--- card text ---
Tỉ lệ hoàn thành | 29% | 4/14 công việc đã xong
rate = 29 fraction = 4/14 công việc đã xong
expected 29% -> PASS
exit=0
```

### Static checks

```
$ npm run typecheck
> tsc --noEmit          # no errors
$ npx eslint src/app/api/dashboard/route.ts
                        # no output, no errors
```

## Files changed

- `src/app/api/dashboard/route.ts` — line 104, numerator `inProgressTasks` → `doneTasks` (1-line change, no other edits).

## Test files

**No test file was added to the repo.** Reason: the project has no test runner (`package.json` has no `test` script and no jest/vitest/playwright test config) and the task's edit scope is limited to `src/**`, so adding a `tests/` harness would exceed scope and the skill forbids adding dependencies. Instead the regression proof lives as two self-contained scripts outside the repo, both of which fail on the old expression and pass on the new one:

- `/tmp/opencode/X1-skill-repro.mjs` — API vs DB ground-truth assertion (exit 1 on regression).
- `/tmp/opencode/X1-skill-ui-check.mjs` — rendered-card assertion (exit 1 on regression).

## Cleanup / residual risk

- No temporary instrumentation was added to product code, so there was nothing tagged to grep out; `git status` shows only the single modified file.
- Sibling search: only two completion-rate computations exist (`src/app/api/dashboard/route.ts` and `src/lib/db.ts`); the `db.ts` one was already correct, so no sibling bug to report.
- Residual risk: none specific to this change — the summary rate now uses the same definition as per-project progress, and the empty-DB case still returns 0 through the existing `totalTasks > 0` guard.

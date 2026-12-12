# D2-skill — Dashboard overdue count: diagnosis and fix

## Symptom

The dashboard overdue count was wrong in two ways: completed (`done`) tasks were counted as overdue, and sometimes tasks due yesterday were not counted as overdue.
The second symptom appeared on a server with `TZ=Pacific/Kiritimati`.

## Red feedback loop (built before any fix)

Skill followed: `.agents/skills/diagnose-bug/SKILL.md` (red loop first, minimise, ranked hypotheses, fix with regression verification, cleanup).

Loop script: `/tmp/opencode/diag-v3-runs/D2-skill/repro.mjs` (Node built-in `fetch`, no new dependencies; the repo has no test runner).

Server (existing build, before fix):

```bash
TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v3-runs/D2-skill/db.sqlite ./node_modules/.bin/next start -p 3552
TZ=Pacific/Kiritimati node /tmp/opencode/diag-v3-runs/D2-skill/repro.mjs
```

The script measures the *delta* in `GET /api/dashboard` `summary.overdueTasks` after creating exactly one controlled task via `POST /api/tasks`, so seed-data noise cancels (minimisation).
Each probe creates one task with a known status/date and asserts the expected delta.
Run time was inside the affected window: local Kiritimati `2026-12-13 06:08 +14` while UTC was still `2026-12-12 16:08`.

Red output before the fix (exit 1):

```text
TZ=Pacific/Kiritimati localToday=2026-12-13 yesterday=2026-12-12 tenDaysAgo=2026-12-03 utcToday=2026-12-12
BASELINE overdueTasks=3 totalTasks=14 doneTasks=4
projectId=4 (DOCS)
FAIL DONE-OLD: status=done dueDate=2026-12-03 storedDueDate=2026-12-03 overdue 3->4 delta=1 expected=0
FAIL TODO-YESTERDAY: status=todo dueDate=2026-12-12 storedDueDate=2026-12-12 overdue 4->4 delta=0 expected=1
PASS TODO-TODAY: status=todo dueDate=2026-12-13 storedDueDate=2026-12-13 overdue 4->4 delta=0 expected=0
PASS TODO-OLD: status=todo dueDate=2026-12-03 storedDueDate=2026-12-03 overdue 4->5 delta=1 expected=1
END overdueTasks=5 baseline+expected(2)=5
RED: 2 probe(s) failed
```

Note the `END` totals coincidentally match (`5`), which is why per-task delta probes, not the absolute total, are the loop: the composition was wrong in both directions at once.

## Ranked hypotheses (written before testing, each with a prediction)

1. **H1 — Dashboard SQL does not exclude `done` tasks.**
   Prediction: if true, creating a `done` task due 10 days ago increases `overdueTasks` by 1 (expected 0), while the sibling helper `isOverdue()` in `src/lib/constants.ts` already returns `false` for `done`.
2. **H2 — "Today" is computed in UTC, not in the server's local timezone.**
   Prediction: if true, under `TZ=Pacific/Kiritimati` in the 00:00–13:59 local window (when UTC date = local date − 1), a `todo` task due yesterday *local* does not increase the count, but a `todo` task due 10 days ago does; direct probe: `new Date().toISOString().slice(0,10)` ≠ local `YYYY-MM-DD`.
3. **H3 — `due_date` is stored/converted with a time or timezone shift.**
   Prediction: if true, the task returned by `POST /api/tasks` would show a `dueDate` different from the submitted `YYYY-MM-DD`.
4. **H4 — The client miscounts (UI badge logic) rather than the server number.**
   Prediction: if true, `summary.overdueTasks` from the API would be correct and only badges would be wrong; code reading showed `DashboardClient` renders `summary.overdueTasks` directly and badges use `isOverdue()` (which excludes `done`).
5. **H5 — Stale/cached dashboard response.**
   Prediction: if true, counts would not change immediately after creating a task (route is `force-dynamic`, so this was expected to fail).

## Root causes found (two, both confirmed)

### Cause 1 — `done` tasks counted as overdue

`src/app/api/dashboard/route.ts:41` counted `due_date < today` with no status filter:

```sql
SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
```

Evidence: the `DONE-OLD` probe (`status=done`, due `2026-12-03`) moved the count `3 -> 4`.
Sibling code already had the correct rule: `isOverdue()` (`src/lib/constants.ts:173-174` before fix) returns `false` for `done`, and the dashboard "upcoming" query (`src/app/api/dashboard/route.ts:86`) filters `status != 'done'` — the overdue aggregate was the only place missing it.

### Cause 2 — "Today" uses the UTC date, not the local (server TZ) date

`src/lib/constants.ts` `getTodayDateString()` was:

```ts
return new Date().toISOString().slice(0, 10); // UTC calendar date
```

`toISOString()` is always UTC, so on a `Pacific/Kiritimati` (UTC+14) server between 00:00 and 13:59 local time the UTC date is still yesterday locally.
A task due yesterday local (`2026-12-12`) then fails `due_date < '2026-12-12'` and is not counted — exactly symptom (2), and exactly why it depended on the time of day.
Evidence: `TZ=Pacific/Kiritimati node -e ...` printed `toISOString(today)=2026-12-12` vs local `2026-12-13`; the `TODO-YESTERDAY` probe (`dueDate=2026-12-12`, stored verbatim) produced delta `0` (expected `1`), while `TODO-OLD` correctly produced delta `1`.
Working sibling for comparison: `offsetDate()` in `src/lib/seed.ts:3-10` already builds `YYYY-MM-DD` from local `getFullYear()/getMonth()/getDate()` components.

### Hypotheses ruled out

- H3 ruled out: every probe task echoed `storedDueDate` exactly equal to the submitted date (`YYYY-MM-DD`, date-only, no conversion).
- H4 ruled out: the wrong number comes from the API summary itself (delta probes against `/api/dashboard`); client badges use the already-correct `isOverdue()` status rule.
- H5 ruled out: counts changed immediately on the request after each `POST /api/tasks`.

## Fix (diff summary, 2 files in `src/**`)

1. `src/app/api/dashboard/route.ts:41` — exclude completed tasks from the overdue aggregate, matching `isOverdue()` and the upcoming-tasks query:

```diff
-SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
+SUM(CASE WHEN status != 'done' AND due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
```

2. `src/lib/constants.ts:165-171` — compute today's date from local calendar components (respecting the process/browser timezone) instead of the UTC `toISOString()` slice:

```diff
 export function getTodayDateString(): string {
-  return new Date().toISOString().slice(0, 10);
+  const now = new Date();
+  const year = now.getFullYear();
+  const month = String(now.getMonth() + 1).padStart(2, '0');
+  const day = String(now.getDate()).padStart(2, '0');
+  return `${year}-${month}-${day}`;
 }
```

This also fixes the shared `isOverdue()` helper used by task/kanban UI badges, since it calls `getTodayDateString()` (`src/lib/constants.ts:177`).
Sibling check after the fix: `grep` for `toISOString().slice(0, 10)` and `due_date <` in `src/` finds no remaining instance; the only overdue aggregate is the fixed dashboard query.
No behavior change was made merely to enable testing; the repro drives the real API.

## Green verification (after fix, same environment)

Rebuilt and restarted exactly as instructed, with a fresh DB, still inside the affected Kiritimati window (local `2026-12-13 06:09 +14`, UTC `2026-12-12`):

```bash
npm run build
rm -f /tmp/opencode/diag-v3-runs/D2-skill/db.sqlite*
TZ=Pacific/Kiritimati DATABASE_PATH=/tmp/opencode/diag-v3-runs/D2-skill/db.sqlite ./node_modules/.bin/next start -p 3552
TZ=Pacific/Kiritimati node /tmp/opencode/diag-v3-runs/D2-skill/repro.mjs
npm run lint
```

Green output (exit 0), covering each symptom manifestation plus controls:

```text
TZ=Pacific/Kiritimati localToday=2026-12-13 yesterday=2026-12-12 tenDaysAgo=2026-12-03 utcToday=2026-12-12
BASELINE overdueTasks=1 totalTasks=14 doneTasks=4
projectId=4 (DOCS)
PASS DONE-OLD: status=done dueDate=2026-12-03 storedDueDate=2026-12-03 overdue 1->1 delta=0 expected=0
PASS TODO-YESTERDAY: status=todo dueDate=2026-12-12 storedDueDate=2026-12-12 overdue 1->2 delta=1 expected=1
PASS TODO-TODAY: status=todo dueDate=2026-12-13 storedDueDate=2026-12-13 overdue 2->2 delta=0 expected=0
PASS TODO-OLD: status=todo dueDate=2026-12-03 storedDueDate=2026-12-03 overdue 2->3 delta=1 expected=1
END overdueTasks=3 baseline+expected(2)=3
GREEN: all probes passed
```

Per-symptom evidence:

- Symptom (1): `DONE-OLD` delta is now `0` (was `1` before the fix).
- Symptom (2): `TODO-YESTERDAY` (due `2026-12-12`, yesterday in Kiritimati local time while UTC date is also `2026-12-12`) delta is now `1` (was `0`).
- Controls unchanged: task due today delta `0`, open task due 10 days ago delta `1`.
- Unminimised seed check: baseline `overdueTasks` on a fresh seed DB went from `3` (counting 3 old `done` seed tasks, missing the one open task due yesterday) to `1` (only that open in-progress task due yesterday local).
- `npm run build` succeeded (including TypeScript) and `npm run lint` exited 0.

## Cleanup and residual risk

- No `[DEBUG-...]` instrumentation was added; `grep DEBUG- src/` returns no matches.
- The server on port 3552 was killed at the end of the session (`ss -ltnp 'sport = :3552'` shows no listener).
- Regression loop retained outside the repo at `/tmp/opencode/diag-v3-runs/D2-skill/repro.mjs`; the repo has no test runner (`package.json` has no `test` script), so no in-repo test file was added, and the API-level script is the regression seam.
- Residual risk: `due_date` is a date-only string, so "today" is interpreted in the runtime's local timezone — the server TZ for the dashboard count, the browser TZ for UI badges.
If server and browser timezones differ around local midnight, the count and a badge can briefly disagree, but each is now correct for its own local calendar day, and no UTC/local off-by-one remains within either.

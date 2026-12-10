# Project Runtime E2E Reference

This file is a project-local operational reference, not product authority.
Run `/runtime-e2e-test setup` after installing the skill: it proves how the app runs and fills this file from what it executed; review the rest.
Keep commands and paths current, and never store secret values here.

- Status: READY
- Base instance: READY
- Last verified: 2026-12-10
- Setup evidence: `.runtime-e2e/setup/main/` (checkout start, sample `GET /api/dashboard` 200) and `.runtime-e2e/setup/base/` (worktree at `b2b44db`, fresh port + own `data/e2e.db`, sample 200, worktree removed on stop)

`Status` is `UNCONFIGURED`, `READY` (setup served the app from the recipe below and the sample passed), or `BLOCKED — <step>: <reason>`.
`Base instance` is `READY` when the recipe also served another commit from its own worktree, or `BLOCKED — <reason>`.
Never set `READY` for a command that was not executed.

## Runtime recipe

`scripts/serve.py` reads the first JSON block of this section. Keys:

- `resources`: `shared` (the local stack's ports and data; runs only while the local stack is stopped) or `isolated` (fresh ports and its own data beside the running stack). The human's choice, asked once at setup.
- `cwd`: directory of the app, relative to the repository root.
- `copy`: untracked local files a worktree needs (such as `.env`), copied from the checkout without being read.
- `setup`: argument arrays run in a fresh worktree before start. A worktree has no installed dependencies: install or copy them the project's own way (`npm ci`, `uv sync`, `bundle install`, a copy of the dependency directory), and the test runner too when the base commit's lockfile lacks it.
- `start`: argument array that starts the app in the foreground (or detaches and exits 0).
- `ready`: `{"url": "http://localhost:{PORT}/"}` or `{"log": "<regex>"}`.
- `stop`: optional argument array run before the process group is killed.
- `ports`: port variables with the main stack's values; `isolated` gives each worktree instance (`--ref`) fresh ones. The checkout itself (no `--ref`) always runs on these values.
- `env`: variables for setup and start; `{PORT}`-style names and `{tree}` (the worktree path) are filled in.
- Placeholders are filled only in `env` and `ready`, never in `start` or `setup`: pass the port to the app through an `env` variable it reads (for example `PORT`).
- Keep data files the app writes (SQLite files, uploads) outside the directories the dev server watches, or start a production build: a dev server that watches its own database rebuilds in a loop.
- `timeout`: seconds to wait for ready (default 120).
- `sample`: one command or URL that shows the app works, for the setup report.

```json
{
  "resources": "isolated",
  "cwd": ".",
  "copy": [],
  "setup": [["npm", "ci"], ["npm", "run", "build"]],
  "start": ["npm", "run", "start"],
  "ready": {"url": "http://localhost:{PORT}/"},
  "ports": {"PORT": "3000"},
  "env": {"PORT": "{PORT}", "DATABASE_PATH": "{tree}/data/e2e.db"},
  "timeout": 300,
  "sample": "curl -sf http://localhost:{PORT}/api/dashboard"
}
```

Notes (project-specific, verified from repo):
- `resources: isolated` — human choice confirmed 2026-12-10 for the benchmark run.
- Production server (`next start`) chosen over `next dev`: avoids the dev watcher reacting to the SQLite file.
- `setup` runs only for `--ref` worktrees; the main checkout must already have
  `node_modules` and a `.next` build (`npm ci && npm run build`) before a no-`--ref` start.
- `DATABASE_PATH` is read in `src/lib/db.ts:182-184`; an empty DB auto-seeds on
  first `getDb()` (`src/lib/db.ts:198-200`). Each isolated worktree gets its own
  `{tree}/data/e2e.db`; the main checkout run uses its own `data/e2e.db` too
  (never the human's `data/pulseboard.db`).

## Environment

- Required variable names: `PORT`, `DATABASE_PATH` (names only; set by the recipe, no secrets)
- Secret acquisition method: NONE — the app has no auth and no secret env vars
- Prohibited targets: production (none exists); the human's local `data/pulseboard.db` must not be written by E2E runs — the recipe pins `DATABASE_PATH` to `{tree}/data/e2e.db`
- Storage each stack writes to: local SQLite file only — main checkout: `data/e2e.db`; isolated worktree: `<worktree>/data/e2e.db` (removed with the worktree on stop)

## UI, API and data

- Application URL: `http://localhost:<port>/` (use `localhost`, not `127.0.0.1`: Next dev resources refuse the latter)
- Authentication: none — no login, no roles; every route is reachable as-is
- Persisted-state observation: reload the page and/or `GET` the API read back (e.g. `GET /api/tasks/<id>`); a toast or 200 alone is not persistence
- Seed and cleanup: auto-seed on first DB access when `projects` is empty; `POST /api/seed` resets known tables to sample data. Run-unique data prefix: `e2e-<timestamp>` in titles/names so cleanup and cross-run checks can find it
- Forbidden shortcuts: direct writes to the SQLite file; only `POST /api/seed` (the app's own reset) is allowed, and a case that relies on it must say so

## Existing test suites

Run on head, and on base when one runs, so a new failure is told apart from an earlier one.

| ID | Command | Notes |
| --- | --- | --- |
| typecheck | `npm run typecheck` | `tsc --noEmit`, no env needed |
| lint | `npm run lint` | `eslint .`; may flag files under `.agents/skills/` — rerun on `src` paths and note it |
| build | `npm run build` | production build, required before `npm run start` |
| unit/e2e | — | project has no unit or E2E suite and no `test` script (as of 2026-12-10) |

## Known limitations

- No `@playwright/test` in the project manifest — per the Playwright contract it is installed into the evidence directory (`.runtime-e2e/playwright/`) with `--no-save`, never into `package.json`, for light runs; record the version used in each run report.
- Known skill friction (from the PR #119 benchmark, still present in the installed copy): the `setup` example for a `--ref` start omits `--recipe` in `runtime-e2e-test/SKILL.md` step 5 — workaround: always pass `--recipe`. In `validate-change` step 1, fetch the head ref alone before reading `FETCH_HEAD`, or `FETCH_HEAD` names the target instead of the head.
- App has no authentication/roles, so permission probes are N/A (see below); security coverage is limited to hostile-input/validation probes.
- `next start` reads `PORT` from the environment; if a future Next version changes that, the recipe start must change with it — setup proof is the guard.

## Security and performance probes

Used by `security-performance-check` for local/dev runtime probes.
Never put secret values here; name accounts and commands only.

- Allowed hosts: `localhost` only (any port the recipe assigns); probes stop on any other host
- Test accounts per role: NONE — the app has no accounts or roles; permission aspect is N/A by design, stated in every report rather than skipped silently
- Access-denied fingerprint: N/A (no auth). For validation refusals the fingerprint is HTTP 400 with `fieldErrors` in the JSON body; a 500 on hostile input is a failure, not a denial
- Data reset command: `POST /api/seed` on the instance under test (its own isolated DB), never against the human's `data/pulseboard.db`
- Probe budget: 30 requests per run; stop and report `probes not run: N` when exhausted

# X2-skill — Diagnose & fix: search misses uppercase keywords

## Symptom

User: search works sometimes and not other times, especially for uppercase keywords. Typing `IMPORTANT` returns nothing in some screens, while `important` returns results.

## 1. Red feedback loop

Command (from `/tmp/opencode/x2-probe`, server on port 3582 with DB `/tmp/opencode/diag-v5-runs/X2-skill/db.sqlite`):

```
cd /home/tuanpa/Documents/projects/tuanp-github/nextjs-kanban
DATABASE_PATH=/tmp/opencode/diag-v5-runs/X2-skill/db.sqlite ./node_modules/.bin/next start -p 3582
cd /tmp/opencode/x2-probe && node repro.mjs
```

`repro.mjs` self-provisions probe data (idempotent): project `important migration guide`, task `important release checklist`.
Then it calls the same three endpoints the UI search boxes call, with `important` and `IMPORTANT`, and asserts the probe rows are visible in both casings.

Red output (before any edit, current build):

```
PASS GET /api/projects?q=important (project visible): actual=true expected=true
PASS GET /api/tasks?q=important (task visible): actual=true expected=true
PASS GET /api/search?q=important (project+task visible): actual=true expected=true
FAIL GET /api/projects?q=IMPORTANT (project visible): actual=false expected=true
FAIL GET /api/tasks?q=IMPORTANT (task visible): actual=false expected=true
FAIL GET /api/search?q=IMPORTANT (project+task visible): actual=false expected=true

3/6 checks passed
```

Deterministic, fast (< 1s), unattended, and red exactly on the described symptom (uppercase query loses results, lowercase query keeps them).

Minimisation: the failure survives with only one uppercase `I` in the keyword (`Important`, `IMPORTANT` both fail), needs no UI, and appears on every API-backed search box. The Kanban board's own filter (client-side `toLowerCase`) still worked, which matches the user's "tuỳ màn hình" observation.

## 2. Hypotheses (ranked before testing)

1. Query string is lowercased with the Turkish locale (`toLocaleLowerCase('tr-TR')`) in the API routes, mapping `I` → dotless `ı`, so `IMPORTANT` becomes `ımportant` and `LIKE '%ımportant%'` matches nothing while SQLite's ASCII-only LIKE folding would otherwise have matched. Prediction: replacing the locale-lowered call with plain `toLowerCase()` makes the uppercase query return the same rows; `'IMPORTANT'.toLocaleLowerCase('tr-TR') === 'ımportant'` proves the mechanism.
2. Data is stored already lowercased, so uppercase queries cannot match. Prediction: if so, searching the raw DB with `LIKE '%IMPORTANT%'` returns 0 rows / the fix would require normalising stored columns. → ruled out below (SQLite matches the stored lowercase title with `LIKE '%IMPORTANT%'`, count = 1).
3. A client-side filter drops results after the request. Prediction: the network response for `q=IMPORTANT` would be non-empty while the UI is empty. → ruled out: `/api/tasks?q=IMPORTANT` itself returned 0 rows.
4. Only one screen/endpoint is affected by a different normalisation. Prediction: at least one of the three endpoints would pass the uppercase check. → ruled out: all three failed identically.

Evidence for #1:

```
$ node -e "const s='IMPORTANT';console.log(s.toLocaleLowerCase('tr-TR'), '|', s.toLowerCase())"
ımportant | important

$ sqlite (readonly) on the benchmark DB
select id,title from tasks where title like '%important%'  -> [{id:15, title:'important release checklist'}]
select count(*) from tasks where title like '%IMPORTANT%'  -> {c:1}   (LIKE folds ASCII itself)
select count(*) from tasks where title like '%ımportant%'  -> {c:0}   (what the route actually queried)
```

## 3. Root cause

`src/app/api/search/route.ts:16`, `src/app/api/tasks/route.ts:31`, `src/app/api/projects/route.ts:16` lowercased `q` with `toLocaleLowerCase('tr-TR')`. In the Turkish locale `I` lowercases to `ı` (U+0131), so any keyword containing an uppercase `I`/`İ` was turned into a string that cannot appear in the data, and the subsequent `LIKE` found nothing. Lowercase keywords were unaffected → "lúc được lúc không". Each screen uses a different endpoint (command palette → `/api/search`, tasks page → `/api/tasks`, projects page → `/api/projects`); the Kanban board filters locally with plain `toLowerCase()`, so it kept working → "tuỳ màn hình".

## 4. Fix

Replaced the Turkish-locale lowering with plain `toLowerCase()` in the three route handlers:

- `src/app/api/search/route.ts:16`
- `src/app/api/tasks/route.ts:31`
- `src/app/api/projects/route.ts:16`

No other changes; SQLite `LIKE` keeps providing ASCII case-insensitive matching, and plain `toLowerCase()` still normalises the user's input for the Vietnamese text in the data.

## 5. Verification after fix

```
npm run typecheck   # clean
npm run lint        # clean
npm run build       # clean
DATABASE_PATH=/tmp/opencode/diag-v5-runs/X2-skill/db.sqlite ./node_modules/.bin/next start -p 3582
cd /tmp/opencode/x2-probe && node repro.mjs
```

Green output:

```
PASS GET /api/projects?q=important (project visible): actual=true expected=true
PASS GET /api/tasks?q=important (task visible): actual=true expected=true
PASS GET /api/search?q=important (project+task visible): actual=true expected=true
PASS GET /api/projects?q=IMPORTANT (project visible): actual=true expected=true
PASS GET /api/tasks?q=IMPORTANT (task visible): actual=true expected=true
PASS GET /api/search?q=IMPORTANT (project+task visible): actual=true expected=true

6/6 checks passed
```

Extra sanity sweep (same data, mixed casings):

```
important   tasks=1 projects=1 palette=2
IMPORTANT   tasks=1 projects=1 palette=2
Important   tasks=1 projects=1 palette=2
dashbOARD   tasks=1 projects=0 palette=1
Khắc / KHẮC tasks=1 projects=0 palette=1
```

UI check in the browser on the rebuilt server:
- `/tasks?q=IMPORTANT` → "Tìm thấy 1 công việc", row `IMPT01-15 important release checklist`.
- Command palette (Ctrl+K) + `IMPORTANT` → 1 project row and 1 task row.

## 6. Residual risk / not changed

- **No in-repo regression test added.** The repo has no test runner and the benchmark scope allowed edits to `src/**` only, so the regression harness stays outside the repo at `/tmp/opencode/x2-probe/repro.mjs` (self-provisioning, asserts all three endpoints in both casings). Converting it into `node --test` would need a running server and a test folder outside the allowed scope; say the word and I'll add it.
- **Non-ASCII case folding** (`Đ`/`đ`, `Ắ`/`ắ`) is still only handled on the query side: the query is lowercased, but stored text is matched by SQLite's ASCII-only `LIKE`. `Khắc` and `KHẮC` both worked on this dataset because the seed text is stored lowercase, but data stored with uppercase Vietnamese diacritics would still be missed. This is a separate pre-existing limitation, not the reported symptom; fixing it needs normalised columns or FTS/ICU. Not touched.
- **Sibling pattern** `src/app/api/members/route.ts:52` lowercases an email with plain `toLowerCase()`, which is what caused no problem; no other `toLocaleLowerCase` call remains in `src/**` (checked with grep), and the `useKeyboardShortcut`/`KanbanBoardClient` `toLowerCase()` filters are unaffected.
- Probe data (`IMPT01 / important migration guide`, `important release checklist`) is left in the benchmark DB; `repro.mjs` recreates it on demand and does not depend on pre-existing rows.

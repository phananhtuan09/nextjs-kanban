# W2-skill — Task list pagination + priority sort

## Symptom (verbatim)

"Danh sách công việc càng xem kỹ càng thấy không tin được: em lật trang thì thấy thiếu việc, còn sắp xếp ưu tiên thì thứ tự lúc thế này lúc thế kia tuỳ lúc em xem.
Các màn hình khác thì bình thường."

## Red loop (built and run BEFORE any fix, per diagnose-bug skill)

- Server: existing build, `DATABASE_PATH=/tmp/opencode/diag-v4-runs/W2-skill/db.sqlite ./node_modules/.bin/next start -p 3562`.
- Loop: `/tmp/opencode/diag-v4-runs/W2-skill/repro.mjs` — creates fresh tasks under a unique marker per run via `POST /api/tasks`, then asserts pagination union, priority asc, priority desc, priority+pagination, determinism.
- Command: `node /tmp/opencode/diag-v4-runs/W2-skill/repro.mjs http://127.0.0.1:3562`

Red output (run `mxkn5ill103398`, exit 1):

```text
PAG created ids (creation order)=[15,16,17,18,19,20,21]
PASS A0 single-page total==7 :: total=7 len=7
FAIL A pagination limit=3 union==single-page :: total=7 totalPages=3 pageSizes=3,3,0 seen=[21,20,19,17,16,15] missing=[18] dupes=[]
FAIL A pagination limit=2 union==single-page :: total=7 totalPages=4 pageSizes=2,2,2,0 seen=[21,20,18,17,16,15] missing=[19] dupes=[]
PASS A pagination limit=8 union==single-page :: total=7 totalPages=1 pageSizes=7 seen=[21,20,19,18,17,16,15] missing=[] dupes=[]
PRI created={"low":22,"medium":23,"high":24,"urgent":25}
PRI asc priorities=["urgent","medium","high","low"] ids=[25,23,24,22]
FAIL C priority asc == urgent,high,medium,low :: got=["urgent","medium","high","low"]
PRI desc priorities=["urgent","medium","high","low"] ids=[25,23,24,22]
FAIL D priority desc == low,medium,high,urgent :: got=["urgent","medium","high","low"] ascWas=["urgent","medium","high","low"]
FAIL E priority asc paginated limit=2 union+order :: page1=[25,23]/["urgent","medium"] page2=[22]/["low"] sizes=2,1
PASS F repeated priority asc identical :: first=[25,23,24,22] second=[25,23,24,22]
RESULT: RED (5 failing check(s))
```

## Minimise

- Pagination set: 7 marker tasks, all `medium`, only enough to cross pages at limit 2/3.
- Priority set: 4 marker tasks, exactly one per priority (`low`, `medium`, `high`, `urgent`).
- Single-page `limit=50` for the same sets returned all rows, proving the data itself is complete and only paging/ordering is wrong.

## Hypotheses ranked (with predictions, before probing)

1. H1 — Pagination offset is wrong for page > 1 (`src/app/api/tasks/route.ts:122`).
   Prediction: paginated union misses boundary rows and the last page is short/empty, while a single `limit=50` page is complete.
2. H2 — Priority `CASE` ranks `high`/`medium` swapped (`src/app/api/tasks/route.ts:23`).
   Prediction: `sort=priority&order=asc` yields `urgent, medium, high, low` instead of `urgent, high, medium, low`.
3. H3 — Priority sort ignores `order=desc` (hardcoded `ASC` at `src/app/api/tasks/route.ts:110`).
   Prediction: priority `asc` and `desc` return identical sequences, while `title` asc/desc reverse.
4. H4 — Missing/nondeterministic tie-breaker makes ordering unstable between views.
   Prediction: repeating the identical request changes the order.
5. H5 — Client bug in `TasksClient.tsx` (URL/page forwarding).
   Prediction: API responses are correct and only the UI loses rows.

## Evidence per hypothesis

- H1 CONFIRMED: limit=3 pages were sizes `3,3,0` with id `18` missing; limit=2 pages were `2,2,2,0` with id `19` missing; single-page and limit=8 (one page) were complete.
- H2 CONFIRMED: priority asc returned `["urgent","medium","high","low"]` (ids `[25,23,24,22]`), i.e. medium ranked before high.
- H3 CONFIRMED: priority desc returned the identical `["urgent","medium","high","low"]`, while a probe of `sort=title` on the same marker reversed correctly between asc and desc.
- H4 RULED OUT: repeated identical priority-asc request returned identical ids (red-loop check F PASS), and every sort branch already has the deterministic `t.id DESC` tie-breaker.
- H5 RULED OUT: the failure reproduced by direct API calls bypassing the UI, and `TasksClient.tsx:142-155` simply forwards `page`/`sort`/`order`/`limit=8` and renders the API pagination meta.

## Root causes (three, listed separately)

1. Pagination offset (`src/app/api/tasks/route.ts:122`): `const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);` skips one extra row on every page after the first, so rows at page boundaries never appear on any page and the last page comes up short/empty.
2. Priority rank swap (`src/app/api/tasks/route.ts:23`): the `CASE` assigned `high → 3` and `medium → 2`, contradicting the canonical order `urgent > high > medium > low` in `src/lib/constants.ts:54-59`.
3. Priority direction ignored (`src/app/api/tasks/route.ts:110`): the priority branch hardcoded `ASC`, so toggling the priority header to descending changed the UI arrow (`TasksClient.tsx:230-239` toggles asc/desc) but never the actual order — hence "order differs depending on when/how you look at it".

No other manifestation was found: a sibling search for `CASE`/`OFFSET`/`LIMIT ?` found the status `CASE` correct and this endpoint to be the only paginated list query.

## Fix (diff summary, `src/app/api/tasks/route.ts` only, 3 lines)

```diff
-    "CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 4 ELSE 5 END",
+    "CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5 END",
-      orderByClause = `${SORT_EXPRESSION_MAP[sortParam]} ASC, t.id DESC`;
+      orderByClause = `${SORT_EXPRESSION_MAP[sortParam]} ${orderDir}, t.id DESC`;
-    const offset = (safePage - 1) * limit + (safePage > 1 ? 1 : 0);
+    const offset = (safePage - 1) * limit;
```

## Green verification (after `npm run build`, same loop, fresh marker)

Build passed (`npm run build` compiled + TypeScript OK), then the same server/DB was restarted and the identical loop rerun (run `mxkn6cpe831682`, exit 0):

```text
PASS A0 single-page total==7 :: total=7 len=7
PASS A pagination limit=3 union==single-page :: total=7 totalPages=3 pageSizes=3,3,1 seen=[32,31,30,29,28,27,26] missing=[] dupes=[]
PASS A pagination limit=2 union==single-page :: total=7 totalPages=4 pageSizes=2,2,2,1 seen=[32,31,30,29,28,27,26] missing=[] dupes=[]
PASS A pagination limit=8 union==single-page :: total=7 totalPages=1 pageSizes=7 seen=[32,31,30,29,28,27,26] missing=[] dupes=[]
PRI asc priorities=["urgent","high","medium","low"] ids=[36,35,34,33]
PASS C priority asc == urgent,high,medium,low :: got=["urgent","high","medium","low"]
PRI desc priorities=["low","medium","high","urgent"] ids=[33,34,35,36]
PASS D priority desc == low,medium,high,urgent :: got=["low","medium","high","urgent"] ascWas=["urgent","high","medium","low"]
PASS E priority asc paginated limit=2 union+order :: page1=[36,35]/["urgent","high"] page2=[34,33]/["medium","low"] sizes=2,2
PASS F repeated priority asc identical :: first=[36,35,34,33] second=[36,35,34,33]
RESULT: GREEN (all pass)
```

Additional green probes on the fixed server:

- The original RED marker set now returns asc `['urgent','high','medium','low']` `[25,24,23,22]` and desc `['low','medium','high','urgent']` `[22,23,24,25]`.
- Unfiltered priority asc with limit=5: total=36, 8 pages sizes `[5,5,5,5,5,5,5,1]`, union=36 unique=36, ranks monotonic.
- Unfiltered priority desc with limit=5: total=36, 8 pages sizes `[5,5,5,5,5,5,5,1]`, union=36 unique=36, ranks monotonic reversed.
- Default UI shape (`sort=created_at&order=desc&limit=8`): total=36, 5 pages sizes `[8,8,8,8,4]`, union=36 unique=36.
- `npm run typecheck` and `npx eslint src/app/api/tasks/route.ts` both passed.

## Cleanup

- No `[DEBUG-...]` instrumentation was added (grep over `src` is clean) and no product files outside `src/app/api/tasks/route.ts` were changed.
- Test data lives only in the isolated DB `/tmp/opencode/diag-v4-runs/W2-skill/db.sqlite` under unique markers (`W2PAG...`/`W2PRI...` with per-run suffixes).
- The repro script remains at `/tmp/opencode/diag-v4-runs/W2-skill/repro.mjs` (outside the repo) as the regression loop.
- Server on port 3562 was killed at end of session (verified: nothing listening on :3562, curl returns 000).
- Residual note: the priority branch (lines 109-112) is now behaviourally identical to the generic branch; it was left in place for a minimal diff.

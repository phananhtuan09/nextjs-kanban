# Writing and running Playwright tests

Rules for the tests this skill writes and the runs it makes. They are prose: nothing checks them for you, so the report shows where each one was followed.

## Where tests live

- Reuse the project's Playwright config, fixtures and helpers. Without a config, write a minimal one in the evidence directory (light mode) or propose one for approval (durable mode).
- The config sets `actionTimeout` (10s), `navigationTimeout` (30s), `expect.timeout` (5s) and a test `timeout` (60s); never `0`. `baseURL` comes from `process.env.BASE_URL`.
- Tag each case's test title with its ID (`test('E2E-03 quick add keeps the due date', …)`), so `--grep E2E-03` runs only that case.
- One case is one test. A case names the K, flow or suspicion it covers in its title or a comment (`// covers K2, R1`).

## Locators

- Before writing a browser test, look at the running page: open it with Playwright MCP or Chrome DevTools MCP, or run `npx playwright codegen <url>`. Write locators from what you saw, not from source code.
- Prefer `getByRole`, `getByLabel`, `getByText`, `getByTestId`. CSS or XPath only when nothing else is stable; then say why in a comment.
- A name shared by several elements: scope it (`page.getByRole('dialog').getByRole('button', { name: 'Lưu' })`) or use `.nth()` with a comment. Never rely on the first match.
- Next.js dev and similar dev servers may refuse `127.0.0.1` for their dev resources, so the page never hydrates and every locator times out: use the host the dev server trusts, normally `localhost`.

## Waiting

- Wait for the data before counting or reading it: `await expect(rows).toHaveCount(3)` or `await expect(list).toContainText('…')`, never `expect(await rows.count()).toBe(3)` straight after navigation.
- Wait for a response with `page.waitForResponse` started before the action that causes it.
- No fixed `waitForTimeout` except to show that nothing happens during a debounce, with a comment.
- After fixing one waiting or locator mistake, look for the same pattern in every other test before running the suite again.

## Inputs

- Set each field to the value the case names. Never fill or toggle fields generically (every checkbox with one name, every invalid field): it changes state the case did not intend. Skip disabled inputs.
- Run-unique data: prefix names with a run marker (`e2e-<timestamp>`), so cleanup finds them and two runs never collide.

## Evidence in a test

Playwright's own output is the evidence: the HTML report, the JSON report, and on failure the trace, screenshot and error context (an aria snapshot of the page). Add what the assertion alone does not show:

- A persisted outcome is read again after the change: reload the page, or `request.get` the API, or query the database read-only. A toast or a 200 response is not persistence.
- For a value you assert, attach what you saw: `await test.info().attach('saved-view', { body: JSON.stringify(view), contentType: 'application/json' })`.
- A script of your own outside Playwright Test (a probe, a helper) keeps the same on failure: the whole error, a screenshot, and the first 500 characters of the page text. Never truncate an error.

## Measuring layout

Count rendered lines of text instead of guessing from a screenshot:

```ts
import type { Locator } from '@playwright/test';

export async function lineCount(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    const doc = element.ownerDocument;
    const rects: { top: number; bottom: number; width: number }[] = [];
    const walker = doc.createTreeWalker(element, 4); // 4 = NodeFilter.SHOW_TEXT: text only, not padded inline boxes
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = doc.createRange();
      range.selectNodeContents(node);
      rects.push(...Array.from(range.getClientRects() as ArrayLike<{ top: number; bottom: number; width: number }>));
    }
    // Rects that overlap vertically share one line, even with mixed font sizes.
    let lines = 0;
    let bottom = -Infinity;
    for (const rect of rects.filter((r) => r.width > 0).sort((a, b) => a.top - b.top)) {
      if (rect.top >= bottom - 1) {
        lines += 1;
        bottom = rect.bottom;
      } else {
        bottom = Math.max(bottom, rect.bottom);
      }
    }
    return lines;
  });
}
```

Set the viewport first (`await page.setViewportSize({ width: 375, height: 667 })`), wait for the data, then assert `expect(await lineCount(heading)).toBe(1)`.
Horizontal overflow is `await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)`.

## Running

Every run goes through `.agents/skills/runtime-e2e-test/scripts/run_tests.py`, which keeps the time budget, the idle watchdog and Playwright's reports:

```bash
python3 .agents/skills/runtime-e2e-test/scripts/run_tests.py --out <evidence>/head --base-url http://localhost:<port> --budget 1200 --idle 300 \
  --cwd <dir with playwright config> -- npx playwright test <spec files>
```

- Run every case on head once. Sort each failure into a test mistake (locator not found, timeout waiting for an element, asserting before data loaded) or a product failure. Fix the mistakes and rerun only those cases with `--grep "E2E-03|E2E-07"`; never the whole suite to check a fix. Do not run base or the project's suites on tests that are still broken.
- A suite much larger than 30 cases may start with `--max-failures=10` to catch a broken config early; when it stops on product failures, run the rest with `--grep-invert` of the cases already run, not the whole suite again.
- A case that needs a slow real path gets its own `test.setTimeout`, with the reason in a comment. Never raise the budget for the whole run to hide one slow case.
- `summary.json` gives the exit code, why the run stopped (`budget` or `stuck`) and the failed titles with their first error line. Read `report.json` or the trace for the whole error.
- Debugging one case: `--grep <ID>` and a new `--out`. A debug run is evidence for that case only.

## Head and base

- A `new-behavior` case must fail on base, because the behavior under test is absent there, and pass on head. A missing route, control or outcome on base counts; a failure earlier, in a fixture or setup step that base cannot run, is `NOT_PROVEN` with that reason. Run the same test files against the base instance (`--base-url` of the base, `--out <evidence>/base`). A case that passes on base too does not prove the change: report it as `NON_PROVING`, strengthen it, or say why it cannot.
- On base, a new-behavior case fails by waiting for an element that does not exist: give such waits a short timeout on base (`--timeout=15000` on the base command), so base does not spend minutes per case.
- An `invariant` case passes on both. One failing on base is either a pre-existing bug or a broken base instance: read its error before using the base result for anything else.
- Tests come from head and run against both instances; only the application differs.

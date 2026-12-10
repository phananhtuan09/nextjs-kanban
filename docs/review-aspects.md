# Review aspects — PulseBoard (nextjs-kanban)

Template: `.agents/skills/validate-change/references/review-aspects-template.md`.
Drafted from the repository and confirmed by the human as part of approving the
benchmark plan (2026-12-10). Each validation lists only the aspects its diff
triggers and checks those; non-triggered aspects need no line.

| Aspect | Applies to this project | Triggered when the diff touches | Evidence |
| --- | --- | --- | --- |
| Responsive | yes: 320 / 360 / 375 / 768 / 1280 | components, CSS, layout | Case per triggered page at each width: no horizontal overflow (`scrollWidth > clientWidth` is false), key controls visible and clickable |
| Language | no (single locale: Vietnamese UI text hardcoded) | UI text, date/number formatting | N/A unless a second locale is introduced; date formatting is checked under spec |
| Permissions | no (no auth, no roles, no ownership) | API routes, middleware, ownership checks | N/A by design — state it in the report, never skip silently; hostile-input probes still apply under Security |
| Performance | yes: list endpoints over SQLite (`/api/tasks`, `/api/dashboard`, search) | queries, loops over data, list rendering, hydration | Count queries/requests with N and 2N items (network count via `page.on("request")` or row counts read back); the count must not grow with N. Never time alone |
| Security | partial: no auth/uploads/user HTML rendering beyond React escaping; Zod validation at every write route | input handling, new routes, seed/reset | Hostile inputs (invalid enum → 400 not 500, markup/quotes stored literally, oversized/empty values refused, nothing stored on refusal) via real API/UI paths; full probes via `security-performance-check` within the budget in `project-runtime.md` |
| Devices and browsers | Chromium via Playwright (desktop + mobile viewport emulation); no Safari/Firefox matrix | always (viewport cases) | Mobile-viewport cases from the Responsive row; keyboard-only operability for changed controls |

## Properties of this project

Project-specific generic properties (in addition to
`.agents/skills/validate-change/references/properties.md`):

- Every list page (`/tasks`, `/projects`) keeps its filters in the URL; reload and Back restore the same view.
- Counts on `/` (dashboard) equal the number of items the matching list shows with the same filters.
- A write that is refused (400) changes nothing stored — read back to prove it.
- `POST /api/seed` returns every table to the sample state, including tables added later (registration point).

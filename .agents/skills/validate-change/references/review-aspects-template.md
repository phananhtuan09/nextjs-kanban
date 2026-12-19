# Review aspects

Template for a project's `docs/review-aspects.md`. The agent proposes a filled copy from the repository (i18n library, breakpoints, roles in auth, upload or payment code); the human confirms it once. Afterwards each validation lists the aspects its diff triggers and checks only those.

| Aspect | Applies to this project | Triggered when the diff touches | Evidence |
| --- | --- | --- | --- |
| Responsive | `<yes: 375 / 768 / 1280, or no>` | components, CSS, layout | A case per triggered page at each width: no horizontal overflow, key controls visible. |
| Language | `<locales, or no>` | UI text, date or number formatting | Run with another locale; no untranslated keys or raw strings. |
| Permissions | `<roles, or no>` | API routes, middleware, ownership checks | Call as each role and as another user; the lower one is refused. |
| Performance | `<large lists, heavy pages, or no>` | queries, loops over data, list rendering | Count queries or requests with N and 2N items; the count must not grow with N. |
| Security | `<auth, uploads, user HTML, or no>` | input handling, files, auth | `/security-performance-check security`, or a case with a hostile input. |
| Devices and browsers | `<e.g. mobile Safari, or no>` | `<...>` | `<...>` |

## Properties of this project

Project-specific generic properties, added to `validate-change/references/properties.md` for this project, for example "every list page keeps its filters in the URL".

- `<property>`

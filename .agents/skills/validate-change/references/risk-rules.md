# Risk rules

This file is project-customizable: add, remove, or reword rules, change a level, or tune a setting. An edited copy is kept by `update --apply`.
The agent applies the settings and the rules table below with `git diff` and `git grep` in step 3 of `SKILL.md`, and names in the report each rule that fired with the file or line that fired it. The thresholds are starting values; calibrate them on the project's own changes.

Keep only rules that decide the human gate and the independent audit (money, data, permissions, weakened tests, size, shared files, configuration, intent).
Security and performance detection for `Cần test riêng` comes from the installed `security-performance-check` signal files, not from duplicate rows here.

Levels:

- `high`: money, data, permissions, or weakened tests. Asks the human to confirm the expectations and flows before checks run, and adds the independent audit.
- `gate`: large or wide changes, configuration, and unconfirmed intent. Asks the human to confirm before checks run.
- `advisory`: listed in the report only.

Scopes:

- `path`: a regular expression matched against each changed file path.
- `added`, `removed`, `changed`: a regular expression matched against each added line, each removed line, or both.
- `builtin`: a check a single regular expression cannot express.

A regular expression is Python syntax; start it with `(?i)` to ignore case, and write a literal `|` as `\|` inside the table.
Files under `ignore` are left out of every rule and every count.
`delegation` lists phrases, matched without case, by which a PR description claims to speak for the human ("as requested"); such a line is still `pr-description`, and the gate shows it.
`test-headings` lists phrases, matched without case, that make a PR description heading a testing section; each claim under it is checked against the diff's tests, and a claim no test backs is a review finding.
Files under `tests` are left out of `added`, `removed`, and `changed` rules whose ID does not start with `tests-`, and out of the `Cần test riêng` signals; they still count toward `size` and the path rules.

## Settings

- ignore: package-lock.json, yarn.lock, pnpm-lock.yaml, *.min.js, *.map, *.snap, dist/**, build/**, coverage/**, node_modules/**
- tests: *.test.*, *.spec.*, test/**, tests/**, e2e/**, __tests__/**
- max-lines: 500
- max-files: 25
- shared:
- delegation: as requested, per request, per your request, as you asked, theo yêu cầu, như yêu cầu, như bạn yêu cầu, đúng yêu cầu
- test-headings: test, verification, qa, kiểm thử, kiểm tra

## Write routes

Each pattern finds a route declaration that writes data, on one line of application code, with the named groups `method` and `path`; a pattern without `path` takes the path from a file-routed handler's file (Next.js `app/**/route.ts`, where `[id]` becomes `:id`, or `pages/api/**`). Each declaration whose handler the change touches is a writing route W1..Wn; the run needs a case that calls each one, or a limit that says why it cannot.
Add the declaration style your framework uses; a path must start with `/`, so calls such as `map.delete(key)` do not match.

- `\b\w+\.(?P<method>post|put|patch|delete)\(\s*['"\x60](?P<path>/[^'"\x60]*)`
- `@(?P<method>Post|Put|Patch|Delete)Mapping\(\s*(?:(?:value|path)\s*=\s*)?"(?P<path>/[^"]*)"`
- `\bRoute::(?P<method>post|put|patch|delete)\(\s*['"](?P<path>/[^'"]*)`
- `^\s*(?P<method>post|put|patch|delete)\s+['"](?P<path>/[^'"]*)`
- `^\s*export\s+(?:async\s+)?(?:function\s+|const\s+)(?P<method>POST|PUT|PATCH|DELETE)\b`

## Rules

| ID | Level | Scope | Check | What |
| --- | --- | --- | --- | --- |
| `money-path` | high | path | `(?i)(^\|[/_.-])(payments?\|payouts?\|billing\|refunds?\|invoices?\|checkout\|pricing\|wallets?\|subscriptions?)` | A file about payments, billing, refunds, or pricing. |
| `data-path` | high | path | `(?i)(^\|/)(migrations?\|migrate\|prisma)/\|\.sql$\|(^\|/)(schema\.prisma\|models?\.py)$` | A migration, SQL file, or ORM schema. |
| `permission-path` | high | path | `(?i)(^\|[/_.-])(auth\|authz\|permissions?\|roles?\|polic(y\|ies)\|acl\|rbac\|guards?)([/_.A-Z-]\|$)` | A file about authentication, roles, or access policy. |
| `ci-path` | high | path | `(^\|/)\.github/workflows/\|(^\|/)CODEOWNERS$` | A CI workflow or code-owner rule. |
| `destructive-sql` | high | added | `(?i)\b(drop\s+(table\|column\|database\|index)\b\|truncate\s+table\b\|truncate\s+[\w"\x60.]+\s*;\|alter\s+table\b\|delete\s+from\b)` | A statement that drops, truncates, alters, or deletes stored data; a CSS class such as Tailwind `truncate` does not match. |
| `access-check` | high | changed | `\b(isAdmin\|authorize\|requireRole\|hasRole\|hasPermission\|canAccess\|checkPermission\|verifyToken\|jwt\|bcrypt\|csrf)\b` | An access check or credential handling added or removed. |
| `money-math` | high | changed | `(?i)^(?!\s*case\b).*?(amount\|currency\|refund\|charge\|discount\|subtotal\|price)\w*\s*(=(?![=>])(?!\s*['"])\|[*+/-]\s*[\w(]\|[<>]=?\s*\d)` | Arithmetic, assignment, or a limit on a money value; an enum `case` or a string-literal assignment is a name, not money. |
| `tests-skipped` | high | added | `\b(it\|test\|describe)\.(skip\|only\|todo)\(\|\bx(it\|describe)\(\|@pytest\.mark\.skip` | A test skipped, focused, or left as a todo. |
| `tests-deleted` | high | builtin | `builtin:tests-deleted` | A test file deleted by the change; a renamed one does not count. |
| `size` | gate | builtin | `builtin:size` | The change is larger than `max-lines` changed lines or `max-files` files. |
| `shared` | gate | builtin | `builtin:shared` | A file matching the `shared` setting, such as a design-system component or a utility many routes import. |
| `env-file` | gate | path | `(^\|/)\.env(\.\|$)` | An environment file. |
| `env-var` | gate | added | `process\.env\.\w+\|import\.meta\.env\.\w+\|os\.environ\|getenv\(` | Code that reads an environment variable. |
| `dependency-major` | gate | builtin | `builtin:dependency-major` | A dependency in a `package.json` dependency section moved to a new major version. |
| `agent-intent-only` | gate | builtin | `builtin:agent-intent-only` | No expectation comes from a human prompt or spec. |
| `intent-conflict` | gate | builtin | `builtin:intent-conflict` | The expectation list records a conflict between sources; the human resolves it at the gate. |
| `flag-default` | advisory | changed | `(?i)\b\w*(feature\|flag\|toggle)\w*\s*[:=]\s*(true\|false)\b` | A feature-flag default set or flipped. |

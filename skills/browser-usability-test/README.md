# browser-usability-test

Claude Code skill: usability-test a page of a locally running web app in headless Chromium and report what works, what's broken and what the backend is missing. Ask Claude e.g. "usability test /admin/knowledge as a Leader". Works from any repo of a project (frontend, backend, worktree) and across projects. Local development only: the scripts refuse non-local URLs. At the end of a run, Claude posts before/after pictures of the biggest changes on the GitHub ticket after your yes, or without a question when the project profile has `"evidence": "auto"` (needs `gh` with `--attach`).

## Setup

Once per machine: `npm install --prefix ~/.claude/skills/browser-usability-test`. If Chromium is missing: `npx --prefix ~/.claude/skills/browser-usability-test playwright-core install chromium-headless-shell`.

Per project, nothing by hand: on the first run Claude finds the links, database and login details in the code, asks for the rest and for a test account, and saves them in `~/.claude/browser-usability-test/projects/<project>/`. The format is in [references/profile.md](references/profile.md).

## Running a script by hand

From any repo of the project:

```bash
S=~/.claude/skills/browser-usability-test/scripts
node $S/profile.mjs resolve                       # which project, saved accounts, what is missing
node $S/profile.mjs add-account shop '{"email":"ana@example.test","password":"…","twoFactor":"000000","role":"Member"}'

export QA_ACCOUNT=ana                             # a saved account (label or email)
# or credentials for this call only: QA_EMAIL=… QA_PASSWORD=… QA_2FA=…
node $S/smoke.mjs /brain
node $S/api.mjs GET /v1/brain/queries
node $S/api.mjs SQL "select count(*) from users"
```

The first script logs in through the UI and saves the session to `$TMPDIR/browser-qa/<project>/<account>/session-state.json` (or `$QA_DIR`); later scripts reuse it. Delete that file to force a new login. `api.mjs` reuses the token from the last browser run, so it costs no auth call.

Optional env: `QA_PHASE` (`after` when retaking finding shots after a fix), `QA_PROJECT` (skip repo matching), `QA_HOME` (profile store), `QA_APP_URL` / `QA_API_URL` (override the profile, still local only), `QA_DIR` (evidence folder), `QA_TOKEN` (skip login in `api.mjs`).

## Scripts

| File | What it does |
| --- | --- |
| `scripts/profile.mjs` | Finds the project for the current repo; `init`, `add-repo`, `add-account`, `set-evidence <project> <auto\|ask>` (post ticket evidence without asking, or ask first). Checks `project.json` and `accounts.json` against `references/*.schema.json` on every read and write. `resolve` also lists the flow library (`flows`) |
| `scripts/smoke.mjs <path>` | Opens a page signed in; prints headings, buttons, axe violations, console/network problems, light/dark screenshots, sideways-scroll check at 390/1100/1440/2555 px. A page without the theme toggle is tested in the theme it shows (the other one: "not available") |
| `scripts/cleanup.mjs [<repo>] [--dry-run]` | Removes the temporary `vite.qa.config.*` and `node_modules/.vite-qa-*` of a tree (only untracked ones) and lists the other untracked files |
| `scripts/api.mjs <METHOD> <path> [body]` | Calls the API as the test account and prints the response; `SQL "<select>"` runs a read-only query |
| `scripts/compare.mjs <items.json> [--out=<name>] [--dir=<QA_DIR>]` | The test run's report as one self-contained HTML file (screenshots embedded) in `~/.claude/browser-usability-test/projects/<project>/reports/<date>-<route>-report.html`; with `QA_RUN_SLUG` / `QA_PR`, `<date>-pr-<n>-<slug>-report.html` (one page per pipeline run). A relative `--out` lands in the reports folder. `--dir` adds the shots of another `QA_DIR` (merged per side): written as soon as the findings are known, rewritten after every change; fixed findings show before and after. Each pair gets numbered outlines around the changed areas (`scripts/shot-diff.mjs`, a pixel diff in Chromium, no extra package), or a "no visible change" warning A route has one report, also across days; each page it replaces stays in `reports/.versions/`, and the report server shows a version menu on the page |
| `scripts/publish.mjs <report.html>` | The report's link for the chat: `http://localhost:4898/<project>/<file>.html`, served read-only by the plans dashboard (the VS Code chat opens only http(s) links). `compare.mjs` calls it. All reports, newest first: `http://localhost:4898/`. Another port: set `QA_REPORTS_PORT` for both the dashboard and Claude. Without the dashboard there is no link; Claude opens the file with `open` (macOS) or `xdg-open` (Linux) |
| `scripts/qa-icon.mjs` | The tab icon of the reports: reads `qa-icon.svg` (a clipboard with a check mark, in the colours of the Shipyard icon) and cuts it to its square. `compare.mjs` puts it in each report; the plans dashboard uses it for its QA reports list and `/favicon.ico` |
| `scripts/replay.mjs pack <list.json> --to <folder>` / `run <folder>/replay.json [--items <items.json>] [--retest <ids>] [--budget-s <n>]` | Saves a set of click scripts with the findings their steps prove, and reruns it with no AI inside a time budget: one line per finding (fixed, still failing, not decided) and per other step (pass, new failure, broken), and a `log` line for new console or HTTP errors. The list format is at the top of the file |
| `scripts/lib.mjs` | Helpers below — import it from your own run scripts |
| `scripts/log-summary.mjs` | The log of a run: collector, summary, redaction, the count line and the saved file |

## `lib.mjs` helpers

| Helper | Purpose |
| --- | --- |
| `launch({ path, locale, viewport, colorScheme })` | Chromium + one login (or restored session); returns `{ page, context, log, token(), close() }` |
| `uiLogin(page)` | Email → password → 2FA through the login form |
| `forceLocale(context, 'en')` | Show the UI in a language without saving it to the user (profile `ui.localeRewrite`) |
| `collectLog` / `summarizeLog(log)` | Console errors/warnings, page errors, failed requests, HTTP ≥ 400, duplicate API calls; known noise counted separately. Each entry has its step; `close()` saves the redacted summary as `log-*.json` and prints the count line. Before your own `summarizeLog(log)`, `await settleLog(log)` so each HTTP entry has its body |
| `screenshot(page, name, { fullPage, locator })` | PNG into `OUT_DIR` |
| `beforeAfterShot(page, name, { fullPage, locator })` | Finding screenshot that can be retaken: side from `QA_PHASE` (`before` / `after`), route, width, theme and account recorded in `OUT_DIR/before-after.json` for `compare.mjs` |
| `saveJson(name, data)` | JSON evidence into `OUT_DIR` |
| `runFile(name)` | Path of a file in `OUT_DIR`, for any other file a run script writes (never a relative path: the current folder is the repo) |
| `measure(page, selector, styles)` | Box, overflow and computed styles of one element |
| `horizontalOverflow(page)` / `checkResponsive(page, name, widths)` | Sideways scroll check, with offending elements |
| `axeScan(page, { include, exclude, save })` | axe WCAG 2.1 A/AA violations, compact; `save` writes every node with contrast data |
| `mock(page, pattern, { body, status, delayMs, transform, abort })` | Fake empty/error/slow/down API states in this browser only; blocks non-GET calls that would reach the real API |
| `apiLogin()` / `apiClient(token)` | API login (profile `auth.api`, optional 2FA) and a fetch client that records errors |
| `openApiSpec()` | Live OpenAPI spec (profile `api.openApiPath`) |
| `sql(query)` | Read-only SELECT against the project's local Postgres (profile `db`); returns rows as objects |
| `creds()` | The run's account (`QA_ACCOUNT` or `QA_EMAIL`/`QA_PASSWORD`); never hardcode credentials |
| `whoami()` | Account's `id`, `email`, `role`, `tenant_id`, `superadmin` from the DB (profile `tenancy`) |
| `step(log, results, name, fn, file)` / `markStep(log, name)` | Run one plan step with try/catch, save results, count requests per step |
| `check(cond, message)` | Throws `check failed: <message>` when `cond` is false, so a replay tells a defect from a broken script |
| `captureRequest(page, urlRegex, action)` | The request (method, url, JSON body) an action sends |
| `activeElement(page)` / `tabSequence(page, n)` | Keyboard focus checks |
| `setTheme(page, 'light' \| 'dark')` / `currentTheme(page)` / `hasThemeToggle(page)` | Switch / read the theme (profile `ui.theme` toggle, else `prefers-color-scheme`). `setTheme` returns the theme shown: on a page without the toggle it keeps the theme and never waits for the toggle |
| `fingerprint(locator)` / `compareFingerprints(a, b)` | How an element looks (size, spacing, font, icon, colours + the design token behind each, prefix `ui.cssTokenPrefix`) and the differences between two elements, for comparing with similar features |
| `assertServersUp()` | Stops with a clear message when the app or the API is not running (`launch()` calls it) |
| `cachedToken()` | Token saved by the last browser run, if younger than `auth.tokenMaxAgeMinutes` |
| `PROJECT`, `repoPath(role)`, `APP_URL`, `API_URL`, `OUT_DIR` | The resolved profile, a repo path by role, and the run's URLs and evidence folder |

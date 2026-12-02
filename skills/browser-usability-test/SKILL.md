---
name: browser-usability-test
description: Usability-test a page or feature of a locally running web app in a real headless Chromium — sign in as a test account, click through it like a person, compare the screen with the API and the local database, compare a new feature with similar features already in the app, run axe and responsive checks, and return one report with findings, frontend file:line causes, a copy-paste block for the backend team and a fix list, then offer to post before/after pictures of the biggest changes on the GitHub ticket. Works from any repo of a project (frontend, backend, worktree) and across projects; links, database access and test accounts are saved per project in the home folder and asked for once when missing. Credentials can be given in the call. With no route given, it tests the pages touched by the current changes (uncommitted + branch), and asks only when there are none. Local development only. Use whenever the user asks to QA, usability-test, smoke-test, click through, "try out", check in the browser, find bugs, or check that a new feature matches the rest of the app on a route or feature (e.g. /dashboard, /admin/users, /cases/:id) — even if they don't say "Playwright" or "usability".
---

# Browser usability test

Test one page or feature the way a real user meets it, in a real browser, and prove every finding with evidence (screenshot, API payload, SQL row, measured layout, or code line). The output is one report the user can act on.

**Local development only.** The scripts refuse any app, API or database URL that is not on this machine (localhost, 127.0.0.1, `*.test`, `*.local`). Never point the skill at a deployed or public site.

`SKILL_DIR` below is the folder of this file (`~/.claude/skills/browser-usability-test`). Run its scripts from the current repo: `node $SKILL_DIR/scripts/<file>.mjs`. In a headless pipeline run, write `SKILL_DIR` out as the full path (`/Users/ana/.claude/skills/browser-usability-test`, not `~` or `$HOME`): the run's allow rules match that form. Write run-specific scripts (the click flows) in the session scratchpad and import `lib.mjs` by absolute path; don't add page-specific code to `lib.mjs`. Start them through the runner: `QA_ACCOUNT=ana node $SKILL_DIR/scripts/run.mjs <absolute path>/flow.mjs`. A headless run refuses `node <scratchpad>/flow.mjs` but allows the runner. Put only `QA_*` variables in front of the command (the allow rule is `QA_*=* node …`); a script's own values go as arguments after the script path (`process.argv`), or in the script. Headless Chromium clicks, types and waits like a person: "a headless run cannot click" is never a valid reason to skip a step. When a command is refused, report the exact command and the refusal text.

**Write files only into the run folder.** The current folder is the repo. A run script writes every file (seed data, captured payloads, notes) with `saveJson(name, data)` or to `runFile(name)` from `lib.mjs`, both in `QA_DIR`, and never to a relative path such as `cases.json`.

## 0. Before anything

### 0.1 Tools

`test -d $SKILL_DIR/node_modules || npm install --prefix $SKILL_DIR` (Playwright and axe belong to the skill, so a backend repo works too). If Chromium is missing: `npx --prefix $SKILL_DIR playwright-core install chromium-headless-shell`.

### 0.2 Project profile

Run `node $SKILL_DIR/scripts/profile.mjs resolve`. One profile per project lives in `~/.claude/browser-usability-test/projects/<project>/`, outside every repo: `project.json` (repos, links, database, roles, tenancy, auth, UI hooks), `accounts.json` (test accounts, mode 600), `notes.md` (project rules) and `flows/` (the flow library: reusable click and setup scripts, plus `flows/INDEX.md` with one line per script: what it does, its arguments). Schema and an example: `references/profile.md`. The profile matches the current repo by git remote or path, so the frontend repo, the backend repo and their worktrees all find the same project.

- **`project: null`** — this repo is not in any project. If `existingProjects` has the project this repo belongs to (e.g. the backend of an existing frontend), run `profile.mjs add-repo <project> <role>`. Otherwise run `profile.mjs init <project> <role>` and fill `project.json` (below).
- **`missing` is not empty** — fill the gaps. Find what you can first: ports in `package.json` scripts, `.env.example`, `docker-compose*.yml`, vite/next config; login form selectors in the login page; the users/tenant tables in the DB or the ORM entities; roles from the role enum. Then ask the user only for what you could not find, in one chat message that lists your guesses for confirmation. Save the answers into `project.json` right away, so the next run (in any repo of the project) does not ask again.
- **`does not match … schema`** — `project.json` or `accounts.json` breaks its schema (`references/profile.schema.json`, `references/accounts.schema.json`). Each line names the field and, for a typo, the key it probably meant. Fix the file, then run `resolve` again. Never remove the check or add keys the schema doesn't know: project-specific facts that have no field go in `notes.md`. If the scripts need a new field, add it to the schema, `references/profile.md` and the code together.
- **Read `notes.md`** for project rules. Add to it whenever a run teaches a new rule (a rate limit, a selector trap, where guards live). Keep it current-state only.
- **Check services are up.** `curl` the app URL and the API health URL; `docker ps` should show every container in `services.docker`. If something is down, tell the user instead of testing a broken setup.

### 0.3 Account

When the profile has `auth.none: true`, the app has no login: skip this step and open the pages directly.

Decide the account yourself. Ask only when no saved account fits.

1. **Credentials in the call.** If the user's message gives credentials (email, password, 2FA code, role, tenant — in any form), use them and save them first: `profile.mjs add-account <project> '<json>'` (same email → updated).
2. **Pick from saved accounts** by what the test needs: the role the page requires (admin route → admin/superadmin account; a "Viewer can't edit" check → Viewer), the tenant, and a second tenant for isolation checks. State the chosen account(s) in the test plan.
3. **Accounts in the repos.** Look for local QA env files in every repo of the profile (`.env.qa.local`, `.env.test.local`, other gitignored `.env.*.local`) with test credentials (`*_TEST_EMAIL` / `*_TEST_PASSWORD` / `*_TEST_2FA` or similar). Look up each email in the DB for role, superadmin flag and tenant, and save it with `add-account` (`notes: "from <file>"`). Read the password in a script and pass it straight to `add-account`; never print it.
4. **No fitting account** (the needed role or tenant is missing, or no account at all):
   - If `accountSetup` exists in the profile, follow it (run its command, or do its steps through the API) to create the account, then save it with `add-account`. This is the automated path; don't ask.
   - Otherwise find a recipe in the code before asking. Look in every repo of the profile: user-creation endpoints in the OpenAPI spec (`POST …/users`, invite, register, setup-account), seed and fixture scripts, CLI or `package.json` scripts that create users, and how a new user gets a password (set directly, or an invite email; then check for a local mail catcher such as Mailpit in `.env*` / `docker-compose*.yml` and whether it is running). Write the recipe as concrete steps with real endpoints, commands and values for the needed role and tenant, show it to the user in one chat message and ask for a yes, because it writes data. On yes, save it as `accountSetup` (`{ "command": "…", "steps": ["…"], "confirmedAt": "<date>" }`), run it, check the login works, and save the account with `add-account`. Later runs follow the saved recipe without asking. When the user changes the recipe, save their version.
   - If no recipe can work (for example, the invite token only arrives by email and no mail catcher runs), say exactly which step is blocked and why (`file:line` or the endpoint), then ask the user in one chat message. List the roles the project has (`roles`, or the role enum / `select distinct <roleColumn>` from the DB). If the project is multi-tenant, list the tenants (`select id, name from <tenantsTable>`) and say which tenant(s) the test needs. Ask for either credentials per needed role/tenant, or the steps or command to create such an account. Save credentials with `add-account` (include `role`, `tenant`, `tenantId`, `superadmin`, `twoFactor`). Save creation steps as `accountSetup` in `project.json`, then run them, so the next run creates accounts without asking.

Pass the account to the scripts as `QA_ACCOUNT=<label|email>`, or with credentials from the call as `QA_EMAIL` / `QA_PASSWORD` / `QA_2FA`. Never write credentials into a repo file. Each account gets its own evidence and session folder automatically (`$TMPDIR/browser-qa/<project>/<account>`); set `QA_DIR` to a folder in the session scratchpad to keep evidence there, one per account.

### 0.4 What to test

When the user names a route or feature, test that. When they don't, test the current changes:

1. In every repo of the profile that exists on this machine (frontend and backend), collect the changes: uncommitted (`git status --porcelain`, including untracked files) and the branch's commits that are not on the default branch (`git diff --name-only $(git merge-base HEAD origin/<default>)...HEAD`; default from `git symbolic-ref refs/remotes/origin/HEAD`, else `main`). For a worktree, use the worktree you are in, not the main checkout. Uncommitted changes come first: when there are any, test those only. Use the branch commits only when nothing is uncommitted.
2. **There are changes:** map them to what a user sees. A frontend page or component → the routes that render it (follow imports to the route table). A backend endpoint, guard or DTO → the frontend pages that call that endpoint. Shared code (styles, layout, i18n) → 2–3 representative pages. Changes with no user-visible effect (tests, docs, config) → skip them. Up to 5 routes: test them; don't ask. Name each route in the test plan with one line on which change it covers (`file:line`). More than 5 (a long-lived branch can touch the whole app): don't test them all. List the routes grouped by area with the number of changed files each, and ask which to test.
3. **No changes**, or none with a user-visible effect: ask the user which page or feature to test, in one short chat message. Say what you checked ("no uncommitted changes and no commits ahead of main in shop-web and shop-api").

## 1. Learn what the page should do

Read before clicking, so findings compare against intent rather than guesses. The profile's `repos` gives the frontend and backend paths, whichever repo you started in. `notes.md` says where things live for this project. In general:

- Route → page component, then the components and hooks it uses.
- The API calls it makes and their types (generated contract types often state rules: limits, roles, tenant scoping). The live spec (`api.openApiPath`) when the types might be stale.
- i18n keys the page uses — they tell you the intended empty / error messages.
- The DB tables behind it (`sql("select table_name from information_schema.tables where table_name ilike '%x%'")`).
- **Similar features already in the app** (siblings). A new feature should look and behave like the features that solve the same problem: a new AI button like the other AI buttons, a new admin list like the other admin lists. Ask the user which siblings to compare with, with `AskUserQuestion`. Offer:
  - "I will name them": the user gives routes or components.
  - "I don't know, suggest some": search the code first (shared components, the same icon, the same i18n key prefix, the same API pattern), then propose 2–4 siblings with `file:line` and one line on why each one is similar. Let the user confirm or change the list.
  - "No comparison": skip section I and write "not tested" in the report.
  - Skip the question when the user already named siblings, or said not to compare.

## 2. Write and show the test plan

Fill `references/test-plan.md` for this page (sections A–I, plus the AI section for AI features). Keep it to concrete checks, each with what you expect. Name the account(s) and tenant(s) it uses. Show it to the user, then start. Stop and ask first only if the plan needs data writes (seeding through the API on a test tenant).

## 3. Drive the app

Start with `scripts/smoke.mjs <path>` for a fast baseline (console, network, axe, light/dark, four widths). Then write focused scripts per plan section using `lib.mjs` helpers. Look at every screenshot you take with the Read tool — a screenshot you didn't open is not evidence. `references/patterns.md` has working snippets for filters, mocking, measuring and DB comparison.

General rules (projects add their own in `notes.md`):

- **Use the flow library first.** Read `flows` in the `resolve` output and its `INDEX.md`. Run a library script in place with `run.mjs` and its arguments, or copy it to the scratchpad to change it. Always copy it when the store is moved with `QA_HOME`, or when the script is a symlink to a file outside the store: `run.mjs` checks the real path. Write only the checks that belong to this plan. A library script imports `lib.mjs` by its absolute path. At the end of the run, save each script that another run can use into `flows/` (no plan-specific checks, no secrets, credentials only through `QA_ACCOUNT` / `QA_EMAIL`), and keep its `INDEX.md` line current.
- **Console and network on every run.** Open every tested page with `launch()`, also a signed-out page (login, sign-up, set-up account): `launch({ signIn: false })` opens it with no session and no sign-in. Never start Chromium yourself for a tested page: it collects no log. `close()` of `launch()` saves `log-<script>-<time>-<pid>-<k>.json` in `QA_DIR` (redacted) and prints one count line on stderr, for example `log: 1 console error, 0 warnings, 0 page errors, 0 failed requests, 1 HTTP ≥ 400 (1 × 500; 0 auth 429), 2 noise ignored → <file>`. Each entry names its step. After each script, read the log file that its `close()` printed, not older `log-*.json` files of the same `QA_DIR` (a recheck in section 8 reuses that folder). A console error, a page error, a failed request or an HTTP answer of 500 or more on a tested screen is a finding, unless the profile lists it as noise. A 4xx is a finding when the screen does not expect it. A script that ends before `close()`, or a `launch()` that stops on a 429, has no log: say "no log" for it.
- **Login once per run.** Auth endpoints are often throttled; a login loop locks the account. `launch()` saves the session and later scripts restore it. If a login fails, stop and look at the screenshot — don't retry in a loop.
- **Rate limits.** When `summarizeLog()` reports `throttled` (429 on `auth.throttlePattern`), evidence after that point is junk: pause and rerun that part. Move around inside the app (click links, Back) instead of many `goto`/`reload` calls.
- **Never change saved user settings** (language, profile) to test a view. Use view-only means: `launch({ locale })`, mocks.
- **Don't wait for `networkidle`** in apps with SSE, websockets or polling. Wait for concrete UI (text, role, URL) or a short fixed wait.
- **Selectors:** prefer `getByRole` / `getByText`. Never pick controls by index when the layout has similar controls elsewhere (headers, toolbars).
- **Re-query after list changes.** After expand/collapse or filtering, query again (`.first()`, `.nth(i)`) instead of reusing an old `.all()` array.
- **Finding screenshots:** take the evidence for a visible problem with `beforeAfterShot(page, '<short-name>', { locator })`, not `screenshot()`. It saves the shot as "before" and records route, width, theme and account, so after a fix the same script retakes it as "after" (section 8). Prefer an element shot (`locator`) over a full page: the report page stays small.
- **Pages without the theme toggle** (many detail pages have none): `setTheme()` does not wait for it and returns the theme the page shows; `smoke.mjs` reports the other theme as "not available". Test that theme on a page that has the toggle, or say it is not tested.
- **Layout bugs:** measure (`measure()`, `horizontalOverflow()`) instead of judging from pixels alone. Use `fullPage` screenshots only when needed.

### Old vs new (feature and redesign tickets)

When the run tests a feature or redesign (the ticket changes what a page looks like or how it works, not only a bug), the report must show the page without the change next to the page with it. "Before/after" of findings only shows the new page with and without a bug.

1. Find the old code: the commit the branch started from (`git merge-base HEAD origin/main` in the frontend repo), or the commit the user names. Ask when the change is uncommitted on the main branch and no commit is clearly "without it".
2. Make a worktree of it outside the repo (`git worktree add --detach <scratchpad>/old-frontend <commit>`), give it the repo's dependencies (symlink `node_modules`, or install when the lockfile differs), and start its dev server on a free port. Keep the user's own dev server running.
3. Take one `changeShot(page, '<view>', …)` per view the ticket changes (each part of the page, each changed dialog or state), with `QA_VERSION=old QA_APP_URL=http://localhost:<port>`. Then run the same script on the code under test without those two variables. Same account, width, theme and data on both sides. Open every shot with the Read tool.
4. The old frontend runs against today's backend. If the old page breaks only because the backend changed too (or the API refuses the other port), say so in `changes[].note`, take what still renders, and ask before stopping the user's dev server to run the old code on the usual port.
5. In `items.json` set `old` (for example "main 1a2b3c4") and one `changes` entry per part of the ticket, with its `changeShot` names. Name each part as the ticket does.
6. Stop the old dev server and remove the worktree (`git worktree remove`) when the shots are taken. Then run `node $SKILL_DIR/scripts/cleanup.mjs` in each tree that started a server: it removes the temporary `vite.qa.config.*` files and `node_modules/.vite-qa-*` caches (only when git does not track them) and lists other untracked files, so a run leaves nothing behind. It is a bare `node` command, so a headless run needs no `rm` rule.
7. The "old" shots usually live in their own `QA_DIR` (another login, another app URL). Do not merge or write `before-after.json` by hand: pass that folder to `compare.mjs` with `--dir=<old QA_DIR>` (or `dirs` in `items.json`). It merges the records side by side, so `old` from one folder and `new` from the other make one pair.
- **Dark/light:** `setTheme(page, mode)` uses the profile's theme toggle or emulates `prefers-color-scheme`. For contrast questions compare computed colors in both themes, not just axe output (`axeScan(page, { save })`).
- **Unhappy states via mocking only.** Reach empty / error / slow / API-down states with `mock()` (this browser only). Never delete or edit real data to get there. Mock the endpoint the page actually calls (check with `captureRequest` or the log).
- **Never mock the normal AI answer.** An AI request runs for real, as it does for a user: a mocked answer cannot show the length, the language or the words of the AI text. Mock an AI endpoint only to force an error or an empty state. Text an AI writes is checked over at least 3 runs (AI section of the test plan).
- **Phone width with touch.** The focused flows of a changed screen run at a desktop width and at 390 px with touch (`hasTouch`, `isMobile`), not only the smoke widths. A tap must do what a click does.
- **Data writes:** seeding through the API on a test tenant is fine once the user agreed in the plan. Direct DB writes only when the user allows it, only on the test tenant. Read-only SQL (`sql()`, forced read-only) is always fine.
- **Long runs** (e.g. 20+ AI questions) go in the background (`run_in_background`); report progress as results come in.
- **Known noise** is listed in the profile (`noise`); `summarizeLog()` counts it separately. Add new noise there once you've confirmed it is harmless.

Structure each script as a list of `step(log, results, name, fn, file)` calls: one failing step is recorded and the rest still run, results are saved after every step, and duplicate API calls are counted per step. `whoami()` gives the account's id, role and tenant for DB checks; `captureRequest()` proves what a click sent; `tabSequence()` / `activeElement()` cover keyboard checks.

**Async features** (AI answers, background jobs): capture the POST that creates the job (`captureRequest`), then wait for the page's own "done" signal with a generous timeout, and record the time. Read the component first to find that signal.

## 4. Compare screen vs API vs DB

For every number or list the page shows, get the same thing from the API (`apiClient(token)`) and, where it matters, from the DB (`sql()`, tenant column from `tenancy.tenantColumn`). A mismatch is a finding only once you know which layer is wrong: the DB is the truth, the API should match it, the screen should match the API. Note filters, pagination and time zones before calling something a mismatch.

## 5. Compare with similar features

Compare the new feature with each confirmed sibling, in the code and on the screen:

- **Code.** Does it use the same shared component (or a copy of it)? The same design tokens, i18n key style, loading / empty / error states, confirm dialogs, filters in the URL? A shared component that exists but is not used is a finding.
- **Screen.** Open both, in the same theme and width, and diff them with `fingerprint()` + `compareFingerprints()`: size, padding, radius, font, icon, colours and the token behind each colour (`token: null` means a colour that is not a theme token; prefix from `ui.cssTokenPrefix`). Compare the states too: hover, disabled, loading. Put screenshots of both side by side as evidence. Reach the sibling page by clicking inside the app where possible.

**When the siblings disagree with each other, don't pick a winner.** Report the conflict under "Design decisions" in the report, with both options and how many places use each, and ask the user which one is the standard.

## 6. Security and isolation claims

Before writing anything about authorization, read the guard/middleware code that applies (in the backend repo from the profile, if it is on this machine; otherwise the contract's descriptions and the observed status codes) and quote it. Test it, don't assume it: another tenant's id → expect 404, a lower role on an admin route → expect 403, list responses contain only the account's tenant (check the tenant column of returned ids in the DB). If you can't read the guard, report what you observed and say the code wasn't checked.

## 7. Report

Use `references/report.md` exactly. When running as a subagent, return the report as text (the harness may refuse report files); evidence files are fine. On the Evidence line, link the key evidence files with plain absolute paths (`[d4-gate-before.png](/abs/path/d4-gate-before.png)`, no `file://`): the VS Code chat opens them in the editor. A `file://` link does nothing there. Every finding needs a concrete example and evidence; for frontend causes, give `file:line` you actually read. Put backend gaps in one fenced, copy-paste block written for the backend team. Close by asking before fixing anything, and say which fixes are small and safe. Don't fix code during the test run — the user decides what to change. Then ask whether to upload evidence to GitHub, as section 9 says (with `evidence: auto` it may post without asking). Asking doesn't hold the report back: the page below is written first.

**The report page comes first, without waiting for any answer.** As soon as the findings are known, write one HTML report and give its link at the top of the chat report. The run is not finished until that page exists. Its questions are for the user to answer when they like; nothing waits for them.

1. Write `items.json` in the scratchpad (format at the top of `scripts/compare.mjs`). Use the same plain words and real values as in the chat report: `title`, `issues`, `summary` (the TLDR), `date` (today, kept as is in later updates so the file name stays the same), `before` (the version tested, for example "HEAD 55da5d9 + working tree"), `works`, `notTested`, `copyBlocks` (the backend block), and one item per finding, including consistency findings (`C1`, …). Each item has the problem, severity, proposed `fix`, `cause` file:line, its `beforeAfterShot` names with a short `caption` that names the view (not the defect, because it shows on the "after" side too; use `beforeCaption` / `afterCaption` to describe each side), and `beforeText` for non-visual proof (API value, SQL count). Leave `result` out: the finding is open. Each log entry that is a finding (section 3, "Console and network on every run") is one entry in `items`, with its step and URL in `problem` or `beforeText`.
   `issues` holds the full GitHub URLs of the issues and PRs this run tests, so the QA list can be searched by ticket number. Find them in this order: the user's request, the branch's PR (`gh pr view --json url,closingIssuesReferences`), the branch name and commit messages (`#435`, `fixes #435`), and the plan the change came from. Write `#435` as `https://github.com/<org>/<repo>/issues/435`, with the repo from the profile's `remote`. If you find none, leave `issues` out, accept that one warning, and ask for the ticket number at the end of the chat report.
   **Title and summary are for someone new to the project** (a PO, a manager, a developer from another team). Write them like the plan summary on the plans dashboard, in ASD-STE100. Title: what the user can now do or see, 12 words or fewer. Summary: 2–4 sentences, 25 words or fewer each: (1) what was tested and which user problem it fixes, (2) the result, (3) what is still open or what to do next. Explain a domain term the first time ("the D2 step, where the team describes the problem"). No HTTP methods or status codes, request counts, file names, routes, commit hashes or "old code / new code" lists: say what the user sees ("the page shows the step as done", not "409, the step bar turns into the verified line"). Those details go in `works` and the findings. `compare.mjs` warns when the title or summary breaks these limits.
   Example: "We tested what happens when two people verify the same 8D step at the same time. The screen now shows the step as done and does not send a second request. The D2 step no longer marks a value as an AI suggestion after an engineer confirms it. We found no problems."
2. Add questions only where you need a decision you can't take yourself (see "Questions" in section 8). The page is a report first; most findings need no question.
3. Run `node $SKILL_DIR/scripts/compare.mjs <items.json>` with the same account and `QA_DIR` as the test. It writes `<date>-<route>-report.html` to the project's reports folder. A route has one report: when the route already has a report, also from an earlier day, it updates that file and keeps the old page as a version, reachable from the version menu on the page. Fix every warning it prints and run it again. Each before/after and old/new pair gets numbered outlines around the areas that changed (pixel diff, about 0.2 s per pair). "No visible change between the two pictures" is right only for a view that should not change (a sibling check). For any other view, retake the shot in the state that shows the change (hover, open menu, another width).
   **In a pipeline run** (a plan or a PR), name the page per run, not per route: set `QA_RUN_SLUG=<plan slug>` and, when the PR exists, `QA_PR=<number>` (or `runSlug` / `pr` in `items.json`). The file is then `<date>-pr-<n>-<slug>-report.html` (or `<date>-<slug>-report.html` without a PR), so parallel runs on the same route never overwrite each other. `--out=<name>` sets the name; a relative name always lands in the reports folder, never in the current folder.
4. Put the page in the chat report as a link to the `url` that `compare.mjs` prints (`http://localhost:4898/<project>/<file>.html`, see `references/report.md`). The plans dashboard serves it; `scripts/publish.mjs` makes the link. When `url` is null (report server not running, or `QA_REPORTS_PORT` differs between the dashboard and this shell), open the page in the browser with `open <out>` on macOS or `xdg-open <out>` on Linux, and give the plain path. If the script can't run, for example because the harness refuses files, say that in the report.

## 8. Keep the report current

The report is one file for the whole test run. Update it, and say what changed in one line per finding, **whenever something changes**: you applied a fix the user agreed to, the user says they changed the code themselves, or their answers decide something. Don't make a second file and don't wait to be asked. This also applies to a finding marked "report only" or "own ticket" that gets fixed later in the same session. When a subagent does the recheck, give it these steps, the `items.json` path, the `QA_DIR`, the account and the finding's shot names; a fresh measurement in a new folder does not update the report.

1. Wait until the dev server has reloaded the change.
2. Run the scripts that took the shots of the findings the change touches, with the same account and `QA_DIR`, and with `QA_PHASE=after`. Do not log in again when the saved session still works. Open every "after" shot with the Read tool and decide per finding: `fixed`, `partly` or `not-fixed`. For a non-visual finding (API value, SQL count), run the check again and note both values (`afterText`).
3. Update the same `items.json`: set `result` on each finding you rechecked, `after` (the version: commit, "working tree"), and the `summary` (what works now, what is still open; same rules as in section 7). Add `references` with sibling screenshots when the fix was about consistency, and `dirs` when the shots come from more than one account. A finding with a `result` shows before and after; the rest stay open.
4. Run `compare.mjs` again. It rewrites the same `<date>-<route>-report.html` and keeps the old page as a version (it prints `"updated": true` and the `version`). Fix every warning (a missing "after" shot, one taken at another width, theme, route or account) and run it again.
5. Give the user the link again and one line per finding that changed. Do not publish the page or send it anywhere. The user shares it. Only section 9 sends pictures out, and only after the user's yes, or with `evidence: auto`.

**Questions.** You decide what to ask, and whom it is for. Ask only what you can't settle from the code, a spec or the test itself: a product decision for the PO, a design choice, a fix that needs a sign-off, a check only a person can make. No question is required, and none is added by default. Ready-made sign-offs, for when they fit or the user asks for them: `review: true` on one item asks "Should I apply this fix?" while it is open and "Is this fix good?" once it has a `result`; `reviewEachFix: true` does that on every finding, only when the user wants to sign off each one. For anything else write your own question with the words and options the decision needs. Write each question in plain words, give the facts in `why`, and mark one option `recommended`. Never ask what the code or a spec already decides. A question with `finding` appears inside that finding, under its pictures; one with `change` (the change's `id`, title or 1-based number) appears under that change's Original/Current pictures, for example "is this view good?" on a redesign or proposal. Keep only general questions without either (they go at the end). For a proposal made of mockups, set `changeTags` (`{ "old": "Today", "new": "Proposal" }`) and `changesLead`, so the page doesn't call a mockup "Current". `radio` for one choice, `checkbox` for "all that apply", `text` for free answers, `other: true` when the options may not cover it. Every choice question gets a free comment field. Typical cases: an open design decision (siblings disagree), a `partly` result that needs a choice. The page has a **Copy answers** button: the reader sends back a text that starts with `Short: 1A, 2A+C, …`, numbered in page order, with `[#finding]` on each answer.

When the user pastes answers back (`Answers to "…"` with a `Short:` line), act on them: apply the chosen options, save design standards in `notes.md`, update the report as above, and say which answers need more work.

## 9. Upload evidence to GitHub

When the run tests a change, this section posts before/after evidence on the ticket. Read `evidence` from the `profile.mjs resolve` output (`"ask"` when the profile has no field).

- **A caller's answer wins.** When the caller already answered the post question (for example a pipeline's test step: "No, not here: `/skill-5-ship` does it", or "No. This project posts no ticket evidence"), or the user said in this chat not to post, do not post. `evidence` only decides what happens when nobody answered.
- **`"ask"`.** End the chat report with one question: "Upload evidence to <repo>#<number>?", followed by the 1–3 pairs you would post and their captions. Ask in a plain chat message. Ask for the ticket when `issues` is empty, and ask which one when it has several. Nothing waits for the answer. A no ends this section for the run. When findings are still open, the user can say "later": ask again after the last fix is rechecked. A yes covers this one comment. Don't post without it.
- **`"auto"`.** Do items 1–7 with no question, and give the user the comment link at the end. Every other check stays: a picture that fails item 4 is not posted. Post only on one ticket that came from the user's request, the PR's closing issues or the branch name; when `issues` holds a PR and one issue, the issue wins. A PR with no issue is a ticket only when the user's request names it. Ask as in `"ask"` when the ticket comes only from a commit message, when there is no ticket (also a PR alone that the request does not name) or more than one issue, or when a finding is still open in a view you would post ("later" is then possible).
- **The user says to post without asking** ("post, never ask"): run `profile.mjs set-evidence <project> auto`, then say in one line that this is saved for the project and that `profile.mjs set-evidence <project> ask` undoes it.
- **No double post** (both modes). The comment body ends with a hidden marker line (item 5). Before a post, read the ticket's comments: `gh api repos/<org>/<repo>/issues/<n>/comments --paginate --jq '.[] | select(.body | contains("<!-- browser-usability-test evidence <key> -->")) | .id'` (the full marker with ` -->`, so the match is exact). A match means it is posted: do item 7 on that comment and do not post again; when item 7 fails, give the user the comment link and the failed check, and do not post again. A lookup that fails (non-zero exit, an error text): do not post; with `"auto"` ask the user, with `"ask"` report it. A resumed session reuses the saved pictures, `body.md` and `key.txt` of the scratchpad folder, and retakes the pictures only when the code changed. A retake after a resume can post the same view again (new pictures, new key), and two chats that post the same evidence at the same second can both post: accept these limits.

1. **Choose the pairs.** Take 1–3 views that show the biggest change a user sees in the commit, biggest first. Choose by what the ticket is for, not by how many lines changed.
2. **Take "before" from the old code.** The "before" is the app without the commit: the commit's parent, or `HEAD` when the change isn't committed yet. Reuse `changeShot` pairs from this run when they show the chosen view. Otherwise take them with the steps in "Old vs new" (section 3), plus the project's `notes.md` for running an old version next to the new one. Never use a `beforeAfterShot` "before" here: it can show a bug in code that never shipped.
3. **Take "after" from the current code.** Retake it when the code changed after the shot. Both sides use the same account, record, width and theme. Use one desktop width and a viewport or element shot that is readable in a comment.
4. **Check the pictures.** Open every picture with the Read tool. It must show the change and must not show secrets, tokens or real customer data. If it does, retake it with test data or tell the user.
5. **Write the comment.** Put `body.md` and the pictures in one scratchpad folder, as `1-before.png`, `1-after.png`, and so on. Use this format, in plain words and with the real values on the screen:

   ```markdown
   **<What is different for the user, in one sentence.>**

   <Which record and which user both pictures show, how the test data was made, and that it comes from a local test.> Commit: <short hash>.

   **Before:** <what the user sees, with the exact text on the screen.>

   ![Before: <what the picture shows>](./1-before.png)

   **After:** <what the user sees now.>

   ![After: <what the picture shows>](./1-after.png)
   ```

   State only what really happened. If a script added the data through the API, say so. When the change isn't committed yet, leave the commit out and say so to the user. If the old page breaks because the backend changed too, say that in the comment.

   **The hidden marker line.** Write `body.md` without it first. Then make the key: run `shasum -a 256 body.md 1-before.png 1-after.png …` (every picture, in the posted order) and join the first 12 hex characters of each output line with `-`. Save the key in `key.txt` in the same folder, then add the last line `<!-- browser-usability-test evidence <key> -->` to `body.md`. A resumed session reads `key.txt` and does not hash the marked `body.md` again; when `body.md` has no marker line yet (the session stopped between the two writes), it adds the line with the key of `key.txt`. When it retakes a picture or changes the text, it removes the old marker line from `body.md` first, then makes the key again. The same text and pictures give the same key; a changed caption or picture gives a new key.
6. **Post it**, after the comment lookup of "No double post" found no match, with [`--attach`](https://cli.github.com/manual/gh_issue_comment), which uploads each file and rewrites its `./` reference in the body. A reference is relative to the folder of `body.md`. Use `gh pr comment` for a PR. If `gh` has no `--attach` flag (`gh issue comment --help`), tell the user to update `gh`.

   ```bash
   gh issue comment 420 -R <org>/<repo> -F body.md --attach ./1-before.png --attach ./1-after.png
   ```

7. **Verify and finish.** Read the comment back with `gh api repos/<org>/<repo>/issues/comments/<id> --jq .body`. It must have one `user-attachments` link per picture and no `./` left. Stop the old servers and remove the worktree. Give the user the comment link, what each picture shows and the two versions compared. Say that you checked the links, not how the comment looks in a browser.

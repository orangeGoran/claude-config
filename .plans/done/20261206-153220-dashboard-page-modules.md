# Plan: Page modules — the loader and the insights math module

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md
- **Tickets**: #62
- **Sprint**: dashboard-split
- **Waits for**: claude-config plan 20261205-210714-dashboard-route-table merged

## Goal

Today the server inlines `apps/dashboard/page/app.js` (9644 lines, `wc -l apps/dashboard/page/app.js`, 2026-12-05) into a `<script>` of the page, so the page code can only be one file. This plan makes `app.js` a browser module (ES module) that the page loads from the server, and moves the first pure section, the insights math, into its own module `page/js/insights-math.js` with its own unit test file under `node --test`. After this plan, a later plan moves one more section by creating one file in `page/js/` and one `import` line in `app.js`.

This is plan 4 of the parent plan "Split the dashboard monolith". The user sees no change.

## Context

- Parent plan sections: Goal, Decisions taken by the owner (1A: plain browser modules, no framework, no build step, no npm dependency; one area at a time), Plans in order (item 4), Open decisions ("Plan 4: one request or several").
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: UI library (after plan 5); where the server route modules live (plan 2).

## Decisions taken for the owner

- **The entry module keeps its name `page/app.js`.** The first text of parent entry 4 named `page/js/main.js` (the parent now records this decision). A rename touches 52 disk reads of `'page', 'app.js'` in `test/dashboard.test.mjs` (`grep -c "'page', 'app.js'" apps/dashboard/test/dashboard.test.mjs`), the hook contract test `apps/plans-mac/test/build.test.mjs`, `apps/plans-mac/AGENTS.md`, `apps/dashboard/AGENTS.md`, two docs, and every plan that edits `app.js` now. Keeping the name removes all of that churn; the new modules go into `page/js/`. A rename can come in plan 5, when most of the code has left `app.js`.
- **The markdown renderer moves in plan 5, not here.** It is not pure: `inline()` and `prImgSrc()` read the mutable page values `CUR_ISSUES` and `CUR_PR_IMG` (26 uses in `app.js`, `grep -c "CUR_ISSUES\|CUR_PR_IMG" apps/dashboard/page/app.js`), which an importing module cannot assign, and it needs `esc` and `BT`, which 26 test harnesses cut out of `app.js` by text (`grep -c "const esc = \|const BT = "` over `test/dashboard.test.mjs` and `test/watch.test.mjs`). Moving it needs a state object and about 9 harness rewrites. This plan stays at the loader and one pure section (`// --- insights math ---` says "Pure functions (no document, no localStorage)"), so the PR is small, as the parent asks ("one area at a time").
- **The served files are read once at startup**, as `PAGE` is today. A `git pull` without a restart then never gives a page of new code against an old server. The restart rule of the root `AGENTS.md` stays as it is.
- **The module answers carry `Cache-Control: no-cache` and `Content-Type: text/javascript; charset=utf-8`.** A browser runs a module script only with a JavaScript MIME type; `no-cache` makes the browser ask again after each restart, so a stale `app.js` never runs against a new server (the root CLAUDE.md "check browser/CDN caching" note).
- **Access of the new paths is the access of the page.** `GET /app.js` and `GET /js/<file>.js` go through the same local-only check (`BIND`, `LOOPBACK`) and same-origin check (`crossSiteReason()`) as `/`, before the route lookup. They serve repo files that hold no secret (the repo is public). A module request of the page sends `Origin` equal to the host and `Sec-Fetch-Site: same-origin`, so `crossSiteReason()` passes it.
- **The ✕ close button of the side pane gets an event listener.** `page.html` has the only inline handler (`<button onclick="closeLog()">`, `grep -n "onclick=" apps/dashboard/page/page.html`); a module function is not a global, so the button gets `id="logClose"` and `app.js` binds it with `addEventListener`. `app.js` has no inline handler in its HTML strings (`grep -nE "[\" ]on(click|input|change|keydown|keyup|submit|load|error|mouse[a-z]+|focus|blur)=" apps/dashboard/page/app.js` gives nothing).
- **`scripts/docs-media.mjs` stops calling page functions by their global name.** It runs two page functions through `Runtime.evaluate` (`grep -nE "(js|until)\(" scripts/docs-media.mjs`): `openLauncherSetup('billing-service')` and `refresh()`. In a module they are not globals. The script then opens the launcher drawer through the page (⚙ Settings, then its `[data-lset="billing-service"]` button, as a user does) and waits for the page's own 5 s poll (its `until()` waits up to 10 s), so the page gets no new global. The browser-test notes of the project (`~/.claude/browser-usability-test/projects/plans-dashboard/notes.md`) call no page function (checked with grep).
- **Owner (chat, 2026-12-06): Plan 4 serves the module files (one request per module, option A of the parent open decision "Plan 4: one request or several").** The page loads `/app.js` with `<script type="module" src="/app.js">`, and the browser loads each `import` (`/js/insights-math.js`) as its own request on 127.0.0.1. Not chosen: B, join the modules into the page at startup (a small build step in the server, which decision 1A rules out).

## Hard rules

- **Restart after dashboard changes:** the plan changes `server.mjs`, `page/page.html`, `page/app.js` and adds `page/js/insights-math.js`. The run works in a worktree, so it does not restart; the run report lists under Open items: "after the merge and `git pull`: run `pgrep -fl chat-relay.mjs`; run `npm run restart` only when it shows that the live chats run under the relay; then reload the page". The changelog entry says the same.
- **No npm dependencies:** plain browser modules (`import`/`export`) and Node built-ins only; no bundler, no build step; `package.json` does not change.
- **Public repo: no private data:** the new files hold code and made-up test values only (project `demo-api`, as the existing insights tests use).
- **Global rules affect every project:** not touched; no change to the root `CLAUDE.md`, `skills/` or the bootstrap templates.
- **Never stop processes by name:** the tests use the existing `start()` / `stop()` helpers of `test/dashboard.test.mjs`; the browser test stops its test dashboards by their PID.
- **Tests for logic changes:** new `apps/dashboard/test/insights-math.test.mjs` (the insights math tests, now importing the module); new end-to-end cases in `apps/dashboard/test/dashboard.test.mjs` for the new paths and the page shell; the page harnesses that cut code out of the served page read the shell plus `/app.js` (`pageText()`).
- **Docs: current state only:** one sentence each in `docs/roadmap.md` (Architecture → Page; the parent plan line), `docs/plans-dashboard.md` ("After editing the dashboard code"), the Layout row of the root `AGENTS.md` (project file, not the global root `CLAUDE.md`), and two rules in `apps/dashboard/AGENTS.md`, in ASD-STE100, current state only.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/app.js` | GET | Local only (`BIND` and `LOOPBACK` check) and same-origin only (`crossSiteReason()`), as `/`. No rate limit (none today). |
| `/js/<file>.js` (one row per file of `page/js/` at startup; today only `/js/insights-math.js`) | GET | The same as `/app.js`. Only GET: a `HEAD` gives 404, while the `/` rows answer every method (`'*'`); the browser asks for modules with GET only. |
| `/`, `/insights`, `/dashboard` | unchanged | Unchanged. The answer no longer holds the page script inline; it loads `/app.js`. |

## Contracts

None. The project has no shared contract source. The `window.dashboard` hooks (the Shipyard contract, `apps/plans-mac/AGENTS.md`) do not change: `app.js` still assigns `window.dashboard = { … }`, and Shipyard calls `window.dashboard && window.dashboard.<hook>` (`apps/plans-mac/src/main.swift`). The server fills the same four marks (`/*@BOOT*/`, `/*@RINGS*/`, `/*@LEAD_SLUG*/`, `/*@CHAT_MODES*/`), now in the text of `/app.js` and not in the page.

## Reference implementation

- Closest existing pattern: the page block of `server.mjs` (`// ---------- page ----------`: `UI_DIR`, `uiFile()`, `fill()`, `ICON_URI`, `PAGE`), which reads the page files once at startup and serves them; and the route table of plan 1 (`ROUTES`, `findRoute()` and `routeProblems()` in `apps/dashboard/router.mjs`, `.plans/20261205-210714-dashboard-route-table.md`). For a pure module with its own test file: `apps/dashboard/plan-tree.mjs` and `apps/dashboard/test/plan-tree.test.mjs`.
- Files read end to end: the page block of `apps/dashboard/server.mjs`; the request handler of `server.mjs` (from `const json =` to the `/api/insights` branch); `apps/dashboard/page/page.html`; the `// --- insights math ---` block of `apps/dashboard/page/app.js`; the route table plan; `apps/dashboard/test/plan-tree.test.mjs` (header); the `insMath()` helper, the `pageBlock()` helper and the tests "an answer still arriving…", "the page: app.js parses as a whole" and "the page: the quality panels draw their bars…" of `test/dashboard.test.mjs`; the title bar and hook tests of `apps/plans-mac/test/build.test.mjs`; `headerScript` in `apps/plans-mac/src/main.swift`.
- Mirror:
  - `PAGE` (filled once at startup) → `APP_JS` (the filled text of `app.js`) and `PAGE_MODULES` (a `Map` of file name → text of `page/js/*.js`), both filled once at startup.
  - the `'/'` row of `ROUTES` → the `'/app.js'` row and the `'/js/<file>'` rows (`GET`).
  - `test/plan-tree.test.mjs` (imports the module, `node:test`) → `test/insights-math.test.mjs`.
  - the `insMath()` helper (cuts the block out of the served page) → `import * as m from '../page/js/insights-math.js'`.
- Deviations: the `'/js/<file>'` rows come from a directory read at startup and not from a literal list — so a new module needs no server change; `routeProblems()` still checks them (a duplicate path stops the server).

## Affected files

- `apps/dashboard/page/js/insights-math.js` — new: the `// --- insights math ---` block of `app.js`, each top-level name exported.
- `apps/dashboard/page/app.js` — modified: the insights math block is gone; one `import { … } from './js/insights-math.js';` line at the top; the ✕ button of the side pane bound with `addEventListener`.
- `apps/dashboard/page/page.html` — modified: `<script><!--@JS--></script>` → `<script type="module" src="/app.js"></script>`; the ✕ button gets `id="logClose"` and loses `onclick`.
- `apps/dashboard/server.mjs` — modified: the page block moves above `ROUTES`; `APP_JS`, `PAGE_MODULES` and `sendJs()`; `PAGE` no longer inlines `app.js`; the `/app.js` and `/js/<file>` rows of `ROUTES`.
- `apps/dashboard/test/insights-math.test.mjs` — new: the 13 `insMath()` tests that read no page text, moved, with an import.
- `apps/dashboard/test/dashboard.test.mjs` — modified: the 13 moved tests and the `insMath()` helper are removed; the 2 `insMath()` tests that also read the page text stay and take the math from the import; the quality panels test takes the math from the import; the other reads of `await get('/')` (25 after step 7) read the page shell and `/app.js` together (`pageText()`); the "parses as a whole" test also checks `page/js/*.js`; a check that `scripts/docs-media.mjs` calls no page function; new end-to-end cases.
- `scripts/docs-media.mjs` — modified: opens the launcher drawer through ⚙ Settings and its `[data-lset]` button, not `openLauncherSetup()`; waits for the page's poll, not `refresh()`.
- `apps/dashboard/AGENTS.md` — modified: the rule "`page/app.js` holds no literal HTML comment mark" is replaced by a rule on page modules.
- `docs/roadmap.md` — modified: Architecture → **Page**; the parent plan line names plan 4.
- `docs/plans-dashboard.md` — modified: "After editing the dashboard code" names `page/js/`.
- `AGENTS.md` (root) — modified: the Layout row of `apps/dashboard/page/` names `page/js/`.
- `changelog.d/20261206-dashboard-page-modules.yaml` — new: internal entry.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| the insights math functions and constants (`pageFromUrl`, `INS_PRESETS`, `insSpan`, … `insReverts`) | `apps/dashboard/page/js/insights-math.js` | named exports, one per top-level name | `page/app.js` (`import { … } from './js/insights-math.js';`, the names that `app.js` uses), `test/insights-math.test.mjs` and `test/dashboard.test.mjs` (`import * as insM from '../page/js/insights-math.js'`) | none |
| `APP_JS`, `PAGE_MODULES`, `sendJs()` | `apps/dashboard/server.mjs`, page block | not exported | the `/app.js` and `/js/<file>` rows of `ROUTES` | `ROUTES` |
| the `/app.js` and `/js/<file>` rows | `ROUTES` in `server.mjs` | not exported | `findRoute()` in the request handler | `ROUTES`; checked by `routeProblems()` at startup |

## Breaking changes

- **The HTML of `GET /`, `/insights`, `/dashboard`** no longer holds the page script. Consumers: the page harnesses of `test/dashboard.test.mjs` that cut code out of `await (await get('/')).text()` (28 such fetches, `grep -c "await get('/')).text()" apps/dashboard/test/dashboard.test.mjs`) — steps 7 and 8 point them at the shell plus `/app.js` (`pageText()`), or delete the one in `insMath()`. Shipyard loads the page URL and calls only `window.dashboard` (no change). No other caller reads the page text (`grep -rn "get('/')" apps test scripts`).
- **The text of `app.js`** loses the insights math block. Consumers: `insMath()` and the quality panels test in `test/dashboard.test.mjs` (steps 6 and 7). `test/watch.test.mjs`, `test/pr-update.test.mjs` and `apps/plans-mac/test/build.test.mjs` read other parts of `app.js` from disk and do not change.
- **`app.js` runs as a module:** strict mode, its top-level names are no longer globals of the window. Its syntax already passes the module parser: the test "the page: app.js parses as a whole" runs `node --check` on it, and `package.json` has `"type": "module"`, so Node parses it as a module today. The outside readers of a top-level name are the inline `onclick="closeLog()"` (step 5) and two `Runtime.evaluate` expressions of `scripts/docs-media.mjs` (`openLauncherSetup('billing-service')`, `refresh()`; also step 5). Shipyard's `headerScript` reads only DOM nodes and CSS sizes (`apps/plans-mac/AGENTS.md`). Module scripts run deferred, after the document is parsed; today the classic script is the last element of the page, so the order of start does not change.

## Overlap with the route table (#60, running now)

- This plan adds rows to `ROUTES`, which the route table plan creates: hence the `- **Waits for**:` line. Before that merge, `server.mjs` has no `ROUTES`.
- Both plans edit `apps/dashboard/test/dashboard.test.mjs` (other tests), `apps/dashboard/AGENTS.md` (#60 adds the rule "A new endpoint is one row of `ROUTES`"; this plan replaces another rule) and the same "Split the dashboard monolith" line of `docs/roadmap.md` (#60 marks plan 1 built). This plan starts from `origin/main` after #60, so it edits the merged text.
- Step 2 moves the page block of `server.mjs` (`// ---------- page ----------`, below the request handler today) above `ROUTES`, because the new rows read `PAGE_MODULES` at startup and a `const` read before its line fails. #60 does not change the page block.

## Steps

1. Create `apps/dashboard/page/js/insights-math.js`: a header comment ("The sums of the Insights page. Pure functions (no document, no localStorage). `page/app.js` and `test/insights-math.test.mjs` import them."), then the text of `app.js` from `// --- insights math ---` to `// --- end insights math ---` (both lines excluded), with `export` before each top-level `function`, `const` and `let`. The file has no `import`. Run `node --check apps/dashboard/page/js/insights-math.js`.
2. In `apps/dashboard/server.mjs`, move the page block (the `// ---------- page ----------` comment, `UI_DIR`, `uiFile`, `fill`, `ICON_URI`, `PAGE`) unchanged to directly above `ROUTES`. Every value it reads (`QA_PORT`, `CHAT_MODES`, `BOOT`, `RINGS`, `LEAD_SLUG`) is declared above that place (`grep -nE "^const (QA_PORT|CHAT_MODES|BOOT|RINGS)\b" apps/dashboard/server.mjs`). Run `node --check apps/dashboard/server.mjs` and `node --test apps/dashboard/test/dashboard.test.mjs` (nothing changes yet).
3. In the page block of `server.mjs`:
   - Add `const APP_JS = fill(fill(fill(fill(uiFile('app.js'), '/*@CHAT_MODES*/[]', …), "/*@BOOT*/''", …), '/*@RINGS*/{}', …), "/*@LEAD_SLUG*/'lead'", …);` with the same four values (and the `LEAD_SLUG` comment) that `PAGE` fills today.
   - Add `const PAGE_MODULES = new Map(readdirSync(path.join(UI_DIR, 'js')).filter((f) => /^[a-z0-9-]+\.js$/.test(f)).sort().map((f) => [f, uiFile(path.join('js', f))]));`.
   - Add `const sendJs = (res, text) => { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(text); };`, with a doc comment (a module script runs only with a JavaScript MIME type; `no-cache` so the browser asks again after a restart).
   - Change `PAGE` to fill only `{{QA_PORT}}` and `{{ICON}}` and the CSS (`<!--@CSS-->`); remove the `<!--@JS-->` fill and the four marks that move to `APP_JS`.
   - Change the comment above `UI_DIR` to the current state: `page.html` is the shell with the CSS inlined; `app.js` and the files of `page/js/` are browser modules, read once at startup and served at `/app.js` and `/js/<file>`.
4. In `ROUTES` of `server.mjs`, directly after the `'/dashboard'` row, add `{ method: 'GET', path: '/app.js', handler: ({ res }) => sendJs(res, APP_JS) }` and `...[...PAGE_MODULES].map(([f, src]) => ({ method: 'GET', path: '/js/' + f, handler: ({ res }) => sendJs(res, src) }))` (`src`, not `text`: `text` is a response helper of `server.mjs`). Before this step, open the merged `ROUTES` and `apps/dashboard/router.mjs` on the base branch and use the row and handler form that is there (this plan cites it from the route table plan; one argument `c`). Run `node --check apps/dashboard/server.mjs`.
5. In `apps/dashboard/page/page.html`, change the last line to `<script type="module" src="/app.js"></script>`, and change `<button onclick="closeLog()">✕ close</button>` to `<button id="logClose">✕ close</button>`. In `apps/dashboard/page/app.js`, directly below `function closeLog() { … }`, add `byId('logClose').addEventListener('click', () => closeLog());` (as `backBtn` is bound next to it). In `scripts/docs-media.mjs`: replace `await b.js(\`openLauncherSetup('billing-service')\`);` with a click on `#settingsbtn`, `b.waitFor('#logbody [data-lset="billing-service"]')` and a click on it (the "⚙ Edit launchers" button that the Settings drawer draws for that project; `#logbody` because the setup guide draws another `[data-lset]` button). The launcher drawer then shows "‹ Back" (to Settings) in its header, so the screenshot `plans-dashboard-launchers-<theme>.png` gets that button the next time the owner runs the script; this is expected. In the "first finish" `b.until(…)`, drop `refresh(), ` and change the comment above it to "the page polls every 5 s; until() waits up to 10 s".
6. In `apps/dashboard/page/app.js`, delete the lines from `// --- insights math ---` to `// --- end insights math ---` (both included), and add at the top of the file one comment line (the page modules live in `page/js/`, and `app.js` imports them), then the line `import { <names> } from './js/insights-math.js';` with every export of `insights-math.js` that the rest of `app.js` uses (find each with `grep -n "\b<name>\b" apps/dashboard/page/app.js`; an unused name stays out). The tests find this line by its text (`from './js/insights-math.js'`), not by its line number. Run `node --check apps/dashboard/page/app.js`.
7. Create `apps/dashboard/test/insights-math.test.mjs` (header comment and run command as `test/plan-tree.test.mjs`). Of the 15 tests of `test/dashboard.test.mjs` that call `insMath()` (from "the page: pageFromUrl picks Insights or the Dashboard…" to the `insReverts` test), move into it, unchanged in their asserts, the 13 that read no page text, with the `INS_NOW`, `daysAgo` and `insRun` helpers they use. Replace `const m = await insMath();` with `const m = insM;` (and `const { pageFromUrl } = insM;`), where `import * as insM from '../page/js/insights-math.js';` is at the top. The 2 tests that also read the page text stay in `test/dashboard.test.mjs`: "the page: insWeekStart and insBuckets…" (it reads `page` after `insMath()`) and "the page: a project that is only in the run log gets a hue…" (it reads `PROJ_HUES` and `insLook()` from the page). In both, `const m = insM;` with the same import at the top of `dashboard.test.mjs`, and `page` from `pageText()` (add that helper now, as the first bullet of step 8 says). Delete `insMath()` and the moved tests from `test/dashboard.test.mjs`; keep `INS_NOW`, `daysAgo` and `insRun` there only when a test that stays still uses them. Run `node --test apps/dashboard/test/insights-math.test.mjs`.
8. In `apps/dashboard/test/dashboard.test.mjs`:
   - The helper (added in step 7) is `const pageText = async () => (await (await get('/')).text()) + '\n' + (await (await get('/app.js')).text());` next to `pageBlock()`, with a comment (what the browser gets: the page shell, then the page script served at `/app.js`, in the same order as the inlined page of before).
   - Change each of the 25 `await (await get('/')).text()` reads that are left after step 7 (28 today; step 7 deletes the one in `insMath()` and changes the 2 in the kept insights tests) to `await pageText()`. A harness that cuts JavaScript finds it as before, a harness that checks the HTML shell finds it as before, and a negative assert (`assert.doesNotMatch(page, …)`, for example `/pagemenu|popovertarget="pagemenu"/` in "the page: the Ship | Stats switch…") still covers both texts, so no assert gets weaker. The only exceptions are the new `page modules:` cases, which read `/` and `/app.js` one at a time.
   - In "the page: the quality panels draw their bars, the note and the empty texts", use the `insM` import that step 7 added at the top of the file (do not add a second one: a duplicate import is a SyntaxError), drop the `pageBlock(page, '// --- insights math ---', …)` part, and give `insRounds`, `insFindings`, `insReverts` and `insHave` (and any other math name the panel functions read) to the `new Function` as parameters with the values of `insM`.
   - In "the page: app.js parses as a whole", also run `node --check` on each `page/js/*.js` file.
   - Add `test('docs media script calls no page function', …)`: read `scripts/docs-media.mjs` as text; it has no `openLauncherSetup(` and no `refresh(` (page functions are not globals of a module page).
   - Add the cases of **Tests → End-to-end tests**.
   Run `node --test apps/dashboard/test/dashboard.test.mjs` alone (`apps/dashboard/AGENTS.md`).
9. In `apps/dashboard/AGENTS.md`, replace the rule "**`page/app.js` holds no literal HTML comment mark.** …" with two rules:
   - "**A page section is a module in `page/js/`.** `page/app.js` is the entry module; it imports each file of `page/js/` with a relative path (`./js/<file>.js`). The server reads them once at startup and serves each file of `page/js/` whose name matches `^[a-z0-9-]+\.js$` at `/js/<file>` (a new file needs no server change, only a restart). A module uses `export`, is a pure section when it can be, and gets its own test file that imports it. A page function is never a global: bind buttons with `addEventListener`, not `onclick=`, and a script that drives the page clicks its buttons. Example: `page/js/insights-math.js` and `test/insights-math.test.mjs`."
   - "**A harness that cuts code out of `app.js` declares every global it reads.** Example: `let CUR_PR_IMG = null;` with `inline()` in `test/dashboard.test.mjs`." (the part of the old rule that is still true).
10. In `docs/roadmap.md`, Architecture → **Page**: change "(`page.html`, `app.js`, `app.css`), inlined into one page by the server" to say that the server inlines `app.css` into `page.html`, and that `app.js` and the section modules in `page/js/` are browser modules that the page loads from the server. In Parent plans → **Split the dashboard monolith**, add "plan 4 (the page loader and the insights math module, `.plans/done/20261206-153220-dashboard-page-modules.md`) is built" in the form of the other plan entries of that line, and take plan 4 out of the "not written yet" part of that line (today: "plans 2 to 5 are not written yet"; name only the plans that still have no file).
11. In `docs/plans-dashboard.md`, "After editing the dashboard code": change "(`page.html`, `app.css`, `app.js`)" to "(`page.html`, `app.css`, `app.js` and the modules in `page/js/`)". In the root `AGENTS.md`, Layout table, change the `apps/dashboard/page/` row to "The dashboard page (page.html, app.js, app.css) and its section modules (`page/js/`)".
12. Add the release note with `/changelog-entry`: `changelog.d/20261206-dashboard-page-modules.yaml`, `kind: changed`, `audience: internal`, `scope: dashboard`. The summary says that nothing changes for the user, that the page script now loads from `/app.js` and `/js/`, and that after the pull the owner runs `pgrep -fl chat-relay.mjs`, restarts with `npm run restart` only when the live chats run under the relay, and reloads the page.

## Tests

### Unit tests

In `apps/dashboard/test/insights-math.test.mjs` (`node:test`, `node:assert/strict`):

- The 13 moved insights math tests, unchanged in their asserts, now against the imported module (they fail when an export is missing: `insM.<name>` is `undefined`).
- `insights-math.js` uses no `import`, `document`, `window` or `localStorage` in its code: read the file as text, remove the `/* … */` comments and the `//` line comments first (its header and the `insFilter` doc comment name `localStorage`), then the rest has no `import` statement and no `\bdocument\b`, `\bwindow\b` or `\blocalStorage\b`. The section stays pure, so the test runs it outside the page.
- Each export of `insights-math.js` that `app.js` uses outside its import line is in the import line of `app.js` (read both files as text; a name of `Object.keys(insM)` that matches `\b<name>\b` in `app.js` after the import line must be in the import list). Without this, a missing import fails only in the browser, when the Insights page draws.
- `app.js` no longer declares any name that `insights-math.js` exports (a second declaration is a SyntaxError in a module).

### End-to-end tests

In `apps/dashboard/test/dashboard.test.mjs`, top-level `test('page modules: …')` cases against the test dashboard of the file:

- `GET /` → 200; the HTML has `<script type="module" src="/app.js"></script>`, has no `<!--@JS-->` and no `<!--@CSS-->`, and has no `window.dashboard =` (the script is no longer inline). The same for `/insights` and `/dashboard`.
- `GET /app.js` → 200, `content-type` `text/javascript; charset=utf-8`, `cache-control` `no-cache`; the body has `window.dashboard = {`, has no `/*@BOOT*/''`, `/*@RINGS*/{}`, `/*@LEAD_SLUG*/` or `/*@CHAT_MODES*/[]` mark, and its `PAGE_BOOT` line holds a filled boot id (`/const PAGE_BOOT = "\d+-\d+";/`).
- `GET /js/insights-math.js` → 200, the same two headers, and the body is the text of the file on disk.
- Every relative import of `app.js` and of each `page/js/*.js` file (`from './js/<f>.js'`, `from './<f>.js'`) resolves to a path that the server answers with 200 (each module that the browser will ask for is served).
- `GET /js/nope.js` → 404; `GET /page.html` → 404; `POST /app.js` with `{}` → 404 (a GET row).
- `GET /js/../server.mjs` and `GET /js/%2e%2e/server.mjs`, sent with the `raw()` helper (`fetch` cleans up the path before it sends it, so it cannot send these) → 404 for both (the server's `new URL()` treats `..` and `%2e%2e` as a step up, so both become `/server.mjs`, which has no row).
- `page.html` and `app.js` have no inline `on…=` handler (the `grep -nE` pattern of **Decisions taken for the owner**, as a regex over both files): a module function is not a global.
- `GET /app.js` with `Origin: https://evil.example` (sent with the `raw()` helper, as "refuses requests from other websites…") → 403.
- The whole existing `dashboard.test.mjs` passes, with the page reads of steps 7 and 8 on `pageText()` (the shell plus `/app.js`).
- "docs media script calls no page function" (step 8): `scripts/docs-media.mjs` has no `openLauncherSetup(` and no `refresh(`.

### Harness constraints

- `node --test` has no browser: it cannot prove that the module graph runs (a name that `app.js` uses but does not import gives a ReferenceError only in the browser, and only when that code runs). `node --check` proves only the strict-mode syntax; a strict-mode error at run time (for example an assignment to an undeclared name) shows only in the browser. The import test of the unit tests covers the insights names; the browser test covers the rest (the console must stay free of errors on the Dashboard and on Insights).
- `app.js` touches `document` at its top level, so a Node test cannot import it; the tests read it as text, as they do today.
- `scripts/docs-media.mjs` needs Chrome and writes the screenshots of `docs/`, so no test runs it; the text check of step 8 proves that it calls no page function, and its two changed lines are plain DOM clicks and waits.
- Shipyard (`WKWebView`) is not in the test harness; `apps/plans-mac/test/build.test.mjs` keeps checking the `window.dashboard` hooks in the text of `app.js`.

### AI output

None. No line is about text an AI model writes.

## Browser test

- Routes: `/dashboard` (the plan list loads, a plan opens with its plan text and its log; the side pane ✕ close button closes the log), `/insights` (every panel draws; the period button: pick "Last 7 days", then step back with the arrow; the project filter), the 🔭 Scout and ☑ Checklist drawers (open and close with ✕), ⌘K palette, Settings (open only).
- Siblings: every other `closeLog()` path (the Scout and Fleet header buttons toggle the pane; Esc closes it), as the ✕ button changed from `onclick` to a listener.
- Same in every place: None. No line says that one behavior holds in several places.
- Widths: 1440 px and 390 px with touch for `/dashboard` and `/insights`.
- Account and data: follow `~/.claude/browser-usability-test/projects/plans-dashboard/notes.md` (no accounts, no login). Run the new code as a test dashboard on a free port with a made-up HOME and one made-up project (as the route table plan does: `DASH_NO_SUMMARY=1 DASH_NO_OPEN=1 DASH_WATCH_MS=0`, free `DASH_PORT` and `QA_REPORTS_PORT`); block `POST /api/launch*` and `POST /api/registry` with `page.route`. Stop it by its PID.
- What to compare: old code against new code on the same made-up data, as the route table plan does: copy the fixture folder (HOME + project) twice with `cp -R`, write each copy's registry `root` to its own project, run the old code (a `git worktree` of `origin/main`) on the first copy and this worktree on the second, each on its own free ports. Screen by screen: the same layout and panels, the same values and period texts on Insights. The real app on `http://127.0.0.1:4899` gets only one read-only look, as the visual baseline; its data differs, so its values are not compared. On the new one, the network log has `/app.js` and `/js/insights-math.js` with status 200 and type `text/javascript`, and the console has no error (no `ReferenceError`, no "Failed to load module script"). Nothing on the screen must differ.

## How to verify

```bash
node --check apps/dashboard/page/app.js
node --check apps/dashboard/page/js/insights-math.js
node --test apps/dashboard/test/insights-math.test.mjs
node --test apps/dashboard/test/dashboard.test.mjs
node --test apps/dashboard/test/watch.test.mjs
node --test apps/dashboard/test/pr-update.test.mjs
node --test apps/plans-mac/test/build.test.mjs
grep -n "type=\"module\" src=\"/app.js\"" apps/dashboard/page/page.html
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```

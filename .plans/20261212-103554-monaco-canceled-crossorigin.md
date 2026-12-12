# Plan: Files changed — load Monaco with crossorigin, then hide only its "Canceled" errors

- **Base**: main
- **Tickets**: orangeGoran/claude-config#208
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

When a plan opens in Files changed, the page shows "Canceled" page errors from Monaco (ticket #208: 4 to 6 on a plan with a PR). After this plan, the same steps give 0 "Canceled" page errors, and every other error (also every other Monaco error) still shows.

The first plan (`.plans/done/20261212-015601-files-changed-monaco-canceled.md`, PR #218) reproduced the error but could not hide it: the browser mutes it. This plan removes that block first (Monaco loads with `crossorigin="anonymous"`), then adds the narrow guard of the first plan.

## Context

- Parent plan sections: none (a from-pipeline defect, not a roadmap item).
- What PR #218 found (its run report `.plans/auto-runs/20261212-015601-files-changed-monaco-canceled.md`, Step 1 and Open items):
  - Step 1 did reproduce on a fixture plan with no PR (local files mode, `/api/local-file`): 1 "Canceled" unhandled rejection per load of a file of about 5000 lines, `name` and `message` both `Canceled`, top frame in `…/monaco-editor@0.52.2/min/vs/editor/editor.main.js` (`workerWithSyncedResources`).
  - The guard could not see it. `loadMonaco()` in `apps/dashboard/features/pr/monaco.js` adds the CDN `loader.js` with no `crossorigin`, and the AMD loader adds `editor.main.js` the same way. Chromium mutes errors of such cross-origin scripts: no `unhandledrejection` or `error` event reaches a page listener.
  - A probe that forced `crossOrigin = 'anonymous'` on every script tag let the event reach the page listener, and the page-error count went to 0.
  - The rule "A page listener cannot see an error of a CDN script" in `apps/dashboard/AGENTS.md` records this.
- Why a second reproduction: the ticket saw 4 to 6 errors on a plan with a GitHub PR (the browser test of PR #207); the fixture of PR #218 had no PR and saw 1. PR files mode reads the whole file with `/api/pr-file` and the diff with `/api/pr-diff`, and paints more often. Step 1 measures the count, the shapes and the script of each top frame in that mode, so the fix covers every "Canceled" that the ticket sees, not only the one of local mode.
- How Monaco's loader adds a script (read from the public CDN file `monaco-editor@0.52.2/min/vs/loader.js`): it makes the element with `document.createElement("script")`, sets `async`, `type` and `src` (and `nonce` when `cspNonce` is set), and then calls `document.getElementsByTagName("head")[0].appendChild(script)`. Its config has no crossorigin option (only `trustedTypesPolicy` and `cspNonce`). The browser starts the fetch when the element is put into the document, so a `crossOrigin` set inside a wrapper of that `appendChild` call, before the real call, applies to the fetch.
- jsDelivr answers with `access-control-allow-origin: *` (checked with `curl -s -o /dev/null -w "%{http_code} %header{access-control-allow-origin}"` on a Monaco file of the same version: `*`), so a CORS load works.
- Mermaid is not affected: `page/js/mermaid.js` loads it with `import()`, and the browser always fetches module scripts in CORS mode, so their errors are not muted. Monaco's `loadMonaco()` is the only `createElement('script')` in `apps/dashboard/page` and `apps/dashboard/features` (`grep -rn "createElement('script')" apps/dashboard/page apps/dashboard/features`). The AGENTS rule names Mermaid too; step 6 corrects that line.
- Old data: none; the change is page-only and stores nothing.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Reproduce on a merged public PR of this repo: PR #207, through a fresh clone of the public repo.** The fixture is a throwaway HOME whose registry has one project: a `git clone --depth 1` of `https://github.com/orangeGoran/claude-config` (this repo, public). In that clone, `.plans/done/20261211-172344-dashboard-icon-bar.md` has the slug of PR #207 (head branch `auto/20261211-172344-dashboard-icon-bar`, state MERGED, 24 files: `gh pr view 207 --json files,headRefName,state`), so the dashboard's PR list (`refreshPrList()` in `apps/dashboard/routes/gh-lists.mjs`, the `auto/<slug>` key of `byBranch`) gives the plan its PR, and `prOf()` in `apps/dashboard/routes/project-runs.mjs` attaches it to the done plan too. Reason: PR #207 is the PR on which the ticket saw 4 to 6 errors; the repo is public, so the fixture holds no private data, and no PR has to be made for the test. The shallow clone does not have the PR's head commit at first, so the first `/api/pr-file` reads go to GitHub (`gh api …/contents/…`), the real PR files path.
- **gh in the throwaway HOME uses the owner's existing login, never a copied token.** The test dashboard starts with `GH_CONFIG_DIR=<real HOME>/.config/gh` (the server passes `process.env` to `gh` through `ENV` in `apps/dashboard/server.mjs`), and `<test home>/Library/Keychains` is a symlink to the real `~/Library/Keychains`, as the AGENTS rule "A real claude under a throwaway HOME needs the keychain" says. No token goes into a command line, a file or the run report. Reason: a token in a command line ends up in the run log.
- **Load the Monaco scripts with crossorigin by a wrapper of the head's appendChild, not by our own script tags only.** `loadMonaco()` sets `crossOrigin = 'anonymous'` on its own `loader.js` tag, and before that it calls a new `corsMonacoScripts(head, base)`, which replaces `appendChild` on that one head element (an own property of the instance, not `Node.prototype`) by a function that sets `crossOrigin = 'anonymous'` on a script element whose `src` starts with `base + '/'` and then calls the real `appendChild`. Every other node goes through unchanged. Reason: the loader also adds scripts later (the language modules, for example `vs/basic-languages/…` and `vs/language/typescript/tsMode.js`); a script tag of our own for `editor.main.js` would cover only that one file. The loader calls `document.getElementsByTagName("head")[0].appendChild`, which is the same element as `document.head`.
- **Re-add the narrow guard of the first plan, with a stricter stack match.** `isMonacoCancel(reason)` is true only for an `Error` with `name === 'Canceled'`, `message === 'Canceled'` and a string `stack` whose first frame line holds the Monaco CDN base (`MONACO + '/'`). Reason: the first plan's design was validated; the first-frame rule (a validation finding of round 1) keeps visible a page error that only passes through Monaco lower in its stack. The first plan's run saw the top frame in `editor.main.js`, so the rule matches the real error.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/features/pr/monaco.js`, a page file. The pipeline run works in a worktree, so its report lists `npm run restart` under Open items for after the merge.
- **No npm dependencies.** No package added. Monaco still loads from the CDN; the change adds only an attribute and browser built-ins (`addEventListener`, `preventDefault`).
- **Public repo: no private data.** The fixture is a clone of this public repo and its public PR #207. The throwaway HOME, the registry entry and the paths stay in the run's scratch folder; the run report names the PR number and the counts, not the real HOME path. No token is written anywhere (see Decisions).
- **Global rules affect every project.** Not touched: no change to the root CLAUDE.md or `skills/`.
- **Never stop processes by name.** Step 1 and the browser test start a test dashboard in the background and stop it by its task id or PID, never by name.
- **Tests for logic changes.** New unit tests in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` for `corsMonacoScripts()`, `isMonacoCancel()` and `watchMonacoCancel()`.
- **Docs: current state only.** The rule line "A page listener cannot see an error of a CDN script" in `apps/dashboard/AGENTS.md` is rewritten to the new current state; no history.

## Contracts

None. The page module gets new exports (corsMonacoScripts, isMonacoCancel, watchMonacoCancel), used only inside `monaco.js` and by its test. No endpoint changes.

## Reference implementation

- Closest existing pattern: the Monaco module tests in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` (the helper `loadMonacoModule()` and the test "saveClosedGroups saves the folded groups as main.js reads them, and never throws"), which import `features/pr/monaco.js` with a stub `ResizeObserver` and call a small exported helper with a fake object. The guard design comes from the first plan (`.plans/done/20261212-015601-files-changed-monaco-canceled.md`, steps 2 and 3, and its unit tests), which was validated and then removed by its step-1 blocked branch.
- Files read end to end: `apps/dashboard/features/pr/monaco.js` (`loadMonaco()`, `saveClosedGroups()`, the fetch of `/api/pr-file` and `/api/local-file` in `drawFilesView()`), `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` (the Monaco tests), `apps/dashboard/features/pr/routes.mjs` (`/api/pr-file`, `localPrFile()`, `localPrDiff()`), `apps/dashboard/routes/gh-lists.mjs` (`listPrs()`, `refreshPrList()`, `prsFor()`), `apps/dashboard/routes/project-runs.mjs` (`listPlans()`, `prOf()`), `apps/dashboard/page/js/pr/tabs.js` (`localOnly()`, `prTabs()`).
- Mirror: `saveClosedGroups(groups, getStore)` with a fake store → `corsMonacoScripts(head, base)` with a fake head, and `watchMonacoCancel(win)` with a fake window; the test helper `loadMonacoModule()` → the new tests.
- Deviations: `corsMonacoScripts()` and `watchMonacoCancel()` take the head and the window as parameters, while the rest of the module reads `document` and `window` directly. Reason: Node has no DOM, and the tests pass fakes.

## Affected files

- `apps/dashboard/features/pr/monaco.js` — modified: new exported corsMonacoScripts(head, base), isMonacoCancel(reason) and watchMonacoCancel(win); loadMonaco() calls watchMonacoCancel(window) and corsMonacoScripts(document.head, MONACO), and sets crossOrigin on its own loader.js tag.
- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — modified: new tests for the three helpers and a source check of loadMonaco().
- `apps/dashboard/AGENTS.md` — modified: the rule line about CDN script errors describes the new current state.
- `changelog.d/20261212-monaco-canceled-crossorigin.yaml` — new: the changelog entry.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `monaco.js` is already in `page` of the `pr` entry of `apps/dashboard/features/index.mjs`; `main.js` gets its exports through `FEATURE_PAGES.pr` (`page/js/features.js`). The new exports are used only inside `monaco.js` and by its test, so `main.js` needs no new name.

## Breaking changes

None. `drawFilesView`, `initMonaco`, `monoTheme` and `saveClosedGroups` keep their signatures. Consumers checked: `apps/dashboard/page/js/main.js` (through `FEATURE_PAGES.pr`), `features/pr/diff.js`, `features/pr/not-pushed.js`, `features/pr/selected-lines.js`, `test/chat-pr-checklist-modules.test.mjs`.

## Steps

1. Reproduce on the old code in PR files mode (this step runs before any code change, so its numbers are the "old" side of the browser test). Write the fixture and flow scripts in the run's scratch folder (outside the repo), as the first plan's run did: the fixture script uses only Node built-ins; the browser flow uses the Playwright of the browser-usability-test skill (its scripts in `~/.claude/skills/browser-usability-test/scripts/` have run allow rules in `RUN_EXTRA_ALLOW`). The first plan's run ran its own scratch scripts the same way (`setup.mjs`, `flow.mjs`, `flow-cdp.mjs` in its scratch folder, named in its log `.plans/auto-runs/20261212-015601-files-changed-monaco-canceled.log`), so a headless run can run them. When the run refuses such a script (a permission denial), stop as blocked: write "fixture script refused: <the denied command>" under Open items and do not go on to step 2.
   - Fixture: a throwaway HOME with `.claude/pipeline-projects.json` = `{ "projects": [{ "name": "cc-public", "root": "<throwaway>/cc-public" }] }`, where `<throwaway>/cc-public` is made with `git clone --depth 1 https://github.com/orangeGoran/claude-config <throwaway>/cc-public` (run by the Node script with `execFileSync`). Make `<throwaway home>/Library` and a symlink `<throwaway home>/Library/Keychains` → the real `~/Library/Keychains`.
   - Start a test dashboard in the background (Bash `run_in_background`) on a free port: `DASH_PORT=<free port> GH_CONFIG_DIR=<real HOME>/.config/gh HOME=<throwaway home> DASH_NO_OPEN=1 DASH_NO_SUMMARY=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (`DASH_NO_SUMMARY=1`: with the linked keychain, `claude` is logged in, and the server would summarize every open plan of the clone at start, as `enqueueMissingSummaries()` does; every test harness sets it, for example `test/dashboard-helpers.mjs`. `DASH_PORT=` must come first: the run allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` of `.claude/scripts/auto-pipeline.sh`).
   - Before any click, read its `/api/state` and check that every project root there is in the test's own folder (rule "A test dashboard proves it is its own before it writes" of `apps/dashboard/AGENTS.md`). Then wait until the done plan `20261211-172344-dashboard-icon-bar` of `cc-public` has `pr.number === 207` (the PR list loads in the background; retry `/api/state` for up to 60 s). No PR after 60 s: when the PR list loaded with no error and PR #207 is not in it (it is no longer in the newest 200 PRs that `listPrs()` reads), retry once in the same run with the newest merged `auto/` PR whose done plan is in the clone and that changes a file of 1000 lines or more (write its number), and use that PR in place of PR #207 in every later step. In every other case (the gh error of `/api/state`: gh not logged in, offline, rate limited), or when the retry also gets no PR, stop the step as blocked: write the cause in the run report, do not go on to step 2, and list "#208 not reproduced in PR files mode: <reason>" under Open items.
   - In headless Chromium at 1440 px, open the dashboard, open the plan, and open Files changed. The three paths below come from `gh pr view 207 --json files` (the insights test moved to `features/insights/` after PR #207's plan was written; its plan text still names the old path). Open `apps/dashboard/page/js/main.js` (the largest file of PR #207; write its line count at the PR head, taken from the text of its `/api/pr-file` answer), then `apps/dashboard/page/js/shell/base.css`, then `apps/dashboard/features/insights/dashboard-insights.test.mjs`. While each diff computes, click Side by side / One column and Changes only / Whole file once each.
   - Log each page error (Playwright `pageerror`) and, through CDP (`Runtime.exceptionThrown`), each muted exception, with its event type, `name`, `message` and the URL of its top stack frame. Also log each `/api/pr-file` and `/api/pr-diff` request and its status.
   - Write the result in the run report: the count of "Canceled" errors, the script file of each top frame (for example `vs/editor/editor.main.js` or `vs/language/typescript/tsMode.js`), the count of `/api/pr-file` requests, and the clicks used.
   - Stop the test dashboard by its task id (or its PID), never by name; keep the fixture for steps 5 and the browser test.
   - Confirmed: 1 or more "Canceled" errors, each with `name` and `message` `Canceled` and a top frame under the Monaco CDN base → go on with step 2.
   - Another shape in PR files mode: any "Canceled" error that is wrapped, has another message, or has a first frame outside the Monaco CDN base → the guard of step 3 cannot hide it. Do not widen the match and do not guess. Stop: skip steps 2 to 8, write each observed shape (name, message, first frame) under Open items ("#208: an unexpected Canceled shape in PR files mode, needs a new decision"), and end the run with nothing to commit.
   - 0 "Canceled" errors in PR files mode → repeat the reproduction once in local files mode with the first plan's fixture shape (a made-up project, a worktree with a modified file of about 5000 lines). When local mode confirms with the expected shape, go on with step 2 and write both results. When local mode also gives 0, or gives another shape, stop as in the bullet above ("#208 not reproduced: …").
2. In `apps/dashboard/features/pr/monaco.js`, add `export function corsMonacoScripts(head, base)` with a doc comment in ASD-STE100. It does nothing when `head` is missing or has already been wrapped (a module-level `WeakSet` of the heads it has wrapped). Else it keeps `const real = head.appendChild` and sets `head.appendChild = function (node) { … return real.call(this, node); }`, where `…` sets `node.crossOrigin = 'anonymous'` only when `node` is an object with `tagName === 'SCRIPT'` and a string `src` that starts with `base + '/'`. Every other node (a link, a style, a script of another host, a script with no src) goes through unchanged, and the return value is the real call's return value.
3. In the same file, add `export function isMonacoCancel(reason)` and `export function watchMonacoCancel(win)`, each with a doc comment in ASD-STE100. isMonacoCancel gives true only when `reason` is an `Error` with `name === 'Canceled'`, `message === 'Canceled'` and a string `stack` whose first frame line (the first line that starts with optional spaces and `at `) contains `MONACO + '/'`; a Monaco frame lower in the stack does not count. It gives false for `null`, `undefined`, a string or any other value, and never throws. watchMonacoCancel adds, once per window (a module-level `WeakSet`), an `unhandledrejection` listener that calls `e.preventDefault()` when `isMonacoCancel(e.reason)`, and an `error` listener that does the same for `e.error`. Any other reason is left alone.
4. In `loadMonaco()`, before the loader script is made: call `watchMonacoCancel(window)` and `corsMonacoScripts(document.head, MONACO)`. On the loader tag `sc`, set `sc.crossOrigin = 'anonymous'` before `sc.src`. Keep `sc.onerror = reject` and the 20 s timeout as they are (a CORS failure then shows as the existing offline fallback, the table view).
5. Check the fix in the browser before the tests: start a test dashboard on the fixture of step 1 (same command, new free port, the same own-projects check), and repeat the clicks of step 1. Expect: every Monaco script element of the page has the attribute, read from the DOM after the clicks (`page.evaluate`: every `script` element whose `src` starts with the Monaco CDN base has `crossOrigin === 'anonymous'`: `loader.js`, `editor.main.js` and each `vs/…` module the loader added); Monaco shows the diff; and 0 "Canceled" page errors. The DOM read is the check because a worker's `importScripts` loads the same CDN URLs, so a network log cannot tell them apart by URL; the worker's scripts (`…/vs/base/worker/workerMain.js` and the modules it loads) and Monaco's CSS link are not script elements of the page and stay `no-cors`, which is expected. Also check through CDP that no muted "Canceled" exception of the main world is left (each one now comes as an event that the guard handles). Write the counts in the run report. When a Monaco script element has no `crossOrigin`, fix step 2 or 4 for that case. When a "Canceled" page error is still counted: if it has the shape that step 1 confirmed (name and message `Canceled`, first frame under the Monaco CDN base), fix step 2, 3 or 4 for it; else do not widen the isMonacoCancel match, and list its shape under Open items ("#208: a Canceled error of another shape is left"). Stop the test dashboard by its task id or PID.
6. In `apps/dashboard/AGENTS.md`, rewrite the rule line "A page listener cannot see an error of a CDN script" to the current state, for example: "**A classic CDN script loads with `crossorigin="anonymous"`.** Chromium mutes the errors of a cross-origin script that loads without it: no `error` or `unhandledrejection` event reaches a page listener. `loadMonaco()` sets it on its loader tag, and `corsMonacoScripts()` sets it on each script that Monaco's loader adds; a module loaded with `import()` (Mermaid) is always CORS. Example: `loadMonaco()` in `features/pr/monaco.js`."
7. Add the tests (see Tests) to `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`, and run `node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs` (the "Test (one file)" row of `AGENTS.md`: start it in the background and wait for its notification).
8. Add the changelog entry `changelog.d/20261212-monaco-canceled-crossorigin.yaml` with `/changelog-entry` (`kind: fixed`, `audience: internal`, `scope: dashboard`), and run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

All in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`, loaded with the existing `loadMonacoModule()` helper. The Monaco error of the tests is `Object.assign(new Error('Canceled'), { name: 'Canceled', stack: 'Error: Canceled\n    at x (https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs/editor/editor.main.js:1:1)' })` (its stack holds the same CDN base as the `MONACO` constant).

- corsMonacoScripts() on a fake head (an object whose `appendChild` records the node and returns it): after the call, appending `{ tagName: 'SCRIPT', src: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs/editor/editor.main.js' }` sets `crossOrigin` to `'anonymous'`, the real `appendChild` gets the same node, and the return value is that node. Appending a script of another host (`https://example.test/x.js`), a script whose src only starts with the base text but not `base + '/'` (`…/min-other/x.js`), a script with no `src`, and a `{ tagName: 'LINK', href: … }` leaves `crossOrigin` unset and still calls the real `appendChild`. Fails on the old code: the export does not exist.
- corsMonacoScripts() twice on the same fake head wraps once: one append calls the real `appendChild` exactly once. A call with `undefined` does not throw.
- isMonacoCancel(): true for the Monaco error above. False for `new Error('boom')`; for `new Error('Canceled')` (name `Error`); for an `Error` with name `'Canceled'` and message `'Canceled by user'`; for an `Error` with name and message `'Canceled'` and a stack with no Monaco frame (`at y (http://127.0.0.1:4899/page/js/main.js:1:1)`); for an `Error` with name and message `'Canceled'` whose first frame is `at y (http://127.0.0.1:4899/page/js/main.js:1:1)` and whose second frame is the Monaco frame above (a page error that only passes through Monaco still shows); for the plain string `'Canceled'`; for `null` and `undefined` (and it does not throw).
- watchMonacoCancel() on a fake window (an object with `addEventListener` that records the listeners): an `unhandledrejection` event whose `reason` is the Monaco error gets `preventDefault()`; one with `reason: new Error('boom')` or `reason: undefined` does not. The `error` listener: an event whose `error` is the Monaco error gets `preventDefault()`; one with `error: new TypeError('x')` does not. A second call on the same fake window adds no second listener; a call on a second fake window adds its own two.
- Source check (the same kind as the existing "monaco.js reads byId and closedGroups only through ctx…" test): the text of `loadMonaco()` in `monaco.js` calls `watchMonacoCancel(window)` and `corsMonacoScripts(document.head, MONACO)` before `document.createElement('script')`, and sets `crossOrigin = 'anonymous'` on the loader tag before its `src`. Fails on the old code: none of the three is there.

### End-to-end tests

None: no endpoint changes.

### Harness constraints

The unit tests cannot load Monaco (a CDN script in a real browser), so they cannot prove that the scripts load in CORS mode, that the real "Canceled" error reaches the guard, or that `preventDefault()` hides it from the page-error count. Step 5 and the browser test prove that, on the real PR #207 in PR files mode: every Monaco script element of the page has `crossOrigin === 'anonymous'` (the DOM read of step 5), and the "Canceled" count goes from the step 1 number to 0. The browser test needs network access to GitHub and jsDelivr and a logged-in gh; step 1 has a blocked branch for a missing PR read.

### AI output

None.

## Browser test

- Routes: the dashboard page at `/` of the test dashboard with the fixture of step 1 (`cc-public`, a clone of this public repo), the done plan `20261211-172344-dashboard-icon-bar` with its PR #207, the Files changed tab; the files and clicks of step 1.
- Siblings: the same check in local files mode on a fixture plan with no PR (a made-up project, a worktree with a modified file of about 5000 lines, as the first plan's step 1): 0 "Canceled" page errors and the diff still shows. The other tabs of the plan (Plan, Run): 0 page errors.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for Files changed.
- Account and data: no sign-in. The fixture of step 1; the test dashboard starts with `DASH_PORT=<free port> GH_CONFIG_DIR=<real HOME>/.config/gh HOME=<throwaway home> DASH_NO_OPEN=1 DASH_NO_SUMMARY=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`, and before the first click every project root of its `/api/state` is in the test's own folder. Stop it by its task id or PID, never by name.
- What to compare: the old side is the step 1 result on the same fixture with the old code (the real dashboard on http://127.0.0.1:4899 is not used: it has other projects). Old: the "Canceled" count of step 1, and Monaco script elements with no `crossOrigin`. New: 0 "Canceled" page errors after the same clicks, every Monaco script element of the page with `crossOrigin === 'anonymous'` (the DOM read of step 5), the diff shows and keeps its scroll on a repaint, and a page error that does not come from Monaco still shows (the test's own script runs `page.evaluate(() => { Promise.reject(Object.assign(new Error('Canceled'), { name: 'Canceled' })); })`, with no return of the promise, so the rejection is unhandled in the page: it is counted as 1 page error).

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs
grep -n "corsMonacoScripts(document.head, MONACO)" apps/dashboard/features/pr/monaco.js
grep -n "watchMonacoCancel(window)" apps/dashboard/features/pr/monaco.js
grep -n "corsMonacoScripts" apps/dashboard/AGENTS.md
node .claude/scripts/changelog-validate.mjs --base origin/main
```

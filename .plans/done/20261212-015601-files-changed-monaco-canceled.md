# Plan: Files changed — no "Canceled" page errors from Monaco

- **Base**: main
- **Tickets**: orangeGoran/claude-config#208
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

When a plan opens in Files changed, the page shows 4 to 6 "Canceled" page errors (ticket #208). After this plan, the same steps give 0 page errors, and every other error still shows. The same change fixes two names in the same file that the module never declares: each key press that reaches the file list (also each character typed in the file search box) throws a ReferenceError page error today, and a fold of a file group is never saved, so a reload forgets it (the ReferenceError there is caught by an empty `catch`).

## Context

- Parent plan sections: none (a from-pipeline defect, not a roadmap item; `docs/roadmap.md` does not name Monaco or Files changed: `grep -n -i "monaco\|files changed" docs/roadmap.md` gives no line).
- Root cause (to confirm in step 1): `drawFilesView()` in `apps/dashboard/features/pr/monaco.js` builds the whole view again on every paint (`v.innerHTML = …`), then disposes the old diff editor and its two models (`monoEd.dispose(); monoEd.models.forEach((m) => m.dispose())`) and mounts a new one (`mountMonaco()`). When a plan opens, several paints come in a row: the "Loading VS Code's diff view…" paint, the paint after `loadMonaco()` resolves, the paint after `/api/pr-file` (or `/api/local-file`) gives the whole file, and the paints of `features/pr/diff.js` (after `loadLocal()`) and `features/pr/not-pushed.js`. Each dispose comes while the diff editor still computes its diff in the worker, so Monaco cancels that work and rejects its promise with its cancellation error (an `Error` with `name` and `message` both `"Canceled"`, which Monaco's own `isCancellationError()` also matches). No code waits on that promise, so the browser reports an unhandled rejection: one per cancelled diff, so 4 to 6 per load. A plan with no PR has fewer automatic paints (the state tick returns early in `renderLocalTab()`), but each layout click and each file switch also repaints, so step 1 makes the repaints by clicks while a large diff computes. Leaving Files changed disposes no editor in the middle of a diff, so it gives 0.
- Why the fix is at the error and not at the repaint: the full repaint is the design of the view (it keeps the scroll, the split ratio and the focus by hand). Keeping one editor alive across repaints means moving the live editor node into the new DOM on each paint, which changes the whole view. A cancelled diff is normal Monaco behavior; Monaco itself ignores these errors in its own `onUnexpectedError()`.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None.
- Old data: none; the change is page-only and stores nothing.

## Decisions taken for the owner

- **Approach: hide only Monaco's cancellation error, keep the full repaint.** A page listener calls `preventDefault()` only for a rejection (or error) whose reason is an `Error` with `name === 'Canceled'`, `message === 'Canceled'`, and a `stack` that contains the Monaco CDN base (the `MONACO` constant of `monaco.js`). An error with the same name and message that does not come from Monaco's code still shows. Reason: smallest change that the ticket asks for; keeping one editor across repaints is a larger rewrite of the view with more risk. The stack check is needed because Monaco makes some of its cancellation errors as plain `Error` objects (its `canceled()` helper), so `instanceof` cannot tell them apart.
- **Fix the two undeclared names in the same file in this plan.** `drawFilesView()` calls bare `byId(...)` in the file-list keydown handler and reads bare `closedGroups` in the group fold handler; neither name exists in the module (they are top-level names of the module `page/js/main.js`, lines `const byId` and `let closedGroups`, and `grep -rn "window.byId\|window.closedGroups" apps/dashboard/page apps/dashboard/features` finds no global). Reason: same file, small fixes (`ctx.byId`, `ctx.closedGroups`, both already given by `monacoOperations` in `main.js`), and the browser-test step counts page errors on this view.
- **The save of the closed groups becomes one small exported helper.** `saveClosedGroups(groups, getStore)` writes `dash-closed-groups` (the key that `main.js` reads back at start); the fold handler calls it with `ctx.closedGroups` and `() => localStorage`, so a blocked storage that throws on read is caught inside the helper. Reason: a unit test can then prove the save with a fake store, without a fake DOM for the whole view.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/features/pr/monaco.js`, a page file. The pipeline run works in a worktree, so its report lists `npm run restart` under Open items for after the merge.
- **No npm dependencies.** No package added; the guard uses only browser built-ins (`addEventListener`, `preventDefault`).
- **Public repo: no private data.** No paths, names or secrets added; test data is made up.
- **Global rules affect every project.** Not touched: no change to the root CLAUDE.md or `skills/`.
- **Never stop processes by name.** Step 1 and the browser test start a test dashboard in the background and stop it by its task id or PID, never by name.
- **Tests for logic changes.** New unit tests in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` for the new guard, the save of the closed groups and the two fixed names.
- **Docs: current state only.** No doc describes this behavior; only the changelog entry is added.

## Contracts

None. The page module gets new exports (watchMonacoCancel, isMonacoCancel, saveClosedGroups), used only inside `monaco.js` and by its test.

## Reference implementation

- Closest existing pattern: the existing Monaco module test in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` ("Monaco file view shows an escaped error without loading the editor"), which imports `features/pr/monaco.js` with a stub `ResizeObserver` and a fake `ctx` through `initMonaco()`. The page has no other global error listener (`grep -rln "unhandledrejection" apps/dashboard/page apps/dashboard/features` finds none).
- Files read end to end: `apps/dashboard/features/pr/monaco.js`, `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` (the Monaco test and its imports), the `pr` entry of `apps/dashboard/features/index.mjs`.
- Mirror: the stub-and-import pattern of the existing Monaco test → the new tests of `watchMonacoCancel()` and of the keydown and fold handlers.
- Deviations: the guard takes the window as a parameter (`watchMonacoCancel(win)`) so the test can pass a fake target; the rest of the module reads `window` directly. Reason: Node has no `window`.

## Affected files

- `apps/dashboard/features/pr/monaco.js` — modified: new exported isMonacoCancel(reason) and watchMonacoCancel(win), the guard called once from loadMonaco(); new exported saveClosedGroups(groups, getStore), called by the group fold handler with ctx.closedGroups; byId → ctx.byId in the file-list keydown handler.
- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — modified: new tests for the guard, the save of the closed groups and the two fixed names.
- `changelog.d/20261212-files-changed-monaco-canceled.yaml` — new: the changelog entry.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `monaco.js` is already in `page` of the `pr` entry of `apps/dashboard/features/index.mjs`, and `main.js` already imports it.

## Breaking changes

None. `drawFilesView`, `initMonaco` and `monoTheme` keep their signatures. Consumers checked: `apps/dashboard/page/js/main.js` (`monacoOperations`, `initMonaco`), `features/pr/diff.js`, `features/pr/not-pushed.js`, `features/pr/selected-lines.js`, `test/chat-pr-checklist-modules.test.mjs`.

## Steps

1. Confirm the source on the old code (this step runs before any code change, so its numbers are the "old" side of the browser test). Make the fixture: a throwaway HOME with a made-up project (made-up names, for example `ana-example`) whose plan has a worktree with local changes to two modified files, one of them large (about 5000 lines, so Monaco's diff takes time). Start a test dashboard in the background (Bash `run_in_background`) on a free port: `DASH_PORT=<free port> HOME=<throwaway home> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (`DASH_PORT=` must come first: the run allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `.claude/scripts/auto-pipeline.sh`). Before any click or post, read its `/api/state` and check that every project root there is in the test's own folder (rule "A test dashboard proves it is its own before it writes" of `apps/dashboard/AGENTS.md`). In headless Chromium, open the plan in Files changed (a plan with no PR reaches it through `localOnly()` in `page/js/pr/tabs.js` and `renderLocalTab()` in `features/pr/selected-lines.js`; Monaco then reads `/api/local-file`). Open the large file, and while its diff computes, click Side by side / One column and Changes only / Whole file a few times and open the second file (each click repaints and disposes the editor). Then type two letters in the file search box and press ↓ in the file list. Log each page error with its event type, `name`, `message` and `stack`. Write the result (count, event type, top stack frame, the clicks used) in the run report. Stop the test dashboard by its task id (or its PID), never by name; keep the fixture for the browser test.
   - Confirmed: 1 or more "Canceled" errors, each with `name === 'Canceled'`, `message === 'Canceled'` and a stack with frames under the Monaco CDN base → go on with step 2.
   - Not confirmed: 0 "Canceled" errors, or an error of another shape (for example wrapped in another error), or a stack with no Monaco frame → the cancellation fix is blocked. Do not widen the match and do not guess. Skip steps 2 and 3, their unit tests, and the `watchMonacoCancel` line of How to verify. Do steps 4 to 6 (the two names). The run report lists "#208 not fixed: <the observed count and shape>" under Open items, says that the zero-error goal is not met, and the changelog entry names only the fix of the two names.
2. In `apps/dashboard/features/pr/monaco.js`, add `export function isMonacoCancel(reason)` and `export function watchMonacoCancel(win)`, each with a doc comment in ASD-STE100. isMonacoCancel gives true only when `reason` is an `Error` with `name === 'Canceled'`, `message === 'Canceled'` and a string `stack` that contains `MONACO`; it gives false for `null`, `undefined`, a string or any other value, and never throws. watchMonacoCancel adds, once per window (a module-level `WeakSet` of the windows it has seen), an `unhandledrejection` listener that calls `e.preventDefault()` when `isMonacoCancel(e.reason)`, and an `error` listener that does the same for `e.error`. Any other reason is left alone.
3. In `loadMonaco()`, call `watchMonacoCancel(window)` before the loader script is added, so the guard is on before the first editor is made.
4. In the file-list keydown handler of `drawFilesView()`, change `byId('ptree')` to `ctx.byId('ptree')`. Add `export function saveClosedGroups(groups, getStore)` with a doc comment in ASD-STE100: inside one `try` with an empty `catch`, it calls `getStore()` and then `.setItem('dash-closed-groups', JSON.stringify([...groups]))` on the result (a blocked store, where even reading `localStorage` throws, or a full store must not stop the fold). In the group fold handler, replace the inline `try { localStorage.setItem(…[...closedGroups]…) } catch {}` with `saveClosedGroups(ctx.closedGroups, () => localStorage)`. Sibling search (done while planning, with `grep -rn -w -e byId -e closedGroups apps/dashboard/features/pr/`): `worktree-view.js`, `view.js` and `diff.js` destructure `byId` from `ctx`, `selected-lines.js` declares it as a module `let` filled from its operations, `dividers.js` takes it as a parameter, and `merged-card.js` and `not-pushed.js` read `ctx.byId`; only `monaco.js` has the bare uses. Run the same grep again after the edit and write the result in the run report; fix any new bare use.
5. Add the tests (see Tests) to `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`, and run `node --test apps/dashboard/test/chat-pr-checklist-modules.test.mjs`.
6. Add the changelog entry `changelog.d/20261212-files-changed-monaco-canceled.yaml` with `/changelog-entry` (`kind: fixed`, `audience: internal`, `scope: dashboard`), and run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

All in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`, with the same `ResizeObserver` stub as the existing Monaco test. The Monaco error of the tests is made as `Object.assign(new Error('Canceled'), { name: 'Canceled', stack: 'Error: Canceled\n    at x (https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs/editor/editor.main.js:1:1)' })` (its stack holds the same CDN base as the `MONACO` constant). When step 1 stopped and skipped steps 2 and 3, the guard tests are left out.

- isMonacoCancel(): true for the Monaco error above. False for `new Error('boom')`; for `new Error('Canceled')` (name `Error`); for an `Error` with name `'Canceled'` and message `'Canceled by user'`; for an `Error` with name and message `'Canceled'` and a stack with no Monaco frame (for example `at y (http://127.0.0.1:4899/page/js/main.js:1:1)`); for the plain string `'Canceled'`; for `null` and `undefined` (and it does not throw). Proves that only Monaco's own cancellation is matched, and an unrelated error with the same name and message still shows.
- watchMonacoCancel() on a fake window (an object with `addEventListener` that records the listeners): an `unhandledrejection` event whose `reason` is the Monaco error gets `preventDefault()` called; one with `reason: new Error('boom')` or `reason: undefined` does not.
- The `error` listener: an event whose `error` is the Monaco error gets `preventDefault()`; an event with `error: new TypeError('x')` does not.
- A second watchMonacoCancel() call on the same fake window adds no second listener; a call on a second fake window adds its own two listeners. Proves the once-per-window rule.
- saveClosedGroups(new Set(['local']), () => fakeStore): `fakeStore.setItem` is called once with `'dash-closed-groups'` and `'["local"]'`; then `new Set(JSON.parse(<the saved value>))` has `'local'`, the same read that `main.js` does at start. A store whose `setItem` throws, and a getter that throws (as reading `localStorage` does when the browser blocks storage), do not make saveClosedGroups throw. Fails on the old code: the export does not exist.
- Source check (the same kind as the source checks of `page-modules-c.test.mjs`): the text of `monaco.js` matches neither `/(?<!ctx\.)\bbyId\(/` nor `/(?<!ctx\.)\bclosedGroups\b/`, and the group fold handler calls saveClosedGroups. Fails on the old code: the keydown handler has `[...byId('ptree')` (the dot before `byId` there is the spread, not `ctx.`), the fold handler has `[...closedGroups]`.
- Each new test sets the `ResizeObserver` stub first and then loads the module with a dynamic `import('../features/pr/monaco.js')`, as the existing Monaco test does: `monaco.js` calls `new ResizeObserver` when it loads.

### End-to-end tests

None: no endpoint changes.

### Harness constraints

The unit tests cannot load Monaco (a CDN script in a real browser), so they cannot prove that the real cancellation error is the one hidden, or that `preventDefault()` also hides it from the browser test's page-error count. The browser test proves that: 0 page errors when a plan loads in Files changed. The unit tests have no fake DOM for the whole view, so the keydown fix is proved by the source check and by the browser test (typing in the file search gives no page error). The group fold cannot be clicked in the browser test: the "Not in the PR yet" group shows only for a plan with a PR and local changes (`viewFiles()` in `features/pr/not-pushed.js` sets no `where` for a plan with no PR), and a made-up project has no GitHub PR. The save is proved by the saveClosedGroups unit test (the saved value read back as `main.js` reads it at start) and the call by the source check.

### AI output

None.

## Browser test

- Routes: the dashboard page at `/` with the fixture plan of step 1 (no PR, local worktree changes), the Files changed tab of that plan; open the large modified file (Monaco view), then the clicks of step 1 (Side by side / One column, Changes only / Whole file, the second file).
- Siblings: the other tabs of the same plan, to check that they still give 0 page errors.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for Files changed.
- Account and data: no sign-in; the fixture of step 1 (throwaway HOME, made-up project), on a new test dashboard started in the background on a free port with `DASH_PORT=<free port> HOME=<throwaway home> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`. Before the first click, check that every project root of its `/api/state` is in the test's own folder. Stop the test dashboard by its task id or PID, never by name.
- What to compare: the old side is the step 1 result on the same fixture with the old code (the real dashboard on http://127.0.0.1:4899 is not used: it has other projects and no fixture). Old: the count of "Canceled" page errors that step 1 wrote down. New: 0 page errors after the same clicks, and the diff still shows and keeps its scroll on a repaint. Also type two letters in the file search box and press ↓ in the file list: old gives a ReferenceError page error per key (step 1 counted them), new gives none. When step 1 did not confirm the Monaco error, the browser test checks only the keys, and the report says that #208 is not fixed.

## How to verify

The `watchMonacoCancel` line runs only when step 1 confirmed the Monaco error (see step 1).

```bash
node --test apps/dashboard/test/chat-pr-checklist-modules.test.mjs
grep -n "watchMonacoCancel" apps/dashboard/features/pr/monaco.js
grep -n "saveClosedGroups" apps/dashboard/features/pr/monaco.js
node .claude/scripts/changelog-validate.mjs --base origin/main
```

# Plan: Files changed fits a 390 px window

- **Base**: main
- **Tickets**: #226
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

At a window of 600 px or less (a phone, a narrow Shipyard window), Files changed is usable: the review bar does not overlap the project chip, every diff-header button is visible, and the diff shows readable lines, not one letter per line. This fixes ticket #226 (finding B2 of the browser test of the divider aria-valuenow run, PR #224). It serves the dashboard page of `docs/roadmap.md`; no parent plan covers it.

## Context

- Parent plan sections: none. `docs/roadmap.md` has no section on narrow windows; the 600 px layout already exists in `page/js/shell/base.css` (the `@media (max-width:600px)` block that wraps the main header) and in `page/js/pr/review.css` (one `.rbar` rule).
- Root cause (read in the source, not from the screenshots):
  - `page/js/pr/review.css` → `.ptree { width:360px; min-width:200px; flex-shrink:0 }` and `.prfiles { display:flex }` (a row): at 390 px the file list keeps at least 200 px, so the diff gets about 190 px minus the 14 px ruler.
  - `features/pr/monaco.js` → `mountMonaco()` opens Monaco with `renderSideBySide: ctx.diffSplit` (default true, `main.js` reads `dash-diff-split`), `useInlineViewWhenSpaceIsLimited: false` and `minimap: { enabled: true }`: two columns and a minimap in about 190 px leave a few px per column, so `wordWrap: 'on'` wraps one letter per line. The table fallback (`diffHtml()` in `features/pr/diff.js`) does the same with `diffSplit`.
  - `.pdhead` is one flex row with `white-space:nowrap` buttons and no wrap, so "Whole file" (the `data-full` button) is cut.
  - `.rbar` (the review bar of `renderPrTab()` and `renderLocalTab()` in `features/pr/selected-lines.js`) is a three-column grid; at 600 px or less `review.css` gives it `minmax(0,auto) minmax(0,1fr) max-content`. The `.rleft` column (‹ Plan and the project chip `projPill()`, both `flex-shrink:0`) can shrink to 0 while its content cannot, so the chip runs under the title and the actions.
- Siblings with the same defect: Files changed of a run with no PR (`renderLocalTab()`) uses the same `drawFilesView()` and the same CSS, so the fix covers it. Ticket #225 (plan view with the chat open at 390 px) is another screen with another cause (the chat width); it stays a separate ticket.
- PR #224 (open) changes the `.tsplit` line of `drawFilesView()` and `layoutSplit()`; this plan touches nearby lines of `monaco.js` and `diff.js`. It is a merge overlap, not a code dependency: no `Waits for` line.
- The plan chat: `apps/dashboard/features/chat/panel.css` gives `#chat` `min-width:320px`, and a plan with a Claude session shows the chat beside Files changed (`docs/plans-dashboard.md`). At 390 px that chat still leaves Files changed almost no width. The plan `.plans/20261212-140244-narrow-plan-chat-stack.md` (#225) puts the chat under the view at 600 px or less (`flex:0 0 55%`), also in review mode. This plan does not change the chat: it is a layout interaction, not a code dependency, so no `Waits for` line. With both plans merged, Files changed gets the upper 45 %, so the file list is sized as a part of its own box (`max-height:35%`), not of the window. Until #225 lands, Files changed with the chat open stays cramped at 390 px; the browser test reports it.
- Old data: none. The change reads only the window width; the saved picks (`dash-diff-split`, `dash-tree-w`) do not change.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: none.

## Decisions taken for the owner

- **Approach: one 600 px layout for Files changed, CSS plus one width check in the diff code.** CSS stacks the file list over the diff, wraps the diff header and gives the review bar a second row; the diff code shows one column and no minimap at 600 px or less. Reason: CSS alone cannot change Monaco's columns or minimap, and a JS-only fix leaves the file list taking 200 px; Monaco's own `useInlineViewWhenSpaceIsLimited` would also switch a narrow diff pane on a wide window, which the owner turned off on purpose.
- **The breakpoint is 600 px**, the same as the existing `@media (max-width:600px)` blocks of `base.css`, `activity-bar.css` and `review.css`. Reason: one narrow layout for the whole page.
- **At 600 px or less, the diff always shows one column and the Side by side button hides; the saved pick stays.** A wider window shows the saved pick again. Reason: two columns cannot be read in 390 px, and a button whose label does not match the screen confuses; the owner's pick is not lost.
- **The diff redraws when the window crosses 600 px** (a `matchMedia` change listener), so Monaco gets the right columns without a reload. Reason: Monaco reads `renderSideBySide` only when it opens.
- **A width-only redraw keeps the reading place.** The `view` and `fullView` keys of `drawFilesView()` keep the saved pick `ctx.diffSplit`, not the shown mode, so the redraw counts as the same view. Because one column and two columns wrap differently, the width redraw does not reuse the pixel scroll top: Monaco opens at the line that was at the top (`getVisibleRanges()`, then `revealLineNearTop()`), and the table fallback keeps the same share of its scroll height. Reason: a resize must not send the reader to the first change or to another line (validation rounds 1 and 2).
- **A width redraw waits while the file search builds a word** (an input method, `compositionstart` to `compositionend`), and runs once at `compositionend`. Reason: the rule "A text box in a view that the state tick paints again keeps the owner's input" of `apps/dashboard/AGENTS.md`.
- **No change to the chat panel here.** Reason: #225 and its plan own the chat layout at 600 px or less; see Context.

## Hard rules

- Restart after dashboard changes: the change touches `apps/dashboard/page/` and `apps/dashboard/features/`, so `npm run restart` runs after the merge; the run report lists it under Open items (a worktree run does not restart).
- No npm dependencies: CSS and plain browser JS (`matchMedia`) only.
- Public repo: no private data: no names, paths or secrets; tests use made-up file paths.
- Global rules affect every project: not touched (no root CLAUDE.md or `skills/` change).
- Never stop processes by name: the browser test stops its test dashboard by PID.
- Tests for logic changes: the new width helpers and the one-column switch get unit tests in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` and `apps/dashboard/test/page-modules-c.test.mjs`; the CSS gets a text test in `apps/dashboard/test/dashboard-page-layout.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md` (the **Files changed** item) describes the minimap, the side divider and the file-list drag; step 10 adds one ASD-STE100 sentence on the 600 px layout to that item. The release note is in ASD-STE100.

## Contracts

None. No endpoint, schema or stored value changes. `localStorage` keys `dash-diff-split` and `dash-tree-w` keep their meaning.

## Reference implementation

- Closest existing pattern: the width check `const narrow = () => matchMedia('(max-width:600px)').matches;` in `apps/dashboard/page/js/shell/activity-bar.js` (same query, same breakpoint; narrowDiff mirrors it with a `win` parameter so tests can pass a fake), the 600 px layout of the main header (`page/js/shell/base.css`, `@media (max-width:600px)` block) and the narrow side pane (`features/checklist/cards.css`, `@media (max-width: 440px) { #logpane { min-width:0 !important; width:100% !important; } #lsplit { display:none; } }`), which overrides an inline width set by a drag and hides the divider.
- Files read end to end: `apps/dashboard/page/js/pr/review.css`, `apps/dashboard/features/pr/diff.js` (`diffHtml()`), `apps/dashboard/features/pr/monaco.js` (`mountMonaco()`, `drawFilesView()`, the `data-split` handler), the `monacoOperations` object and the FEATURE_PAGES.pr destructuring in `apps/dashboard/page/js/main.js`, the `.rbar` markup in `features/pr/selected-lines.js`, the Monaco tests in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`.
- Mirror: `cards.css` `#logpane … !important` + `#lsplit { display:none }` → `review.css` `.ptree { width:auto !important }` + `.tsplit { display:none }`; the `get diffHtml()` / `get fullHunks()` getters of `monacoOperations` → new `get narrowDiff()` and `get watchNarrow()` getters.
- Deviations: a `matchMedia` change listener has no sibling in the page — needed because Monaco reads its column option only when it opens; CSS media rules repaint by themselves.

## Affected files

- `apps/dashboard/page/js/pr/review.css` — modified: the old one-line 600 px rule of the review bar goes; one new 600 px block after the base rules for the review bar, the project chip, the file list, the divider and the diff header
- `apps/dashboard/features/pr/diff.js` — modified: new exports NARROW_DIFF, narrowDiff and watchNarrow; diffHtml shows one column when narrow
- `apps/dashboard/features/pr/monaco.js` — modified: mountMonaco shows one column and no minimap when narrow and can open at a kept line; drawFilesView registers one width listener per ctx (widthRedraw), which keeps the top line or the scroll share, waits for an input-method word in the search box, and removes the old listener on a new ctx (the view keys stay on the saved pick)
- `apps/dashboard/page/js/main.js` — modified: narrowDiff and watchNarrow in the FEATURE_PAGES.pr destructuring and two getters in monacoOperations
- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — modified: the fake ctx of drawFakeFiles gets narrowDiff and watchNarrow; tests of narrowDiff, watchNarrow, the width redraw and the Monaco options
- `apps/dashboard/test/page-modules-c.test.mjs` — modified: diffHtml shows one column at a narrow window, next to the existing diffHtml tests
- `docs/plans-dashboard.md` — modified: one sentence on the 600 px layout in the Files changed item
- `apps/dashboard/test/dashboard-page-layout.test.mjs` — modified: a text test of the 600 px rules of review.css
- `changelog.d/20261212-files-changed-narrow-window.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| narrowDiff, watchNarrow, NARROW_DIFF | `apps/dashboard/features/pr/diff.js` | `export` of diff.js (already a listed page file of the `pr` entry in `features/index.mjs`, so FEATURE_PAGES.pr carries its exports) | `main.js` (FEATURE_PAGES.pr destructuring, default `emptyFeature`), then `monaco.js` through `ctx.narrowDiff` / `ctx.watchNarrow` | two getters in `monacoOperations` of `main.js`; no new page file, no `features/index.mjs` change |

## Breaking changes

- `diffHtml(f)` keeps its signature; it only reads the window width too.
- `drawFilesView()` reads two new ctx names, narrowDiff and watchNarrow. Consumers of its ctx: `monacoOperations` in `main.js` (step 3 adds the getters; the test "every operations object gives each name its modules read" in `chat-pr-checklist-modules.test.mjs` checks them) and the fake ctx of `drawFakeFiles()` in the same test file, used by the file-list tests (arrow keys, a folder in both groups, a click on a file group). Without the two names those tests throw `ctx.narrowDiff is not a function`, so step 8 adds `narrowDiff: () => false, watchNarrow: () => () => {}` to that fake ctx. The error-path test ("Monaco file view shows an escaped error…") returns before the new calls, because step 5 places them after the `df.error` return.

## Steps

1. `apps/dashboard/features/pr/diff.js`: add, with ASD-STE100 doc comments, `export const NARROW_DIFF = '(max-width:600px)'`; `export function narrowDiff(win = globalThis)` that returns true only when `win.matchMedia` exists and `win.matchMedia(NARROW_DIFF).matches` is true; `export function watchNarrow(cb, win = globalThis)` that, when `win.matchMedia` exists, adds a `change` listener to `win.matchMedia(NARROW_DIFF)` that calls `cb()`, and returns a function that removes it (a no-op without matchMedia).
2. `apps/dashboard/features/pr/diff.js` → `diffHtml()`: replace `const { esc, diffSplit } = ctx;` with `const { esc } = ctx; const diffSplit = ctx.diffSplit && !narrowDiff();`, so the table shows one column at 600 px or less.
3. `apps/dashboard/page/js/main.js`: add `narrowDiff = emptyFeature, watchNarrow = emptyFeature` to the FEATURE_PAGES.pr destructuring (line 42, next to `diffHtml`), and `get narrowDiff() { return narrowDiff; },` and `get watchNarrow() { return watchNarrow; },` to `monacoOperations` (next to `get diffHtml()`).
4. `apps/dashboard/features/pr/monaco.js` → `mountMonaco(cur, keepTop, keepLine)`: add the third parameter; compute `const narrow = !!ctx.narrowDiff();` and pass `renderSideBySide: ctx.diffSplit && !narrow` and `minimap: { enabled: !narrow }`. In the first `onDidUpdateDiff`, when `keepLine` is a number, call `m.revealLineNearTop(keepLine)` and return, before the `keepTop` branch.
5. `apps/dashboard/features/pr/monaco.js` → `drawFilesView()` and a new module function `widthRedraw()`:
   - After the `df.error` return, keep the last `p` in a module variable `filesP`. Register the width listener once per ctx: when `narrowCtx !== ctx`, first call the old remover when `typeof narrowOff === 'function'` (the `emptyFeature` fallback returns `''`, so never call a value that is not a function), then `narrowOff = ctx.watchNarrow(widthRedraw)` and `narrowCtx = ctx`. The page calls `initMonaco()` once; a test that calls `initMonaco()` with its own fake ctx gets its own registration and removes the old one, because the ES module stays cached between tests.
   - `widthRedraw()`: return when `!filesP || !ctx.byId('ptree')`. When the module flag `composingQ` is true, set `widthPending = true` and return. Else read the place: `line = monoEd ? (monoEd.getModifiedEditor().getVisibleRanges()[0] || {}).startLineNumber : null`, and for the table `ratio = body.scrollTop / body.scrollHeight` of the `.pdbody` in `#prview` (0 when there is no `.pdbody` or its scroll height is not a positive number, as in the test fakes); put `{ line, ratio }` in the module variable `widthHold`; call `drawFilesView(filesP)`.
   - In `drawFilesView()`, when `widthHold` is set: pass `widthHold.line` as `keepLine` to `mountMonaco()`, and for the table set `body.scrollTop = widthHold.ratio * body.scrollHeight` in place of `keepTop`; then clear `widthHold`.
   - On the search box `#pfq`, add `compositionstart` (sets `composingQ = true`) and `compositionend` (sets `composingQ = false`; when `widthPending`, clears it and calls `widthRedraw()`).
   - Leave the `view` and `fullView` keys and the `data-split` button label and title on `ctx.diffSplit` (the saved pick), so a width redraw is the same view; the button is hidden when narrow (step 7).
6. `apps/dashboard/page/js/pr/review.css`: delete the one-line rule `@media (max-width:600px) { .rbar { grid-template-columns:minmax(0,auto) minmax(0,1fr) max-content; } }` (it sits before the base `.rbar .rright` and `.rbar .btns` rules, which would win over new rules there). Add one new `@media (max-width:600px)` block after the `#prview.pvfiles .prfiles` rule, with `.rbar { grid-template-columns:minmax(0,auto) minmax(0,1fr); }`, `.rbar .rright { grid-column:1 / -1; justify-content:flex-start; flex-wrap:wrap; }`, `.rbar .btns { flex-wrap:wrap; }` and `.rbar .ppill { flex-shrink:1; min-width:0; max-width:40vw; overflow:hidden; text-overflow:ellipsis; }`, so the actions take a second row and a long project name ends in … beside ‹ Plan.
7. `apps/dashboard/page/js/pr/review.css`, in the same new 600 px block: `.prfiles { flex-direction:column; }`, `.ptree { width:auto !important; min-width:0; max-width:none; max-height:35%; border-right:0; border-bottom:1px solid var(--line); }`, `.tsplit { display:none; }`, `.pdiff { min-height:0; }` (the diff scrolls inside its box under the list), `.pdhead { flex-wrap:wrap; row-gap:4px; }`, `.pdpath { flex-basis:100%; }`, `.pdhead [data-split] { display:none; }`. The block is after every base rule it overrides, so it wins at the same specificity.
8. `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`: add `narrowDiff: () => false, watchNarrow: () => () => {}` to the fake ctx of `drawFakeFiles()`, then add the unit tests of ## Tests for narrowDiff, watchNarrow, the width redraw and the Monaco options. In `apps/dashboard/test/page-modules-c.test.mjs`, add the narrow diffHtml test next to the existing diffHtml tests.
9. `apps/dashboard/test/dashboard-page-layout.test.mjs`: add the CSS text test of ## Tests.
10. `docs/plans-dashboard.md`, the **Files changed** item: add one sentence, for example: "On a window of 600 px or less, the file list sits above the diff, the diff shows one column with no minimap, and Side by side comes back on a wider window."
11. Add the release note `changelog.d/20261212-files-changed-narrow-window.yaml` with `/changelog-entry` (summary: Files changed fits a phone-wide window; customer note: on a narrow window the file list sits above the diff, and the diff shows one column).

## Tests

### Unit tests

- `narrowDiff()`: a fake `win` whose `matchMedia(q)` returns `{ matches: q === '(max-width:600px)' }` → true; `{ matches: false }` → false; a `win` with no `matchMedia` → false. Fails when the query or the check is wrong.
- `watchNarrow()`: with a fake `matchMedia` that records `addEventListener('change', fn)`, a fired change calls `cb` once; the returned remover calls `removeEventListener` with the same `fn`; no `matchMedia` → no throw.
- `diffHtml()` at a narrow window (in `page-modules-c.test.mjs`, beside the existing diffHtml test): init diff.js with `diffSplit: true`, set `globalThis.matchMedia` to report narrow (restore it in `finally`), render a hunk with one removed and one added line → the HTML has no `dtab split` and no `dsplit`, and has three `<col` per table. With matchMedia reporting wide → it has `dtab split`. Without the step 2 change the narrow case fails.
- The width redraw (behavior). Build one fake ctx in the style of `drawFakeFiles()`, but with its own `byId` (a map the test can empty), `viewFiles: () => files` over a mutable `files` array, and `watchNarrow(cb)` that records `cb` and returns a remover that counts its calls. On that one ctx: draw Files changed twice → `watchNarrow` was called once. Push a file with a new name into `files`, call the recorded `cb` → `prview.innerHTML` shows the new name. Empty the `byId` map so `ptree` is missing, call `cb` → no draw and no throw. Fails without step 5.
- The composition wait (behavior, same harness): the fake `pfq` element records its listeners; fire `compositionstart`, call `cb` → no new draw; fire `compositionend` → one new draw.
- A new ctx removes the old listener: call `initMonaco()` with a second fake ctx and draw → the first ctx's remover was called once, and the second `watchNarrow` recorded a new `cb`.
- Monaco options and the place (source test, as the existing Monaco tests do, because Monaco comes from a CDN and does not load under node): `mountMonaco()` passes `renderSideBySide: ctx.diffSplit && !narrow` and `minimap: { enabled: !narrow }`, and calls `revealLineNearTop(keepLine)` before the `keepTop` branch; `widthRedraw()` reads `getVisibleRanges()`; the `view` key still reads `ctx.diffSplit`.
- The test "every operations object gives each name its modules read" passes with the two new getters (it fails when `monacoOperations` lacks a name that `monaco.js` reads).

### End-to-end tests

- None: the change adds no endpoint (the project's end-to-end row is "not available yet").

### Harness constraints

- Node tests have no layout engine: they cannot measure the stacked list, the wrapped header or the line width. The CSS test checks that the rules are in the 600 px block of `review.css`; the browser test measures the real layout at 390 px.

### AI output

None.

### CSS text test

- `dashboard-page-layout.test.mjs`: read `page/js/pr/review.css`, cut the `@media (max-width:600px)` block, and assert that it holds `.prfiles { flex-direction:column`, `.ptree` with `width:auto !important`, `.tsplit { display:none`, `.pdhead` with `flex-wrap:wrap`, `.pdhead [data-split] { display:none`, `.rbar .rright` with `grid-column:1 / -1` and `.rbar .ppill` with `text-overflow:ellipsis`; that the block comes after the `#prview.pvfiles .prfiles` rule and after the base `.rbar .btns` rule; and that the old one-line `.rbar` 600 px rule is gone. Fails without step 6 and step 7.

## Browser test

- Routes: Files changed of a plan with an open PR (the `files` tab of the plan view), and Files changed of a run with no PR (the local tab of `renderLocalTab()`).
- Siblings: the Pull request tab of the same plan (it does not use review mode; it must look the same as before at 390 px and 1440 px).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for both routes.
- Account and data: the test dashboard (`DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` under a throwaway HOME, stopped by its PID) with a made-up project. Before the first click or post, the script checks that every project root in the test dashboard's `/api/state` is inside the test's own folder, and stops when one is not (`apps/dashboard/AGENTS.md`, "A test dashboard proves it is its own before it writes"). Route 1: a plan whose PR has one modified file of at least 40 lines with lines longer than 80 characters. Route 2: a plan with a worktree and no PR, whose worktree has one committed and one uncommitted change to such a file. When the browser-test profile cannot make a PR, use the local route for the layout checks and say so in the report.
- What to compare: the old app on http://127.0.0.1:4899 against the new code.
  1. 390 px, Files changed, Side by side saved, chat closed: old: the diff wraps one letter per line; new: the file list sits on top (at most 35 % of the Files changed box), the diff below shows one column with readable lines and no minimap, and no divider between list and diff.
  2. 390 px, the diff header: old: "Whole file" is cut; new: the path has its own row and Whole file, ⚑ Recheck and Viewed are fully visible; no Side by side button.
  3. 390 px, the review bar: old: the bar overlaps the project chip; new: ‹ Plan and the chip are fully visible, the title is next to them, and the actions are on a second row. If the overlap in the old app is in the main header and not in the review bar, record it as a finding with its selector.
  1b. 390 × 844 px with the plan chat open: report the layout. With #225 merged, the chat is under Files changed and the list and the diff both have room; without it, the chat keeps 320 px beside the diff (a known limit, see Context): report it, it is not a defect of this plan.
  4. Resize the window from 390 px to 1440 px with Files changed open and the diff scrolled to the middle of a file with long wrapped lines, in Monaco and in the table fallback (block cdn.jsdelivr.net for the table): the diff redraws side by side (the saved pick) with the same lines at the top, the minimap is back, the file list is on the left at its saved width, and the Side by side button is back. Resize back to 390 px: one column again, with the same lines at the top. Cross 600 px while typing in the file search with an input method (or fire `compositionstart` by script): the box keeps the word; the layout changes after `compositionend`. Repeat with the saved pick One column: it stays one column at both widths. Repeat once while "Loading the whole file…" shows: the file loads and shows the right mode.
  4b. 390 px with a long project name and a short window (390 × 600): the chip ends in … or wraps, never overlaps; the list and the diff both stay usable (the diff has room to scroll).
  5. 1440 px: no visible change against the old app (list on the left, divider drags, side by side, minimap).
  6. axe at 390 px and 1440 px: no new violation.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/page-modules-c.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-page-layout.test.mjs
```

The release note is checked by `/changelog-entry` in step 11 (the skill runs the changelog validator itself), so this list does not name that command.

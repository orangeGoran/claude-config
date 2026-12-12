# Plan: Dashboard dividers tell their position to screen readers (aria-valuenow)

- **Base**: main
- **Tickets**: #202
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Every divider of the dashboard page that can move (a focusable `role="separator"`) gets `aria-valuenow`, `aria-valuemin` and `aria-valuemax`, and the value follows the divider after a drag, a key press, a double-click, a redraw and a window resize. axe then stops reporting `aria-required-attr` ("critical") on the page. This fixes the open part of ticket #202. It is a small accessibility fix with no parent plan.

## Context

- Parent plan sections: none (a follow-up ticket of the pipeline; `docs/roadmap.md` has no accessibility section).
- Ticket #202 names `#lsplit` (body), `#asplit` and `.tsplit` (comment 1), `#lsplit` again (comment 2). The sibling sweep found two more dividers with the same gap: `#csplit` (page.html, the divider between the page and the chat) and `.dsplit` (diff.js → `diffHtml()`, the divider between the two sides of a table diff). This plan fixes all five.
- The ticket body also names low contrast on `#pageDash`. After PR #207 (the icon bar, merged on main), `#pageDash` is an icon-only link in `nav#actbar` (page.html): it holds an SVG with `aria-hidden="true"` and no text, so the axe rule color-contrast has no text to check. The plan changes no colors; the browser test runs axe again and confirms that the result is gone. When it is still there, the run reports it as an open item (it does not guess a color).
- Today (verified in this session):
  - page.html: `#asplit`, `#csplit`, `#lsplit` are `<div class="csplit" ... role="separator" aria-orientation="vertical" tabindex="0">` with no value attributes.
  - monaco.js → `drawFilesView()` writes `<div class="tsplit" role="separator" ... tabindex="0">` with no value attributes.
  - diff.js → `diffHtml()` writes `<div class="dsplit" role="separator" ... tabindex="0">` with no value attributes.
  - selected-lines.js → `initSelectedLines()` binds drag, double-click and keys of `#lsplit` and `#asplit` (`setLogWidth()`, `setSideWidth()`); chat/panel.js → `setChatWidth()` sizes `#chat`; dividers.js → `initDividers()` binds `.tsplit` and `.dsplit` (`setTreeWidth()`, `setDiffRatio()`, `layoutSplit()`).
- Old data: none. The change writes no stored data; the saved widths in localStorage (`dash-side-w`, `dash-chat-w`, `dash-log-w`, `dash-tree-w`, `dash-diff-ratio`) stay as they are.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Value scale: percent, 0 to 100.** `aria-valuenow` is the share of the window width that the pane of the divider takes (aside, chat, side pane, file list), rounded to a whole number; for `.dsplit` it is the share of the old side (`diffRatio` × 100). `aria-valuemin="0"`, `aria-valuemax="100"` on all five. Reason: one scale for all dividers (ARIA uses 0 to 100 as the default range of a separator), and the px clamps of each pane differ and change with the window. How a given screen reader speaks the value is not checked in this plan. The reachable range is narrower than 0 to 100 (for example 10 to 90 for `.dsplit`); the plan keeps the fixed 0 to 100 range on purpose, so the bounds never need an update on a window resize.
- **Watch the pane sizes, do not edit each setter.** One `ResizeObserver` per pane sets the value of its divider. Reason: it covers the drag, the keys, the double-click (default width from CSS), the saved width at load, the icon-bar hide and a window resize in one place, and it leaves `setLogWidth()`, `setSideWidth()` and `setChatWidth()` unchanged (many test harnesses cut those functions out of the source text and run them).
- **Sweep includes `#csplit` and `.dsplit`.** Reason: the same defect in sibling dividers (consistency sweep rule); axe reports them as soon as the chat or a side-by-side table diff is open.
- **The `#pageDash` contrast part gets no code change.** Reason: after PR #207 the link has no text; the browser test proves the axe result is gone instead of changing a color on a guess.

## Hard rules

- Restart after dashboard changes: the plan changes page files (page.html, page/js/, features/pr/). The run is in a worktree and does not restart; its report lists `npm run restart` under Open items. The changelog entry says to run it after the merge.
- No npm dependencies: plain browser JS (`ResizeObserver`, `setAttribute`), no package.
- Public repo: no private data: test values are made-up widths; no names or paths.
- Global rules affect every project: not touched (no root CLAUDE.md or skills/ change).
- Never stop processes by name: the browser test starts a test dashboard on a free port and stops it by its PID.
- Tests for logic changes: a new unit test file for the new page module, and changes to the existing dividers, diff and page-layout tests (see Tests).
- Docs: current state only: no doc describes the divider attributes today (`grep -rn "aria-valuenow" docs` gives nothing); the plan adds no doc text. The changelog entry is the only text.

## Contracts

None. No endpoint, schema or shared contract changes. The page markup of the five dividers gets three attributes each.

## Reference implementation

- Closest existing pattern: `initDividers()` in `apps/dashboard/features/pr/dividers.js` (a `ResizeObserver` per element, attached through a `MutationObserver` that marks each element with `data-obs`), and the leaf page modules of `apps/dashboard/page/js/shell/` with their own test file (`text.js` → `test/text.test.mjs`). The ARIA value pattern itself: the progress bar in `features/sprints/sprints.js` (`aria-valuemin="0" aria-valuemax=... aria-valuenow=...` in the template string).
- Files read end to end: `apps/dashboard/features/pr/dividers.js`, `apps/dashboard/features/pr/selected-lines.js` (lines 1–125: the divider bindings and the width setters), `apps/dashboard/features/chat/panel.js` (`setChatWidth()`, `syncChat()`), `apps/dashboard/test/page-modules-c.test.mjs` (the dividers and diff tests), `apps/dashboard/test/text.test.mjs`, the divider block of `apps/dashboard/page/page.html`, the side-pane test of `apps/dashboard/test/dashboard-page-layout.test.mjs`.
- Mirror:
  - `splitObs` + the `.dwrap:not([data-obs])` MutationObserver in dividers.js → a `treeObs` ResizeObserver + a `#ptree:not([data-obs])` MutationObserver in the same function, for `.tsplit`.
  - `layoutSplit(w)` (sizes the `.dsplit` bar) → the same function also sets the bar's value.
  - leaf module `page/js/text.js` → new leaf module `page/js/shell/divider-value.js`; `test/text.test.mjs` → new `test/divider-value.test.mjs`.
  - the sprints progress bar's inline ARIA attributes → `dividerAttrs()` in the templates of monaco.js and diff.js.
- Deviations: the three page dividers are watched by a function of the new shell module (`watchPageDividers()`), called once from main.js, not from a feature. Reason: the dividers are in page.html (the shell), and code outside a feature must not import a feature.

## Affected files

- `apps/dashboard/page/js/shell/divider-value.js` — new: dividerPercent, widthShare, dividerAttrs, setDividerValue, watchPageDividers.
- `apps/dashboard/page/js/main.js` — modified: one import line, one call watchPageDividers(byId) next to initDividers(byId), and a diffRatio getter in the initDiff call.
- `apps/dashboard/page/page.html` — modified: the start attributes aria-valuemin, aria-valuemax and aria-valuenow on asplit, csplit and lsplit.
- `apps/dashboard/features/pr/dividers.js` — modified: layoutSplit sets the dsplit value; a ResizeObserver on the file list sets the tsplit value.
- `apps/dashboard/features/pr/monaco.js` — modified: the tsplit template gets dividerAttrs.
- `apps/dashboard/features/pr/diff.js` — modified: the dsplit template gets dividerAttrs.
- `apps/dashboard/test/divider-value.test.mjs` — new: unit tests of the new module.
- `apps/dashboard/test/page-modules-c.test.mjs` — modified: the dividers test (also the tree observer) and the diff test check the value attributes.
- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — modified: one drawFakeFiles test checks the tsplit value attributes.
- `apps/dashboard/test/dashboard-page-layout.test.mjs` — modified: one test that the three page dividers in page.html have the start attributes and that main.js calls watchPageDividers.
- `changelog.d/20261212-divider-aria-valuenow.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `divider-value.js` module | `apps/dashboard/page/js/shell/divider-value.js` | named exports dividerPercent, widthShare, dividerAttrs, setDividerValue, watchPageDividers | main.js (`./shell/divider-value.js`), dividers.js, monaco.js and diff.js (`../../page/js/shell/divider-value.js`) | none: the server reads every page/js file at startup and serves it at `/page/js/<path>` (apps/dashboard AGENTS.md, "A page section is a module"); a feature file may import a page/js leaf module (example: `features/chat/log.js` imports `../../page/js/text.js`). |

No new route, endpoint, feature entry or CSS file.

## Breaking changes

None. `initDividers()` keeps its return object; `diffHtml()` keeps its signature; the new ctx key `diffRatio` of `initDiff()` is only read with a fallback (`ctx.diffRatio ?? 0.5`), so a caller without it (the tests) still works.

## Steps

1. Create `apps/dashboard/page/js/shell/divider-value.js` with doc comments (ASD-STE100) and no imports. The module does nothing when it loads (no `document` or `window` access at the top level), so `diff.js` and `monaco.js` stay importable in Node tests.
   - `dividerPercent(share)`: gives `Math.round(share * 100)` clamped to 0..100; a value that is not a finite number gives 0.
   - `widthShare(px)`: gives `px / globalThis.innerWidth`; when `globalThis.innerWidth` is missing, 0 or not a finite number, it gives 0 (Node tests have no `window`).
   - `dividerAttrs(share)`: gives the text ` aria-valuemin="0" aria-valuemax="100" aria-valuenow="<dividerPercent(share)>"` (leading space, for a template string).
   - `setDividerValue(bar, share)`: does nothing when `bar` is null; else sets `aria-valuemin` "0", `aria-valuemax` "100" and `aria-valuenow` with `setAttribute`.
   - `watchPageDividers(byId)`: for the pairs `asplit` → `document.querySelector('aside')`, `csplit` → `byId('chat')`, `lsplit` → `byId('logpane')`, sets each value to `widthShare(pane.offsetWidth)` once now, again from one `ResizeObserver` that observes the three panes, and again on `window` `resize`. The `resize` handler also sets the `.tsplit` value from `byId('ptree')` (`document.querySelector('.tsplit')`, `widthShare(ptree.offsetWidth)`): the file list has a fixed px width (`page/js/pr/review.css`, `.ptree`), so its own ResizeObserver does not fire when only the window changes. A missing divider or pane is skipped.
2. In `apps/dashboard/page/page.html`, add ` aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"` to the `#asplit`, `#csplit` and `#lsplit` divs (after `tabindex="0"`), so the markup is valid before the module runs. Keep `<div class="csplit" id="lsplit" role="separator"` in that order (the page-layout test matches it).
3. In `apps/dashboard/page/js/main.js`: add `import { watchPageDividers } from './shell/divider-value.js';` after the activity-bar import; add `watchPageDividers(byId);` on the line after `const dividers = initDividers(byId);`; in the `initDiff({ ... })` call add `get diffRatio() { return dividers.diffRatio; },`. (Small edits inside existing lines; main.js stays under 800 lines: today 762, measured with `wc -l apps/dashboard/page/js/main.js`.)
4. In `apps/dashboard/features/pr/dividers.js`: import `setDividerValue` from `../../page/js/shell/divider-value.js`; at the end of `layoutSplit()` call `setDividerValue(bar, diffRatio)`; import `widthShare` from the same module; add `const treeObs = new ResizeObserver((es) => es.forEach((e) => setDividerValue(e.target.parentElement && e.target.parentElement.querySelector('.tsplit'), widthShare(e.target.offsetWidth))));` and a `MutationObserver` on `document.body` that finds `#ptree:not([data-obs])` (set `dataset.obs = '1'`), the same shape as the `.dwrap` observer. It observes only the current tree: it keeps the observed tree in a local `let shownTree`, and before it observes a new one it calls `treeObs.unobserve(shownTree)`, so a full redraw of Files changed (a new `v.innerHTML` in `drawFilesView()`) does not keep old trees. On each mutation callback it also calls `treeObs.unobserve(shownTree)` and clears `shownTree` when `shownTree.isConnected` is false (Files changed redrew to an error or an empty list, or the view closed). Add no new `document` or `window` listener (the existing test checks the listener list and has no `window`).
5. In `apps/dashboard/features/pr/monaco.js`: import `dividerAttrs` and `widthShare` from `../../page/js/shell/divider-value.js`; in the `.tsplit` template in `drawFilesView()` add `dividerAttrs(widthShare(ctx.treeWidth))` after `tabindex="0"`. This is a start value (0 for the default CSS width); the tree observer of step 4 sets the real value before the next paint. Never read `window` here: the `drawFakeFiles()` tests of `chat-pr-checklist-modules.test.mjs` set only `document`.
6. In `apps/dashboard/features/pr/diff.js`: import `dividerAttrs` from `../../page/js/shell/divider-value.js`; in the `.dsplit` template in `diffHtml()` add `dividerAttrs(ctx.diffRatio ?? 0.5)` after `tabindex="0"`.
7. Write `apps/dashboard/test/divider-value.test.mjs` (see Tests) and run it: `node .claude/scripts/check-slot.mjs one apps/dashboard/test/divider-value.test.mjs`.
8. Change `apps/dashboard/test/page-modules-c.test.mjs`, `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` and `apps/dashboard/test/dashboard-page-layout.test.mjs` (see Tests) and run each with `node .claude/scripts/check-slot.mjs one <file>`. Also run `apps/dashboard/test/dashboard-activity-bar.test.mjs` (it reads selected-lines.js).
9. Add `changelog.d/20261212-divider-aria-valuenow.yaml` with `/changelog-entry` (kind fixed, scope dashboard, audience both; the summary says to run `npm run restart` after the merge).

## Tests

### Unit tests

- `test/divider-value.test.mjs`:
  - `dividerPercent`: 0.354 → 35, 0 → 0, 1 → 100, 1.7 → 100, -0.2 → 0, NaN → 0, Infinity → 0.
  - `widthShare`: with `globalThis.innerWidth` 1000, 250 → 0.25; with `innerWidth` deleted or 0 → 0.
  - `dividerAttrs(0.25)` equals ` aria-valuemin="0" aria-valuemax="100" aria-valuenow="25"`.
  - `setDividerValue(fakeBar, 0.5)` sets the three attributes on a fake element with `setAttribute`; `setDividerValue(null, 0.5)` does not throw.
  - `watchPageDividers`: with fake globals (`document.querySelector('aside')` → a pane of offsetWidth 300, `byId('chat')` → 400, `byId('logpane')` → 0, `innerWidth` 1000 set as its own global through `globals()` (`widthShare()` reads `globalThis.innerWidth`; a fake `window` object does not set it in Node), a fake `ResizeObserver` that records the observed panes and keeps its callback, a fake `window` with only an `addEventListener` that keeps the `resize` handler): after the call the dividers have `aria-valuenow` 30, 40, 0; the observer watches three panes; after the aside's offsetWidth becomes 500 and the kept observer callback runs, `#asplit` has 50; after the global `innerWidth` becomes 2000 and the `resize` handler runs, `#asplit` has 25. With a fake `#ptree` of offsetWidth 360 and a fake `.tsplit`: after the `resize` handler runs with `innerWidth` 1440, `.tsplit` has 25, and with `innerWidth` 720 it has 50 (the tree width did not change). A missing `#csplit` is skipped with no throw. (Use the `globals()` helper shape of `page-modules-c.test.mjs`.)
- `test/page-modules-c.test.mjs`:
  - the diff test: `diff.initDiff({ esc, diffSplit: true, diffRatio: 0.3 })` → `diffHtml()` contains `class="dsplit"` and `aria-valuenow="30"`; with no `diffRatio` it contains `aria-valuenow="50"`.
  - the dividers test: `layoutSplit()` on a fake wrap that has `td.ln`, `col.dlc` and a `.dsplit` bar with `setAttribute` sets `aria-valuenow` to the current ratio percent (after `setDividerValue` runs: `dividers.setDiffRatio(0.9)` then `layoutSplit(wrap)` → "90"). The listener list stays `['pointerdown', 'dblclick', 'keydown']`.
  - the dividers test, tree observer (a new test; the existing one keeps its `class Observer { observe() {} }`): `initDividers()` makes three ResizeObservers and three MutationObservers, so the fake classes record every instance with its callback. The fake ResizeObserver has `observe` and `unobserve` and records both. The fake `document.querySelectorAll` gives the fake trees only for `'#ptree:not([data-obs])'`, leaves out a tree whose `dataset.obs` is set, and gives `[]` for every other selector. Each fake tree has `dataset: {}`, `isConnected: true`, offsetWidth 300 and `parentElement.querySelector('.tsplit')` → a fake bar with `setAttribute`. `innerWidth` 1000 is a global set through `globals()`. The test runs every kept MutationObserver callback, then finds the ResizeObserver that observed the tree: after its callback runs with that tree, the bar has `aria-valuenow` "30". A second fake tree and the mutation callbacks again: the first tree is unobserved, the second is observed. Then the second tree gets `isConnected: false`, the query gives no tree, and the mutation callbacks run: the second tree is unobserved.
- `test/chat-pr-checklist-modules.test.mjs`: one `drawFakeFiles()` test also asserts that the `.tsplit` HTML has `aria-valuemin="0"`, `aria-valuemax="100"` and `aria-valuenow="0"` (no `window` in that harness, so `widthShare()` gives 0). This proves that the template runs with no `window`.
- `test/dashboard-page-layout.test.mjs`: a new test that reads page.html and asserts that each of `#asplit`, `#csplit`, `#lsplit` has `aria-valuemin="0"`, `aria-valuemax="100"` and an `aria-valuenow` attribute, and that main.js has `watchPageDividers(byId);` and imports it from `./shell/divider-value.js`.
- Each test fails without the change: the attributes, the module and the call do not exist today (`grep -rn "aria-valuenow" apps/dashboard/page apps/dashboard/features/pr` finds nothing today).

### End-to-end tests

- None: the project has no HTTP endpoint change, and the repo has no end-to-end harness ("Test (end to end)" is not available yet in AGENTS.md Commands). The browser test covers the page.

### Harness constraints

- The unit tests run in Node with fake DOM objects: they cannot measure real layout widths or run axe. The real values after a drag and the axe result go to the Browser test.

### AI output

None.

## Browser test

- Routes: `/dashboard` with a plan open (plan view, the chat open), the side pane open (a log or a report), and Files changed of a plan with a PR or local changes, in "One column" and "Side by side" table view.
- Siblings: all five dividers: `#asplit`, `#csplit`, `#lsplit`, `.tsplit`, `.dsplit`. The Monaco diff view has its own sash (not ours): no check. `.dsplit` shows only in the table diff, which Files changed uses when Monaco does not load: block the requests to `cdn.jsdelivr.net` in the browser (route abort) for the `.dsplit` checks.
- Edge cases: `#chat` and `#logpane` are hidden when closed, so their divider reads 0 until the pane opens; at 390 px `#lsplit` is hidden (`features/checklist/cards.css`), so axe skips it there and its row is "not applicable" at that width. Start each drag and arrow-key check from a position away from the clamps (for example the default width); at a clamp an arrow key toward it leaves the value unchanged, and that is correct.
- Same in every place:

  | Divider | Start (page load) | Drag | Arrow key | Double-click | Window resize |
  | --- | --- | --- | --- | --- | --- |
  | `#asplit` | aria-valuenow = round(aside width / window width × 100) | value follows | ±40 px changes the value | default width value | value changes |
  | `#csplit` | same for `#chat` | same | same | same | same |
  | `#lsplit` | same for `#logpane` | same | same | same | same |
  | `.tsplit` | same for `#ptree` | same | same | same | value changes (the px width stays) |
  | `.dsplit` | round(diffRatio × 100), 50 by default | same | ±5 | 50 | stays the ratio |

- Widths: 1440 px and 390 px with touch, for the plan view, the side pane and Files changed.
- Account and data: a test dashboard on a free port with a throwaway HOME and a made-up project with one plan (the browser-test profile of claude-config).
- What to compare: run axe on the old app (http://127.0.0.1:4899) and on the new test dashboard on the same views. The old app is the live service: on it, only open views and run axe; click no button that posts (no launch, no chat send, no save). Every drag, key and click of the divider checks runs on the new test dashboard only, on a free port, after the check that every project root of its `/api/state` is in the test's own folder (apps/dashboard AGENTS.md, "A test dashboard proves it is its own before it writes"). The old app reports `aria-required-attr` on the dividers; the new one reports none. Confirm that axe reports no color-contrast result on `#pageDash` on either; when it does, list it as an open item for #202.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/divider-value.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/page-modules-c.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-page-layout.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-activity-bar.test.mjs
node .claude/scripts/check-slot.mjs full
```

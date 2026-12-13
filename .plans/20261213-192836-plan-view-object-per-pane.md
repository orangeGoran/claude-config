# Plan: The plan view as an object per pane (split panes 1b)

- **Base**: main
- **Parent**: `.plans/20261213-163343-split-panes-parent.md`
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

The plan view (the open plan, Files changed, the PR tab, the worktree view, the upgrade view and the project chat head) becomes one object with its own root element. Its writers draw into that root and find their parts by `data-v="<name>"` inside it, not by a fixed id. The state of "the view on screen" that is now kept once per page (the last drawn signature, the last PR draw, the Monaco diff editor, the files view width state, the shown file tree, the not-pushed tick) moves into the view object.

This is plan 1b of the parent plan. It changes no behaviour: the page still shows one view in `#detail`. Plan 1c then binds a second view into a second pane.

## Context

- Parent plan sections: Decisions taken by the owner (one page, a pane object per pane; 4A one tab lives in one pane), Child plans (1b).
- Decisions taken for this plan: None asked. The approach mirrors plan 1a (the chat object, `data-c`).
- Open decisions this plan does not take: None.
- 4A makes this plan smaller: one plan is open in at most one pane. So the state kept per plan key (`prTab`, `prData`, `prDiff`, `prFile`, `prFileQ`, `prClosedDirs`, `diffShown`, `diffHeld`, the merged card state) stays as it is. Only the state of "the view on screen" moves.
- Old data: none. No saved key changes (`dash-diff-ratio`, `dash-tree-w` keep their shape).

## Hard rules

- **Restart after dashboard changes.** Page files change; the owner runs `npm run restart` after the merge.
- **No npm dependencies.** Not touched.
- **Public repo: no private data.** Test data is made up.
- **Global rules affect every project.** Not touched.
- **Never stop processes by name.** The browser check starts a test dashboard on a free port and stops it by its task or PID.
- **Tests for logic changes.** A new test file proves that two view objects keep their own parts and state; the tests that pin the old ids change with the code.
- **Docs: current state only.** `apps/dashboard/AGENTS.md` gets one rule for the view object.

## Contracts

None. No endpoint, no server code, no saved key changes.

## Reference implementation

- Closest existing pattern: the chat object of plan 1a (`chatBind(p, root)` in `features/chat/panel.js`: `c.root`, `c.$(name)` by `data-c`, `c.live`; `ctx.ch` is the chat of the focused pane; `setChatSel(s, c = ctx.ch)` takes the focused chat as a default).
- Mirror: `c = chatBind(p, root)` → `v = viewBind(root)` in a new `page/js/shell/view.js`; `c.$('cin')` → `v.$('prview')`; `ctx.ch` → `ctx.view`.
- Deviations:
  - The writers take the view as a last argument with the default `ctx.view` (`renderDetail(loadPlan, v = ctx.view)`), not as a first argument. About 40 callers redraw "the view on screen"; 1c passes a view only where a pane redraws itself.
  - `ctx.lastPrDraw` and `ctx.lastDetailSig` stay as names on the operations objects: main.js maps them to `ctx.view.prDraw` and `ctx.view.sig`. The writers inside the view code use `v.prDraw` and `v.sig`.
  - `#detail` stays the id of the root in 1b (the page CSS and the narrow layout use it); 1c gives each pane its own root.
  - The body class `review` (Files changed takes the window) stays page-wide; 1c decides it per pane.

## Affected files

- `apps/dashboard/page/js/shell/view.js` — new: `viewBind(root)` returns `{ root, $, prDraw, sig, mono, files }`.
- `apps/dashboard/page/js/main.js` — modified: `lastDetailSig` and `lastPrDraw` lets go; a `view` from `viewBind(byId('detail'))`; the getters and setters map to it; operations get a `view` getter.
- `apps/dashboard/features/plans/plan-detail.js` — modified: `renderDetail` draws into `v.root` with `data-v` parts.
- `apps/dashboard/features/pr/selected-lines.js` — modified: `renderLocalTab`, `renderPrTab`, `drawBarAction`, `prAct` use the view.
- `apps/dashboard/features/pr/view.js` — modified: `drawPr` uses the view.
- `apps/dashboard/features/pr/monaco.js` — modified: `drawFilesView`, `mountMonaco` and the width redraw use the view; `monoEd`, `filesP`, `narrowCtx`, `narrowOff`, `composingQ`, `widthPending`, `widthHold`, `tablePlace`, `heldPlace` move into `v.mono` / `v.files`.
- `apps/dashboard/features/pr/not-pushed.js` — modified: `localStrip` parts and `localTick` use the view.
- `apps/dashboard/features/pr/diff.js` — modified: reads `v.prDraw`.
- `apps/dashboard/features/pr/dividers.js` — modified: the file tree lookup uses `data-v`; the shown tree is kept per tree element.
- `apps/dashboard/features/pr/worktree-view.js` — modified: `renderWtDetail` uses the view.
- `apps/dashboard/features/settings/panel.js` — modified: `renderUpgradeDetail`, `renderProjectChatDetail` use the view.
- `apps/dashboard/features/settings/guide.js` — modified: `renderEmptyDetail`, `markDetailProject` use the view root.
- `apps/dashboard/page/js/pr/tabs.js` — modified: `filesBtn`, `drawHdTabs`, `bindPrTabs` use the view.
- `apps/dashboard/page/js/shell/state-poll.js`, `keys.js`, `activity-bar.js`, `copy.js`, `sticky-note.js`, `divider-value.js` — modified: the readers of the moved ids.
- `apps/dashboard/features/checklist/panel.js` — modified only when it reads a moved id.
- CSS: `page/js/pr/review.css`, `page/js/shell/panel-frame.css`, `page/js/shell/status.css`, `features/plans/plan-tree.css`, `features/chat/panel.css` — modified: rules on the moved ids use `[data-v="<name>"]`.
- `apps/dashboard/AGENTS.md` — modified: one rule "A view function takes its view object".
- `apps/dashboard/test/view-object.test.mjs` — new.
- The tests that pin the moved ids or the moved lets (map of 2026-12-13): `test/chat-pr-checklist-modules.test.mjs`, `test/detail-sig.test.mjs`, `test/dashboard-sessions-page.test.mjs`, `test/page-modules-b.test.mjs`, `test/page-modules-c.test.mjs`, `test/dashboard-page-layout.test.mjs`, `test/dashboard-scope-page.test.mjs`, `test/not-ready.test.mjs`, `test/divider-value.test.mjs`, `test/dashboard-activity-bar.test.mjs`, `test/chat-object.test.mjs`, `test/features.test.mjs` — modified.
- `changelog.d/20261213-plan-view-object-per-pane.yaml` — new.
- `docs/roadmap.md` and the parent plan — modified: 1b written.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `viewBind` | `page/js/shell/view.js` | named export | `page/js/main.js` | the operations objects get a `view` getter |

## Breaking changes

None outside the page: the ids are page-internal. The tests in Affected files change with them.

## Steps

1. Add `page/js/shell/view.js` with `viewBind(root)`; bind `view` in main.js; map `lastPrDraw` / `lastDetailSig` getters and setters to it; add `view` getters.
2. Move the ids of `renderDetail` (actions, morebox, stSel, tagRow, tagIn, tagOpts, sessbox, planfold, planmd, prview, editL, filesBtn, ract) to `data-v`; update their readers.
3. Same for `renderLocalTab`, `renderPrTab`, `drawBarAction`, `prAct` (rback, rseen, ract, prview) and `drawPr` (practs, mbox, mstat, mmethod, mdel, madminl, madmin, mgo, mwhy, prbody, prdec, prmore). A `for=` / `aria-describedby` that pointed at an id gets a wrapping label or an id made from the view.
4. Same for `drawFilesView` (ptree, pfq, pfcount, ptrows, mono, showbig, ldiscard, lpush); move the monaco.js view state into the view; update dividers and divider-value.
5. Same for `renderWtDetail`, `renderUpgradeDetail` (upreport), `renderProjectChatDetail` (pcBack, pcArch), `renderEmptyDetail`.
6. Update the CSS rules on the moved ids.
7. Update the readers in shell files (keys, activity-bar, copy, sticky-note, state-poll).
8. Update the tests that pin the ids; add `test/view-object.test.mjs`; AGENTS.md rule; changelog entry.

## Tests

### Unit tests

- Two views bound to two roots: `renderDetail` into view A does not touch view B; `v.$('prview')` finds the part of its own root.
- `v.sig` and `v.prDraw` are per view: drawing view A leaves B's values.
- The files view state (`v.files`, `v.mono`) is per view.
- No page file reads a moved id with `byId(` (source scan).

### End-to-end tests

None: no endpoint changes.

### Harness constraints

The page tests run in node with fake elements; Monaco itself does not load there. The browser check covers the real Monaco diff.

### AI output

None.

## Browser test

- Routes: the dashboard home; a plan with a PR (Plan tab, Files changed with the Monaco diff, the PR tab); a worktree; a project chat head; the empty view.
- Widths: 1440 px and 390 px with touch.
- What to compare: the live dashboard on http://127.0.0.1:4899 against a test dashboard of the branch: the same screens look and act the same; no console errors; no old ids left in `#detail`.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/view-object.test.mjs
node .claude/scripts/check-slot.mjs full
```

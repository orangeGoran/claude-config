# Plan: At 600 px or less, put the plan chat under the plan, not beside it

- **Base**: main
- **Tickets**: #225
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

On a window of 600 px or less (a phone at 390 px), the plan view with its chat open gives the plan about 60 px and the chat runs past the right edge (#225). After this change, at 600 px or less the plan fills the full width on top and the chat fills the full width below it. Nothing goes past the right edge, and the toasts and the merged card stay inside the window. Wide windows and the Board view do not change.

## Context

- Parent plan sections: none. This is a follow-up defect of the [PR #224](https://github.com/orangeGoran/claude-config/pull/224) browser test (finding B1, older defect on main too).
- Root cause: `apps/dashboard/features/chat/panel.css` gives `#chat` the rule `flex:0 0 auto; width:calc(460px * var(--fs)); min-width:320px; max-width:70vw`. The chat sits in `.mainrow` (`display:flex`, a row, `apps/dashboard/page/js/shell/base.css`) beside `section#detail` (`section { flex:1 }`, `apps/dashboard/features/plans/plan-tree.css`). At 390 px the icon bar takes `calc(48px * var(--fs))` and the plan list starts hidden (`sideStartHidden()` in `apps/dashboard/page/js/shell/activity-bar.js`), so about 324 px stay for the plan, the 6 px divider `#csplit` and the chat (390 − 48 icon bar − 6 icon-bar gap − 2 × 6 window padding, `.wrap { padding:0 6px 6px }` and `.actbar … margin-right:6px` in `apps/dashboard/page/js/shell/panel-frame.css`). `min-width:320px` wins over `max-width:70vw` (273 px at 390 px), so the plan keeps only what is left, and the window padding (`.wrap { padding:0 6px 6px }`, `panel-frame.css`) pushes the chat past the right edge. `setChatWidth()` in `apps/dashboard/features/chat/panel.js` also clamps an inline width to at least 320 px.
- Sibling: the checklist view already handles 600 px or less: `renderChecklist()` in `apps/dashboard/features/checklist/panel.js` shows no conductor chat there (`syncChat(null)` when `matchMedia('(max-width: 600px)')` matches). The plan view cannot do that: the chat is how the owner talks to the plan's session, so it must stay.
- `--chatw`: `initChatPanel()` in `apps/dashboard/features/chat/panel.js` sets `--chatw` on `document.body` (inline style) to the width of `#chat` plus `#csplit`, from a ResizeObserver. `#toasts` (`apps/dashboard/page/js/alerts/toasts.css`) and `#mergedcard` (`apps/dashboard/page/js/pr/merged.css`) sit at `right:calc(var(--chatw, 0px) + 16px)`. A stacked chat is about full width, so without a reset they would go past the left edge. The new block sets `--chatw:0px !important` (a stylesheet `!important` beats the normal inline value), so they sit at `right:16px`; the block also lifts `#toasts` above the stacked chat (see Decisions). The sibling plan `.plans/20261212-140253-side-pane-left-of-chat.md` (#227) puts `#logpane` at `right:var(--chatw, 0px)`; the reset keeps the side pane at the right edge on a phone too.
- The Board: `body.boardview` with a plan open (`body.bpanel`, set in `apps/dashboard/page/js/ship/board.js`) has `body.bpanel:not(.review) section#detail { flex:0 0 clamp(380px, 34vw, 680px) }` and `section#board { order:-1 }` in `apps/dashboard/page/js/ship/board.css`. That rule is more specific than the new one, and in a column it would make the plan 380 px tall and the board 0 px. So every rule of the new block is scoped with `body:not(.boardview)`: the Board keeps its current layout. The Board on a phone is outside this plan.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: the plan list at 600 px or less when the owner opens it with 🗂 (it takes `calc(100vw - 80px - 48px * var(--fs))` and leaves about 80 px for the plan area, by design of `activity-bar.css`; a click on a plan row hides it again). This plan does not change it.
- Overlap: the plan `.plans/20261211-175211-dashboard-chats-side-view.md` (#191) step 19 adds `body.chatmid` rules for the chat panel CSS (`body.chatmid .mainrow { flex-direction:column; }`, `body.chatmid #chat { flex:1 1 0; … width:auto !important; … }`, `body.chatmid #toasts, body.chatmid #mergedcard { right:16px; }`). At 600 px or less its `#chat` rule and this plan's `body:not(.boardview) #chat` rule have the same specificity (1,1,1), so the later one in the file wins. When this plan lands first, that plan's rules must come after this plan's `@media (max-width:600px)` block, so the chat-in-the-middle layout wins inside `body.chatmid`; and its `#toasts` place must also be checked against this plan's `bottom:55vh`. This plan cannot add that rule: the class `chatmid` does not exist on main yet.
- Related ticket not covered: #226 (Files changed at 390 px: header overlaps the project chip, Whole file cut, diff wraps one letter per line). Files changed uses the same `.mainrow`, so the new rule also puts its chat under the diff. The browser test reports which parts of #226 are left; this plan does not claim to close #226.

## Decisions taken for the owner

- **Layout at 600 px or less: plan on top, chat below (stacked), each full width.** Reason: a CSS-only fix in the chat's own file; the owner keeps the plan and the chat on one screen; no new button or state. The other options were to hide the chat (the checklist pattern; it loses the only way to talk to the session) or to show the chat over the plan with a Plan / Chat switch (new state and keys, bigger change).
- **Split: the chat takes 55 % of the height, the plan 45 %.** Reason: the chat needs room for its box and a few messages; the plan scrolls on its own (`section { overflow-y:auto }`).
- **The breakpoint is 600 px**, the same as the other phone rules (`base.css`, `activity-bar.css`, `checklist/panel.js`). Reason: one phone width in the whole page.
- **The Board view is left out (`body:not(.boardview)`).** Reason: its plan panel has its own more specific width rule; stacking it needs its own design, and #225 is about the plan view.
- **Toasts and the merged card: `--chatw` is `0px` while stacked, so they sit at the right edge (`right:16px`); the toasts move up to the plan part (`bottom:55vh`, the list capped at `max-height:calc(45vh - 72px)`), so they never cover the chat box.** Reason: `toasts.css` says the toasts "never cover its input"; the stacked chat holds the lower 55 % of the row, so the toasts go above it, over the plan, which scrolls. The merged card (`top:120px`) needs only the `--chatw` reset.

## Hard rules

- Restart after dashboard changes: the change is in `apps/dashboard/features/chat/panel.css`. The pipeline runs in a worktree, so its report lists `npm run restart` under Open items, and the PR's After merge says it.
- No npm dependencies: CSS and a node:test file only; no package.
- Public repo: no private data: no names, paths or secrets; the test uses no data.
- Global rules affect every project: not touched (no root CLAUDE.md, no skills/).
- Never stop processes by name: the browser test starts a test dashboard and stops it by its PID.
- Tests for logic changes: a new static test file `apps/dashboard/features/chat/panel-narrow.test.mjs` checks the rule in the joined page CSS (`pageCss()`); the browser test checks the real layout.
- Docs: current state only: the CSS comment above the new rule says what it does, in simple English; no doc file changes.

## Contracts

None.

## Reference implementation

- Closest existing pattern: the phone rule of the side pane, `@media (max-width: 440px) { #logpane { min-width:0 !important; width:100% !important; } #lsplit { display:none; } }` in `apps/dashboard/features/checklist/cards.css`: it overrides the inline width that the drag sets (`setLogWidth()` in `apps/dashboard/features/pr/selected-lines.js`) with `!important` and hides the divider. Also the phone block `@media (max-width:600px)` in `apps/dashboard/page/js/shell/activity-bar.css`.
- Files read end to end: `apps/dashboard/features/chat/panel.css` (lines 1–12, the `#chat` and `.csplit` rules), `apps/dashboard/page/js/shell/activity-bar.css`, `apps/dashboard/page/js/shell/activity-bar.js`, `apps/dashboard/page/js/shell/panel-frame.css`, `apps/dashboard/page/styles.mjs`, the `.wrap`, `.maincol`, `.mainrow`, `aside` rules and both `@media (max-width:…)` blocks of `apps/dashboard/page/js/shell/base.css`, `setChatWidth()` and `syncChat()` in `apps/dashboard/features/chat/panel.js`, the 600 px test of `apps/dashboard/test/dashboard-activity-bar.test.mjs`.
- Mirror: `#logpane` phone rule (`width:100% !important`, `#lsplit { display:none }`) → `#chat` phone rule (`width:auto !important`, `#csplit { display:none }`); `block()` and `pageCss()` checks of `dashboard-activity-bar.test.mjs` → `panel-narrow.test.mjs`.
- Deviations: the rule also turns `.mainrow` into a column — the side pane is a fixed overlay and needs no row change, the chat is a flex child of `.mainrow`. `width:auto` and not `100%` — in a flex column, `auto` lets the default `align-items:stretch` fit the chat to the row; `100%` would also fit (`* { box-sizing:border-box }` in `base.css`), so the choice only keeps the chat sized by its row, not by a number. The rules are scoped with `body:not(.boardview)` — the Board's own panel rule is more specific (see Context). The block also resets `--chatw` — the side pane rule has no such reader.

## Affected files

- `apps/dashboard/features/chat/panel.css` — modified: a new `@media (max-width:600px)` block after the `.csplit` rules.
- `apps/dashboard/features/chat/panel-narrow.test.mjs` — new: static checks of the new block in the joined page CSS.
- `changelog.d/20261212-narrow-plan-chat-stack.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `panel.css` is already in the `css` list of the `chat` entry of `FEATURES` (`apps/dashboard/features/index.mjs`), and `pageCss()` of `apps/dashboard/page/styles.mjs` joins it after the core CSS. The new test file matches the `apps/dashboard/features/*/*.test.mjs` glob of the `test` script in `package.json`.

## Breaking changes

None. Above 600 px no rule changes, and the Board view does not change at any width. `setChatWidth()` and the saved width `dash-chat-w` do not change; at 600 px or less the `!important` width wins over the inline width, and the saved width comes back on a wide window. The consumers of `--chatw` (`apps/dashboard/page/js/alerts/toasts.css`, `apps/dashboard/page/js/pr/merged.css`, and `#logpane` once the plan `.plans/20261212-140253-side-pane-left-of-chat.md` lands) read `0px` at 600 px or less outside the Board, the same value as with no chat.

## Steps

1. In `apps/dashboard/features/chat/panel.css`, after the line `.csplit:hover, .csplit:focus-visible, body.dragging .csplit.on { … }`, add a comment and this block (2-space indent like the file):
   ```css
   /* a phone (600 px or less): no room beside the plan, so the chat goes under it, both full width; the divider hides.
      The toasts and the merged card read --chatw: 0px puts them at the right edge; the toasts go up over the plan, so
      they never cover the chat box. The Board keeps its own layout */
   @media (max-width:600px) {
     body:not(.boardview) { --chatw:0px !important; }
     body:not(.boardview) .mainrow { flex-direction:column; }
     body:not(.boardview) .mainrow > section#detail { flex:1 1 0; min-height:0; }
     body:not(.boardview) #chat { width:auto !important; min-width:0; max-width:none; flex:0 0 55%; min-height:0; margin-top:6px; }
     body:not(.boardview) #csplit { display:none; }
     body:not(.boardview) #toasts { bottom:55vh; }
     body:not(.boardview) #toastList { max-height:calc(45vh - 72px); }
   }
   ```
   `width:auto !important` beats the inline width of `setChatWidth()` and `chatBind()` (`C.style.width = ctx.chatW + 'px'`). `--chatw:0px !important` beats the inline `--chatw` that `initChatPanel()` sets. `#csplit { display:none }` beats the core `.csplit { width:6px }`; with the row turned into a column, the 6 px `margin-top` is the gap that `#csplit` gave. `body:not(.boardview) .mainrow > section#detail` (specificity 1,2,2) beats `section { flex:1 }` of `features/plans/plan-tree.css`. `#chat[hidden]` still hides the chat (the block sets no `display` on `#chat`). `body:not(.boardview) #toasts` and `#toastList` (1,1,1) beat `#toasts { … bottom:16px … }` and `#toastList { … max-height:min(70vh, 640px) … }` of `apps/dashboard/page/js/alerts/toasts.css`; the feature CSS also loads later.
2. Create `apps/dashboard/features/chat/panel-narrow.test.mjs` (node:test, `import { pageCss } from '../../page/styles.mjs'`, a local `block(text, from, to)` helper like the one in `apps/dashboard/test/dashboard-activity-bar.test.mjs`) with the cases of ## Tests.
3. Run `node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/panel-narrow.test.mjs`, then the regression run `node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-activity-bar.test.mjs` (it guards the other 600 px rules; this change is not expected to make it fail).
4. Add the release note with `/changelog-entry`: `changelog.d/20261212-narrow-plan-chat-stack.yaml` (summary: on a phone the plan chat is under the plan, not past the screen edge; customer note: yes).

## Tests

### Unit tests

In `apps/dashboard/features/chat/panel-narrow.test.mjs`, all on `pageCss()` (the CSS that the page gets):
- Finding the block: the test finds `body:not(.boardview) .mainrow { flex-direction:column; }`, then the last `@media (max-width:600px) {` before it (`lastIndexOf`), and takes the text up to the block's closing `\n  }`. So the other 600 px blocks of `base.css`, `activity-bar.css`, `review.css` and `guide.css` cannot match by chance. Fails without step 1.
- The block comes after the base `#chat { flex:0 0 auto; width:calc(460px * var(--fs)); min-width:320px; max-width:70vw;` rule in `pageCss()` (fails if the block moves before the base rule).
- Inside the block: `body:not(.boardview) #chat {` has `width:auto !important`, `min-width:0`, `max-width:none` and `flex:0 0 55%` (fails without the override of the 320 px floor, of the inline width, or of the height split).
- Inside the block: `body:not(.boardview) .mainrow > section#detail {` has `flex:1 1 0` and `min-height:0` (fails when the plan cannot shrink and pushes the chat off the bottom).
- Inside the block: `body:not(.boardview) #csplit { display:none; }` (fails when the divider stays).
- Inside the block: `body:not(.boardview) { --chatw:0px !important; }` (fails when the toasts and the merged card keep the full chat width as their right offset).
- Inside the block: `body:not(.boardview) #toasts { bottom:55vh; }` and `body:not(.boardview) #toastList { max-height:calc(45vh - 72px); }` (fails when the toasts stay at the bottom over the chat box).
- Every rule line inside the block (the lines after the `@media (max-width:600px) {` opener that hold a `{`) starts, after its indent, with `body:not(.boardview)` (fails when a rule also hits the Board).

### End-to-end tests

None — the project has no end-to-end harness ("Test (end to end)": not available yet), and no endpoint changes.

### Harness constraints

A node:test file cannot compute a layout: it proves the rule is in the page CSS and in the right order, not the drawn widths. The drawn widths (plan width, chat inside the window) go to the browser test.

### AI output

None.

## Browser test

- Routes: `/` with a plan open that has a chat session (the plan view with `#chat` shown), and the same plan in Files changed (`body.review`).
- Siblings: the checklist view at 390 px (it shows no chat; it must stay so), the Board with a plan open (`body.bpanel`, at 390 px: no change to the old app), the Board with Files changed open (`body.boardview.review`, at 390 px: no change to the old app), the side pane `#logpane` at 390 px (its own 440 px rule), a toast and the merged card at 390 px (inside the window, at the right edge).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for the plan view and Files changed; also 600 px (stacked) and 601 px (side by side, as the old app) for the plan view, to prove the breakpoint.
- Account and data: as the `plans-dashboard` profile notes say (`~/.claude/browser-usability-test/projects/plans-dashboard/notes.md`, read by `/skill-3-test`): the new code runs as a test dashboard on a free port with a throwaway HOME, a throwaway repo and one made-up plan with a chat session; before the first click or post, the script checks that every project root in its `/api/state` is inside the test's own folder (`apps/dashboard/AGENTS.md`, "A test dashboard proves it is its own before it writes"). The test dashboard is stopped by its PID. The old code is the app on http://127.0.0.1:4899 with the same made-up data, as the notes say; before the compare, the test confirms that the old app answers and shows the same made-up plan.
- Edge cases:
  - Toasts at 390 × 844 px and 390 × 500 px: with two or more toasts shown, the chat box can be tapped and typed into, and no toast box overlaps the chat box rectangle (`getBoundingClientRect()` of `#toasts` and of the chat input). This is a pass criterion, not only a report.
  - A short window (390 × 500 px), also with a wrapped chat head, the group chat tabs or a permission prompt shown: the chat list and the chat box both stay visible and usable; report it as a finding if the box is cut.
  - The plan list opened with 🗂 at 390 px: the plan and the chat get about 80 px (open decision in Context, unchanged); report only that nothing goes past the right edge.
  - Switch to another plan at 390 px, then widen to 1440 px: the chat gets the saved dragged width back (`chatBind()` writes `ctx.chatW` inline, the narrow rule only overrides it).
  - The checklist view with its conductor chat at 1440 px, then resized to 390 px before the next draw: report the layout (the chat is stacked until `renderChecklist()` draws again and hides it).
- What to compare: the old app on http://127.0.0.1:4899 against the new code.
  - 390 px, plan view with chat: old — `#detail` about 60 px wide, `#chat` right edge past the window. New — `#detail` and `#chat` both span the width inside the window padding (right edge of `#chat` ≤ window width), `#chat` under `#detail`, `#csplit` not shown, the chat input box can be typed into, and the page has no horizontal scroll (`document.documentElement.scrollWidth <= innerWidth`).
  - 390 px, Files changed with chat: report whether the chat is now under the diff and which parts of #226 remain (header overlap, Whole file, letter wrap); no new defect.
  - 1440 px: no difference to the old app (chat beside the plan, drag and double-click on `#csplit` work, saved width kept).
  - Resize 1440 → 390 → 1440 with a dragged chat width: the wide view gets the dragged width back.

## How to verify

The second command is a regression run: it reads `base.css` and `activity-bar.css`, not this change.

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/panel-narrow.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-activity-bar.test.mjs
grep -n "body:not(.boardview) .mainrow { flex-direction:column; }" apps/dashboard/features/chat/panel.css
node .claude/scripts/changelog-validate.mjs --base origin/main
```

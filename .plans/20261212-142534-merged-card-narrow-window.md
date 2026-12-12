# Plan: The PR merged card starts hidden on a narrow window

- **Base**: main
- **Tickets**: #230
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

On a window of 600 px or less (a phone at 390 px, a narrow Shipyard window), the "PR merged" card no longer covers the plan view or the Files changed file list. It starts hidden, as if the owner clicked its – button; the **Merged card** button in the plan's merged line shows it, fully inside the window also when the plan chat is open. A wider window shows the card as today. This fixes ticket #230 (finding B2 of the browser test of the Monaco crossorigin run, PR #229). It serves the dashboard page of `docs/roadmap.md`; no parent plan covers it.

## Context

- Parent plan sections: none. `docs/roadmap.md` has no section on narrow windows; the 600 px breakpoint already exists in the page (`narrow()` in `apps/dashboard/page/js/shell/activity-bar.js`, the `matchMedia('(max-width: 600px)')` checks in `apps/dashboard/features/checklist/panel.js`, the `@media (max-width:600px)` blocks of `page/js/shell/base.css` and `page/js/pr/review.css`).
- Root cause (read in the source): `apps/dashboard/page/js/pr/merged.css` → `#mergedcard { position:fixed; right:calc(var(--chatw, 0px) + 16px); top:120px; z-index:45; width:min(340px, calc(100vw - 32px)); … }`. At 390 px the card is 340 px wide (390 − 32 = 358 > 340), so it covers almost the full width from 120 px down, over every view under it. `paintMergedCard()` in `apps/dashboard/features/pr/merged-card.js` shows it for each plan whose PR is merged (`mergedCardShows()`), with no width check. The – button (`#mcMin`) adds the plan key to `mergedSmall`, which hides the card until the page reloads; the merged line's **Merged card** button (`data-mcopen`) deletes the key from `mergedSmall` and paints the card again.
- Second cause, for a card that the owner opens on a narrow window: `initChatPanel()` in `apps/dashboard/features/chat/panel.js` sets `--chatw` on `document.body` to the width of `#chat` plus `#csplit` (a ResizeObserver). `#chat` has `min-width:320px` (`features/chat/panel.css`), so at 390 px with the chat open `--chatw` is at least 320 px plus the divider, the card's right offset is at least 336 px, and a 340 px card starts left of the window edge. The fix is in this plan (step 5: at 600 px or less the card sits at `right:16px`), so it does not depend on the plan of #225.
- The merged line (`mergedLine()`) shows in the plan view (`features/plans/plan-detail.js`), the worktree view (`features/pr/worktree-view.js`) and the upgrade-run view (`features/settings/panel.js`), so the owner always has a way to open a hidden card.
- Siblings: the toasts (`page/js/alerts/toasts.css`) sit at the bottom right and are short-lived; the sticky note is opened by the owner. Neither shows by itself over the page for days, so neither has this defect.
- Overlap with other plans: the plan `.plans/20261212-140244-narrow-plan-chat-stack.md` (#225) sets `--chatw:0px !important` at 600 px or less (its own block, not in `merged.css`), so the card's right offset becomes 16 px there too; with both plans merged, both rules give the same place, and neither needs the other. Its browser test expects to see the merged card at 390 px: when this plan lands first, that check needs a click on Merged card first. The running plan `.plans/20261212-140529-files-changed-narrow-window.md` (#226) changes `review.css`, `diff.js`, `monaco.js`, `main.js` and the tests `chat-pr-checklist-modules.test.mjs`, `page-modules-c.test.mjs`, `dashboard-page-layout.test.mjs`, plus `docs/plans-dashboard.md`. This plan shares with it `chat-pr-checklist-modules.test.mjs` (new tests after the existing merged card test, far from the Monaco tests), `dashboard-page-layout.test.mjs` (another test: this plan edits only the merged card test) and `docs/plans-dashboard.md` (another paragraph). It is a merge overlap, not a code dependency: no `Waits for` line.
- Old data: none. The change reads only the window width; the stored keys `dash-merged-ok` and `dash-merged-pos` do not change.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: none.

## Decisions taken for the owner

- **On a window of 600 px or less, the card starts hidden (option "start closed"), not smaller and not moved.** Reason: at 390 px any card of useful size covers a large part of the view (the ticket's three options: shrink, move or start closed); the merged line already says "✓ PR #n was merged" and has the **Merged card** button, so the owner loses no information and can open the card with one click. A smaller or moved card still covers content on a phone.
- **A click on Merged card shows the card on a narrow window until the page reloads**, the same lifetime as the – button. A click on a wide window counts too: when the window then gets narrow in the same page load, that plan's card stays open; – hides it again. Reason: one rule for the two in-page picks; nothing new is stored; the owner asked for that card.
- **An opened card on a narrow window sits at the right edge (`right:16px`), over the chat when the chat is open**, not left of the chat. Reason: at 390 px there is no room left of a 320 px chat; the owner opened the card on purpose and closes it with – or Okay, close. A card that the owner dragged keeps its place, kept inside the window by `placeMergedCard()` (the inline `left` and `right:auto` win over the stylesheet).
- **The breakpoint is 600 px**, the same query as `narrow()` in `activity-bar.js`. Reason: one narrow layout for the whole page.
- **The card follows a window resize across 600 px without a reload** (a `matchMedia` change listener paints the card of the open plan again). Reason: Shipyard windows are resized often; a card that stays hidden on a wide window, or stays open after the window gets narrow, would not match the rule.

## Hard rules

- Restart after dashboard changes: the change touches `apps/dashboard/features/pr/merged-card.js`, so `npm run restart` runs after the merge; the run report lists it under Open items (a worktree run does not restart).
- No npm dependencies: plain browser JS (`matchMedia`) only.
- Public repo: no private data: no names, paths or secrets; tests use made-up plan keys such as `acme/a`.
- Global rules affect every project: not touched (no root CLAUDE.md or `skills/` change).
- Never stop processes by name: the browser test stops its test dashboard by PID.
- Tests for logic changes: the new pure helper `mergedCardHidden()` gets a unit test, and the paint, click and width-change flow gets a behaviour test with a fake ctx and a fake `matchMedia`, both in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`; the wiring and the CSS rule get source asserts in `apps/dashboard/test/dashboard-page-layout.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md` (the paragraph "When the open plan's PR is merged, a card on the right says so.") gets one ASD-STE100 sentence on the narrow window, and its button name is corrected to the label the card shows (**🧹 Clean up**). The release note is in ASD-STE100.

## Contracts

None. No endpoint, schema or stored value changes. `localStorage` keys `dash-merged-ok` and `dash-merged-pos` keep their meaning.

## Reference implementation

- Closest existing pattern: the – button of the same card (`mergedSmall`, `#mcMin`, the `data-mcopen` click handler in `initMergedCard()`), which already hides the card per plan until the page reloads; and the width check `const narrow = () => matchMedia('(max-width:600px)').matches;` in `apps/dashboard/page/js/shell/activity-bar.js`.
- Files read end to end: `apps/dashboard/features/pr/merged-card.js`, `apps/dashboard/page/js/pr/merged.css`, the `prOperations` object and `initMergedCard(prOperations)` in `apps/dashboard/page/js/main.js`, the merged card tests in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` (test "merged card eligibility honors closure, age and worktrees") and `apps/dashboard/test/dashboard-page-layout.test.mjs` (test "the page: the merged card shows for a fresh merge or a worktree left on disk, until you close it").
- Mirror: `mergedCardShows(p, closed, now)` (a pure exported helper with a test) → `mergedCardHidden(key, small, opened, narrow)`; the `mergedSmall` set → a new `mergedOpened` set; `window.addEventListener('resize', placeMergedCard)` in `initMergedCard()` → a `matchMedia(MERGED_NARROW)` change listener next to it.
- Deviations: none. The helper takes `narrow` as a parameter (not a `matchMedia` call inside) so the test needs no fake window.

## Affected files

- `apps/dashboard/features/pr/merged-card.js` — modified: new exports MERGED_NARROW and mergedCardHidden, a mergedOpened set, the Merged card click adds to it, paintMergedCard computes small with mergedCardHidden, and initMergedCard adds a width change listener
- `apps/dashboard/page/js/pr/merged.css` — modified: a 600 px rule that puts the card at the right edge
- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — modified: unit test of mergedCardHidden and a behaviour test of the paint, click and width-change flow
- `apps/dashboard/test/dashboard-page-layout.test.mjs` — modified: source asserts of the wiring and the CSS rule in the existing merged card test
- `docs/plans-dashboard.md` — modified: one sentence on the narrow window in the merged card paragraph, and the Clean up button name
- `changelog.d/20261212-merged-card-narrow-window.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new exports stay inside `features/pr/merged-card.js` (already a page file of the `pr` entry); `main.js` does not read them, and `initMergedCard()` uses only the existing ctx names `find`, `selected` and `byId` of `prOperations`.

## Breaking changes

None. `paintMergedCard(p)`, `mergedLine(p)`, `mergedCardShows()` and `placeMergedCard()` keep their signatures. The existing assert `if (small) { M.hidden = true; return; }` of `dashboard-page-layout.test.mjs` stays true: step 2 keeps that line.

## Steps

1. `apps/dashboard/features/pr/merged-card.js`: after `const mergedSmall = new Set();`, add `const mergedOpened = new Set();   // plans whose card you showed with Merged card on a narrow window, until the page reloads`. Add, with ASD-STE100 doc comments, `export const MERGED_NARROW = '(max-width:600px)';` and `export function mergedCardHidden(key, small, opened, narrow) { return small.has(key) || (!!narrow && !opened.has(key)); }` (true when the owner hid the card with –, or when the window is narrow and the owner did not show the card with Merged card), and a module helper `const mergedNarrow = () => !!(globalThis.matchMedia && globalThis.matchMedia(MERGED_NARROW).matches);`.
2. `apps/dashboard/features/pr/merged-card.js` → `paintMergedCard(p)`: replace `small = mergedSmall.has(p.key)` with `small = mergedCardHidden(p.key, mergedSmall, mergedOpened, mergedNarrow())`. Keep the line `if (small) { M.hidden = true; return; }` unchanged. `small` is already part of `sig`, so a change of the width or the picks paints the card again.
3. `apps/dashboard/features/pr/merged-card.js` → the `data-mcopen` click handler in `initMergedCard()`: after `mergedSmall.delete(b.dataset.mcopen);`, add `mergedOpened.add(b.dataset.mcopen);`. → the `#mcMin` click in `paintMergedCard()`: after `mergedSmall.add(p.key);`, add `mergedOpened.delete(p.key);`, so – hides it again on a narrow window too.
4. `apps/dashboard/features/pr/merged-card.js` → `initMergedCard()`, next to `window.addEventListener('resize', placeMergedCard);`: when `globalThis.matchMedia` exists and its list has an `addEventListener` function (Safari before 14 has none; there the card follows the width at the next paint), add a `change` listener to `matchMedia(MERGED_NARROW)` that runs `const p = ctx.selected && ctx.find(ctx.selected); paintMergedCard(p || null);`. Write it as statements whose blocks end on the same line or with `});`, so no `}` stands alone at column 0 inside the (not indented) body of `initMergedCard()`: the source assert of ## Tests cuts the function at the first such line. (`paintMergedCard(null)` hides the card, as `plan-detail.js` and `checklist/panel.js` already call it.) Update the comment block `// --- merged card ---` with one sentence: on a window of 600 px or less the card starts hidden, and Merged card shows it.
5. `apps/dashboard/page/js/pr/merged.css`: after the line `#mergedcard .mcmin:hover { color:var(--fg); }`, add `@media (max-width:600px) { #mergedcard { right:16px; } }` with a one-line comment (on a narrow window the card sits at the right edge, over the chat: there is no room left of it). The base rule `#mergedcard { … right:calc(var(--chatw, 0px) + 16px) … }` comes before it with the same specificity, so the media rule wins; the inline `right:auto` of a dragged card still wins over both.
6. `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`: after the test "merged card eligibility honors closure, age and worktrees", add the unit test and the behaviour test of ## Tests.
7. `apps/dashboard/test/dashboard-page-layout.test.mjs`, in the test "the page: the merged card shows for a fresh merge or a worktree left on disk, until you close it": add the source asserts of ## Tests.
8. `docs/plans-dashboard.md`, the paragraph that starts "When the open plan's PR is merged, a card on the right says so.": after its first sentence, add: "On a window of 600 px or less, the card starts hidden so it does not cover the page; **Merged card** in the plan's merged line shows it at the right edge of the window." In the same paragraph, replace "**🧹 Clean up worktree and branch**" with "**🧹 Clean up**" (the label of `#mcClean` in `merged-card.js`).
9. Add the release note `changelog.d/20261212-merged-card-narrow-window.yaml` with `/changelog-entry` (summary: on a phone-wide window the PR merged card no longer covers the page; customer note: on a narrow window the card starts hidden, and the Merged card button shows it).

## Tests

### Unit tests

- `mergedCardHidden()` (in `chat-pr-checklist-modules.test.mjs`, with the module already imported as `merged`): wide window, no picks → false; wide window, key in `small` → true; narrow window, no picks → true; narrow window, key in `opened` → false; narrow window, key in both `small` and `opened` → true (– wins); narrow window, another key in `opened` → true. `merged.MERGED_NARROW` equals `'(max-width:600px)'`. Fails without step 1 (the export is missing) and when the narrow rule is wrong.

- Behaviour test of the flow (in `chat-pr-checklist-modules.test.mjs`, in the style of the tests there that stub `globalThis.document`): save `document` and restore it in `finally`; `window` and `matchMedia` do not exist in Node, so `finally` removes them with `delete globalThis.window` and `delete globalThis.matchMedia` (or restores them when they existed before). Stub `document = { addEventListener(type, fn) { … record the click fn … } }`, `window = { addEventListener() {} }`, and `matchMedia = (q) => ({ get matches() { return narrow; }, addEventListener(type, fn) { … record the change fn … } })` over a test variable `narrow`. Build a fake ctx: `byId` gives one fake card element `M = { hidden: true, dataset: {}, innerHTML: '', style: {}, addEventListener() {} }` for `mergedcard` and `null` for every other id; `find: (k) => (k === p.key ? p : null)`; `selected: p.key`; `esc`, `escA: esc`, `projLook: () => ({ short: 'acme' })`, `tabTitle: () => 'Plan A'`. `p = { key: 'acme/narrow-a', kind: 'plan', pr: { state: 'MERGED', number: 7, base: 'main', mergedAt: <one hour ago> } }` (a key that no other test closes). Call `merged.initMergedCard(ctx)`, then:
  1. `narrow = true`, `paintMergedCard(p)` → `M.hidden` is true (fails without step 2).
  2. `narrow = false`, fire the recorded change fn → `M.hidden` is false and `M.innerHTML` has `PR #7` (fails without step 4).
  3. `narrow = true`, fire the change fn → `M.hidden` is true.
  4. Fire the recorded click fn with `{ target: { closest: () => ({ dataset: { mcopen: p.key } }) } }` → `M.hidden` is false (fails without step 3).
  5. `ctx.selected = null`, fire the change fn → `M.hidden` is true (the listener hides the card when no plan is open).

### Source asserts

- In the existing merged card test of `dashboard-page-layout.test.mjs`: `moduleSrc` has `small = mergedCardHidden(p.key, mergedSmall, mergedOpened, mergedNarrow())` (fails without step 2), `mergedOpened.add(b.dataset.mcopen)` and `mergedOpened.delete(p.key)` (fail without step 3). Cut `initMergedCard` from the module text with `/^function initMergedCard\(operations\) \{[\s\S]*?\n\}$/m` (after `export ` is removed, as the test already does) and assert that the cut holds both `matchMedia(MERGED_NARROW)` and `addEventListener('change'` (fails without step 4; a check on the whole file would also match the `mergedNarrow` helper).
- In the same test: read `page/js/pr/merged.css` and assert that it has `@media (max-width:600px) { #mergedcard { right:16px; } }` after the base `#mergedcard {` rule (fails without step 5).

### End-to-end tests

- None: the change adds no endpoint (the project's end-to-end row is "not available yet").

### Harness constraints

- Node tests have no layout engine and no real `matchMedia`: they cannot see whether the card covers the file list or sits inside the window. The unit test checks the rule, the behaviour test checks the paint, click and width-change flow with a fake `matchMedia`, the source asserts check the wiring and the CSS rule, and the browser test checks the real page at 390 px, 600 px, 601 px and 1440 px.

### AI output

None.

## Browser test

- Routes: the plan view of a plan whose PR is merged in the last 7 days (the merged line and the card), and its Files changed tab (the screen of the ticket).
- Siblings: the worktree view of a worktree whose PR is merged, and the upgrade-run view (both show the merged line with Merged card); the toasts at 390 px (no change).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for both routes; 600 px and 601 px for the breakpoint.
- Account and data: the new code runs as a test dashboard on a free port under a throwaway HOME, started as `DASH_PORT=<free port> HOME=<throwaway dir> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (`DASH_PORT=` first, so the run's allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` of `.claude/scripts/auto-pipeline.sh` matches) and stopped by the PID that its start gave, with a made-up project `acme` and a plan with a Claude session (so the plan chat can open). Before the first click or post, the script checks that every project root in the test dashboard's `/api/state` is inside the test's own folder, and stops when one is not (`apps/dashboard/AGENTS.md`, "A test dashboard proves it is its own before it writes"). The merged PR: the browser script intercepts the page's `GET /api/state` answer (Playwright `page.route`) and sets, on that one plan, `pr: { state: 'MERGED', number: 7, url: 'https://example.test/pr/7', base: 'main', mergedAt: <one hour ago> }` before the page reads it; no GitHub PR and no repo change are needed.
- Old app: http://127.0.0.1:4899 is the running dashboard service (the old code, as `/skill-3-test` Step 2.5 says). The run never starts, stops or posts to it. The script only reads it: the same `page.route` interception sets the same made-up merged PR on one plan that its `/api/state` already lists, in the browser only (nothing is written on the server). On 4899 the script never clicks **🧹 Clean up** (it posts `/api/cleanup`), **Okay, close** (it closes the plan's tab, which can call the server) or anything else that posts; it uses a fresh browser profile. On the test dashboard, too, the script never clicks **🧹 Clean up**.
- What to compare: the old app on http://127.0.0.1:4899 against the new code.
  1. 390 px, open the plan: old: the card covers the plan view from 120 px down; new: no card, the merged line shows "✓ PR #n was merged" with the Merged card button.
  2. 390 px, Files changed: old: the card covers the file list (the ticket's screenshot); new: no card, the file list is usable.
  3. 390 px, click Merged card on the plan tab: the card shows (inside the window); click –: it hides; click Merged card again: it shows; Okay, close (on the test dashboard only): it closes for good, as before.
  3b. 390 px with the plan chat open, click Merged card: old: the card starts left of the window edge (partly or fully out of view); new: the card is fully inside the window, at the right edge, over the chat. Repeat after a drag of the card at 1440 px (saved place): at 390 px it stays fully inside the window.
  4. Resize from 390 px to 1440 px with a plan open whose card you did not open: the card shows at its usual place (top right, left of the chat). Resize back to 390 px: it hides. At 600 px: hidden; at 601 px: shown.
  4b. At 1440 px click –, then Merged card (the card shows); resize to 390 px: the card stays open (the owner's pick); – hides it.
  5. 1440 px: no visible change against the old app (the card shows, drags, – and Merged card work).
  6. axe at 390 px and 1440 px: no new violation.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-page-layout.test.mjs
```

The release note is checked by `/changelog-entry` in step 9 (the skill runs the changelog validator itself), so this list does not name that command.

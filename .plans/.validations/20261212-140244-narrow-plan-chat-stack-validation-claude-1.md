**Validation round:** 1

## Plan validation: 20261212-140244-narrow-plan-chat-stack.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Edge cases / Breaking changes] The stacked chat keeps `--chatw` at about the full window width, so the toasts and the merged card move off the screen. The plan does not mention `--chatw` — `apps/dashboard/features/chat/panel.js:6-9` (a ResizeObserver sets `--chatw` = `#chat.offsetWidth + #csplit.offsetWidth` on `document.body`), `apps/dashboard/page/js/alerts/toasts.css:3` (`#toasts { position:fixed; right:calc(var(--chatw, 0px) + 16px); … }`), `apps/dashboard/page/js/pr/merged.css:2` (`#mergedcard { … right:calc(var(--chatw, 0px) + 16px) … }`) — At 390 px the stacked `#chat` is about 376 px wide (the window minus the icon bar is not taken off, the chat now spans the whole column), so `--chatw` is about 376px and `#toasts` gets `right:~392px`: the alerts and the merged card are fully past the left edge, which breaks the plan's own goal "Nothing goes past the edge". The sibling plan `.plans/20261212-140253-side-pane-left-of-chat.md` (lines 50, 66) moves `#logpane` to `right:var(--chatw, 0px)` with `max-width:calc(100vw - var(--chatw, 0px))` and resets only at 440 px or less. Between 441 and 600 px, after both plans, the side pane then gets almost zero width — Fix: in the new `@media (max-width:600px)` block add `body { --chatw:0px !important; }` (a stylesheet `!important` beats the normal inline custom property that `setProperty()` writes), or reset `#toasts, #mergedcard` to `right:16px` there. State where the toasts go when the chat is at the bottom (at `bottom:16px` they now cover the chat input box; for example give `#toasts` a `bottom` that clears the chat, or accept it with a reason). Add a unit test case for the rule and a browser-test check (toast inside the window at 390 px). Name the interaction with the side-pane plan in Context.

- [Discrepancies / Edge cases] The specificity claim is not complete: on the Board with a plan open, a core rule beats the new `#detail` rule and gives the plan a fixed 380 px height in the column — `apps/dashboard/page/js/ship/board.css:37` (`body.bpanel:not(.review) section#detail { flex:0 0 clamp(380px, 34vw, 680px); … }`, specificity 1,2,2) against the plan's `.mainrow > section#detail` (1,1,1); `board.css:36` (`body.boardview section#board { flex:1; min-width:0; order:-1; }`); `apps/dashboard/page/js/ship/board.js:56-58` (`bpanel` when a plan is selected on the Board, `#detail` shown); `apps/dashboard/page/js/shell/panel-frame.css:17` (`body.bpanel:not(.review) section#detail { margin-left:6px; }`) — At 390 px on the Board with a plan that has a chat, the new column puts the board on top (`order:-1`), then `#detail` with a 380 px height that does not shrink, then `#chat` at 55 % with no shrink. On a phone of about 750 px main height, 380 + 6 + ~410 is more than the height: the board gets 0 px and the column runs past the bottom. The plan lists the Board only as a browser-test sibling and says nothing about this case — Fix: decide and write down the Board layout at 600 px or less. For example add `body.bpanel:not(.review) .mainrow > section#detail { flex:1 1 0; margin-left:0; }` in the same block (or document that the Board view at 600 px or less keeps a known defect, with a follow-up ticket). Add the case to the unit tests and to the browser test (`body.bpanel` at 390 px: no part of the page past the bottom or right edge).

- [How to verify] The grep check cannot fail — `apps/dashboard/features/chat/panel.css:3` (`display:flex; flex-direction:column;` in the `#chat` rule), also lines 41, 42, 44 — `grep -n "flex-direction:column" apps/dashboard/features/chat/panel.css` already matches on main, so it proves nothing — Fix: grep the exact new text, for example `grep -n ".mainrow { flex-direction:column; }" apps/dashboard/features/chat/panel.css`.

### Non-blocking concerns

- [Discrepancies] Context says about 342 px stay for the plan, the divider and the chat. The `.wrap { padding:0 6px 6px }` (`panel-frame.css:5`) and the icon bar `margin-right:6px` under `body.sidehide` (`panel-frame.css:14`) take about 18 px more, so about 324 px stay. The conclusion (the 320 px floor leaves the plan almost nothing) does not change — Suggestion: correct the number or say "about".
- [Edge cases] The checklist view hides its conductor chat at 600 px or less only when it renders (`apps/dashboard/features/checklist/panel.js:109`, `matchMedia(...).matches` read once). A resize from wide to narrow while the checklist chat is open now stacks that chat under the checklist until the next render — Suggestion: name this in the browser test (resize 1440 → 390 on the checklist with a conductor chat) and accept it, since the next state tick renders again.
- [Edge cases] A short window (a phone with the on-screen keyboard, or landscape height under ~450 px on a narrow width) gives the chat 55 % of a small height: `.chead`, `.ctabs`, `#cwaits` (`max-height:45vh`, `panel.css:87`) and `.cbox` (textarea `min-height:60px`, `panel.css:101`) can leave `.clog` with 0 px — Suggestion: add one browser-test check at 390 × 500 px that the chat input stays visible.
- [Reference implementation] The mirror of `#logpane` uses `width:100% !important`; the plan uses `width:auto !important` and relies on `align-items:stretch` of the column. That is right for a column flex item, but the Deviations line does not say it — Suggestion: add one line.
- [Tests] Test case 5 (find the block by `.mainrow { flex-direction:column; }` and its enclosing `@media (max-width:600px) {`) needs a backward search (`lastIndexOf` before the match). The other `@media (max-width:600px) {` blocks in `base.css:92`, `activity-bar.css:22`, `review.css:75` and `features/settings/guide.css:69` come earlier in `pageCss()` — Suggestion: write in the step that the start is the last `@media (max-width:600px) {` before the match, so the helper does not take the first block of `base.css`.

### Edge cases the plan should address

- Toasts and merged card at 600 px or less with the chat open (`--chatw` = full width) — they go off the left edge, and at the bottom they can cover the chat input.
- Side pane (`#logpane`) between 441 and 600 px after the side-pane plan lands — it reads the same `--chatw`.
- Board view with a plan open (`body.bpanel`) at 390 px — the core rule fixes the plan at 380 px height.
- Checklist view resized from wide to narrow with the conductor chat open — the chat stays stacked until the next render.
- A short window at 600 px or less — the 55 % chat can lose its message list.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`#chat` rule `panel.css:2`, `section { flex:1 }` `features/plans/plan-tree.css:117`, `.mainrow` `base.css:127`, `.wrap` `panel-frame.css:5`, `sideStartHidden()` `activity-bar.js:16`, `setChatWidth()` `panel.js:38-43` with `Math.max(320, …)`, `chatBind()` `panel.js:71`, `syncChat()` `panel.js:45`, checklist `matchMedia` `checklist/panel.js:30,109`, `#logpane` rule `checklist/cards.css:140`, `setLogWidth()` `pr/selected-lines.js:101`, `block()` `test/dashboard-activity-bar.test.mjs:17`, `chat` entry with `panel.css` `features/index.mjs:40`)
- [x] Reference implementation mirrored, deviations justified (one small gap, non-blocking)
- [ ] Breaking changes for changed symbols listed (consumer search done) — `--chatw` consumers (`toasts.css:3`, `merged.css:2`, and the side-pane plan) are not covered
- [x] Wiring & registration matches the code (no new wiring; `panel.css` in `FEATURES`, `pageCss()` joins feature CSS after `CSS_FILES`, `styles.mjs:22-25`; test path matches `apps/dashboard/features/*/*.test.mjs` in `package.json:9`)
- [x] Scope stays inside the goal; no open decision is taken silently (no conflict with `docs/roadmap.md`)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — no endpoint, N/A
- [x] Restart after dashboard changes respected (plan line 28)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (browser test stops by PID)
- [x] Tests for logic changes respected (static CSS test in the feature folder)
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run — all four have allow rules (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW` of `auto-pipeline.sh:81`; `Bash(grep *)` `settings.json:25`; `Bash(node .claude/scripts/changelog-validate.mjs*)` `settings.json:49`; no deny rule matches), but the grep cannot fail

Other checks done: the new `#csplit { display:none; }` does not break `features.test.mjs:339-344` (that test reads only `.csplit {` rules). Insights hides `.mainrow` with `body.insightsview .mainrow { display:none; }` (`features/insights/insights.css:2`, higher specificity), so the column rule has no effect there. Files changed (`body.review #detail { display:flex; flex-direction:column }`, `review.css:71`) does not set `flex` on `#detail`, so the new rule applies and the chat goes under the diff, as the plan says. `#chat[hidden]` (1,1,0) still beats the new `#chat` rule for `display`. The `.mainrow > section#detail` rule does beat `section { flex:1 }` in the plan view and in Files changed.

Commands that touched a service or the database: none.

```
Update the plan at .plans/20261212-140244-narrow-plan-chat-stack.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Handle --chatw at 600 px or less. The ResizeObserver in initChatPanel() sets --chatw to the stacked chat's full width, so #toasts and #mergedcard (right:calc(var(--chatw, 0px) + 16px)) go past the left edge. In the new @media block add body { --chatw:0px !important; } (or reset #toasts, #mergedcard to right:16px), say where the toasts sit now that the chat is at the bottom (they can cover the chat input), add a unit test case for the rule and a browser-test check at 390 px. Name the interaction with .plans/20261212-140253-side-pane-left-of-chat.md, whose #logpane uses right:var(--chatw) and max-width:calc(100vw - var(--chatw)) between 441 and 600 px. (evidence: apps/dashboard/features/chat/panel.js:6-9, apps/dashboard/page/js/alerts/toasts.css:3, apps/dashboard/page/js/pr/merged.css:2, .plans/20261212-140253-side-pane-left-of-chat.md:66)
2. Handle the Board with a plan open at 600 px or less. body.bpanel:not(.review) section#detail { flex:0 0 clamp(380px, 34vw, 680px) } (specificity 1,2,2) beats .mainrow > section#detail (1,1,1), so in the column the plan is a fixed 380 px tall, the board (order:-1) gets 0 px and the column runs past the bottom. Add a rule such as body.bpanel:not(.review) .mainrow > section#detail { flex:1 1 0; margin-left:0; } in the same block, or document the Board case as a known defect with a follow-up ticket; correct the specificity sentence in step 1; add a unit test case and a browser-test check (body.bpanel at 390 px). (evidence: apps/dashboard/page/js/ship/board.css:36-37, apps/dashboard/page/js/ship/board.js:56-58, apps/dashboard/page/js/shell/panel-frame.css:17)
3. Make the grep in How to verify able to fail: replace grep -n "flex-direction:column" with a grep of the exact new text, for example grep -n ".mainrow { flex-direction:column; }" apps/dashboard/features/chat/panel.css. (evidence: apps/dashboard/features/chat/panel.css:3 already holds flex-direction:column)

SHOULD FIX:
1. Correct "about 342 px" in Context: the .wrap padding and the icon bar margin take about 18 px more, so about 324 px stay. (evidence: apps/dashboard/page/js/shell/panel-frame.css:5,14)
2. Add to Deviations why #chat uses width:auto !important (stretch in a column) and not width:100% !important like #logpane. (evidence: apps/dashboard/features/checklist/cards.css:140)
3. In step 2 / Tests, say that the block starts at the last "@media (max-width:600px) {" before ".mainrow { flex-direction:column; }", because earlier 600 px blocks exist in pageCss(). (evidence: apps/dashboard/page/js/shell/base.css:92, apps/dashboard/page/js/shell/activity-bar.css:22, apps/dashboard/page/js/pr/review.css:75, apps/dashboard/features/settings/guide.css:69)

ADD THESE EDGE CASES:
- Checklist view resized from wide to narrow with the conductor chat open: the chat stays stacked until the next render (checklist/panel.js:109 reads matchMedia only on render).
- A short window at 600 px or less (390 x 500 px): the 55 % chat must keep its input box visible.
- Toasts at the bottom over the stacked chat input.

Do not change anything the validation did not flag.
```

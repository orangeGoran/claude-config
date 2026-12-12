**Validation round:** 2

## Plan validation: 20261212-140244-narrow-plan-chat-stack.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None. All the round-1 edits (F1 to F11) check out against the code:

- `--chatw` reset: `initChatPanel()` sets `--chatw` with `document.body.style.setProperty('--chatw', …)` and no priority (`apps/dashboard/features/chat/panel.js:7`). That is a normal inline declaration. A stylesheet declaration marked `!important` beats every normal author declaration, the inline style too (CSS Cascade, important author origin). This also holds for custom properties. `#toasts` (`apps/dashboard/page/js/alerts/toasts.css:3`) and `#mergedcard` (`apps/dashboard/page/js/pr/merged.css:2`) inherit the value from `body`, so they get `right:16px`. Correct.
- Board scoping: `bpanel` is set only together with `boardview` (`apps/dashboard/page/js/ship/board.js:55-56`), so `body:not(.boardview)` never matches a page that `body.bpanel:not(.review) section#detail { flex:0 0 clamp(…) }` (`apps/dashboard/page/js/ship/board.css:37`) or `body.boardview section#board` (`board.css:36`) styles. No specificity fight.
- `plan-tree.css:117` `section { flex:1; … }` also matches `#chat` (it is a `<section>`, `apps/dashboard/page/page.html:62`). The new `body:not(.boardview) #chat` (1,1,1) and `body:not(.boardview) .mainrow > section#detail` (1,2,2) both beat it.
- Files changed: `body.review #detail { padding:0; display:flex; flex-direction:column; }` (`apps/dashboard/page/js/pr/review.css:71`) and `body.review section#detail` (`apps/dashboard/page/js/shell/panel-frame.css:20`) set no `flex` shorthand and no `.mainrow` direction, so they do not conflict with the new rules. The diff gets `flex:1 1 0` and the chat stacks under it, as the plan says (Context, #226 note).
- Checklist view: at 600 px or less `renderChecklist()` calls `syncChat(null)` (`apps/dashboard/features/checklist/panel.js:109`), so `#chat` is hidden. `.mainrow` turns into a column with only `#detail` in it (`flex:1 1 0` fills it). No visible change. The Insights view hides `.mainrow` (`apps/dashboard/features/insights/insights.css:2`). The block sets no `display` on `.mainrow`, so that rule still works.
- `aside` and `#asplit` are siblings of `.maincol` and not children of `.mainrow` (`page.html:36-57`). The column does not move the plan list.
- The 55 % basis resolves: `body { height:100vh; display:flex }` (`apps/dashboard/page/js/shell/base.css:24`) → `.wrap { flex:1 }` (`base.css:124`) → `.maincol` (`base.css:126`) → `.mainrow { flex:1; min-height:0 }` (`base.css:127`) gives a definite height.
- The saved width: `setChatWidth()` is called only from the `#csplit` drag, double-click and arrow keys (`apps/dashboard/features/pr/selected-lines.js:22,28,31,35`). The block hides `#csplit` at 600 px or less, so a stacked width is never saved to `dash-chat-w`. `chatBind()` writes `ctx.chatW` inline (`panel.js:71`), and `width:auto !important` overrides it. Breaking changes "None" holds. No test asserts the current `#chat` rule text (grep of `apps/dashboard/test` and `features/*/*.test.mjs`).
- The test design: inside the block, every inner line has 4 spaces of indent, so the first `\n  }` after the opener is the block's own closing line. The `lastIndexOf` of `@media (max-width:600px) {` before the anchor rule cannot pick the blocks of `base.css:92`, `activity-bar.css:22`, `review.css:75` or `guide.css:69`: all of them come earlier in `pageCss()` and have closers before the anchor. The base-rule text `#chat { flex:0 0 auto; width:calc(460px * var(--fs)); min-width:320px; max-width:70vw;` is the same as `panel.css:2`.
- The paths and symbols the plan cites exist: `sideStartHidden()` (`activity-bar.js:16`), `setLogWidth()` (`selected-lines.js:101`), the 440 px rule (`apps/dashboard/features/checklist/cards.css:140`), `block()` (`apps/dashboard/test/dashboard-activity-bar.test.mjs:17-21`), `pageCss()` (`apps/dashboard/page/styles.mjs:22`), the `chat` entry with `panel.css` (`apps/dashboard/features/index.mjs:40`), and the test glob `apps/dashboard/features/*/*.test.mjs` (`package.json:9`). Feature tests that import `../../page/styles.mjs` already exist (for example `features/chat/dashboard-chat.test.mjs`).
- How to verify: all four commands exist and have allow rules. `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`, and `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh:81`), `Bash(grep *)` (`settings.json:25`), `Bash(node .claude/scripts/changelog-validate.mjs*)` (`settings.json:49`). No deny rule matches (`settings.json:55-70`). The grep text is new (it does not match `panel.css` on main), so it can fail.

### Non-blocking concerns

- [Overlap / sibling plan] The open plan `.plans/20261211-175211-dashboard-chats-side-view.md` (#191), step 19, adds `body.chatmid .mainrow { flex-direction:column }`, `body.chatmid #detail { flex:0 0 auto; max-height:40% }` and `body.chatmid #chat { flex:1 1 0; … }` to the chat panel CSS. At 600 px or less, `body.chatmid #chat` (1,1,1) and `body:not(.boardview) #chat` (1,1,1) have the same specificity, so the file order decides the chat height (55 % or all of the rest). The same applies to the `#detail` rules: (1,1,1) against (1,2,2), and the new rule wins. Also, that plan's `right:16px` reset of the toasts and the reset in this plan overlap. The sibling plan side-pane-left-of-chat names its overlap with #191 in Context (`.plans/20261212-140253-side-pane-left-of-chat.md:23`). Add one Context line here too: whichever plan lands second must check the stacked rules under `body.chatmid` at 600 px or less. This plan must not edit #191.
- [Test wording] "Every rule line inside the block starts with `body:not(.boardview)`" is not exact. The block text from `block()` starts with the `@media (max-width:600px) {` line. Say that the check covers only the inner lines (the lines between the opener and the closing `  }`, trimmed and not empty), else the test fails on its own opener.
- [Verify] `node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-activity-bar.test.mjs` reads `base.css` directly, not `pageCss()` (`dashboard-activity-bar.test.mjs:178-179`). The change cannot make it fail, so it is only a regression run. That is fine, but label it as a regression run so nobody reads it as proof of the new rule.
- [Scope note] The Board with Files changed open (`body.boardview.review`, which `applyView()` allows: `board.js:55-58`) is also left out by `body:not(.boardview)`, and its chat still overflows at 390 px. The plan's Context says "The Board on a phone is outside this plan". Add "Board + Files changed" to the Browser test siblings as "no change to the old app", so the report does not mistake it for a regression.
- [Changelog] Step 4 says "customer note: yes". `changelog.d/AGENTS.md` requires a `customer` key with `en` for an audience that customers see, and no `customer` key for `audience: internal`. `/changelog-entry` handles this, so no change is required. Only make sure that the audience and the "customer note" agree.

### Edge cases the plan should address

- `body.chatmid` from #191 at 600 px or less (see above): two stacked layouts with the same specificity.
- Board + Files changed at 390 px: unchanged by design, so the browser test must not report it as a new defect.
- A resize from 1440 px to 390 px while a drag on `#csplit` is active (`body.dragging`): `#csplit` hides in the middle of the drag. Low risk, because the pointerup still saves the last wide width. The browser test can note it when it is easy to do.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint: N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-140244-narrow-plan-chat-stack.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Context, add one line on the overlap with the open plan .plans/20261211-175211-dashboard-chats-side-view.md (#191): its step 19 adds body.chatmid stacked rules (#chat flex:1 1 0, #detail max-height:40%, toasts right:16px). At 600 px or less, body.chatmid #chat and body:not(.boardview) #chat have the same specificity (1,1,1), so the plan that lands second must check the two layouts together. Do not edit that plan. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:174; .plans/20261212-140253-side-pane-left-of-chat.md:23)
2. In Tests, change "Every rule line inside the block starts with body:not(.boardview)" to say that it checks only the inner lines (between the @media opener and the closing "  }", trimmed and not empty), so the opener line does not make the test fail. (evidence: apps/dashboard/test/dashboard-activity-bar.test.mjs:17-21)
3. In How to verify, mark the dashboard-activity-bar.test.mjs run as a regression run: it reads base.css, not pageCss(), so this change cannot make it fail. (evidence: apps/dashboard/test/dashboard-activity-bar.test.mjs:178-179)
4. In Browser test, Siblings, add "the Board with Files changed open (body.boardview.review) at 390 px: no change to the old app (left out by body:not(.boardview))". (evidence: apps/dashboard/page/js/ship/board.js:55-58)

ADD THESE EDGE CASES:
- body.chatmid (#191) at 600 px or less: two stacked layouts with the same specificity.
- Board + Files changed at 390 px: unchanged by design, not a new defect.

Do not change anything the validation did not flag.
```

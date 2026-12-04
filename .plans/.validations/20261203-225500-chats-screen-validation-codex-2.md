## Plan validation (codex): 20261203-225500-chats-screen.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Routing] A sprint plan link calls `showScreen('plans')` and then `openSession(key)`. If that plan was already selected before entering Chats, `openSession()` returns without drawing it — [plan:134](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:134), [app.js:5761](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:5761) — make the screen transition draw the selected plan, and test a link to the already-selected plan.
- [Project picker] The plan treats `renderDetail(true)` and `showChecklist()` as requests to switch to Plans, but changing the picker can call either while Chats is open. A group pick explicitly opens the checklist; a project pick can call `renderDetail(true)` when it changes the retained plan — [plan:129](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:129), [app.js:6982](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:6982) — preserve Chats during picker changes, redraw its list, and close an item outside the new scope.
- [Layout] The proposed `width:auto` rule cannot override the inline width set by `setChatWidth()` and `chatBind()` — [plan:32](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:32), [app.js:1628](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:1628), [app.js:1661](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:1661) — explicitly handle the inline width on screen transitions and restore the saved Plans width. Test with a previously resized chat.
- [Navigation] `showInsights()` relies on `renderEmptyDetail()` to close the chat stream, but the proposed Chats redraw gate intercepts that call and redraws Chats instead — [plan:33](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:33), [app.js:6613](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:6613) — make leaving for Insights close the stream and lock, then restore the selected Chats item on return.
- [Verification] `grep -c "let chatSel"` succeeds for any positive count, so it cannot enforce the stated requirement that the name is declared exactly once — [plan:154](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:154), [plan:198](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:198) — use a check that exits nonzero when the count differs from one.

### Non-blocking concerns

- [Layout] The same 35% height limit is specified for the chat head and the sprint page, even though a sprint has no chat panel below it — [plan:32](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:32), [plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:132) — allow the sprint page to use the available height.
- [Validation] The review cannot verify browser layout, performance thresholds, or live chat behavior within the skill’s read-only limits. The planned browser test and measurements must establish those results.

### Edge cases the plan should address

- A sprint link targets the plan already retained on the Plans screen.
- The owner changes to a group or another project while Chats is open.
- A saved, manually resized chat is opened on Chats and then on Plans.
- Insights opens while a Chats stream is active, then returns to that chat.
- A sprint with many ticket rows needs the available detail height.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-225500-chats-screen.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make a sprint plan link draw the plan even when it is already the retained selected plan. Add a test for that case. (evidence: .plans/20261203-225500-chats-screen.md:134; apps/dashboard/page/app.js:5761)
2. Preserve the Chats screen when the project picker changes, including group picks and picks that change the retained plan. Redraw the Chats list and close an item outside the new scope. Add tests for both picker paths. (evidence: .plans/20261203-225500-chats-screen.md:129; apps/dashboard/page/app.js:6982)
3. Handle the chat panel's inline width when entering Chats, and restore the saved width on Plans. Test with a previously resized chat. (evidence: .plans/20261203-225500-chats-screen.md:32; apps/dashboard/page/app.js:1628; apps/dashboard/page/app.js:1661)
4. Make leaving Chats for Insights close the chat stream and lock, and restore the selected chat on return. Do not let the redraw gate intercept that cleanup. (evidence: .plans/20261203-225500-chats-screen.md:33; apps/dashboard/page/app.js:6613)
5. Replace the chatSel count verification with a check that exits nonzero unless there is exactly one declaration. (evidence: .plans/20261203-225500-chats-screen.md:154; .plans/20261203-225500-chats-screen.md:198)

SHOULD FIX:
1. Allow the sprint page to use the available detail height when no chat panel is shown. (evidence: .plans/20261203-225500-chats-screen.md:32; .plans/20261203-225500-chats-screen.md:132)

ADD THESE EDGE CASES:
- A sprint link targets the plan already retained on the Plans screen.
- The owner changes to a group or another project while Chats is open.
- A saved, manually resized chat is opened on Chats and then on Plans.
- Insights opens while a Chats stream is active, then returns to that chat.
- A sprint with many ticket rows needs the available detail height.

Do not change anything the validation did not flag.
```
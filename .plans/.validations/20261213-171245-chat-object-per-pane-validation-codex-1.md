## Plan validation (codex): 20261213-171245-chat-object-per-pane.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Lifecycle] The refresh handler is changed to check `c.live`, but the plan does not unbind the old object, bind its replacement into the same root, or update the focused reference. The current refresh calls `chatBind()` directly, and the proposed `chatBind()` returns an object rather than assigning `ctx.ch` — `apps/dashboard/features/chat/panel.js:151`, `.plans/20261213-171245-chat-object-per-pane.md:84` — refresh can leave a stale live object, EventSource and lock while subsequent actions target the wrong chat. Specify one replacement path that unbinds the old object, binds the new one to its root, updates `ctx.ch` when appropriate, and acquires its lock; test refresh and pending responses.

- [Selection ownership] The remove button still calls `setChatSel(null)`, which the plan defines against the focused `ctx.ch`, rather than the chat whose button was clicked — `apps/dashboard/features/pr/selected-lines.js:94`, `.plans/20261213-171245-chat-object-per-pane.md:89` — removing a chip from an unfocused pane can clear another chat’s selection. Bind removal to the captured `c` and test both chats. Also guard `chatPickFromEditor()` when `ctx.ch` is absent: the planned direct `ctx.ch.sel` read can throw on an empty selection — `apps/dashboard/features/pr/selected-lines.js:96`.

- [Async ownership] The selection mouseup callback reads `ctx.ch` after a timer, so switching or hiding a chat before it runs can assign selected text to the wrong chat or dereference null — `apps/dashboard/features/pr/selected-lines.js:10`, `apps/dashboard/features/pr/selected-lines.js:17` — capture the originating chat and verify it is still live before applying the selection. Add a test for a switch or unbind before the callback runs.

- [Wiring and tests] The proposed unit test calls `chatMenuUse(c2, 0)`, but that function is private and the plan does not export it; likewise the test needs a way to create bound objects, while `chatBind` is currently private and its export is not planned — `apps/dashboard/features/chat/composer.js:39`, `apps/dashboard/features/chat/composer.js:152`, `apps/dashboard/features/chat/panel.js:370` — the specified test cannot invoke those functions through module imports. Exercise the public event handlers or explicitly specify the necessary exports and wiring.

- [Verification] `wc -l apps/dashboard/page/js/main.js` has no matching headless allow rule, and it exits successfully even when the file exceeds 800 lines — `.plans/20261213-171245-chat-object-per-pane.md:146`, `.claude/settings.json:25`, `.claude/scripts/auto-pipeline.sh:81` — the run can block at this command and it does not enforce the limit. Use an allowed, failing check or add the appropriate permitted project command. The preceding grep also returns success when it finds the forbidden references, so specify an allowed check whose exit status fails on a match — `.plans/20261213-171245-chat-object-per-pane.md:145`.

### Non-blocking concerns

- [Scope] The proposed rule says every function in `features/chat/` takes a chat object, but existing pure helpers and the proposed `chatBind(p, root)` do not — `.plans/20261213-171245-chat-object-per-pane.md:95`, `apps/dashboard/features/chat/panel.js:20` — narrow the rule to functions that operate on a bound chat.
- [Browser test] The fixture description names one plan, but the selected-lines check requires switching to another plan — `.plans/20261213-171245-chat-object-per-pane.md:132` — provide two made-up plans. The live comparison and stream behavior were not verified in this read-only review; the planned browser run would verify them.

### Edge cases the plan should address

- Refresh while a history, metadata or send request is pending — an old response must not paint the replacement root or change its selection.
- Remove a selection chip in a chat that is not focused — only that chat’s selection should change.
- Hide or switch the chat before the deferred selection callback runs — selected text must not move to another chat.
- Repeated refreshes — each old EventSource and lock must be released once, and only the replacement remains bound.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-171245-chat-object-per-pane.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify one refresh replacement path that unbinds the old chat, binds the replacement into the same root, updates ctx.ch when appropriate, and acquires the replacement lock. Test refresh with pending responses and repeated refreshes. (evidence: apps/dashboard/features/chat/panel.js:151, .plans/20261213-171245-chat-object-per-pane.md:84)
2. Bind selection-chip removal to its captured chat instead of the focused ctx.ch, and guard chatPickFromEditor when ctx.ch is absent. Test removal from an unfocused chat and the no-chat case. (evidence: apps/dashboard/features/pr/selected-lines.js:94, apps/dashboard/features/pr/selected-lines.js:96, .plans/20261213-171245-chat-object-per-pane.md:89)
3. Capture the originating chat for the deferred mouseup selection and check that it is still live before applying the selection. Test switching and unbinding before the callback runs. (evidence: apps/dashboard/features/pr/selected-lines.js:10, apps/dashboard/features/pr/selected-lines.js:17)
4. Make the planned two-chat tests executable through public event handlers or specify the required exports and wiring for chatMenuUse and chatBind. (evidence: apps/dashboard/features/chat/composer.js:39, apps/dashboard/features/chat/composer.js:152, apps/dashboard/features/chat/panel.js:370)
5. Replace the wc command with an allowed check that fails when main.js exceeds 800 lines, and replace the grep check with an allowed check that fails when forbidden references are found. (evidence: .plans/20261213-171245-chat-object-per-pane.md:145, .plans/20261213-171245-chat-object-per-pane.md:146, .claude/settings.json:25, .claude/scripts/auto-pipeline.sh:81)

SHOULD FIX:
1. Narrow the proposed chat-object rule to functions that operate on a bound chat, so it does not contradict pure helpers or chatBind(p, root). (evidence: .plans/20261213-171245-chat-object-per-pane.md:95, apps/dashboard/features/chat/panel.js:20)
2. Give the browser fixture two made-up plans for the selection-switch check. (evidence: .plans/20261213-171245-chat-object-per-pane.md:132)

ADD THESE EDGE CASES:
- Refresh while history, metadata or send requests are pending.
- Remove a selection chip in an unfocused chat.
- Switch or hide a chat before the deferred selection callback runs.
- Refresh repeatedly and verify each old EventSource and lock is released once.

Do not change anything the validation did not flag.
```
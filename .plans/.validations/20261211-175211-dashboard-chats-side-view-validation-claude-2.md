**Validation round:** 2

## Plan validation: 20261211-175211-dashboard-chats-side-view.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in place and they match the code. D12 works: every operation that `initChatsSide()` takes is declared before `app.js:3619`, which is where plan 1 step 7 puts `initActivityBar()`. The `live` option fits `sprintsState()` at `routes/sprints.mjs:220-257`. The `appStatus()` harness change matches `test/dashboard-page-layout.test.mjs:49-50`. The browser test can now run without a real claude: a throwaway HOME owns the watcher lock (`ownsWatcher()`, `routes/watcher.mjs:451-457`), so `dash ask` is accepted, and the state file names match `PROJECT_CHAT` (`routes/project-chat.mjs:14`). I found no blocking issue. The points below are concerns and gaps.

### Blocking issues
None.

### Non-blocking concerns
- [Scope / plan 2 overlap] Browser test line 242 expects that "a sprint row while the checklist search of plan 2 holds a query: the sprint shows". No step makes this happen. Plan 2 clears `ckSearch.q` only in its `[data-ckspr]` and `[data-ckview]` handlers (plan 2 step 13). The sprint row of this plan calls `ckShowSprint()` directly (step 10), so the query stays and can hide the sprint. Evidence: `page/js/checklist/view.js:253-260`, plan 2 step 13. Suggestion: pick one of two ways. (a) Add a conditional step: when plan 2 is merged, the sprint row clears `ckSearch.q` first, the same way the pill does. (b) Change the expected result to "the search stays; the sprint shows only when it matches".
- [Context] Context line 30 lists the files that this plan shares with plan 2. `apps/dashboard/test/dashboard-page-layout.test.mjs` is missing from that list. Plan 2 step 17 changes it (the `renderChecklist` harness), and this plan's step 22 changes it too (the `appStatus` harness). Add it so that `/merge-parent` knows about it.
- [Edge case / D5] Esc does nothing while the focus is anywhere in `#chat`: `if (e.target.closest && e.target.closest('#chat')) return;` (`page/app.js:1844`). This line runs before the text-box rule at `app.js:1850`. When the chat fills the middle area, almost every click lands in `#chat`. So the "or presses Esc" of Goal step 7, and "‹ Back and Esc show the checklist" in the browser test, are true only while the focus is outside the chat. Suggestion: write this limit into D5 and into the browser test, and give the real reason (line 1844, not the text-box rule) in the edge-case line "Esc while the cursor is in the chat box". Do not change the Esc rule in this plan.
- [Edge case / step 11] The `aria-current` row and the 💬 count are redrawn only from `refreshOnce()` (and only when the state changed), `scopeSet()`, `applySide()` and the search input. Opening a chat from a tab, from ⌘K or from an alert does not move the highlighted row until the next state change. Evidence: `openSession()` at `app.js:2206-2210` and `goHome()` at `app.js:1869` call no side-view redraw. Suggestion: call `ctx.renderChatSide?.()` from `applyView()` (every open and close passes through it, D4), or from `renderDetail()`. Add a page check for it.
- [Browser test / headless run] (1) The plan says "with a throwaway HOME" but not where that folder is. A headless run can write with the Write tool only in the worktree, or in `/tmp/claude-<uid>` when it is added with `--add-dir` (`.claude/scripts/auto-pipeline.sh:96-104`). Name the scratchpad folder. (2) The allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`auto-pipeline.sh:76`). A command that starts with `HOME=… DASH_PORT=…` does not match it. Write the order out: `DASH_PORT=<port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<dir> node apps/dashboard/server.mjs`. (3) Say how the two made-up repos and the registry are made: Write the registry file and make the folders with `mkdir`. That keeps the steps away from commands that have no allow rule.
- [Wiring discrepancy] The wiring table (line 132) imports `{ LIVE_STATUSES, sprintBrief }` into `routes/project-state.mjs`. Step 6 imports only `sprintBrief`, and the `live` filter is now in `routes/sprints.mjs`. Remove `LIVE_STATUSES` from the table.
- [Docs discrepancy] Step 26 places "the hook list line with `appStatus()`" in "Mac app". In `docs/plans-dashboard.md` that line is line 311, in "Tabs and keyboard shortcuts". The two Dock lines (383, 398) are in "Mac app". Name the right sections. Line 335 ("the **Archived** section of the 💬 list", "The 💬 list and ⌘K find an archived chat") also needs a check, because 💬 now opens the side view.
- [Test harness] The new e2e file is a server test that registers projects through `world()`. Dashboard `AGENTS.md` says "A server test removes the projects it registers". Name the top-level `afterEach(cleanupTest)` (`test/conductor-helpers.mjs` exports `cleanupTest`) in the Tests section.
- [Cost] `groupState()` (GET `/api/ledger`, GET `/api/sprint`) calls `fullState()`. After this change, each checklist load also builds `chatsInfo` (`groupChats()` plus `sprintsState(…, { live: true })`), and the watcher's `fullState()` tick does too. Each of these builds is small. Step 28 measures only `/api/state`. Add one line to the report about the ledger path, or say that it is not measured.
- [Tests] `logOnce()` (D11) has no test. Make it testable (for example export it, or check it as page or server text) so that a regression that logs on every build is caught. Low priority.

### Edge cases the plan should address
- A checklist search query (plan 2) when a sprint row is clicked: today the result is not defined (see above).
- Esc with the focus inside the chat that fills the middle area: nothing closes (`app.js:1844`).
- A chat opened from a tab, from ⌘K or from an alert while the Chats view shows: the highlighted row must follow.
- A conductor or lead row clicked while the pick is one project of the group: `showChecklist()` changes the pick to `group:<g>` (`checklist/panel.js:23`), so the side view list grows to the whole group. Say this in the docs section so that it is expected.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (minor: the wiring import, the docs section)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `drawChatsBtn`, `chatsBtn`, `sprintsState` callers, `appStatus` harness, `renderProjectChatDetail` tests in `page-modules-b.test.mjs` and `dashboard-sessions-page.test.mjs` still pass with the button added)
- [x] Wiring & registration matches the code (`ledgerNow` and `sprintsState` are in CTX at `server.mjs:531-532`; the `routes-project-state.test.mjs` fake ctx has an empty registry, so the group loop does not run)
- [x] Scope stays inside the goal; no open decision is taken silently (D1 is recorded as parent item 5)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/state` gets an added field only)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (TaskStop by task id)
- [x] Tests for logic changes respected (`logOnce` excepted)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)`; `state-load.mjs` and `dash.mjs` have their own rules; the test dashboard matches the `DASH_PORT=*` rule only with `DASH_PORT=` first)

```
Update the plan at .plans/20261211-175211-dashboard-chats-side-view.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Define what a sprint row does while plan 2's checklist search holds a query. Either add a conditional step (when plan 2 is merged, the sprint row clears ckSearch.q first, the same way the [data-ckspr] pill does), or change the expected result in the Browser test "More edge cases" line. (evidence: page/js/checklist/view.js:253-260; plan 2 step 13)
2. Add apps/dashboard/test/dashboard-page-layout.test.mjs to the list of files shared with plan 2 in Context. (evidence: plan 2 step 17; this plan step 22)
3. In D5, Goal step 7 and the Browser test, say that Esc closes the chat only while the focus is outside #chat (app.js:1844 returns first). Correct the reason given in the edge-case line "Esc while the cursor is in the chat box". (evidence: page/app.js:1844)
4. Redraw the Chats side view when the open item changes: call ctx.renderChatSide() from applyView() (or renderDetail()), so that aria-current follows a chat opened from a tab, ⌘K or an alert. Add a page text check for it. (evidence: page/app.js:1869, 2206-2210)
5. Browser test: put the throwaway HOME in the scratchpad /tmp/claude-<uid> (the only add-dir a headless run can Write to), write the start command with DASH_PORT= first and HOME= after it, and say how the registry and the two made-up repos are created (Write and mkdir). (evidence: .claude/scripts/auto-pipeline.sh:76, 96-104)
6. Wiring table row sprintBrief: import only { sprintBrief } into routes/project-state.mjs, as step 6 says. (evidence: plan line 132 vs step 6)
7. Step 26: the appStatus() hook-list line is in "Tabs and keyboard shortcuts" (docs/plans-dashboard.md:311), not in "Mac app". Also check line 335 ("the Archived section of the 💬 list"). (evidence: docs/plans-dashboard.md:311, 335, 383, 398)
8. Tests: name the top-level afterEach(cleanupTest) in test/conductor-chats-info.test.mjs. (evidence: apps/dashboard/AGENTS.md "A server test removes the projects it registers"; test/conductor-helpers.mjs exports cleanupTest)
9. Step 28: add one line about the /api/ledger path (groupState() now builds chatsInfo too), or say that it is not measured. (evidence: routes/project-state.mjs groupState())
10. Make logOnce() testable and add a check that the same message logs once. (evidence: plan step 6, D11)

ADD THESE EDGE CASES:
- A sprint row while a plan 2 checklist search query is set.
- Esc with the focus inside the chat that fills the middle area.
- A chat opened from a tab, ⌘K or an alert while the Chats view shows: the highlighted row follows.
- A conductor or lead row while the pick is one project: the pick becomes the group (checklist/panel.js:23), and the side view list grows to the whole group.

Do not change anything the validation did not flag.
```

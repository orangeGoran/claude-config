## Plan validation (codex): 20261211-181222-dashboard-keys.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decisions] The plan implements Q1 and Q2 using recommended options before the owner answers, and moves pending answers into “Decisions taken by the owner” — [.plans/20261211-181222-dashboard-keys.md:49](.plans/20261211-181222-dashboard-keys.md#L49), [.plans/20261211-181222-dashboard-keys.md:112](.plans/20261211-181222-dashboard-keys.md#L112), [.plans/20261211-172343-dashboard-navigation-parent.md:62](.plans/20261211-172343-dashboard-navigation-parent.md#L62) — the parent lists both choices as open, and the project rules prohibit guessing owner decisions. Keep dependent implementation and documentation pending until the owner answers; keep unanswered decisions open in the parent.
- [Wiring] `keys.js` calls `chatGroups(state)`, but its proposed imports name only `openChatRow` and `chatsModel` — [.plans/20261211-181222-dashboard-keys.md:93](.plans/20261211-181222-dashboard-keys.md#L93), [.plans/20261211-181222-dashboard-keys.md:105](.plans/20261211-181222-dashboard-keys.md#L105) — the shortcut would fail with an undefined function. Import `chatGroups` from the merged chats module and test `goNextAsk()` through its actual wiring.
- [Integration shape] The proposed shared row action expects `lead` and `sprint` fields on `chatsModel()` rows, but plan 3 specifies a row shape without those fields; sprint leads are nested in `sprints[].leads` — [.plans/20261211-181222-dashboard-keys.md:103](.plans/20261211-181222-dashboard-keys.md#L103), [.plans/20261211-175211-dashboard-chats-side-view.md:160](.plans/20261211-175211-dashboard-chats-side-view.md#L160), [.plans/20261211-175211-dashboard-chats-side-view.md:163](.plans/20261211-175211-dashboard-chats-side-view.md#L163) — a lead selected by the shortcut can lack the slot needed to open its chat. Define and test the shared row shape against the merged implementation, including nested sprint leads and their group and lead identifiers.
- [Behavior] The plan says Windows and Linux users can use the palette when Chrome takes the shortcut, but adds no Next Ask palette action — [.plans/20261211-181222-dashboard-keys.md:49](.plans/20261211-181222-dashboard-keys.md#L49), [apps/dashboard/page/app.js:2490](apps/dashboard/page/app.js#L2490) — those users have no planned palette route to the feature. Add and test the action, or remove that fallback and resolve access as part of Q1.
- [Project rules] The browser test posts owner messages to the test dashboard without explicitly checking the server’s project roots first — [.plans/20261211-181222-dashboard-keys.md:144](.plans/20261211-181222-dashboard-keys.md#L144), [apps/dashboard/AGENTS.md:17](apps/dashboard/AGENTS.md#L17) — a stale server on the selected port could receive the write. Require the `/api/state` ownership check before the first `dash.mjs ask` or browser click.

### Non-blocking concerns

- [Behavior] `visiblePlans()` also applies the plan-list search, so an asking plan disappears from Next Ask when that search excludes it — [apps/dashboard/page/js/ship/plan-rows.js:92](apps/dashboard/page/js/ship/plan-rows.js#L92). State whether that filter is intended and cover it in a test.
- [Verification] The chats module and its final exports do not exist yet; their shape can only be verified after plan 3 merges. Recheck the merged interfaces before implementing.
- [Tests] The proposed document check verifies that sheet key text appears in the document, but does not detect a documented key omitted from the sheet — [.plans/20261211-181222-dashboard-keys.md:123](.plans/20261211-181222-dashboard-keys.md#L123). Check both directions if the table is to prevent drift.

### Edge cases the plan should address

- A sprint lead asks while another lead is outside a sprint — both must appear once and open the correct chat.
- The last opened ask disappears or the project pick changes — cycling should restart predictably.
- A plan-list search excludes an asking plan — specify whether Next Ask should still reach it.
- A click on the shortcut sheet’s ✕ button should close it and restore usable focus.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-181222-dashboard-keys.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep implementation and documentation that depend on Q1 and Q2 pending until the owner answers. Keep unanswered choices in the parent plan's open decisions; do not record recommended options as owner decisions. (evidence: .plans/20261211-181222-dashboard-keys.md:49, .plans/20261211-181222-dashboard-keys.md:112, .plans/20261211-172343-dashboard-navigation-parent.md:62)
2. Import chatGroups into keys.js from the merged chats module, and add a test that exercises goNextAsk through its actual wiring. (evidence: .plans/20261211-181222-dashboard-keys.md:93, .plans/20261211-181222-dashboard-keys.md:105)
3. Define and test the shared row shape against the merged chats implementation, including nested sprint leads and their group and lead identifiers, so openChatRow receives the fields it needs. (evidence: .plans/20261211-181222-dashboard-keys.md:103, .plans/20261211-175211-dashboard-chats-side-view.md:160, .plans/20261211-175211-dashboard-chats-side-view.md:163)
4. Add and test a Next Ask palette action, or remove the claimed palette fallback and resolve access as part of Q1. (evidence: .plans/20261211-181222-dashboard-keys.md:49, apps/dashboard/page/app.js:2490)
5. Require a check that every project root in the test dashboard's /api/state belongs to the test folder before the first dash.mjs ask or browser click. (evidence: .plans/20261211-181222-dashboard-keys.md:144, apps/dashboard/AGENTS.md:17)

SHOULD FIX:
1. State and test whether the plan-list search should exclude asking plans from Next Ask. (evidence: apps/dashboard/page/js/ship/plan-rows.js:92)
2. Recheck the merged plan 3 module's exports and row shape before implementation. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:160)
3. Check both directions between the shortcut sheet and the documentation table if the test is intended to prevent drift. (evidence: .plans/20261211-181222-dashboard-keys.md:123)

ADD THESE EDGE CASES:
- A sprint lead and a lead outside a sprint both ask; each appears once and opens the correct chat.
- The last opened ask disappears or the project pick changes.
- A plan-list search excludes an asking plan.
- The shortcut sheet's close button closes it and restores usable focus.

Do not change anything the validation did not flag.
```
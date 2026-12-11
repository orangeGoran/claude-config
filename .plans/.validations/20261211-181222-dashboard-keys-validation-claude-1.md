**Validation round:** 1

## Plan validation: 20261211-181222-dashboard-keys.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Discrepancy / plan 3 names] Step 1 and step 2 say a `chatsModel()` row is `{ kind, key, group, project, lead, sprint }`. Plan 3 defines the row differently: `{ key, kind: 'conductor' | 'lead' | 'sprint' | 'chat', name, project, group, state, sub }`, with the lead slug only inside `key` (`lead:<project>/<lead>`), and the leads under a sprint inside `sprints[].leads`, not at the top level. Evidence: `.plans/20261211-175211-dashboard-chats-side-view.md:160`, and the click handler reads `data-lead` and `data-sprint` from the DOM (`:163`). What breaks: `askList()` passes model rows to `openChatRow(row)`. A lead row has no `lead` field, so the lead branch sets `ckChat = { project, slug: undefined }`, and the lead chat does not open. D1 also says "sprint leads" but does not say that they come from `sprints[].leads`. Fix: in step 2, say that `askList()` walks `conductors`, then `sprints[].leads`, then `chats` (never `archived`). Also say that it builds each item explicitly as `{ kind, key, group, project, lead, sprint }`: for a lead, `lead` is the part of `key` after the last `/` (or a `lead` field, if the merged `chatsModel()` has one), and `sprint` is the sprint name. Add a unit case: a lead item from `askList()` has `lead: 'lead'`.

### Non-blocking concerns
- [Edge case / D1] `nextAsk(list, last)` finds `last` by its `key`. If the list has the same key twice (for example a lead whose project is in two sprints, so it appears under two `sprints[].leads`), the press after the first copy goes to the second copy, and the press after that finds the first copy again. The loop then never passes that lead. Suggestion: `askList()` keeps only the first row for each key. Add a unit case with duplicate keys.
- [D1 / filters] `visiblePlans()` also applies the plan-list search box `#q` (`apps/dashboard/page/js/ship/plan-rows.js:92-95`), but the chat part uses `q: ''`. A typed search would hide plans from "Next ask". Suggestion: filter `plans` with `!p.archived && scopeHas(projScope, p.project, state)` and keep the `plans` order, or state that the search applies on purpose.
- [Wiring] Step 3 calls `chatGroups(state)`, but the Wiring table imports only `openChatRow` and `chatsModel` from `chats-side.js`, and `initKeys` does not receive `chatGroups`. Add `chatGroups` to the import row. `esc` can come from `./js/text.js` (`app.js:34`) directly.
- [Hook naming] Plan 3 makes `showSideView('chats')` hide the side bar when the Chats view is already shown (`sideClick` → `'hide'`, plan 3 `:167`). So the hook `showChats()` and View → Chats toggle the view. Say so in the doc line, or call `showSideView` only when the Chats view is not shown.
- [Browser test] `dash.mjs ask` uses port 4899 (the real dashboard) unless it gets `--port` (`apps/dashboard/dash.mjs:62-64`). Write the command as `node apps/dashboard/dash.mjs --port <test port> ask <group> <text>`. That form matches the allow rule `Bash(node apps/dashboard/dash.mjs *)`.
- [Goal vs steps] The Goal says that the buttons of the Chats side view name their key. Only `#chatsBtn` changes; `#chatNew` already names ⌃N (plan 3 `:166`), and `#pcBack` has no key. This is fine, but say it in the plan, so the run does not look for more work.

### Edge cases the plan should address
- The same key twice in the ask list: deduplicate the list (see above).
- An archived project chat that asks: keep it out of the list, as `chatsCount()` does.
- The item that the last press opened stops asking before the next press: `last` is no longer in the list, so the next press opens the first item. The plan already covers this. Add a sentence that says this is intended.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (the plan 3 row shape is wrong; the rest checks out: `keysOwned` app.js:2675, the KeyT line :2709, `tabHook` :2715, `window.dashboard` :2747, Swift `board()` main.swift:622 and the Board item :686, the hook test "seventeen" in build.test.mjs:124, which plan 1 renames to "eighteen", so 18 + 2 = "twenty" is correct)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; only hooks and menu items are added)
- [ ] Wiring & registration matches the code (`chatGroups` import is missing)
- [x] Scope stays inside the goal; no open decision is taken silently (Q1 and Q2 are intentional)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (TaskStop by task id)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json; the test server matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in RUN_EXTRA_ALLOW)

```
Update the plan at .plans/20261211-181222-dashboard-keys.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In D1 and step 2, say that askList() walks model.conductors, then model.sprints[].leads, then model.chats (never model.archived). Say that it builds each item explicitly as { kind, key, group, project, lead, sprint }: plan 3's chatsModel() row has no lead or sprint field. Take lead from the part of key after the last "/" (lead:<project>/<lead>), or from a lead field if the merged chatsModel() has one; sprint is the sprint name. Change step 1's "the fields of a chatsModel() row" to match. Add a unit case: a lead item from askList() has lead 'lead' and its sprint name. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:160, :163)

SHOULD FIX:
1. In askList(), keep only the first row for each key, so that nextAsk() cannot get stuck on a duplicate lead. Add a unit case with duplicate keys. (evidence: plan step 2, nextAsk by key)
2. Take the plans as plans filtered by !archived and scopeHas(projScope, project, state), not visiblePlans(), which also applies the #q search box. Or state that the search applies on purpose. (evidence: apps/dashboard/page/js/ship/plan-rows.js:92-95)
3. Add chatGroups to the chats-side.js import row of Wiring & registration and to step 3. Import esc from ./js/text.js, or keep it in the ctx list. (evidence: plan step 3; apps/dashboard/page/app.js:34)
4. State that showChats() / View → Chats hides the side bar when the Chats view is already shown (plan 3 showSideView uses sideClick). Or make the hook only show it. Say this in the doc line. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:167)
5. In the Browser test, write the owner-message command as node apps/dashboard/dash.mjs --port <test port> ask <group> <text>. Without --port, dash.mjs posts to the real dashboard on 4899. (evidence: apps/dashboard/dash.mjs:62-64)
6. In the Goal or the Context, say that #chatNew already names its key (plan 3) and that #pcBack has no key, so the only tooltip change is #chatsBtn.

ADD THESE EDGE CASES:
- The same key twice in the ask list is deduplicated.
- An archived project chat that asks is not in the list.
- The last opened item stops asking: the next press opens the first item (intended).

Do not change anything the validation did not flag.
```

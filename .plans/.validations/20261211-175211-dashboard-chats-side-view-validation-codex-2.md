## Plan validation (codex): 20261211-175211-dashboard-chats-side-view.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] Step 5 introduces a `live` parameter into `sprintsState()`, which already declares `const live` in the same scope — `apps/dashboard/routes/sprints.mjs:220`, `apps/dashboard/routes/sprints.mjs:225` — the module would fail to parse. Rename the option’s local binding or the existing array and update its uses.
- [Integration] The `live` option filters before the map, but `sprintTimes()` is called earlier when any loaded file is ended — `apps/dashboard/routes/sprints.mjs:230` — so the stated guarantee that ended-sprint timing work is skipped does not follow from the proposed change. Filter before that check and test that the timing work is not called.
- [Edge case] A conductor can have `asks: true` and `ask: null`, but the proposed model reads `ask.text` whenever either field is truthy — `.plans/20261211-175211-dashboard-chats-side-view.md:160` — a permission-only conductor can break the side view and badge. Guard the owner message and supply a permission-only subtitle.
- [Performance and side effects] The new state build calls `sprintsState()` for every group on each refresh, but `loadSprints()` reads every sprint file and can restore interrupted `.note-old` files — `apps/dashboard/routes/sprints.mjs:55`, `apps/dashboard/routes/sprints.mjs:67` — the plan’s claim that this path reads only live files is incorrect, and a state read gains a recovery side effect. Specify a read-only live-summary path, or explicitly address the recovery ownership and measure the full file-read cost.
- [Reference] The example project-chat URL uses a slug that cannot be a project chat — `.plans/20261211-175211-dashboard-chats-side-view.md:19`, `apps/dashboard/routes/project-chat.mjs:14` — it cannot demonstrate the stated end-to-end flow. Use a valid `chat-YYYYMMDD-HHMMSS` slug.
  
### Non-blocking concerns

- [Wiring] The wiring table shows `ctx.sprintsState(g, out)` while step 6 passes the required third argument — `.plans/20261211-175211-dashboard-chats-side-view.md:134`, `.plans/20261211-175211-dashboard-chats-side-view.md:156` — make the table match the call.
- [Verification] The icon-bar module and its tests are prerequisites that do not yet exist in this checkout — `.plans/20261211-175211-dashboard-chats-side-view.md:5`, `.plans/20261211-175211-dashboard-chats-side-view.md:109` — verify their final interfaces after plan 1 merges. Browser behavior and the proposed refresh cost were not verified by this read-only review.

### Edge cases the plan should address

- A conductor with a permission card but no owner message — the row must render and count without reading a null message.
- A group with many ended sprint files, including an interrupted note write — a state refresh should have an explicit performance and recovery policy.
- Two rapid sprint selections across groups — verify the last group and sprint remain selected on both wide and narrow screens, as the plan already proposes.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real or are created by the plan, can fail, and have headless allow rules
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-175211-dashboard-chats-side-view.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rename the new sprintsState live option’s local binding or the existing live array, and update its uses, so the function parses. (evidence: apps/dashboard/routes/sprints.mjs:220, apps/dashboard/routes/sprints.mjs:225)
2. Filter the files before the sprintTimes check in live mode, and add a test that proves ended-sprint timing work is skipped. (evidence: apps/dashboard/routes/sprints.mjs:230)
3. Guard the conductor owner-message access and define the subtitle for asks=true with ask=null; add a test for this permission-only case. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:160)
4. Specify a read-only live-summary path, or explicitly resolve recovery ownership and measure the full file-read cost for refreshes. Correct the claim that the existing loader reads only live files. (evidence: apps/dashboard/routes/sprints.mjs:55, apps/dashboard/routes/sprints.mjs:67)
5. Replace the example project-chat URL slug with a valid chat-YYYYMMDD-HHMMSS slug. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:19, apps/dashboard/routes/project-chat.mjs:14)

SHOULD FIX:
1. Make the sprintsState wiring table show the third options argument used by step 6. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:134, .plans/20261211-175211-dashboard-chats-side-view.md:156)
2. Verify the icon-bar interfaces and tests against the merged prerequisite before implementation. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:5)

ADD THESE EDGE CASES:
- A conductor has a permission card and no owner message.
- A group has many ended sprint files and an interrupted note write.
- Two rapid sprint selections cross groups on wide and narrow screens.

Do not change anything the validation did not flag.
```
## Plan validation (codex): 20261211-181222-dashboard-keys.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] The two `Waits for` conditions can authorize an automatic launch before Q1 and Q2 are answered, despite the plan’s launch restriction — `.plans/20261211-181222-dashboard-keys.md:5`, `.plans/20261211-181222-dashboard-keys.md:53`, `AGENTS.md:48` — remove the automatic-launch conditions until the owner’s answers are recorded, or add an enforceable owner-decision gate.
- [Integration] `showChats` treats `sideState.hidden === false` and `view === 'chats'` as proof that Chats is visible. The predecessor explicitly allows Stats, Board and Files changed to hide the side bar without that condition; its `showSideView()` leaves those views — `.plans/20261211-181222-dashboard-keys.md:110`, `.plans/20261211-175211-dashboard-chats-side-view.md:52`, `.plans/20261211-175211-dashboard-chats-side-view.md:167` — include the blocked-view state in the show decision and test the menu action from each such view.

### Non-blocking concerns

- [Unverified dependencies] `chats-side.js` and `activity-bar.js` are proposed by unmerged plans. Their exports, row shape and integration cannot yet be verified against implemented code — `.plans/20261211-181222-dashboard-keys.md:34` — revalidate these interfaces after both dependencies merge.
- [Reference discrepancy] The proposed test includes a lead under two sprints, while plan 3 assigns each lead to the first matching sprint — `.plans/20261211-181222-dashboard-keys.md:125`, `.plans/20261211-175211-dashboard-chats-side-view.md:49` — retain deduplication as defensive coverage but add a case matching the actual model.

### Edge cases the plan should address

- View → Chats from Stats, Board and Files changed when Chats was the last selected side view — the stored side state can say Chats while the view is hidden.
- A dependency merges before the owner answers Q1 and Q2 — the dashboard must not start the plan with recommended answers treated as decisions.
- An asking item disappears or the project pick changes between presses — confirm cycling starts at the first remaining item.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-181222-dashboard-keys.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Prevent automatic launch before Q1 and Q2 are answered: remove the Waits for launch conditions until the answers are recorded, or specify an enforceable owner-decision gate. (evidence: .plans/20261211-181222-dashboard-keys.md:5, .plans/20261211-181222-dashboard-keys.md:53, AGENTS.md:48)
2. Make showChats account for Stats, Board and Files changed hiding the side bar even when sideState says Chats is selected and not hidden. Specify how it leaves those views without toggling an already visible Chats view, and test each case. (evidence: .plans/20261211-181222-dashboard-keys.md:110, .plans/20261211-175211-dashboard-chats-side-view.md:52, .plans/20261211-175211-dashboard-chats-side-view.md:167)

SHOULD FIX:
1. Require revalidation of the dependency exports, row shape and integration after plans 2 and 3 merge; their implementation does not exist yet. (evidence: .plans/20261211-181222-dashboard-keys.md:34)
2. Add an askList test matching plan 3’s first-matching-sprint assignment, while retaining duplicate-lead coverage as a defensive case. (evidence: .plans/20261211-181222-dashboard-keys.md:125, .plans/20261211-175211-dashboard-chats-side-view.md:49)

ADD THESE EDGE CASES:
- View → Chats from Stats, Board and Files changed when Chats was the last selected side view.
- A dependency merges before Q1 and Q2 are answered.
- An asking item disappears or the project pick changes between presses.

Do not change anything the validation did not flag.
```
## Plan validation (codex): 20261207-123013-run-slot-wait-and-hold.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Hold behavior] A held plan can disappear from the only place that offers Release if its waits become unmet, it becomes proposed, or its launch fails — [.plans/20261207-123013-run-slot-wait-and-hold.md:118](/Users/gorantubic/Workspace/claude-config/.plans/20261207-123013-run-slot-wait-and-hold.md:118), [.plans/20261207-123013-run-slot-wait-and-hold.md:123](/Users/gorantubic/Workspace/claude-config/.plans/20261207-123013-run-slot-wait-and-hold.md:123) — the hold persists, but the owner has no Release button. Keep held plans accessible for release across those state changes and test the transitions.
- [Hold behavior] The claim that nothing starts a held plan omits direct launch paths — [server.mjs:8103](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:8103), [server.mjs:8324](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:8324), [server.mjs:8336](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:8336) — `/api/launch` starts immediately when the queue is off, and generic launch and resume also bypass the proposed checks. Define and enforce the hold for these paths, or obtain an owner decision that explicitly narrows its promise; cover the chosen behavior in tests.
- [Incorrect wait reason] `lastGate` is a server-wide last observation, and a held plan is skipped before a new gate check — [server.mjs:5059](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5059), [server.mjs:4496](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4496) — assigning it to every inactive row can show an obsolete reason, and the planned calm-load held test cannot ensure `slotWhy` becomes null. Define when gate information is refreshed or invalidated and how unknown or stale reasons are displayed; test a closed-to-open transition.
- [Endpoint tests] The new endpoint has success and validation tests but no access-denial or missing-resource coverage — [.plans/20261207-123013-run-slot-wait-and-hold.md:140](/Users/gorantubic/Workspace/claude-config/.plans/20261207-123013-run-slot-wait-and-hold.md:140), [server.mjs:7798](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:7798) — `planPost()` validates a safe slug but does not check that its plan exists. Specify the missing-plan contract and test it, plus the applicable 401/403 access cases; explicitly explain any inapplicable status.
- [Browser harness] The browser test does not require verifying the test dashboard’s identity before clicks or posts — [.plans/20261207-123013-run-slot-wait-and-hold.md:158](/Users/gorantubic/Workspace/claude-config/.plans/20261207-123013-run-slot-wait-and-hold.md:158), [apps/dashboard/AGENTS.md:13](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:13) — a stale service on the chosen port could receive writes. Require checking that every `/api/state` project root belongs to the test folder before interacting.

### Non-blocking concerns

- [Status text] The planned reason order reports `parked` for a queued plan even though the queue starts parked plans — [launch-gate.mjs:60](/Users/gorantubic/Workspace/claude-config/apps/dashboard/launch-gate.mjs:60). Make the reason depend on the launch path.
- [Verification limit] The reported open-ticket state and the real-machine behavior were not verified: this review permits repository reading only. A permitted issue query and the plan’s browser test would establish them.

### Edge cases the plan should address

- A hold arrives while a queue item is marked as started, then its launcher dies: reconcile the mark and retain a visible Release action.
- A held plan’s waits, status, run, or launch state changes before Release.
- A gate changes from closed to open while the plan is held, and the server has no newer gate observation.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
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
Update the plan at .plans/20261207-123013-run-slot-wait-and-hold.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep held plans accessible for Release when waits become unmet, the status becomes proposed, or the launch fails; test those transitions. (evidence: .plans/20261207-123013-run-slot-wait-and-hold.md:118, .plans/20261207-123013-run-slot-wait-and-hold.md:123)
2. Define and enforce hold behavior for direct launches when the queue is off, generic launches, and resumes, or ask the owner to explicitly narrow the promise; test the chosen behavior. (evidence: apps/dashboard/server.mjs:8103, apps/dashboard/server.mjs:8324, apps/dashboard/server.mjs:8336)
3. Define how gate observations are refreshed or invalidated and how stale or unknown reasons are displayed; test a closed-to-open transition, including a held plan. (evidence: apps/dashboard/server.mjs:5059, apps/dashboard/server.mjs:4496)
4. Specify the missing-plan response for /api/hold and test it and the applicable 401/403 access cases; explain any inapplicable status. (evidence: apps/dashboard/server.mjs:7798, .plans/20261207-123013-run-slot-wait-and-hold.md:140)
5. Require the browser harness to verify that every /api/state project root belongs to its test folder before any click or POST. (evidence: apps/dashboard/AGENTS.md:13, .plans/20261207-123013-run-slot-wait-and-hold.md:158)

SHOULD FIX:
1. Make the parked reason depend on the launch path: a queued parked plan can start. (evidence: apps/dashboard/launch-gate.mjs:60)

ADD THESE EDGE CASES:
- A held queue item is marked started, but its launcher dies; reconcile the mark and preserve Release access.
- A held plan's waits, status, run, or launch state changes before Release.
- The gate changes from closed to open while a plan is held and no newer gate observation exists.

Do not change anything the validation did not flag.
```
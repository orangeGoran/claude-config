## Plan validation (codex): 20261207-212429-quota-guard.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] The settings step adds the quota input and saves `gateQuota`, but does not bind the input to that variable. The existing run-limit field needs an `input` listener to update `gateMax` — [panel.js:313](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/settings/panel.js:313), [plan:168](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:168) — changing the new field would not make settings dirty or save its value. Add the listener and a test that edits and saves the field.
- [Watcher freshness] The plan treats a missing held window as a successful API removal whenever *any* other window is fresh — [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:153). A chat event can independently merge one fresh window, and a failed refresh preserves the file — [usage.mjs:18](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/usage.mjs:18), [usage.mjs:93](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/usage.mjs:93) — so this can announce a false reopen. Track evidence of a successful replacement and use that evidence for the missing-window decision; test a fresh chat merge after an API failure.
- [Watcher transitions] A fresh high window immediately replaces the saved window even when the saved window remains high under the two-hour gate rule but is too old for an event — [plan:151](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:151), [plan:152](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:152). For example, a 30-minute-old high weekly reading still wins the gate, while a fresh high five-hour reading produces a five-hour hold event. Require the event transition to agree with the effective gate hold, and test this mixed-age case.

### Non-blocking concerns

- [Verification] The plan describes the changelog validation command as running in the test line, although it is a separate command — [plan:229](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:229), [plan:241](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:241). Clarify the wording.
- [References] The affected-files section gives `quotaGuard(ctx)`, while the implementation step requires `quotaGuard(ctx, gateFile)` — [plan:97](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:97), [plan:147](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:147). Make the signature consistent.

### Edge cases the plan should address

- A successful API response with no windows followed by a failed refresh: preserve enough evidence to decide whether the saved hold can reopen.
- A fresh chat reading for one window while a different saved window is absent or older than the event-age limit: avoid reporting an unsupported transition.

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
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Bind the new quota input to gateQuota and add a test that edits and saves it; the existing gateMax field needs an input listener. (evidence: apps/dashboard/features/settings/panel.js:313; .plans/20261207-212429-quota-guard.md:168)
2. Track evidence of a successful API replacement before treating a missing held window as low. A fresh chat merge is not proof of API replacement, and failed refreshes preserve the file. Add a test for a fresh chat merge after an API failure. (evidence: apps/dashboard/routes/usage.mjs:18; apps/dashboard/routes/usage.mjs:93; .plans/20261207-212429-quota-guard.md:153)
3. Make watcher window transitions agree with the effective gate hold when readings have different ages. Test a high weekly reading that is too old for an event but still holds the gate, alongside a fresh high five-hour reading. (evidence: .plans/20261207-212429-quota-guard.md:151; .plans/20261207-212429-quota-guard.md:152)

SHOULD FIX:
1. Clarify that changelog validation is separate from the test-line commands. (evidence: .plans/20261207-212429-quota-guard.md:229; .plans/20261207-212429-quota-guard.md:241)
2. Make the quotaGuard signature consistent with quotaGuard(ctx, gateFile). (evidence: .plans/20261207-212429-quota-guard.md:97; .plans/20261207-212429-quota-guard.md:147)

ADD THESE EDGE CASES:
- A successful API response with no windows followed by a failed refresh.
- A fresh chat reading for one window while a different saved window is absent or older than the event-age limit.

Do not change anything the validation did not flag.
```
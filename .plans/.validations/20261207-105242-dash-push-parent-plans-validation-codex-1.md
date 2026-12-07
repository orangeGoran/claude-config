## Plan validation (codex): 20261207-105242-dash-push-parent-plans.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The plan exempts parent plans from validation on the premise that they cannot run, but leaves the watcher’s `Waits for:` path unchanged. `notNow()` accepts a matching waiting plan without checking the parent marker, and the watcher then calls `launchPipeline()` — `apps/dashboard/server.mjs:4432`, `apps/dashboard/server.mjs:4450`, `apps/dashboard/server.mjs:4479` — a parent with a valid `Waits for:` line can therefore start without a validation log. Add the parent check to the watcher’s final start guard and test a met condition. Account for an existing go record whose plan becomes a parent too.

### Non-blocking concerns

- [Discrepancy] The plan says a restart does not resend an intro to running lead chats, but the server tracks intro hashes so changed rules reach running conductor or lead sessions — `.plans/20261207-105242-dash-push-parent-plans.md:32`, `apps/dashboard/server.mjs:6714` — correct the statement and verify the existing delivery behavior.
- [Reference implementation] The proposed fence scan says lines must start with triple backticks, while `planParent()` also accepts leading whitespace — `.plans/20261207-105242-dash-push-parent-plans.md:83`, `apps/dashboard/plan-tree.mjs:17` — specify the same whitespace handling and add an indented-fence case.

### Edge cases the plan should address

- A parent plan gains a `Waits for:` line whose condition is already met — the watcher must not launch it.
- A queued go plan changes into a parent before the watcher starts it — the final start check must reject it.
- A marker appears inside an indented fenced block — it must not grant the validation exception.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
Update the plan at .plans/20261207-105242-dash-push-parent-plans.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Guard the watcher's final start path against parent plans, including both Waits for starts and existing go records, and add tests proving that a parent with a met condition and a go plan changed into a parent do not launch. Update the affected files, breaking changes and verification details as needed. The current watcher checks waiting conditions without checking the parent marker and calls launchPipeline (evidence: apps/dashboard/server.mjs:4432, apps/dashboard/server.mjs:4450, apps/dashboard/server.mjs:4479).

SHOULD FIX:
1. Correct the statement that a restart does not resend changed intros to running lead chats; describe the existing intro-hash delivery behavior (evidence: .plans/20261207-105242-dash-push-parent-plans.md:32, apps/dashboard/server.mjs:6714).
2. Specify that the parent-marker scanner accepts leading whitespace before fenced-code delimiters, as planParent does, and add a test for an indented fence (evidence: .plans/20261207-105242-dash-push-parent-plans.md:83, apps/dashboard/plan-tree.mjs:17).

ADD THESE EDGE CASES:
- A parent plan has a Waits for condition that is already met.
- A queued go plan changes into a parent before the watcher starts it.
- The marker appears inside an indented fenced block.

Do not change anything the validation did not flag.
```
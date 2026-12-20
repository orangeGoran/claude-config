## Plan validation (codex): 20261220-102601-main-stays-green.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Cleanup] `stopTree()` takes one snapshot of PID files before killing the wrapper. If cleanup starts while a detached child is starting but before it writes its PID file, that child can survive the wrapper and continue writing after cleanup. The wrapper starts detached process groups, and the fake writes its PID only after startup — [check-slot.mjs](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:927), [check-slot.selftest.mjs](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs:46) — Define cleanup that accounts for children starting during teardown and waits for all owned processes to end. Add a test for failure before the PID files appear.
- [Gate behavior] The fake suite’s first wait ends only when `quiet` appears or its 30-second limit expires, but the real-ps test and failure cleanup write only `end` — [plan:95](/Users/gorantubic/Workspace/claude-config/.plans/20261220-102601-main-stays-green.md:95), [plan:96](/Users/gorantubic/Workspace/claude-config/.plans/20261220-102601-main-stays-green.md:96), [plan:101](/Users/gorantubic/Workspace/claude-config/.plans/20261220-102601-main-stays-green.md:101) — The successful real-ps test therefore waits for the timeout, and an early failure does not promptly release the suite. Make `end` release either wait, or write both gates on those paths, and test that behavior.

### Non-blocking concerns

- [Retry classification] The proposed resume helper retries every `{ ok: false, output }` answer, but that shape also represents a live run or a PR update, not just a launcher still starting — [routes.mjs:153](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:153), [routes.mjs:706](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:706). Restrict retries to the intended refusal and report other responses immediately; add coverage for both paths.
- [Timing] Increasing the done retry window to three seconds reduces the sibling test’s race but does not remove it: `sendDone()` skips the retry if the first request consumes the window — [worker.mjs:482](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:482), [plan:100](/Users/gorantubic/Workspace/claude-config/.plans/20261220-102601-main-stays-green.md:100). Use controlled timing or qualify the plan’s claim that every fix removes its fixed window.
- [Verification scope] `worker-helpers.mjs` also supplies `warm-folders.test.mjs`, but the explicit verification list runs only `worker.test.mjs` for that shared helper — [worker-helpers.mjs:1](/Users/gorantubic/Workspace/claude-config/apps/test-worker/test/worker-helpers.mjs:1), [plan:135](/Users/gorantubic/Workspace/claude-config/.plans/20261220-102601-main-stays-green.md:135). Include the sibling test in the scoped verification.
- [Evidence] The reported historical failures and reproduction were not independently verified in this read-only review. The cited run output and a test run during implementation would provide that evidence.

### Edge cases the plan should address

- Cleanup begins before a fake child or grandchild writes its PID file — the detached process must not survive teardown.
- A gated suite receives `end` before `quiet`, including after a failed assertion — it must exit promptly.
- Resume returns a permanent refusal in the same response shape as a busy launcher — the helper should surface it without exhausting its wait.
- A done request exceeds the retry window under load — the test should distinguish a real retry failure from scheduling delay.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261220-102601-main-stays-green.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Redesign stopTree cleanup so it accounts for detached children that start before their PID files are written, stops every owned process, and waits for their exit before removing the fixture. Add a test that triggers cleanup before those PID files appear. (Evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:927 and skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs:46.)
2. Make an end gate release the fake suite even when quiet has not been written, or write both gates on the real-ps and early-failure paths. Add a test that proves prompt release. (Evidence: .plans/20261220-102601-main-stays-green.md:95, .plans/20261220-102601-main-stays-green.md:96 and .plans/20261220-102601-main-stays-green.md:101.)

SHOULD FIX:
1. Retry only the intended launcher-starting refusal in resumeWhenFree, and test that other refusals fail promptly. (Evidence: apps/dashboard/features/launch/routes.mjs:153 and apps/dashboard/features/launch/routes.mjs:706.)
2. Use controlled timing for the done-retry sibling test, or qualify the claim that its fixed-window race is removed. (Evidence: apps/test-worker/worker.mjs:482 and .plans/20261220-102601-main-stays-green.md:100.)
3. Add apps/test-worker/test/warm-folders.test.mjs to scoped verification because it uses the changed worker helpers. (Evidence: apps/test-worker/test/worker-helpers.mjs:1 and .plans/20261220-102601-main-stays-green.md:135.)

ADD THESE EDGE CASES:
- Cleanup starts before a detached fake child or grandchild writes its PID file.
- The end gate is written before quiet, including after a failed assertion.
- Resume returns a permanent refusal with the same response shape as the busy-launcher refusal.
- A done request consumes the retry window under load.

Do not change anything the validation did not flag.
```
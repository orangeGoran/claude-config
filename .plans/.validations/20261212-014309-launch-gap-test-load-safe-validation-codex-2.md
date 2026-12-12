## Plan validation (codex): 20261212-014309-launch-gap-test-load-safe.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project rule] The plan says no restart is needed because the changed feature file is a test, but the root rule names changes under `apps/dashboard/features/` without that exception — [AGENTS.md:9](/Users/gorantubic/Workspace/claude-config/AGENTS.md:9); [plan:42](/Users/gorantubic/Workspace/claude-config/.plans/20261212-014309-launch-gap-test-load-safe.md:42) — the plan would omit the required restart after the change lands in the main checkout — list `npm run restart` as an after-merge open item; do not restart from the worktree.
- [Test reliability] The proposed launcher reads the shared last-start file *after* it is spawned. If it runs more than one gap late, it reads the next start’s timestamp and the proposed inequality assertion fails — [routes.mjs:56](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:56); [routes.mjs:296](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:296); [plan:102](/Users/gorantubic/Workspace/claude-config/.plans/20261212-014309-launch-gap-test-load-safe.md:102) — this retains a load-dependent failure in the tests the plan intends to make load-safe — choose a way to associate each timestamp with its start without a launcher scheduling deadline, and test a deliberately delayed launcher.
- [Test coverage] The timer test waits for the first launcher before submitting `a2`. If that wait or the request takes longer than the gap, the launch request can start `a2` immediately; the proposed timestamp and 30-second assertions still pass even if the gap retry timer is broken — [watcher-launch-queue.test.mjs:112](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:112); [plan:83](/Users/gorantubic/Workspace/claude-config/.plans/20261212-014309-launch-gap-test-load-safe.md:83); [routes.mjs:425](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:425) — arrange and prove that `a2` is held by the gap before relying on the timer, and include a revert check that removes the retry timer.
- [Test reliability] The plan recognizes that launcher processes can append in either order, but retains ordered `argsOf(root)` assertions in both tests — [plan:79](/Users/gorantubic/Workspace/claude-config/.plans/20261212-014309-launch-gap-test-load-safe.md:79); [plan:81](/Users/gorantubic/Workspace/claude-config/.plans/20261212-014309-launch-gap-test-load-safe.md:81); [plan:83](/Users/gorantubic/Workspace/claude-config/.plans/20261212-014309-launch-gap-test-load-safe.md:83) — a delayed first launcher can make a correct server fail the ordered assertion — check the expected starts independently of append order and use reliable server timestamps to establish start order.

### Non-blocking concerns

- [Evidence] The ticket’s reported load and failure counts cannot be verified from the repository under this review’s read-only limits — [plan:9](/Users/gorantubic/Workspace/claude-config/.plans/20261212-014309-launch-gap-test-load-safe.md:9). The ticket or its run log would establish that history.

### Edge cases the plan should address

- A launcher delayed until after the next start — its recorded timestamp must still identify its own start.
- The second launch request arrives after the gap has already expired — the timer test must not pass without exercising the timer.
- Launchers append their logs in reverse order — correct server start order must still pass.
- A missing or malformed timestamp — the test must fail clearly rather than treating it as a valid start.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [ ] Restart after dashboard changes respected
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
Update the plan at .plans/20261212-014309-launch-gap-test-load-safe.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. List npm run restart as an after-merge open item for the main checkout; do not restart from the worktree. The root rule includes changes under apps/dashboard/features/ and has no test-file exception. (evidence: AGENTS.md:9; .plans/20261212-014309-launch-gap-test-load-safe.md:42)
2. Replace the shared last-start-file capture with a way to associate each timestamp with its own start without requiring the launcher to run within one gap. Add a test that deliberately delays a launcher beyond the next start. (evidence: apps/dashboard/features/launch/routes.mjs:56; apps/dashboard/features/launch/routes.mjs:296; .plans/20261212-014309-launch-gap-test-load-safe.md:102)
3. Make the timer test establish that a2 was held by the gap before it depends on the retry timer. Add a revert check that removes the gap retry timer and must fail that test. (evidence: apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:112; apps/dashboard/features/launch/routes.mjs:425; .plans/20261212-014309-launch-gap-test-load-safe.md:83)
4. Replace the ordered argsOf assertions in the two gap tests with checks that tolerate reverse launcher append order, while proving server start order with reliable timestamps. (evidence: .plans/20261212-014309-launch-gap-test-load-safe.md:79; .plans/20261212-014309-launch-gap-test-load-safe.md:81; .plans/20261212-014309-launch-gap-test-load-safe.md:83)

SHOULD FIX:
1. Verify the ticket's reported load and failure counts against the ticket or its run log, or label them as unverified. (evidence: .plans/20261212-014309-launch-gap-test-load-safe.md:9)

ADD THESE EDGE CASES:
- A launcher is delayed until after the next start.
- The second launch request arrives after the gap has expired.
- Launchers append their logs in reverse order.
- A start timestamp is missing or malformed.

Do not change anything the validation did not flag.
```
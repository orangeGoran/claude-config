## Plan validation (codex): 20261213-123701-branch-suite-runner.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Scheduling] Concurrent Run now requests can pass the asynchronous tip read before either claims the job or queue slot. The plan requires a second claim check for the tick but does not require an atomic check-and-set for competing `runNow` calls — `.plans/20261213-123701-branch-suite-runner.md:157` — multiple jobs can start or a queued request can be overwritten. Specify a synchronous claim after all awaits and test simultaneous requests.
- [Recovery] Restart recovery treats a null PID as proof that no child remains, although the plan explicitly permits null between children and records a spawned PID through a callback — `.plans/20261213-123701-branch-suite-runner.md:76`, `.plans/20261213-123701-branch-suite-runner.md:155` — a restart in the spawn-to-state-write window can start another job in a worktree still in use. Define durable child ownership and recovery that closes this window.
- [Data safety] An existing claimed worktree is force-checked out without checking for local changes — `.plans/20261213-123701-branch-suite-runner.md:153` — changes in that visible worktree can be overwritten. Check for tracked and relevant untracked changes and stop with a fixed reason before checkout.
- [Verification permissions] The browser-test server command starts with `HOME=`, but the headless allow rule starts with `DASH_PORT=` — `.plans/20261213-123701-branch-suite-runner.md:238`, `.claude/scripts/auto-pipeline.sh:81` — the planned command has no matching stated allow rule and blocks the run. Use an allowed command shape or add the appropriate owner-managed allow rule before the run.
- [Test isolation] The browser-test command uses a throwaway HOME but does not set `CHECK_SLOT_DIR`; the test-line pool can therefore use the machine-wide default and affect real tests — `.plans/20261213-123701-branch-suite-runner.md:238`, `apps/dashboard/core/test-line.mjs:74` — give the browser test its own pool and ensure the revised command is allowed.

### Non-blocking concerns

- [Result state] The plan says every completed job writes `tip: sha`, while its exception test says a thrown job preserves the old tip — `.plans/20261213-123701-branch-suite-runner.md:155`, `.plans/20261213-123701-branch-suite-runner.md:188` — specify which stopped paths preserve the last tested tip.
- [Verification] The two `grep` commands that name multiple files succeed if only one file matches — `.plans/20261213-123701-branch-suite-runner.md:246` — check each required file independently.

### Edge cases the plan should address

- Two simultaneous requests for the same branch and for different branches — each must receive a consistent running, queued or rejected response.
- A restart immediately after child spawn and before PID persistence — recovery must not reuse an occupied worktree.
- A claimed worktree with tracked or untracked changes — preserve the changes and report why the run stopped.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-123701-branch-suite-runner.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the job and queue claims atomic after all asynchronous reads for concurrent Run now requests, and test competing requests. (evidence: .plans/20261213-123701-branch-suite-runner.md:157)
2. Define durable child ownership and restart recovery that prevents worktree reuse if the dashboard exits after spawning a child but before persisting its PID. Add a test for that window. (evidence: .plans/20261213-123701-branch-suite-runner.md:76, .plans/20261213-123701-branch-suite-runner.md:155)
3. Check an existing suite worktree for tracked and relevant untracked changes before force checkout; stop without overwriting them and test that behavior. (evidence: .plans/20261213-123701-branch-suite-runner.md:153)
4. Change the browser-test server command to a shape allowed in the headless run, or arrange the required owner-managed allow rule before the run. (evidence: .plans/20261213-123701-branch-suite-runner.md:238, .claude/scripts/auto-pipeline.sh:81)
5. Give the browser test a throwaway CHECK_SLOT_DIR and ensure its revised server command has a matching headless allow rule. (evidence: .plans/20261213-123701-branch-suite-runner.md:238, apps/dashboard/core/test-line.mjs:74)

SHOULD FIX:
1. Specify which stopped paths preserve the last tested tip so the implementation and test agree. (evidence: .plans/20261213-123701-branch-suite-runner.md:155, .plans/20261213-123701-branch-suite-runner.md:188)
2. Make each multi-file grep verification fail when either required file lacks its expected match. (evidence: .plans/20261213-123701-branch-suite-runner.md:246)

ADD THESE EDGE CASES:
- Concurrent Run now requests for the same branch and for different branches.
- Restart between spawning a child and persisting its PID.
- A claimed suite worktree with tracked or untracked changes.

Do not change anything the validation did not flag.
```
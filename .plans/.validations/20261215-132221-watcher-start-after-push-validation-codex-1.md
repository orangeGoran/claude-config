## Plan validation (codex): 20261215-132221-watcher-start-after-push.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Signatures] Step 3 assigns `gitRaw(...)` to `ls` and then reads `ls.ok`, but `gitRaw` returns a promise — [plan:93](/Users/gorantubic/Workspace/claude-config/.plans/20261215-132221-watcher-start-after-push.md:93), [server.mjs:417](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:417). As written, the hold never detects the missing file. Await both `ls-tree` reads.
- [Integration] A met plan whose local content differs from an existing origin copy can receive `waitsForPush: true` when `pushPlan()` fails, but the proposed watcher hold checks only whether the path exists. The watcher can then start the older origin plan — [routes.mjs:676](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/routes.mjs:676), [plan:93](/Users/gorantubic/Workspace/claude-config/.plans/20261215-132221-watcher-start-after-push.md:93). Preserve the requested local blob as a start condition for this case and test a failed push followed by a push from another clone.
- [Project rules] Step 8 edits `.claude/scripts/auto-pipeline.sh` without marking the edit **“(owner, by hand)”** — [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261215-132221-watcher-start-after-push.md:98). The skill requires that marker because a headless run cannot write there.

### Non-blocking concerns

- [Display state] `pushWaits` is checked only after the start-order blocker, so a previously saved reason can remain stale while another plan is ahead — [watcher.mjs:319](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:319). Define when that reason is refreshed or cleared.
- [Documentation] The proposed text says a plan starts at the first check after a push, although start order, the gate and other holds can still prevent it — [watcher.mjs:322](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:322). Qualify the statement.

### Edge cases the plan should address

- An origin copy exists but differs from the local plan, and the automatic push fails — the watcher must not start stale content.
- A push-waiting plan is behind another plan in the start order when its origin state changes — the displayed reason must not remain stale.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-132221-watcher-start-after-push.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Await both gitRaw ls-tree reads in pushCheck before inspecting their results; gitRaw returns a promise. (evidence: apps/dashboard/server.mjs:417; .plans/20261215-132221-watcher-start-after-push.md:93)
2. Preserve the requested local blob as a start condition when dash launch cannot push a met plan whose origin copy exists but differs. Test that the stale origin copy does not start and that the requested version starts after a push from another clone. (evidence: apps/dashboard/features/conductor/routes.mjs:676; .plans/20261215-132221-watcher-start-after-push.md:93)
3. Mark the edit to .claude/scripts/auto-pipeline.sh “(owner, by hand)” so the headless run does not attempt it. (evidence: .plans/20261215-132221-watcher-start-after-push.md:98)

SHOULD FIX:
1. Define how pushWaits is refreshed or cleared when a plan is blocked by start order, so an old reason does not persist. (evidence: apps/dashboard/features/watcher/watcher.mjs:319)
2. Qualify the documentation's first-check promise to account for start order, the gate and other holds. (evidence: apps/dashboard/features/watcher/watcher.mjs:322)

ADD THESE EDGE CASES:
- An origin copy exists but differs from the local plan, and the automatic push fails.
- A push-waiting plan is behind another plan in the start order when its origin state changes.

Do not change anything the validation did not flag.
```
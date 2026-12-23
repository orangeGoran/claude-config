**Validation round:** 1

## Plan validation: 20261223-234508-fast-slot-check.md

**Verdict:** APPROVE WITH CHANGES

`gate.mjs`, `gate-shares.test.mjs` and the changed `project-runs.mjs` were read in the live worktree of plan 20261223-143555 (paths marked `[wt]`). They are not on main yet and can still change.

### Blocking issues
- None.

### Non-blocking concerns
- [Tests] The test "One process read for many finished plans" cannot pass with the fake context exactly as `withShares()` makes it. Its projects have no `worktrees` and no `legacyWorktrees`. The real `pipelineLive()` calls `worktreeOf(proj, slug)` for each slug that is not in the `ps` output, and `path.join(undefined, slug)` throws a TypeError. The real function also needs `chatNow()` with `chats` and `parked` Maps, which is not a key of `LAUNCH_NEEDS`. — `[wt] apps/dashboard/features/launch/gate-shares.test.mjs:25-26`, `[wt] apps/dashboard/routes/project-runs.mjs:43-45,59-65`, `[wt] apps/dashboard/features/launch/routes.mjs:24` — Name these extra fields in the test description.
- [Tests] `withShares()` is a local const and is not exported, so the new file cannot import it. — `[wt] gate-shares.test.mjs:20` — Say that `gate-live.test.mjs` has its own small copy.
- [Tests] The plan says "a temporary folder" for the fake `ps` and `lsof`. The folder rule is: a test with fake tools makes its folder with `testTmpDir()`. — `apps/dashboard/AGENTS.md:41`, `test/test-tmp.mjs:23` — Use `testTmpDir()` in both test files (the scripts are shell scripts, so the ES-module failure does not apply; this is for the rule only).
- [Docs] Step 3 describes the cost as one `listPlans()` and one shared `ps` read for the plans in `done/`. `listPlans()` starts its own shared `ps` read for the active plans of a pipeline project, before the `live` part. — `[wt] apps/dashboard/routes/project-runs.mjs:284,297` — Say in the comment that a pipeline project normally costs two reads: one in `listPlans()`, one in the live checks.

### Edge cases the plan should address
- Many callers during a failed read — the second try must be shared too. Both planned retry tests make one call at a time, so they do not prove it. A test with several `pipelineLive()` calls together, a first `ps` that fails and a second that works, must count 2 reads and give the live answer.

### Checked and correct
- Root cause: the archived rows are awaited one after the other (`[wt] gate.mjs:81-84`), and `processLines()` shares only calls that overlap (`[wt] project-runs.mjs:49-54`). `listPlans()` uses `Promise.all` (`[wt] project-runs.mjs:284`).
- Consumers: `globalRunning()` is called only by `gateNow()` (`[wt] gate.mjs:146`); `processLines()` is called only by `pipelineLive()` (`[wt] project-runs.mjs:62`). `psRead` has no consumer outside its getter and setter. The return type of `pipelineLive()` does not change, so its other callers need no change.
- Wiring: `pipelineLive` and `genericRunInfo` are in `LAUNCH_NEEDS` (`[wt] routes.mjs:24`). The new test file matches the `npm test` glob (`package.json:10`).
- The three existing fake `ps` scripts exit 0 for `-axww`, so the second try does not change their tests (`apps/dashboard/test/dashboard-state.test.mjs:134,211`, `apps/dashboard/features/checklist/dashboard-ledger.test.mjs:46`).
- The log-line text in `docs/plans-dashboard.md` stays correct (`[wt] docs/plans-dashboard.md:221`).
- The `Waits for` line matches `PLAN_RE` (`apps/dashboard/core/watch.mjs:7`). By reading the rules, `Lane: fast` is right: 2 files count, and no risky path matches (`.claude/bootstrap.json:251-263`).
- The scope matches item 5 of the parent plan, and no open decision is taken.
- All "How to verify" commands match `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`), and no deny rule matches.

### Not verified
- The measurements (574 plans, the times, 3403 log lines, 252 bootstrap worktrees). They need the owner's registry, a run of the measuring script and the server log.
- No test was run. The final form of `gate.mjs` depends on the merge of plan 20261223-143555.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`gate.mjs` and `gate-shares.test.mjs` only in the worktree of the plan it waits for)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (not applicable: no endpoint changes)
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

```
Update the plan at .plans/20261223-234508-fast-slot-check.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In the test "One process read for many finished plans", say that the fake projects also need `worktrees` and `legacyWorktrees`, and that the context for `projectRunsRoutes()` needs `chatNow()` with empty `chats` and `parked` Maps. Without them the real `pipelineLive()` throws. (evidence: apps/dashboard/routes/project-runs.mjs:43-45,59-65 and apps/dashboard/features/launch/gate-shares.test.mjs:25-26 in the worktree of plan 20261223-143555)
2. Say that gate-live.test.mjs has its own small copy of the fake context, because `withShares()` is not exported. (evidence: gate-shares.test.mjs:20 in the same worktree)
3. Make the folders of the fake `ps` and `lsof` with `testTmpDir()` of test/test-tmp.mjs in both test files. (evidence: apps/dashboard/AGENTS.md:41)
4. In step 3, say in the cost comment that `listPlans()` has its own shared `ps` read for the active plans, so a pipeline project normally costs two reads. (evidence: apps/dashboard/routes/project-runs.mjs:284,297 in the same worktree)

ADD THESE EDGE CASES:
- Several `pipelineLive()` calls together, with a first `ps` that fails and a second that works: the count is 2 and the live plan gives true, so the second try is shared too.

Do not change anything the validation did not flag.
```

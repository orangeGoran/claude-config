**Validation round:** 4

## Plan validation: 20261225-203043-page-gets-last-state.md

**Verdict:** APPROVE

The round 3 edits (step 13, the joined launch copy; step 14, the branch map of each build) agree with the code. No blocking finding. One optional text fix.

### Blocking issues
- None

### Non-blocking concerns
- [Consumer of a changed value] `WT_TTL` goes from 15 s to 30 s, and one test file that names the old value is not in Affected files. — `apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs:581` says "it is cached for 15 s", holds the update for 25 s (line 582), and waits at most 25 s for the refreshed list (line 596). — From reading, the test still passes: its project has no group, and nothing reads its worktree list before the first `/api/state` of the poll, which comes after `git worktree add` (line 591). So the first read is a cold read with the new worktree, and the TTL does not matter. If a later change makes an earlier read, a 25 s limit is shorter than the new 30 s. — Correct the comment in step 15, add the file to Affected files, and run it one time in How to verify. The run is what would prove that it passes; this review ran no tests.

### Edge cases the plan should address
- None beyond the cases that the plan names.

### What was checked
- **Step 13:** the launcher sets `starting`, then removes the entry or sets `failed` at its exit (`features/launch/routes.mjs:81`, `:97-101`). The joined copy gives `starting` for an entry that goes away during the reads, and `failed` for one that fails. `markBlocked()` reads only `launch.launches.get(key)` (`routes/project-runs.mjs:233`), so a copy fits. The callers that start a plan compare `lastStartAt` again (`features/launch/routes.mjs:457`, `:515`; `features/watcher/watcher.mjs:509`, `:593`).
- **Step 14:** `server.mjs:294` passes all arguments on, so the second argument of `listPlans()` reaches it. `projectPlansNow` has no other use in `routes/project-state.mjs` than lines 12, 23, 24 and 66. `indexPass` has a getter and a setter (`features/plans/project-plans.mjs:253`), so `++projectPlans.indexPass` works. All other callers of `listPlans()` pass one argument.
- **Steps 4 to 9:** a build that starts between the two `needFreshState()` calls of a POST has a lower `gen` than `freshFrom`, so it does not go out as an old answer. `envMs(name, def, max)` exists with this signature (`core/env.mjs:10`). `crossSiteReason()` runs before the route, so an `Origin` header that reaches the handler is of the same host (`server.mjs:235-237`, `:701`).
- **Steps 10 to 12:** `groupState()` and `ledgerState()` have the callers that the plan lists, plus `features/telegram/poll.mjs:59`, which passes one argument and stays fresh. The three page requests are at `state-poll.js:25`, `panel.js:176` and `groups-page.js:154`. The interval timers found in the page code send no POST in the files that were searched, so a click is what turns old answers off.
- **Step 15:** the existing unit test waits only one `setImmediate` (`test/routes-worktrees.test.mjs:26`); the "no timer" rule of `limiter()` keeps it valid.
- **How to verify:** all 14 test files exist, or are made by the plan (`pace.test.mjs`). `check-slot.mjs` and `state-load.mjs` have allow rules (`.claude/settings.json:38`, `:54`), and the test dashboard start has one (`auto-pipeline.sh:83`).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the endpoints exist already; the new query value has its success, off and 403 cases)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

```
Update the plan at .plans/20261225-203043-page-gets-last-state.md. A validation found no blocking issue. Keep the same sections.

BLOCKING:
None.

SHOULD FIX (optional):
1. In step 15, also correct the comment "it is cached for 15 s" of the worktree list test to 30 s. Add apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs to Affected files and to How to verify. (evidence: apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs:581, :596)

ADD THESE EDGE CASES:
None.

Do not change anything the validation did not flag.
```

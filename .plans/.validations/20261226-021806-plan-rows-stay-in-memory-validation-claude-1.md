**Validation round:** 1

## Plan validation: 20261226-021806-plan-rows-stay-in-memory.md

**Verdict:** APPROVE WITH CHANGES

All code evidence is from the branch `auto/20261225-203043-page-gets-last-state` (HEAD 68fc1725). Review by reading only: no test, server or `lsof` was run.

### Blocking issues

- [Correctness: missed source] The `sig` of `diskOf()` (step 8) does not contain the run log of a project with no pipeline. — `apps/dashboard/features/chat/routes.mjs:265-267` takes the session ids of such a plan from `sessionIdsInLog(proj, slug)`, which reads `<logsDir>/<slug>.log` (`apps/dashboard/routes/project-runs.mjs:139-152`). `clearGenericRun()` deletes that log (`apps/dashboard/features/launch/routes.mjs:235-244`). — After the owner clicks Clear run, no part of `sig` changes and the transcript folder does not change, so the next builds still show the sessions of the cleared run for up to 120 s. Today they go at once. A launcher that continues an older session (its id is new in the log, but its transcript file is not new) is missed in the same way. The Decisions section says that only two sources can change with no change of a folder; this is a third one. — Add the `fileStamp()` key of `path.join(proj.logsDir, slug + '.log')` to `sig` when `proj.hasPipeline` is false, do not keep the row when that log is not settled, and add a test case (log changed, log deleted).

- [Safety: live check] A 10 s limit on `lsof` makes `pipelineLive()` answer "not live" when the read did not finish (step 6). — Today `execFileSync('lsof', …)` has no limit (`apps/dashboard/routes/project-runs.mjs:29`), so the answer waits for the real folders. With the plan, the first read after a restart that passes 10 s gives an empty Set, and a later one keeps a Set that does not have a Claude that started since. The decision "A failed or stopped `lsof` keeps the last known folders" looks only at the other direction (an old folder that stays). — `pipelineLive()` guards Discard, which runs `git reset --hard` (`apps/dashboard/features/pr/routes.mjs:639` and `:666`), the PR update (`apps/dashboard/features/watcher/watcher-pr-update.mjs:72`), resume (`apps/dashboard/features/launch/routes.mjs:173`) and archive (`apps/dashboard/features/plans/routes.mjs:11`). The plan targets a computer with load average 54 and gives no measured time for `lsof`. — Do not treat "not known" as "not live". For example: when the read is stopped by the limit, `chatActiveIn()` decides from the transcript only (a change in the last `CHAT_ACTIVE_MS` counts as live) until a read succeeds. State also what a missing `lsof` (ENOENT) gives: today it is an empty Set. Add a test: the first read is stopped, the transcript is new, `pipelineLive()` gives true. Make the limit an option for the tests (AGENTS.md rule "A short time limit around real git work is an option for the tests", `apps/dashboard/AGENTS.md:26`).

### Non-blocking concerns

- [Tests] The test "after a good read, a read that fails to start keeps the last folders" cannot reach the failed read as written. — A good result is used for 4 s, and step 6 removes the `claudeCwds` setter (`apps/dashboard/routes/project-runs.mjs:445`), the only way to make it old. The second call gets the kept Set with no `lsof`, so the test passes also when the error path is wrong. — Say how the test passes the 4 s (a `Date.now` mock of `node:test`, or a small option), and assert that the fake `lsof` was called a second time.
- [Ambiguity] Step 6 does not say if a failed read also starts the 4 s window. — If it does not, each call under load starts a new `lsof` of up to 10 s, and each build waits for it. — State it.
- [Missed pattern] Step 3 says "One `settled()`", but `RACY_MS` also exists in `apps/dashboard/core/watch.mjs:389`, next to `statMemo()` (`:399`), a stat-keyed memory with the same racy rule. The Reference implementation section does not name it. — Import `RACY_MS` from `core/watch.mjs` (both changed files already import from it) or move that one too, and give one line why `statMemo()` does not fit (it is asynchronous and keeps no racy or time-limited entry).
- [Docs text] Step 12 says that "a session that grows with no open Claude process" can show late. That is not the full case. — Step 8 compares `cwds` with the worktree path only. The sessions of a project with no pipeline (its Set is empty) and of a root chat (`a.root`, `a.dir`, `features/chat/routes.mjs:260-262`) run in `proj.root` or `a.dir`, so an open Claude there does not make the row busy. — Correct the sentence, or compare `cwds` also with the kept `wtPath`.
- [Step detail] Step 8 does not say when `projectPlans.validationIndex(proj)` is read. — Today each row reads it. Take it with each `names` pass (two times per build), so the archived loop does not use an index from before the active loop, and say so in step 9.
- [Scope of the switch] "`DASH_STATE_CACHE_MS=0` also turns the memory off … so each test server keeps its exact answers" is true for the rows, not for the report memory of step 4, which is always on. — Its key (mtime, size, inode, settled) is safe, but say this in the decision.
- [Verification] `grep -c execFileSync <file>` ends with exit code 1 when it prints `0`. — Add "exit code 1 is the good result here", so a headless run does not record a failure.
- [Verification] The list has no test that reads the sessions of a project with no pipeline through the server, or the context check. — Add `node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/dashboard-chat.test.mjs` and `… one apps/dashboard/test/dashboard-route-modules.test.mjs`.
- [Step size] Steps 6 to 9 are each longer than 2–5 minutes. — Split step 8 (`readDisk()`, then `diskOf()`), or accept it.
- [Estimates] The measurement in Context has no command that can be run again ("an inline Node script"). — Acceptable as context; the after-merge check uses a real command.

### Edge cases the plan should address

- A worktree that is removed after the `names` pass and made again before the next build — `readDisk()` gives `worktree: false`, but `sig` says "exists", and the next build has the same `sig`: the row says "no worktree" for up to 120 s. Do not keep the value when `value.worktree` differs from the "exists" part of `sig` (one comparison).
- The run log of a project with no pipeline is deleted (Clear run) or gets a session id of an old transcript.
- The first `lsof` after a restart passes its limit while an interactive Claude works in a worktree.
- Two builds that overlap: an older build with an older `cwds` can keep a row that the newer build dropped as busy. `diskOf()` is synchronous, so the value is right at that moment, and the next busy build drops it again; the rest is inside the 120 s limit. Say in the doc comment of `diskOf()` that it must have no `await` between the read and `set()`.

### Verified and correct

- Quotes and symbols of the Context, Reference implementation and Wiring sections exist: `processLines()`/`psRead`, `planCache`, `sessionIds()`, `validationIndex()`, `markBlocked()`, `ticketsOf()`, `prunePlanCache()`, `CHAT_ACTIVE_MS`, `envMs(name, def, max)`; `plansRoutes()` copies the property descriptors (`features/plans/routes.mjs:37`).
- `claudeProcessCwds`, `chatActiveIn` and `claudeCwds` have no consumer outside `project-runs.mjs`.
- A session file added between the folder read and `set()` is safe: the folder mtime is then not settled, and `set()` keeps nothing. A chat file or a report added after the `names` pass gives another `sig` in the next build.
- `upgradeSession()` gives a value only for the slugs `bootstrap-upgrade-<hash>` (`features/settings/routes.mjs:189-199`), and its result always has `addDirs`, so the rule of step 8 covers it.
- The present test that counts `chats.has()` calls (`test/routes-project-runs.test.mjs:340`, 20 marks) stays right with the rule for `ROW_RECHECK_MS` not set. The fake `lsof` scripts of the present tests work with `execFile`.
- The exit code rule of step 6 is right: `code` is a number for a normal exit, a string for ENOENT and for the buffer limit, and null for the time limit.

### Not verified

- The numbers of Context, the time of one `lsof`, and the lane line (`lane-check.mjs` was not run). A run of `node .claude/scripts/lane-check.mjs plan <plan>` proves the lane.
- The ticket state on GitHub (#505, #508, `from-pipeline`).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [ ] Reference implementation mirrored, deviations justified (`statMemo()` and the third `RACY_MS` are not named)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the failed `lsof` test does not reach its case)
- [ ] Docs: current state only respected (one sentence is not exact)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`check-slot.mjs *` and `grep *` in `.claude/settings.json`; no deny rule matches)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261226-021806-plan-rows-stay-in-memory.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 8, add the fileStamp() key of <logsDir>/<slug>.log to `sig` for a project with no pipeline, and do not keep the row when that log is not settled. Name this third source in the Decisions section. Add test cases: the log changes, and the log is deleted (Clear run). (evidence: apps/dashboard/features/chat/routes.mjs:265-267, apps/dashboard/features/launch/routes.mjs:241)
2. In step 6 and 7, an lsof read that the time limit stops must not give "not live": decide from the transcript only (a change in the last CHAT_ACTIVE_MS is live) until a read succeeds. State what a missing lsof gives. Make the limit an option for the tests, and add a test with a stopped first read and a new transcript. (evidence: apps/dashboard/routes/project-runs.mjs:29, apps/dashboard/features/pr/routes.mjs:639 and :666)

SHOULD FIX:
1. Say how the failed-lsof test passes the 4 s window, and assert that the fake lsof was called a second time. (evidence: apps/dashboard/routes/project-runs.mjs:27 and :445)
2. State in step 6 if a failed read also starts the 4 s window. (evidence: plan step 6)
3. Use the RACY_MS of core/watch.mjs (or move that one too), and say why statMemo() does not fit. (evidence: apps/dashboard/core/watch.mjs:389 and :399)
4. Correct the docs sentence about a session that grows: an open Claude in proj.root or in the folder of a root chat does not make the row busy. Or compare `cwds` with the kept wtPath too. (evidence: apps/dashboard/features/chat/routes.mjs:260-262)
5. Say in steps 8 and 9 that validationIndex() is read with each `names` pass. (evidence: apps/dashboard/features/plans/project-plans.mjs:92-103)
6. Say in the DASH_STATE_CACHE_MS=0 decision that the report memory of step 4 stays on. (evidence: plan step 4)
7. In How to verify, say that grep -c ends with exit code 1 when it prints 0, and add dashboard-chat.test.mjs and dashboard-route-modules.test.mjs. (evidence: plan "How to verify")

ADD THESE EDGE CASES:
- Do not keep a value whose `worktree` differs from the "exists" part of `sig` (the worktree went away after the names pass and comes back before the next build).
- diskOf() has no await between the read and set(), so two builds that overlap cannot keep an old value.

Do not change anything the validation did not flag.
```

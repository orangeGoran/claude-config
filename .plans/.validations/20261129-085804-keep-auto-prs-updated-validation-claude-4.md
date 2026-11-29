**Validation round:** 4

## Plan validation: 20261129-085804-keep-auto-prs-updated.md

**Verdict:** APPROVE WITH CHANGES

The round-3 fixes are in place and agree with each other in Decisions, Contracts, Affected files, Wiring, Steps 6 to 8 and Tests. No "step 3b" remains. The step 8 placement, the `updateOnePr(proj, item, fields, plan)` signature, the full `prUpdates` shape, `retry` on a head mismatch, the real head SHAs in the test rows, the strict fork guard, `fields === null` and the checked `setVersion()` match each other and the code. One round-3 fix did not reach Step 5 (blocking). The rest are small consistency gaps.

Note: while this review ran, `main` got [PR #16] (`contracts-jump-autopilot`, commit a7f4224). The plan's Context says this sibling adds `watchSubmodules`, step 5b and `subs`. The merged code has these (`server.mjs` `blank` with `subs: {}`, `// 5b. watched submodules`, `// 7. state, then events…`), so the plan's symbol references still hold.

### Blocking issues

1. [Discrepancy / round-3 fix not applied everywhere] Step 5 still defines `prUpdateHeld()` as "the lock file exists and its `pid` is alive (`pidAlive()`)". There is no `cmd`/`psCommand()` check. — plan line 168 vs decision line 55 ("a lock file whose PID is alive and whose `psCommand(pid)` is still `cmd` … a `ps` call that fails counts as held, as in `lockState()`"); code `server.mjs` `lockState()` (`const cmd = psCommand(pid); if (cmd != null && cmd !== l.cmd) return { stale: true, pid };`). — The implementer works from the Steps. A lock file whose PID another program now has then holds the plan for good. `/api/launch`, `/api/resume` and `/api/cleanup` then answer 409, chats and Push are refused, auto-start skips the plan, and the part-0 clean-up never removes the file, because it removes only files that `prUpdateHeld()` does not count as held. — Fix: in Step 5, define `prUpdateHeld(proj, slug)` as: the key is in the in-process set, or the lock file parses, `pidAlive(pid)` is true, and `psCommand(pid)` is `null` or equal to the file's `cmd`. An unreadable or unparsable file counts as not held.

### Non-blocking concerns

2. [Order rule] Step 7 part 1, for `fields === null`, lists "one event … and its notification …, delete the base, `saveWatch()`". That is the event first, then the state. Decision line 57 and part 3 say "state first, then the event, then the notification". — plan line 187 vs line 189 and `watchProject()` step 7 comment. — A crash between the event and the save repeats the base stop and its notification at the next tick. Write it as: delete the base, `saveWatch()`, then `addEvents()`, then `notifyMac()`.
3. [Budget has no home] The 5-minute "per tick" budget (decision line 56, part 3) has no constant, and no place holds the time spent. `updateQueuedPrs(proj, next, bySlug)` gets no tick context, and `watchTick()` loops over the projects. The Affected files constants are `PR_UPDATE_DIR`, `PR_UPDATES_PER_TICK` and `PR_UPDATE_MAX_MS`, and `PR_UPDATE_MAX_MS` is the 24-hour age limit. — Name a constant (for example `PR_UPDATE_TICK_MS = 5 * 60 * 1000`). Say where the time is counted: a module-level counter that `watchTick()` sets to 0 (truly per tick), or a local in `updateQueuedPrs()` (then the decision text must say "per project per tick"). A rename of `PR_UPDATE_MAX_MS` to `PR_UPDATE_MAX_AGE_MS` would also make it clear.
4. [Wrong text during a Push] `prUpdateHeld()` is true for any key in `localLocks`, and `localLocked()` (Push/Discard) adds the same key (`server.mjs` `localLocked`: `localLocks.add(key)`). So during a Push, `/api/launch`, `/api/resume` and `/api/cleanup` answer 409 "A PR update is running in this plan", which is wrong. — Use a separate `prUpdateLocks` set for `prUpdateHeld()`. Part 3 then skips a plan when `localLocks.has(key) || prUpdateHeld()`. `localLocked()` and `chatMessage()` check both sets.
5. [Prune inconsistency] Step 6.4 runs `worktree prune` every time a stale `tmp` exists. Step 6.5's `finally` and part 0 prune "only when the remove failed", because a plain `prune` also clears the git records of the owner's other worktrees whose folders are gone. — plan lines 173 and 174. Use the same rule in 6.4.
6. [Flaky lock test] The case "a PR closed during the update … the lock blocks a launch" does all of this inside a 3000 ms `delay-pr-41`: three POSTs, then a second server start (`startServer()` waits up to 15 s, `watcher.test.mjs` `startServer`), then a 409 from it, then the write of `pr-41.json`. When the second server boots slowly, the lock is gone before its POST, and the test fails for a reason that is not in the code. — Start the second server before the merge, and use a longer delay (for example 8000 ms). The fake reads `pr-41.json` only after `Atomics.wait`, so a longer delay is safe.
7. [Edge: base stop slug] For `fields === null`, the notification uses "the merged branch's slug". The merged PR can be a non-`auto/` PR (for example `feature/x`). Step 1 queues every `pr-merged` event. — Say what to use then: no slug (`selQuery` of the project only), or the first queued `auto/` PR's slug. Also, `versionFields(null)` (a bad `VERSION_FILE` path from `versionFileOf()`) gives the same stop with the text "the version file null is not a package.json". Give that case its own reason ("the VERSION_FILE path is not valid").
8. [Small] Step 7 part 3 passes `now` to `prUpdateBusy()`, but `updateQueuedPrs()` defines no `now`. Write `Date.now()`. Step 8 saves `watch.json` every tick for each opted-out project, even when both maps are empty already. Save only when one of them is not empty.
9. [Test wording] "more than 1000 open PRs … no event came": a `pr-merged` event does come. Write "no `pr-update` event". Also, the merged row must be among the first 1000 rows of `list.json`, because `readUpdatedPrs()` reads at most 10 pages. Otherwise step 1 never sees the merge, and the case passes for the wrong reason.

### Edge cases the plan should address

- A lock file that is half written or not JSON (a crash during `writeFileSync`): `prUpdateHeld()` must count it as not held, and part 0 must remove it. Else the plan stays blocked.
- A base stop (`fields === null`) after a merge of a non-`auto/` PR: the notification target (finding 7).
- A Push that holds `localLocks` when part 3 reaches the entry: the entry must stay queued with `lastReason: 'held'`, and Launch must not get the PR-update text (finding 4).

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (Step 5 `prUpdateHeld()` contradicts decision line 55)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `grep -rn "Push or Discard" apps test docs` finds only `server.mjs`; `cleanEntry()` has callers at `/api/registry` and `addProject`; `loadWatch()` callers are inside the watcher)
- [x] Wiring & registration matches the code (imports after `./groups.mjs`; `updateQueuedPrs`/`updateOnePr` signatures the same in Wiring, Step 6, Step 7 and Step 8; `bySlug` is in scope at the end of `watchProject()`; `gitRaw()` gives `code` for the `--is-ancestor` exit codes; the `node:fs` import has `realpathSync`, `unlinkSync` and `mkdirSync`, and `rmSync` gets added)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the 409 is tested on all three routes and from a second server)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`npm test`, `node --test <file>`, `changelog-validate.mjs --base origin/main` exists; `kind: added`, `audience: internal` and `scope: dashboard` pass its `KINDS`/`AUDIENCES`/`SCOPE_RE`)

```
Update the plan at .plans/20261129-085804-keep-auto-prs-updated.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 5, define prUpdateHeld(proj, slug) as the decision says: the key is in the in-process lock set, or the lock file parses as JSON, pidAlive(pid) is true, and psCommand(pid) is null or equal to the file's cmd. A lock file that cannot be read or parsed is not held. (evidence: plan line 168 vs line 55; server.mjs lockState())

SHOULD FIX:
1. In Step 7 part 1 (fields === null), delete the base and saveWatch() first, then addEvents(), then notifyMac(). (evidence: plan line 187 vs lines 57 and 189)
2. Name the 5-minute budget constant (for example PR_UPDATE_TICK_MS) in Step 4 and in Affected files. Say where the spent time is counted: a module-level counter that watchTick() sets to 0, or per project, and then change the decision text to match. Consider a rename of PR_UPDATE_MAX_MS to PR_UPDATE_MAX_AGE_MS. (evidence: plan lines 56, 120, 167, 189)
3. Give the PR update its own in-process lock set. prUpdateHeld() reads only that set and the lock file. Part 3 skips an entry when localLocks (a Push or Discard) or prUpdateHeld() holds it. localLocked() and chatMessage() check both. So a Push does not give a "PR update is running" 409. (evidence: server.mjs localLocked() adds the key to localLocks)
4. In Step 6.4, run worktree prune only when worktree remove failed, as Step 6.5 and part 0 do. (evidence: plan lines 173, 174, 186)
5. In the lock e2e case, start the second server before the merge and use a longer delay-pr-41 (for example 8000 ms). (evidence: watcher.test.mjs startServer() waits up to 15 s)
6. Say which slug the base-stop notification uses when the merged PR is not an auto/ branch. Give versionFields(null) (a bad VERSION_FILE path) its own reason text. (evidence: plan lines 156, 187)
7. Use Date.now() for `now` in Step 7 part 3. In Step 8, save the opt-out clear only when prBases or prUpdates is not empty. (evidence: plan lines 189, 193)
8. In the ">1000 open PRs" case, write "no pr-update event", and put the merged row among the first 1000 rows of list.json. (evidence: plan line 232; server.mjs readUpdatedPrs() reads at most 10 pages)

ADD THESE EDGE CASES:
- A lock file that is half written or not JSON counts as not held, and part 0 removes it.
- A base stop after a merge of a non-auto/ PR: the notification target.
- An entry whose plan a Push holds: it stays queued with lastReason 'held', and Launch does not get the PR-update text.

Do not change anything the validation did not flag.
```

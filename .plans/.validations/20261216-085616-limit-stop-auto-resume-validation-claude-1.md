**Validation round:** 1

## Plan validation: 20261216-085616-limit-stop-auto-resume.md

**Verdict:** APPROVE WITH CHANGES

All named symbols exist with the stated signatures: `runLimit()` (apps/dashboard/core/watch.mjs:124), `runLimitOf()`/`limitMemo`/`pipelineRunInfo()` (apps/dashboard/features/plans/project-plans.mjs:200-236), `resumeRun(proj, slug, mode, before)` with a sync `before()` after the live check (apps/dashboard/features/launch/routes.mjs:153-171), `RESUME_BUSY`, `gateNow`, `withStartLock`, `quotaHoldNow`, `loadQuotaPct` in the returned object (routes.mjs:730-733), `notNow()` and the step 6 loop (apps/dashboard/features/watcher/watcher.mjs:319-408), `eventLine()` with `case 'auto-launch'` (apps/dashboard/features/conductor/conductor.mjs:136-166), the watcher-helpers exports (watcher-helpers.mjs:753), `usageNow` as a CTX key (server.mjs:525, LAUNCH_NEEDS routes.mjs:23) and not yet in WATCHER_NEEDS (watcher.mjs:1). The design is sound; two gaps in the "once per stop" logic need a fix.

### Blocking issues

- [Edge case: repeat resumes] D4 and Step 6 drop the saved key as soon as the run "is no longer a failed limit stop" (for example while the resumed run is `running`). That defeats D4's own rule "a run that fails again with the same key is not resumed again" — watcher.mjs:165 builds `next.outcomes` from the report each tick, and the resume sets `Outcome running` (.claude/scripts/auto-pipeline.sh:1489), so the key goes on the first tick of the resumed run. `runLimit()` takes the *last Claude session* of the log (core/watch.mjs:146-152), and the log is appended to on resume (auto-pipeline.sh:1270, `>> "$4"`). So when the resumed run fails before it writes a new Claude `init` line, the log still ends with the old session and its old rejected event. Examples: a Codex step fails (engines per step, auto-pipeline.sh:1027-1151), or `start_session` fails before init. The run is then `failed` with the same `limitStop` and the same key. The key is gone, so the watcher resumes it again, at every gate gap, with no end. Each loop spends usage, and the run failed for another reason, which the Goal says must stay failed. Fix: keep `limitResumes[slug]` while the slug still has a run report (`p.run` is set). Drop it only when the report is gone or the plan left `plans`. A new stop has a new key anyway, so a kept old key blocks nothing. Add a server test: auto-resume, then the report goes to `RUNNING`, then back to `FAILED` with the same log → no second `--resume`.

- [Edge case: the launcher refuses after the key is saved] The key is saved in `before()` (Step 7), and the launcher can still exit 1 after that. Examples: no worktree (auto-pipeline.sh:1439), another live session (1450-1458), `refuse_if_run_live` with `ONE_RUN_AT_A_TIME=1` (auto-pipeline.sh:627-634, 1461), a preflight SKIP (1480-1484). `runLauncher` then keeps `launches` as `failed` (routes.mjs:86-90), so `notNow()`'s first line holds the plan until a server restart (watcher.mjs:321). After a restart the saved key stops it. The run stays failed for ever, with no event and no notification. The dashboard does not know `ONE_RUN_AT_A_TIME` (no match in apps/dashboard). So in such a project, the second of two stopped runs is resumed while the first runs, is refused by the launcher, and is lost. This is the plan's own two-stopped-runs case. Fix: mirror step 4 of `watchProject()` (watcher.mjs:180-200). Keep a record `{ key, at, state: 'pending' }`. On a later tick, a `launches` entry with `state: 'failed'` for that slug gives an event `run-auto-resume-failed` (and a notification), deletes the launch record, and allows a capped retry (as `pushRetries`/`PUSH_RETRY_MAX`, watcher.mjs:22-23). Or say clearly that the stop is given up, and notify. Add a server test with a launcher that exits 1 on `--resume`.

### Non-blocking concerns

- [Reference implementation] Step 6 re-checks `launch.loadLast() !== gate.lastStartAt` in the no-await section (watcher.mjs:395). `resumeRun()` awaits `pipelineLive()` between `gateNow()` and `before()` (routes.mjs:159), so a start in another server can come in between. Suggestion: do the same `loadLast()` check inside `before()` (return a text to stop), or name the deviation.
- [Discrepancy] Step 7 says "when notNow's chat and launch checks hold (the first line of notNow())". `notNow()` is one closure (watcher.mjs:319-353), and its later lines check the Waits-for lines (line 338), which a stopped run need not have. Suggestion: name a small helper (for example `busyNow(p)` = line 321), use it in `notNow()` and in the resume step, and put the resume step between watcher.mjs:367 and :368 (after `notNow` is defined and after the `pushCheck` loop). Then an early end of the tick does not skip the push-wait refresh.
- [Edge case: D3 windows] D3 requires *every* window to be newer than the stop and below `quotaPct`. `usageClaude()` gives every saved window: a chat reading can add a window that is not `five_hour`/`seven_day`, and the API replace removes only those two (routes/usage.mjs:21-30). A window past its reset is `{ pct: 0, reset: true }` with its old `at` (usage.mjs:35-37). Such a window blocks D3 for ever. Suggestion: look only at `five_hour` and `seven_day`, as `quotaHold()` does (core/launch-gate.mjs:44). Count `reset: true` as known low, as `quotaWatch()` does (quota-guard.mjs:95).
- [Edge case: D3 key] `stoppedAt` is the log's `mtimeMs`. Every later write to the log changes it: the `/compact` session after the stop, and the lines that a resumed run appends. So the `at:` key changes without a new stop. Suggestion: key a no-reset stop on the `session_id` of the last Claude session (the helper of Step 1 has it), for example `session:<id>`. Keep `mtime` only for the "reading taken after the stop" check.
- [Edge case: subscription switch] The quota guard tells the owner "no new runs until <reset> or a subscription switch" (conductor.mjs:154). A weekly stop has a `resetsAt` days ahead. D2 waits for that time even after a switch and a fresh low reading. Suggestion: a stop with `resetsAt` is also due on the D3 proof (a fresh reading after the stop, both windows below `quotaPct`). Or note this case as not covered.
- [Rule: file size] apps/dashboard/features/conductor/conductor.mjs has 799 lines (`wc -l`). Step 9 adds a case, so the file goes over about 800 lines. apps/dashboard/AGENTS.md "A file stays under about 800 lines" requires a split first, or the split named as an open item. Suggestion: name it in the plan (Open items of the run report).
- [Consistency] D6 "the plan's chat works": `conductorResume()` also counts `c.bg.size` (ask-po.mjs:375), and `notNow()` does not (watcher.mjs:321). `runLauncher()` calls `chatEnd()` (routes.mjs:69), so a chat with background work would be ended. Suggestion: use the `conductorResume()` check (busy, waits, bg, parkedWorking) in `before()`.
- [Precision] D6 names `conductor.sprintBaseHold()` and `sprints.mergeWait()` without arguments. The calls are `conductor.sprintBaseHold(proj.group, planText)` and `sprints.mergeWait(proj.name, slug)` (sprint-merge.mjs:500), and only when `proj.group` is set, as in ask-po.mjs:397-400.
- [Not verified] Context says a real run log has `"resetsAt":1797392400,"rateLimitType":"five_hour"`. I did not read real run logs (`.plans/auto-runs`). The code reading is consistent: `runLimit()` reads `rate_limit_info.status`/`rateLimitType`, and `usageClaudeSave` takes `resetsAt` in seconds (usage.mjs:30). The unit tests use made-up values, so this is not a risk to the build.
- [Test design] "two stopped runs ... the second after the next asked tick": with `PIPE_SCRIPT` the first run stays `failed` in the report (watcher-helpers.mjs:68), so the gate's run count does not grow, and the test passes. Fine. But this does not test the `ONE_RUN_AT_A_TIME` refusal (see Blocking 2).

### Edge cases the plan should address

- The resumed run fails again before a new Claude session starts (a Codex step, a start error). The same key must not resume again (Blocking 1).
- The launcher refuses the resume (no worktree, preflight, one run at a time) after the key is saved (Blocking 2).
- The owner resumes by hand while the run is still before its reset, and the run fails again at once with the same `resetsAt`. The key was never saved, so one auto-resume follows after the reset. That is correct, but state it.
- A start in another server between `gateNow()` and `before()` (the `loadLast()` check).
- A stale extra usage window, or a window with `reset: true`, in the D3 path.
- A weekly stop and a subscription switch before `resetsAt`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [ ] Reference implementation mirrored, deviations justified (the `loadLast()` re-check and the pending/failed record of step 4 are left out without a reason)
- [x] Breaking changes for changed symbols listed (consumer search done: `runLimit` in core/watch.mjs, project-plans.mjs, test/watch.test.mjs, comment only in features/plans/plan-detail.js:108; `run.limit` stays)
- [x] Wiring & registration matches the code (`usageNow` is a CTX key; same-folder import; no KNOWN_USES change)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint change; the server test covers holds and once-only, but see the missing loop and refusal tests)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, .claude/settings.json:38; all named test files exist or are new in the plan)

```
Update the plan at .plans/20261216-085616-limit-stop-auto-resume.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change D4 and Step 6 so that limitResumes[slug] is kept while the slug still has a run report (p.run set), and is dropped only when the report is gone or the plan left the plan list. Today the key is dropped while the resumed run is running. A resumed run that fails before a new Claude session starts (a Codex step, a start error) keeps the same last session in the appended log, so it gets the same key and resumes again in a loop. Add a server test: auto-resume, the report goes to RUNNING, then back to FAILED with the same log -> no second --resume. (evidence: apps/dashboard/core/watch.mjs:146-152, apps/dashboard/features/watcher/watcher.mjs:165, .claude/scripts/auto-pipeline.sh:1270 and 1489)
2. Handle a launcher refusal after the key is saved in before(): no worktree, another live session, ONE_RUN_AT_A_TIME, or a preflight SKIP all exit 1. runLauncher() then keeps launches as 'failed', notNow() holds the plan, and the saved key stops it for ever, with no event. Mirror step 4 of watchProject(): save a pending record, and on a later tick turn a 'failed' launch into a run-auto-resume-failed event plus a notification. Allow a capped retry (as pushRetries/PUSH_RETRY_MAX), or give up with a notification. Add a server test with a launcher that exits 1 on --resume. (evidence: apps/dashboard/features/launch/routes.mjs:86-90, apps/dashboard/features/watcher/watcher.mjs:22-23, 180-200 and 321, .claude/scripts/auto-pipeline.sh:627-634, 1439-1484)

SHOULD FIX:
1. In before(), stop when launch.loadLast() !== gate.lastStartAt, as step 6 does, because resumeRun() awaits pipelineLive() after gateNow(). (evidence: apps/dashboard/features/watcher/watcher.mjs:395, apps/dashboard/features/launch/routes.mjs:159)
2. Replace "the first line of notNow()" with a named helper (the checks of watcher.mjs:321), used by notNow() and the resume step. Put the resume step between watcher.mjs:367 and :368, so the pushWaits refresh still runs. (evidence: apps/dashboard/features/watcher/watcher.mjs:319-368)
3. In limitResumeDue() (D3), look only at the five_hour and seven_day windows, and count a window with reset: true as known low. (evidence: apps/dashboard/routes/usage.mjs:21-37, apps/dashboard/core/launch-gate.mjs:44, apps/dashboard/features/launch/quota-guard.mjs:95)
4. Key a stop with no resetsAt on the session_id of the last Claude session, not on the log mtime: later log writes change the mtime without a new stop. (evidence: apps/dashboard/core/watch.mjs:147-150)
5. Make a stop with resetsAt also due on the D3 proof (a fresh reading after the stop, both windows below quotaPct), so a subscription switch resumes a weekly stop. Or name this case as not covered. (evidence: apps/dashboard/features/conductor/conductor.mjs:154)
6. Name the 800-line rule: conductor.mjs has 799 lines, and Step 9 takes it over. Split it first, or list the split under Open items. (evidence: apps/dashboard/AGENTS.md "A file stays under about 800 lines")
7. In before(), use the chat check of conductorResume() (busy, waits, bg, parkedWorking). Write the real calls conductor.sprintBaseHold(proj.group, planText) and sprints.mergeWait(proj.name, slug), only when proj.group is set. (evidence: apps/dashboard/features/conductor/ask-po.mjs:375 and 397-400)

ADD THESE EDGE CASES:
- The resumed run fails again before a new Claude session starts: no second resume.
- The launcher refuses the resume after the key is saved.
- A hand resume before the reset that fails again at once with the same resetsAt: one auto-resume after the reset.
- A start in another server between gateNow() and before().
- A stale extra usage window, or a window with reset: true, in the D3 path.
- A weekly stop and a subscription switch before resetsAt.

Do not change anything the validation did not flag.
```

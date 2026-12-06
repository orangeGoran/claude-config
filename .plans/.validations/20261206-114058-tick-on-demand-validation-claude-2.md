**Validation round:** 2

## Plan validation: 20261206-114058-tick-on-demand.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes (F1 to F18) landed in the plan: I found the promise chain, the `queueing`/`queueAgain` wait, the port parameters, `QUESTION_MS`, `--busy`, `rowOf` with `ok`/`why`, the `NODE_TEST_CONTEXT` removal, `cwd: root` and the note about the allow rule. Two of these fixes do not fully work (B1, B2). One new gap is large: a tick now lets no time pass, so many negative checks would pass even when the feature is broken (B3).

### Blocking issues

1. [Design / race] `runTestTick()` can answer before the follow-up queue check. The F2 fix does not fully hold. In `apps/dashboard/server.mjs:5118-5120` the `finally` of `queueTick()` runs `queueing = false; if (queueAgain) { queueAgain = false; setTimeout(queueTick, 0).unref(); }`. Example: a ▶ Launch (`server.mjs:7908`, `queueTick()`) comes in while the test tick's own `await queueTick()` runs. The launch only sets `queueAgain`. When the test's check ends, both flags are `false` before the `setTimeout(…, 0)` callback runs. `await queueTick()` then resolves in a microtask, and step 8's "wait again while `queueing` or `queueAgain`" sees both `false` and answers. The follow-up check has not started yet. The polling path has the same small race: a 20 ms poll can fire between the `finally` and the 0 ms timer. The Goal (plan line 11) and the Contracts say that the answer comes after that check. So the hook brings back the timing flakiness that the plan wants to remove. Fix: in `server.mjs`, add a flag (for example `queueNext`). Set it to `true` where `queueTick()` schedules the follow-up, and clear it at the start of `queueTick()`. `runTestTick()` waits while `queueing || queueAgain || queueNext`. List this one-line change to `queueTick()` in Affected files and Breaking changes. It does not change the timing in production.

2. [Tests would pass without the feature] The test "A queue check during a tick" (plan line 161) does not exercise the follow-up wait. In that test the second ▶ Launch comes during `watchTick()` (the slow fake `gh`), and no queue check runs at that time. So the launch's own `queueTick()` (`server.mjs:7908`) runs at once: `queueing` is false and the check is not deferred. It starts plan A (`startFromLine()` starts at most one plan per check and returns, `server.mjs:5100`). Then the tick's own `queueTick()` starts plan B. `queueAgain` is never set. The test passes even when the second wait loop of step 8 is deleted. Fix: make the second ▶ Launch arrive during the tick's queue check, not during the watcher tick. Two ways: (a) a slow gate read. Check whether `gateNow()` reads `DASH_LOAD_FILE` synchronously; if it does, slow down a step that `startFromLine()` awaits. (b) A direct test that checks the order of the answer and the follow-up `queueTick` in the server log. In the plan, state which tick-only line the test fails without (the revert check).

3. [Tests would pass without the feature] After this plan, `ticks(n)` lets no time pass (plan line 118). But the side effects that the checks after `ticks(n)` read are written later, by child processes. `launchPipeline()` → `runLauncher()` spawns `caffeinate -i bash -lc …` (`server.mjs:967-1006`), and the fake `auto-pipeline.sh` writes `args.log` later (`watcher.test.mjs:112`, `argsOf()` at line 201). The notifier is also a separate process (`watcher.test.mjs:241`, `notes()`). Today `ticks(n)` = `sleep(n * TICK + 400)` (`watcher.test.mjs:229`), which gives those children time. Many checks after `await ticks(n)` are negative: `assert.deepEqual(argsOf(web), [])` (lines 279, 406, 432, 468, 497, 725, 1011, 3459, 3848, 3862, 3878, 3930, 3949, 4209, 4276, 4307, 4338, 4399, 5358), "started once" / "no second launch" (296, 372, 477, 4006, 4161), and "notified once" / "no notification" (351, 569, 651, 2318). All of them would pass right after the tick answers, even when the server wrongly started the plan or rang the notification, because the child has not written its line yet. The "Time" bullet of step 11 covers only the TTL, the fleet slack and the launch gap. Fix: add a rule for negative checks. Option 1: after the `ticks(n)` of a negative check, wait a fixed settle time for child processes (a named constant, for example `CHILD_MS = 400`, as the old `+ 400`). Option 2: assert on state that the server writes before the tick answers (the `auto-launch` events, `watch.json` `launched`, the launch queue item) instead of `args.log` or `notify.log`. Add one hook test that proves it: the test starts a plan wrongly on purpose, then shows that the negative check fails.

### Non-blocking concerns

1. [Harness] After a main-server restart the new server holds no lock until its first tick. Step 10 adds `await tick()` only in `before()`. The restarts are `server = await startServer(mainEnv())` at `watcher.test.mjs:535`, `545`, `1050`, `2501` and `4026`. Before the next check, the old dead PID stays in `watcher.lock`, and checks such as `watcher.test.mjs:643` ("the main server holds the lock") depend on the order of the tests. Suggestion: write a helper `restartMain()` that stops the server, starts it and calls `await tick()`, and use it at all five places.

2. [Harness] The plan converts `until()` and `ticks()`, but not the plain `sleep()` calls that exist only to let a timer tick happen. Examples: `watcher.test.mjs:391` `sleep(4000)` (the slow tick of the park test), `1009`, `1053`, `1202` `sleep(2000)` (the first tick after 2 s), `1135`, `1166` `sleep(2500)`, `1914` `sleep(TICK * 3)`, `2056` `sleep(6000)`, `3684` `sleep(3200)`, `4872` `sleep(6000)`. With the hook these sleeps only cost time, or they wait for a tick that never comes. Suggestion: step 11 handles each `sleep(` of the file. Each one becomes a `tick`, an `await t`, or stays with a comment that names the real-time rule. Make the source check of step 12 precise, for example no `sleep(` whose argument holds `TICK` without such a comment. Today "no `n * TICK` sleep" does not match line 1914.

3. [Harness] The test "one watcher per HOME: one launch from two servers" (`watcher.test.mjs:1124-1150`) depends on two timer ticks that race at about 2 s. Under "Which server" the race needs `await Promise.all([tick(p1), tick(p2)])`. After the holder stops, the takeover needs `settle(…, p_waiter)`. Name this test in step 11 so that the race stays a race.

4. [Spec] Test "Requests in one line" (plan line 160): `delay-pr-<n>` slows down only the single-PR call (`watcher.test.mjs:61-65`). The watcher makes that call only for a waiting plan that reads PR #n (see the setup at `watcher.test.mjs:376-383`). Name that setup (a plan with `Waits for: <api> PR #n merged` and `delay-pr-n`) so that the tick is really slow.

5. [test-cost] `rowOf()` puts `exit <n>` before `<n> failed`. A failing file always exits 1, so `fail.test.mjs` gets `why: exit 1` and the `<n> failed` reason can never show. Also, `r.signal` is the signal of `/usr/bin/time`, not of the test runner: a runner that a signal kills makes `time` exit with a status and no signal. Suggestion: check `fail > 0` before `exit <n>`. Also document that `signal` means the `time` process.

6. [test-cost] Step 2 stops the load processes "on `SIGINT`/`SIGTERM`". A handler cannot run while `spawnSync` blocks the event loop, which can last up to 600 s per file. A `SIGTERM` to the script alone, or a `SIGKILL`, leaves `for(;;){}` processes running with no owner. Suggestion: each load process ends itself when its parent is gone, for example a loop that checks `process.kill(ppid, 0)` every few million iterations (the same idea as `FAKE_OWNER_PID` in `watcher.test.mjs:85`). Also state that the script sets `process.exitCode` (as `scripts/handoff-pilot.mjs:1527` does) and does not call `process.exit()`. Then Node reaps the killed children before it exits, and the `ESRCH` check of the `--busy` test cannot see a zombie.

7. [Run time] Step 5 runs the unchanged `watcher.test.mjs` under `test-cost.mjs`. That run took 577 s by the plan's own measurement (plan line 13), which is close to the 600 s maximum of a foreground Bash call. Step 13 `--busy 14` and How to verify also run long. Suggestion: say that these commands run with `run_in_background` (or the 600000 ms timeout), so that a slow machine does not end the step as BLOCKED.

8. [Allow rule] AGENTS.md (Commands) says: add a new command to the table "and to `.claude/settings.json` `permissions.allow`" in the same change. The plan has the owner add the rule by hand in the main checkout. Affected files then lists `.claude/settings.json`, but no step of the run edits it. If the owner does not commit the edit, the PR has no rule and the next fresh clone has no rule. The preflight reads `$REPO/.claude/settings.json` (`.claude/scripts/auto-pipeline.sh:256`), so the note before the launch is right. Suggestion: also add a step in which the run writes the same rule into the worktree's `.claude/settings.json` (no change when it is there already), so that the PR carries it.

9. [Endpoint] Step 9 says "next to the other `/api/` routes". The POST routes sit in `if (req.method === 'POST') { const b = await body(req); … }` (`server.mjs:7884-7886`). Both places work. Name one place, so that the implementer does not read the body for no reason and the 404 fall-through (`server.mjs:8160`) stays clear.

10. [Estimate] "14 busy processes on 14 cores" (plan line 168) takes the core count from the parent plan (owner screenshot), not from a measurement. Suggestion: write `os.availableParallelism()` into the "after, busy" row of the run report.

### Edge cases the plan should address

- A ▶ Launch during the tick's own queue check (B1/B2): the answer must come after the follow-up check.
- A negative check right after a tick, while the launcher or notifier child has not yet written (B3).
- A main-server restart in the middle of the file: the lock holder before the first tick (N1).
- Two servers that tick at the same time in one HOME (N3).
- `test-cost.mjs` killed with `SIGTERM` or `SIGKILL` while `--busy` load processes run (N6).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`startWatcher` 4585, `watchTick` 4504, `queueTick` 5109, `startFromLine` 5040, `crossSiteReason` 189, `json` 7642, `holdsLock` 3466, `queueOn` 3418, `/api/launch` 7887, `DASH_LOAD_FILE` help 116 and docs row 897, the `SELF` guard of handoff-pilot 43/1527, `NODE_TEST_CONTEXT` in collect-run.mjs 342, the "Pipeline diet 2" roadmap line 37)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; B1 adds a small `queueTick()` change to list)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently (the plan 4 decisions are left open)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope: 404 and 403 are covered; the follow-up queue test does not test what it claims (B2)
- [x] Restart after dashboard changes respected (listed under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (child handles; N6 improves the orphan case)
- [ ] Tests for logic changes respected: present, but B2 and B3 weaken them
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail (`node --test*`, `npm test*` and `changelog-validate` have rules at `.claude/settings.json:33,35,43`; `test-cost` needs the owner's rule, see N8)

```
Update the plan at .plans/20261206-114058-tick-on-demand.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make runTestTick() wait for the follow-up queue check, also when a ▶ Launch comes during the tick's own queueTick(). Add a flag (for example queueNext) that queueTick() sets where it schedules setTimeout(queueTick, 0) and clears at its start. runTestTick() waits while queueing || queueAgain || queueNext. List the queueTick() change in Affected files and Breaking changes. (evidence: apps/dashboard/server.mjs:5118-5120, 7908)
2. Rewrite the test "A queue check during a tick" so that the second ▶ Launch comes during the tick's queue check, not during watchTick(). Today the launch's own queueTick() runs at once and queueAgain is never set, so the test passes without the second wait of step 8. Name the code line that the test fails without. (evidence: apps/dashboard/server.mjs:5100, 5111, 7908; plan line 161)
3. Add a rule to step 11 for negative checks after ticks(n), because ticks(n) no longer gives launcher or notifier children time to write args.log or notify.log. Either wait a named settle time (for example CHILD_MS = 400) before a negative check, or assert on server state that is written before the tick answers (auto-launch events, watch.json launched, queue items). Add one hook test that shows a wrong start is caught. (evidence: apps/dashboard/test/watcher.test.mjs:229, 279, 296, 372, 406, 1011, 3459; apps/dashboard/server.mjs:967-1006)

SHOULD FIX:
1. Add a restartMain() helper (stop, start, await tick()) and use it at each main-server restart. (evidence: apps/dashboard/test/watcher.test.mjs:535, 545, 1050, 2501, 4026, 643)
2. In step 11, handle each plain sleep() that waits for a timer tick (convert it, or keep it with a comment that names the real-time rule), and make the step 12 source check precise. (evidence: apps/dashboard/test/watcher.test.mjs:391, 1009, 1053, 1135, 1166, 1202, 1914, 2056, 3684, 4872)
3. Name the two-server lock race test in step 11: Promise.all([tick(p1), tick(p2)]) for the race, settle(..., waiterPort) for the takeover. (evidence: apps/dashboard/test/watcher.test.mjs:1124-1150)
4. In the test "Requests in one line", name the setup that makes the tick slow: a plan that waits for PR #n plus delay-pr-n. (evidence: apps/dashboard/test/watcher.test.mjs:61-65, 376-383)
5. In rowOf(), check "<n> failed" before "exit <n>", and document that r.signal is the signal of /usr/bin/time. (evidence: plan line 105)
6. Make each --busy load process end when its parent is gone. Note that SIGINT/SIGTERM handlers cannot run during spawnSync. Use process.exitCode, not process.exit(). (evidence: scripts/handoff-pilot.mjs:1527; apps/dashboard/test/watcher.test.mjs:85)
7. Say that the long test-cost and watcher runs (steps 5 and 13, How to verify) run with run_in_background or the 600000 ms timeout. (evidence: plan line 13, 577 s)
8. Add a run step that writes the allow rule Bash(node scripts/test-cost.mjs*) into the worktree's .claude/settings.json, so that the PR carries it. (evidence: AGENTS.md Commands; .claude/scripts/auto-pipeline.sh:256)
9. Name the exact place of the /api/test/tick branch (before or inside the POST block). (evidence: apps/dashboard/server.mjs:7884-7886, 8160)
10. Write the measured core count (os.availableParallelism()) next to the --busy row. (evidence: plan line 168)

ADD THESE EDGE CASES:
- A ▶ Launch during the tick's own queue check: the answer comes after the follow-up check.
- A negative check right after a tick, while a launcher or notifier child has not yet written.
- A main-server restart: the lock holder before its first tick.
- Two servers that tick at the same time in one HOME.
- test-cost.mjs killed with SIGTERM or SIGKILL while --busy load processes run.

Do not change anything the validation did not flag.
```

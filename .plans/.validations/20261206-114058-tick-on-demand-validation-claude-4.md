**Validation round:** 4

## Plan validation: 20261206-114058-tick-on-demand.md

**Verdict:** APPROVE WITH CHANGES

The round 3 fixes are in the plan, and they work against the current code. Only the "queue check during a tick" test has a timing gap: its revert check can pass by chance. Two smaller points are about test claims that are not exact.

### Blocking issues

None.

### Non-blocking concerns

1. [Tests / revert check] The revert check of "A queue check during a tick" (plan line 174) races the follow-up check. Without `queueNext` in the waits of `runTestTick()`, the tick answers as soon as the tick's own queue check ends. But the follow-up is already scheduled with `setTimeout(…, 0)` (server.mjs:5120 today, step 8 after the change). In the server, that 0 ms timer runs right after the answer is written. The follow-up then runs `startFromLine()`: `readQueue()`, `gateNow()` (server.mjs:5000-5008, a few local reads), `launchPipeline()` and `removeItem()` (server.mjs:5090-5098). That takes a few ms. The test reads `itemPath('…','two')` only after it gets the HTTP answer over loopback and parses it, which also takes a few ms. So with the revert, the item of `two` can already be gone, and the test passes. The claim "this test fails" is not certain. Fix: add a timing check that does not depend on this race. Take `t0 = Date.now()` just before the test sends ▶ Launch of `two`, and assert `Date.now() - t0 >= 900` when the tick answers. With `queueNext`, the answer waits for the follow-up check, and that check waits its own 1000 ms test delay after `t0`. With the revert, the answer comes when the tick's own delay ends, and that delay started before the second `launch queue: test delay` line, so before `t0`: less than 1000 ms. Keep the item-file check as a second check. You can also check that `child.out()` has the `launch queue: test delay` line 3 times when the tick answers (one for `one`, one for the tick's check, one for the follow-up).

2. [Tests / claim] "Requests in one line" (plan line 173) gives the wrong reason for the slow read. It says "PR #5 has no row in `list.json`, so the watcher reads it one by one (`pulls/5`, the same setup as the existing test with `delay-pr-2`)". But `checkCondition()` always reads `pulls/<n>` for a `PR #n merged` condition, whether or not the PR has a list row (server.mjs:3665-3667). The existing test has PR #1 and #2 in `list.json` (watcher.test.mjs:378) and still reads `pulls/1` and `pulls/2` (watcher.test.mjs:386, 389). The test still works, because the plan waits for PR #5 and `delay-pr-5` slows that read (fake gh, watcher.test.mjs:61-65). Fix: write "the watcher reads `pulls/5` each tick for the `Waits for` condition (`checkCondition()`), and `delay-pr-5` makes that read slow". Remove "has no row in `list.json`, so" and "the same setup".

3. [Tests / the chain is not proven] "Requests in one line" also passes without `testTickChain`. `runTestTick()` first waits while `watching`, `queueing`, `queueAgain` or `queueNext` is true (step 8). `watchTick()` sets `watching = true` with no await (server.mjs:4505-4506). After it, `runTestTick()` goes on to `queueTick()` in a microtask, and `queueTick()` sets `queueing = true` with no await (server.mjs:5110-5112). A second request's 20 ms timer cannot run between these two. So the flag waits alone already put the two requests in one line, and `b` still answers after `a`. The chain is a safe extra, but no test fails without it. Fix: say in the Tests section that the chain is a defensive guard with no revert check, or remove the chain and keep the flag waits. Do not claim that the test proves the chain.

4. [Tests / unclear step] The setup of "A queue check during a tick" says the test waits until the check of `one` "has logged `launch queue: test delay` once and ended". No state shows that the check ended. It is also not needed: `runTestTick()` waits while `queueing` is true. Fix: wait only until the item of `one` is gone and the first `launch queue: test delay` line shows. Then say that the tick waits for that check by itself.

5. [Tests / parent-gone test] For the `node -e` parent of the parent-gone test (plan line 161), say that it spawns the load process with `stdio: 'ignore'`. If the load process takes the parent's stdout pipe, a `spawnSync` or `execFileSync` in the test waits until that pipe closes. The test still ends, because the load process exits within about 200 ms of its parent's exit. But the PID read and the 5 s window then measure something else. This is a small point.

### Checked and correct (round 3 focus)

- `queueNext` (step 8): only the scheduled callback clears it. If a ▶ Launch `queueTick()` runs between the schedule and the callback, it sets `queueing` (server.mjs:5111-5112). The callback then sets `queueAgain`, and `runTestTick()` keeps waiting. No moment exists in which all four flags are false while a check is still owed, except the gap retry (server.mjs:5055). The plan names the gap retry and avoids it with `DASH_LAUNCH_GAP_MS: '0'` (watcher.test.mjs:127).
- Test delay placement: after `await withStartLock(() => startFromLine(allProjects()))` (server.mjs:5115) and inside the `try`. When the line is empty, `startFromLine()` returns at server.mjs:5048, and the delay still runs and logs. So the tick's check logs the second `launch queue: test delay` after it read the line. The ▶ Launch of `two` then sets `queueAgain` (server.mjs:7908 → 5111). The follow-up starts `two` and removes its item file (server.mjs:5098) before the tick answers. The success path holds. Only the revert direction races (finding 1).
- The gate does not block `two`: `DEFAULT_MAX_RUNS = 6` (server.mjs:3416), there is no gap, and the load file is calm.
- `/api/test/tick` route: `body()` accepts an empty body (server.mjs:7650-7655). The route is the first one after `const b = await body(req);` (server.mjs:7885). The cross-site check runs before it (server.mjs:7662-7663, 189-199). Without the hook, the path falls through to `json(res, 404, { error: 'not found' })` (server.mjs:8160).
- `startWatcher()` (server.mjs:4585-4594): moving the queue interval below the `exit` handler and adding `if (TEST_TICK) return;` keeps the lock cleanup and sets no timer. No other place calls `watchTick()` or `queueTick()`, except the gap retry and ▶ Launch (grep: server.mjs:4591, 4593, 5055, 5120, 7908).
- `busyCode(idle)` and `TEST_COST_BUSY_IDLE=1`: the idle form makes no CPU load next to the server tests. `process.ppid` is read live, so the parent check works.
- `stopping` flag and signal handling (step 2): the handlers are installed before the first spawn. The group kill is by PID, an `ESRCH` error is ignored, and the case between two files is covered. The script waits for the `exit` events, so the PIDs in the PID file give `ESRCH`.
- Source check from pieces: the file has `sleep(n * TICK + 400)` (watcher.test.mjs:229) and `sleep(TICK * 3)` (watcher.test.mjs:1914). Both are converted by step 10/11. The `2 * TICK + 3000` limits of `until()` (watcher.test.mjs:3630, 3680, 3693) do not match the searched texts.
- Reference implementation: `SELF` and the main guard (scripts/handoff-pilot.mjs:43, 1527), the `NODE_TEST_CONTEXT` removal (skills/bootstrap-project/scripts/collect-run.mjs:340-342), the `DASH_LOAD_FILE` row (docs/plans-dashboard.md:897) and the "Pipeline diet 2" roadmap line (docs/roadmap.md:37) exist as stated. The section headings of step 11 match watcher.test.mjs:163-5287.

### Edge cases the plan should address

- The revert direction of a test that waits on a 0 ms timer: the assertion must not depend on which process wins a race of a few ms (finding 1).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (test-only route: 404 without the hook, 403 cross-site, `ran: false` for another server)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (the commands are real; one revert check can pass by chance, finding 1)

```
Update the plan at .plans/20261206-114058-tick-on-demand.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In the test "A queue check during a tick", add a timing check that does not race. Take t0 = Date.now() just before the test sends ▶ Launch of `two`, and assert that the tick answers at least 900 ms after t0. The follow-up check waits its own 1000 ms test delay after t0. Without queueNext, the answer comes before t0 + 1000 ms. Keep the item-file check, and optionally also check that child.out() has the line `launch queue: test delay` 3 times when the tick answers. Change the revert-check sentence to match. (evidence: server.mjs:5120 schedules the follow-up with a 0 ms timer; server.mjs:5090-5098 removes the item a few ms later, so the item-file check alone can pass without queueNext)
2. In the test "Requests in one line", fix the reason: the watcher reads pulls/5 each tick for the Waits for condition (checkCondition()), and delay-pr-5 makes that read slow. Remove "has no row in list.json, so" and "the same setup as the existing test with delay-pr-2". (evidence: server.mjs:3665-3667; watcher.test.mjs:378, 386)
3. Say that testTickChain is a defensive guard with no revert check: the flag waits of runTestTick() already put two requests in one line, so "Requests in one line" passes without the chain. Do not claim that this test proves the chain. (evidence: server.mjs:4505-4506, 5110-5112)
4. In the setup of "A queue check during a tick", remove "and ended" from "has logged launch queue: test delay once and ended". Wait only for the item of `one` to be gone and the first log line. runTestTick() waits for that check by itself.
5. In the parent-gone test, say that the node -e parent spawns the load process with stdio: 'ignore'.

ADD THESE EDGE CASES:
- A test that waits on a 0 ms follow-up timer must give a result that does not depend on which process wins a race of a few ms, also in its revert direction.

Do not change anything the validation did not flag.
```

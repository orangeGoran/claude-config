**Validation round:** 3

## Plan validation: 20261206-114058-tick-on-demand.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round 2 changes mostly fit the real code. `queueNext` covers the gap between the `finally` and the follow-up check. The route placement, the fixed 500 text, `settle()` with a deadline, `restartMain()` and the async spawn of the cost script are sound. One test does not prove what it says: the test delay runs *before* the queue check reads the line, so a ▶ Launch during the delay is served by the tick's own check, and the test passes with `queueNext` removed. Its revert check cannot fail. A one-line move of the delay, plus a log line that the test waits for, fixes it.

### Blocking issues

1. [Tests / revert check cannot fail] The "queue check during a tick" test passes without `queueNext`. Evidence: plan line 118 says the delay goes "after `queueing = true` and before `takeLock()`", so the check waits and then reads the line. Plan line 48 says the same ("waits that many ms before it reads the line"). The line is read inside `startFromLine()` → `readQueue()` (`apps/dashboard/server.mjs:5044`). That call comes after the delay (`server.mjs:5114-5115`). Plan line 173 sends ▶ Launch of `two` 300 ms into the tick's delayed check. `/api/launch` writes the item first and then calls `queueTick()` (`server.mjs:7902`, `7908`). That call only sets `queueAgain` (`server.mjs:5111`). When the delay ends, the tick's own check reads the line and starts `two` (one start per check, and `one` has left the line). So when the tick answers, the item of `two` is already gone, whether or not `runTestTick()` waits on `queueNext`. The follow-up check finds an empty line. Second path: when the test does not wait for `one` to leave the line before it starts the tick, the 300 ms mark falls inside the check of `one`. The pre-wait (`watching/queueing/queueAgain/queueNext`) then covers the follow-up check, and again the test passes without the post-wait. Third path: when `watchTick()` takes more than 300 ms (it runs fake `gh` child processes, `server.mjs:4523-4533`), ▶ Launch runs its own check at once and starts `two` itself. So the revert check on plan line 173 ("with `queueNext` taken out … this test fails") is false. Fix:
   - Move the test delay to after the line read: in `queueTick()`, after `await withStartLock(() => startFromLine(...))` and before the `finally`.
   - Log one fixed line when the delay starts (for example `launch queue: test delay`).
   - Test order: ▶ Launch `one`. `until()` the item of `one` is gone. Start `const t = tick(p)` without `await`. `until()` the server output (`child.out()`) shows the delay line a second time (the first one is `one`'s check). Then send ▶ Launch `two`. `await t`. Assert that the item file of `two` is gone.
   - Use the same new wording in `--help` (step 6), in the Contracts line (line 48) and in the docs row (step 14): "waits n ms after it read and worked the line".
   - With the delay after the read, the tick's check finds an empty line. The ▶ Launch during the delay only sets `queueAgain`. Only the follow-up check starts `two`. Without the `queueNext` wait, the tick answers between the `finally` and the start of the follow-up, so the item is still there and the test fails.

### Non-blocking concerns

1. [Tests / wrong state named] Plan line 173 says "`watch.json`/`/api/state` shows its launch". A launch from the queue does not write `watch.json`: `startFromLine()` calls `launchPipeline()` and `removeItem()` (`server.mjs:5092-5098`). Only the `Waits for` auto-start writes `next.launched` (`server.mjs:4454-4455`). The `launches` entry in `/api/state` is `starting` only until the fake launcher exits, and then it is deleted (`server.mjs:936`, `952`). So it can be gone before the test reads it. Check durable state instead: the item file of `two` is gone (and, optionally, `launch-last.json` `at` grew, through `noteStart()`).
2. [Discrepancy] The Reference implementation Mirror (plan line 66) still says `settle(fn, what, max)` uses "a tick count instead of a time limit". Step 10 (line 123) now gives `settle(fn, what, ms = WAIT_MS, p = port)` with a 60 s deadline. Make line 66 match step 10.
3. [Cost script / interrupt race] Step 2 (line 112) stops the running test group on `SIGINT`/`SIGTERM`. Then the main loop gets the `close` event of that child and can spawn the next file before the handler calls exit. Say that the handler sets a "stopping" flag that the loop checks before each spawn. Also say that the handlers are installed before the first spawn, and that `process.kill(-pid)` on a group that is already gone (`ESRCH`) is ignored. The "Interruption" test with one file does not catch this. A test with two files (slow first) would.
4. [Tests / self-match] The source check (line 179) reads its own file. When the forbidden texts are written as plain strings (`'sleep(TICK'`, `'n * TICK'`), the assertion line itself contains them and the test always fails. Say "regex literals with escaped characters (`/sleep\(TICK/`), or texts built from pieces", as the root rule for `<!--` in `app.js` does.
5. [Tests / parent-gone test can hang] Line 160: a `node -e` parent that spawns `BUSY_CODE` with `stdio: 'ignore'` keeps its event loop alive through the child handle, so it does not "exit at once" unless it calls `child.unref()` or `process.exit()` after it prints the child PID. Name this, or the test waits for its own timeout.
6. [Hook parsing] Step 8: "when `DASH_TEST_QUEUE_DELAY_MS` is a number". `+''` is 0, which is a number. Say "a number > 0", so an empty value adds no extra `await`.
7. [Tests / slow tick needs a single-PR read] Line 172: `delay-pr-5` only slows a tick when the watcher calls the single-PR endpoint for PR #5 (fake `gh`, `watcher.test.mjs:61-65`). The existing slow-tick test uses PRs that are MERGED in the list (`watcher.test.mjs:378-381`). Say which state PR #5 has in `list.json`, so the implementer does not pick a state that skips the single-PR read and makes the "in one line" test pass with no slow tick. The test does fail without the chain only when both requests pass the pre-wait together, so send the second request at once (as the plan says), not after a sleep.

### Checked and fine (round 2 changes)

- `queueNext`: the follow-up is `setTimeout(queueTick, 0)` in the `finally` (`server.mjs:5118-5120`). With `queueNext = false` as the first line and `queueing = true` set before the first `await` (`server.mjs:5110-5112`), the follow-up has no gap in which all four flags are false. A ▶ Launch `queueTick()` between the schedule and the follow-up clears `queueNext` but sets `queueing`, so it is still tracked.
- `runTestTick()` pre-wait on `watching`: with the hook, nothing else calls `watchTick()` (the only callers are the timers, `server.mjs:4593`). `ran: holdsLock()` uses `server.mjs:3466`.
- Route: first in the POST block after `const b = await body(req)` (`server.mjs:7884-7887`). `body()` resolves `{}` for an empty body (`server.mjs:7650-7655`). `crossSiteReason()` runs before it (`server.mjs:7662-7663`), so the cross-site test gives 403 `refused: cross-site request` (`server.mjs:197`) and runs no tick. Without the hook the path falls through to `json(res, 404, { error: 'not found' })` (`server.mjs:8160`). The shared catch sends `String(e)` (`server.mjs:8162`), so the own try/catch with a fixed text is right.
- `startWatcher()` edit: the lines are as described (`server.mjs:4590-4593`). `queueOn()` stays true (`server.mjs:3418`).
- Negative-check test: the `Waits for` start writes `watch.json` `launched` before the launch (`server.mjs:4454-4455`), so it is there when the tick answers.
- `settle()` tick count (3 for false, false, true) matches the described loop. `QUESTION_MS = 5 * TICK + 200` matches `QUESTION_TTL = 5 * WATCH_MS` (`server.mjs:3421`).
- `restartMain()`: the main restarts at `watcher.test.mjs:534-535`, `544-545`, `1049-1050`, `2500-2501` and `4025-4026` all use `stop(server)` + `startServer(mainEnv())`.
- `BUSY_CODE`: `process.ppid` is a live accessor in Node, so the check sees the reparent to PID 1.
- `rowOf()` order: `spawn error` → `signal` → `no time output` → `no test counts` → `<n> failed` → `exit <n>`. Each unit case on line 154 reaches the right branch.
- Main guard and `SELF`: match `scripts/handoff-pilot.mjs:43`, `1527`. `npm test` glob: `package.json:8`.
- How to verify vs `.claude/settings.json`: `node --test*` (line 35), `npm test*` (line 33) and `node .claude/scripts/changelog-validate.mjs*` (line 43) are allowed. `node scripts/test-cost.mjs*` has no rule yet. The owner adds it before the launch (the step note on plan line 103; F14 of round 2 stays rejected). `auto-pipeline.sh:59` "EDIT 4" exists.
- Docs anchors: `docs/plans-dashboard.md:897` (`DASH_LOAD_FILE` row), `docs/roadmap.md:37` ("Pipeline diet 2" line), `--help` `DASH_LOAD_FILE` at `server.mjs:116`.

### Edge cases the plan should address

- A signal that comes between two files (no child runs) — the handler must not call `process.kill(-undefined)`.
- A second ▶ Launch during the follow-up check itself — a third check is queued through `queueAgain`. The post-wait covers it, but no test names it. Optional.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the stale `settle` description at line 66)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no auth; 403 cross-site and 404 covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the queue-during-tick test cannot fail without its feature, B1)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (test-cost rule: owner step before the launch)

```
Update the plan at .plans/20261206-114058-tick-on-demand.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Move the DASH_TEST_QUEUE_DELAY_MS wait in queueTick() to after `await withStartLock(() => startFromLine(...))` and before the `finally`. Log one fixed line when the delay starts (for example `launch queue: test delay`). Rewrite the "queue check during a tick" test: ▶ Launch `one`; until() the item of `one` is gone; start `const t = tick(p)` without await; until() child.out() shows the delay line a second time; ▶ Launch `two`; await t; assert the item file of `two` is gone. Update the delay wording in step 6 (--help), the Contracts line and step 14 to "waits n ms after it read and worked the line". Today the delay comes before readQueue(), so the tick's own check starts `two` and the test passes without queueNext (evidence: server.mjs:5109-5121, 5044, 7902-7908; plan lines 48, 118, 173).

SHOULD FIX:
1. In the queue-during-tick test, check durable state (the item file of `two` is gone; optionally launch-last.json `at` grew), not watch.json or the /api/state launch: a queue start does not write watch.json, and the `launches` entry is deleted when the fake launcher exits (evidence: server.mjs:5090-5098, 936, 952).
2. Make the Reference implementation Mirror line for settle() match step 10: `settle(fn, what, ms = WAIT_MS, p = port)` with a time limit, not "a tick count instead of a time limit" (evidence: plan line 66 vs line 123).
3. Step 2: install the SIGINT/SIGTERM handlers before the first spawn; the handler sets a stopping flag that the file loop checks before each spawn; ignore ESRCH from process.kill(-pid); skip the group kill when no test child runs (evidence: plan line 112).
4. Source check: write the forbidden texts as escaped regex literals (/sleep\(TICK/, /n \* TICK/) or build them from pieces, so the test does not match its own assertion (evidence: plan line 179).
5. Parent-gone test: the `node -e` parent prints the child PID and then calls child.unref() or process.exit(0), so it really exits at once (evidence: plan line 160).
6. Step 8: apply the test delay only when DASH_TEST_QUEUE_DELAY_MS is a number > 0 (evidence: plan line 118).
7. "Requests in one line" test: name the state of PR #5 in list.json that makes the watcher call the single-PR endpoint (as watcher.test.mjs:378-381 does with MERGED rows), and send the second tick at once (evidence: plan line 172).

ADD THESE EDGE CASES:
- A signal between two files (no child runs): the handler stops only the load processes and exits.

Do not change anything the validation did not flag.
```

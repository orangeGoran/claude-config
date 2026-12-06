**Validation round:** 2

## Plan validation: 20261206-151431-server-tests-on-ticks.md

**Verdict:** APPROVE WITH CHANGES

The round 1 edits hold up against the code: `w.mergeRows()`, `restartMain(ready)`, the "During a tick" rewrite, the rewritten retry test, the "Within a tick" rewrite and the pause revert check. One new blocking gap: the "Which wait changes" rule sends every wait for a conductor delivery to `settle()`. For one test that gives a race, because each extra tick there starts a new claude with no quiet-time guard.

### Blocking issues

- [Edge cases / Which wait changes] The rule turns `until()` into `settle()` for "a batch that `conductorDeliver()` sends". It does not say that a `settle()` condition must stay true when more ticks come. In "e2e: a claude that ends at start puts the batch back, and the next tick delivers it" (`apps/dashboard/test/conductor.test.mjs:1195-1205`), the wait `until(() => w.starts().length === 1, 'the failed start')` (line 1200) is a delivery side effect. Under the rule it becomes `settle()`, and that gives a race. Evidence:
  - `chatMessage()` (`server.mjs:6266`, `chatStart()` at 6289) returns right after the spawn and the send, so the tick answers before the fake claude logs its start and exits (`exit-at-start`, test file line 555).
  - When the child exits, `done()` (`server.mjs:6242-6246`) acks the batch as failed and deletes the chat.
  - The next `settle()` tick (about 150 ms later) then finds no `ch`, so the idle check (`server.mjs:6720`, `(ch && !chatIdleNow(ch))`) does not apply, and it delivers again: a second start.
  - So `starts === 1` can be skipped (timeout), or the asked ticks reach 3 failures (`FAILS_TO_PAUSE`, `conductorFailed()` at 6792). The conductor then pauses, and "the delivery after the failed start" (line 1203) never comes.
  - This is a load-dependent failure, the kind of failure the plan wants to remove.
  - Fix: add a rule to step 3. A `settle()` condition must be monotone: it stays true when more ticks come. An exact count of a side effect that a further tick can repeat (`starts().length === 1`, `batches(n).length === 1`, `fails === i`) asks for its ticks with `tick()` / `ticks(n)` and waits with `until()`. Name cd-exit: `w.merge(11)` (its `settle()` returns after the tick that writes the event) or `w.mergeRows(11)` + one `tick()`, then `until(() => w.starts().length === 1 …)` with no tick, then the log-line `until()`, then `settle(() => w.batches(11).length === 1 …)` after the marker is gone.

### Non-blocking concerns

- [Edge cases] Other exact-count delivery waits are safe under `settle()` only because of the 3 quiet seconds of `chatIdleNow()` (`server.mjs:6671`) after a failed result: the loop `until(() => w.ask().fails === i …)` in "3 failed deliveries pause …" (lines 963-967; failures 2 and 3 need a tick, because `putBack` stops `conductorSoon()`, `server.mjs:6137`) and `batches(9).length === 1` in "a failed turn puts the batch back …" (line 949). Suggest naming them in step 3: they become `settle()` (they need ticks), and the 3 s quiet window keeps a second delivery out between two checks.
- [Coverage] "Which server" says a second server in the same HOME is never asked for a tick. In "a second dashboard with the same HOME refuses …" (lines 1410-1436), the second server now runs with `DASH_TEST_TICK=1` and no timer, so it never tries to take the lock. The check `relaySocks(home, p2) == []` (line 1434) then cannot fail. Today its timer ticks try the lock. Plan 1 asks a second server in the same HOME for a tick and expects `ran: false`. Suggest: ask `tick(p2)` once there, assert `ran === false`, then the existing checks. This is safe: `holdsLock()` (`server.mjs:3466`) and `lockState()` (3478-3491) check the PID, not the time, so the main server keeps the lock.
- [Revert check margin] Retry test: with the revert, the `conductorSoon()` retry fires 3.5 s after the failed result. The 5 s window starts only after the `until()` sees the failed state, so the margin is about 1.5 s plus the until latency. On a loaded machine the revert run could pass by luck. This is acceptable, but the run report should say that the revert check was run on an idle machine.
- [Clarity] Step 4: "then exactly one `await tick(p)` (…; `sleep(3500)` before it …)". Say the order explicitly: `w.idle()` → `sleep(3500)` → `w.mark('fail-next')` → `w.mergeRows(9)` → `tick(p)`. The order is safe either way: the `conductorSoon()` of the warm turn finds an empty queue, because only the tick queues the event.

### Round 1 edits checked (no finding)

- `w.mergeRows()`: `rows`, `api` and `setPrs()` are in `world()`'s closure (lines 730-761). Splitting `merge()` is safe.
- `restartMain(ready)`: `chatReattach()` runs at `listen` (`server.mjs:8531-8533`), not in a tick, so `ready` can wait for `live`/`busy` before the first tick. Before that tick, the dead PID makes `ownsWatcher()` true (4624-4627), and `conductorDeliverOnce()` returns at `!holdsLock()` (6697), so no delivery runs early. The lead restart tests still catch a doubled `lead-asks` or `lead-reply`: a replay before the tick waits in `pending` (`leadFlushOne()` returns without the lock, 6899), and the tick flushes it; a replay after the tick flushes at once.
- "During a tick" for the switch test: `watchTick()` awaits `conductorDeliver(g)` (4577), and `conductorDeliverOnce()` awaits `chatContextRefresh()` (6724; 2 s with `slow-context`). `POST /api/conductor` only writes `on`/`gen` (7998-8013) and starts no delivery. After `await t`, the next tick resets the gen (6714), refreshes again and delivers, so the assertion of at least 2 refreshes holds. Later `settle()` ticks see `ch.carrying` or an empty queue, so there is no double send.
- Retry test (step 4): the first asked tick queues the event in `watchProject()` and then delivers in the same tick (4536, 4577). The chat is idle after `sleep(3500)`. The failed result makes `conductorAck()` return true (6824-6827), so no `conductorSoon()` runs. The only other callers of `conductorSoon()` are the sprint routes and `leadFlushOne()`, which this test does not use. So no delivery comes in the 5 s window. At the second asked tick, `lastLineAt` is the failed result line (control responses do not count, 6049), more than 5 s back, so `chatIdleNow()` is true; `fails` is 1 < 3 and `carrying` is null, so the tick delivers. `until(…, CHILD_MS + 3500)` with no ticks is a fair bound. The revert check (`if (!putBack) conductorSoon(proj.group);`, 6137) is quoted correctly.
- "Within a tick": the event is queued only by the asked tick, so the `conductorSoon()` of the warm turn finds an empty queue. If the one tick does not deliver, the 5 s `until()` fails. The check can fail.
- Pause revert check: both checks exist as described (6720 with `(ch && ch.carrying)`, and 6730).
- Counts in Goal: `await sleep(` 38 and `until(` 175, measured now. The listed real-time sleeps exist (lines 935 … 2417).
- Plan 1 texts: the AGENTS.md sentence "`test/conductor.test.mjs` and `test/dashboard.test.mjs` still use timers." (plan 1 step 15) and the roadmap text "plans 2 to 4 are not written yet" (plan 1 step 16) match steps 8 and 9. `--busy` and `cores available` exist in plan 1 step 2.

### Edge cases the plan should address

- A `settle()` condition that counts a repeatable side effect: an extra tick can change the count (cd-exit, see Blocking).
- A second same-HOME server under the hook never ticks, so the checks that it "takes no lock" or "starts no chat" pass trivially unless the test asks it for one tick.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (plan 1 items checked against plan 1's text)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; test-local helpers only)
- [x] Wiring & registration matches the code (no new wiring; the file is in the `npm test` glob)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [x] Restart after dashboard changes respected (no server or page change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (no logic change; but the cd-exit conversion can make a test flaky, see Blocking)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (they rely on plan 1's `scripts/test-cost.mjs`; `.claude/scripts/changelog-validate.mjs` exists)

```
Update the plan at .plans/20261206-151431-server-tests-on-ticks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add a rule to step 3: a settle() condition must stay true when more ticks come. A wait for an exact count of a side effect that a further tick can repeat (starts().length === 1, batches(n).length === 1, fails === i) asks for its ticks with tick()/ticks(n) and waits with until(). Name "e2e: a claude that ends at start puts the batch back, and the next tick delivers it": keep until() for w.starts().length === 1 (no tick asked), keep until() for the log line, and use settle() only for the final batches(11).length === 1 after the marker is gone. Reason: chatMessage() returns before the fake claude exits, and after the exit the chat is gone, so the next settle() tick delivers again with no idle check. That gives a second start, or 3 failures and a pause. (evidence: apps/dashboard/test/conductor.test.mjs:1195-1205; apps/dashboard/server.mjs:6242-6246, 6289, 6720, 6792)

SHOULD FIX:
1. In step 3, name the exact-count waits that need ticks and are safe under settle() only because of the 3 quiet seconds after a failed result: the fails === i loop of "3 failed deliveries pause …" and batches(9).length === 1 of "a failed turn puts the batch back …". (evidence: conductor.test.mjs:949, 963-967; server.mjs:6137, 6671)
2. In "Which server", let the same-HOME second server of "a second dashboard with the same HOME refuses …" get one tick(p2), and assert ran === false before the existing checks. Without a tick, the check "the second server started no chat" cannot fail. (evidence: conductor.test.mjs:1420-1434; server.mjs:3466, 3478-3491)
3. In step 4, write the order explicitly: w.idle() → sleep(3500) → w.mark('fail-next') → w.mergeRows(9) → tick(p). (evidence: plan step 4)
4. In Tests, note that the retry revert check has about 1.5 s of margin, and that it is run on an idle machine. (evidence: server.mjs:6830-6835)

ADD THESE EDGE CASES:
- A settle() condition that counts a repeatable side effect: an extra tick changes the count.
- A same-HOME second server under the hook never ticks, so its "takes no lock / starts no chat" checks pass trivially without one asked tick.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

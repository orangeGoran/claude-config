# Plan: Conductor server tests on ticks

- **Base**: main
- **Parent**: .plans/20261206-114057-parallel-runs-parent.md
- **Tickets**: #57
- **Sprint**: pipeline-speed
- **Waits for**: claude-config plan 20261206-114058-tick-on-demand merged

## Goal

Plan 2 of the parent plan (Plans item 2). `apps/dashboard/test/conductor.test.mjs` asks for watcher ticks with `POST /api/test/tick` (plan 1, `.plans/20261206-114058-tick-on-demand.md`, #56) instead of waiting for a 1 s watcher timer and for a 15 s watcher timer. The file gets the same helpers as `apps/dashboard/test/watcher.test.mjs` after plan 1 (`tick()`, `ticks()`, `settle()`, `quiet()`, `restartMain()`), and the cost table of plan 1 (`scripts/test-cost.mjs`) measures the file before and after.

Why: the conductor delivers its batches inside the watcher tick (`watchTick()` → `conductorDeliver(g)` and `sprintTick(g, …)` in `apps/dashboard/server.mjs`). So each conductor test waits for timer ticks: `TICK = 1000` in `envFor()`, sleeps such as `sleep(2 * TICK + 3500)` and `sleep(3 * TICK + 500)`, and `until(…, 3 * TICK + 20000)` (`grep -cE "await sleep\(" apps/dashboard/test/conductor.test.mjs` → 38; `grep -cE "until\(" …` → 175; `grep -c "startServer(" …` → 22). One test starts its own server with `DASH_WATCH_MS: '15000'` and waits up to 35 s for its second tick. On a busy machine a 1 s timer tick comes late, and the waits that count ticks by time fail ("passes alone").

Example, end to end (made-up values). The test "e2e: 3 failed deliveries pause the conductor until the owner sends a message", group `cd-pause`:

1. The main test server starts with `DASH_TEST_TICK=1`, `DASH_WATCH_MS=1000`. No tick runs by itself.
2. The test pauses the conductor (3 failed deliveries), then merges PR #10: `w.merge(10)` calls `settle(…pr-merged event of #10…)`, which asks `POST /api/test/tick` until the event is there. Ticks: 1.
3. Today the test then sleeps `2 * TICK + 3500` (5.5 s) and checks that no message went out. New: `await sleep(3500)` (real time: the chat idle rule needs 3 quiet seconds, so a delivery could happen), `await ticks(2)` (two whole watcher ticks, each with `conductorDeliver('cd-pause')`), `await quiet()` (the fake claude logs in a child process), then the same check. On a busy machine the two ticks still happen: the test asked for them.

## Context

- Parent plan sections: Goal, Findings, Plans item 2.
- Decisions taken for this plan: see "Decisions taken for the owner" below.
- Open decisions this plan does not take: the two open decisions of parent plan 4 (check slots).

## Decisions taken for the owner

- **`dashboard.test.mjs` is not part of this plan.** Every server that `apps/dashboard/test/dashboard.test.mjs` starts runs with the watcher off (`DASH_WATCH_MS: '0'` at each of its `spawn(process.execPath, [SCRIPT …])` calls; `grep -n "DASH_WATCH_MS" apps/dashboard/test/dashboard.test.mjs`), so it has no watcher tick to ask for, and plan 1's route answers 404 there. Its waits are chat and run timing, not ticks. — Reason: a tick request cannot make those waits shorter; parent plan 3 takes the file when the cost table shows it first.
- **The helpers are copied into `conductor.test.mjs`, not moved to a shared module.** — Reason: each server test file keeps its own helpers today (`envFor()`, `startServer()`, `until()` exist in both files), and a shared module would change `watcher.test.mjs` again right after plan 1.
- **The 15 s tick test becomes a tick-on-demand test.** "a failed turn is not sent again at once: it waits for the next watcher tick (15 s)" proves that no retry comes between ticks. With the hook, no tick comes until the test asks, so after the failed result the test asks for no tick, waits a fixed 5 s (more than the 3.5 s of `conductorSoon()`), checks one copy, then asks for exactly one tick and checks two copies with a wait that asks for no more ticks. — Reason: same proof, no 15 s timer and no 25 s wait.
- **Real-time sleeps stay.** The 3.5 s sleeps before a merge (`chatIdleNow()` needs 3 quiet seconds; `conductorSoon()` waits 3.5 s), the 5.5 s sleep of the "no watcher" test, the 2.5 s sleeps after a restart (the relay replays the turn), the 500 ms sleeps while the dashboard is down, and the 1 s notification sleep stay, each with a comment that names the rule. — Reason: they wait for real time, not for a tick.
- **A restart with a live chat asks its first tick only after the reattach.** Today the 2 s delay of the first timer tick hides a race: a reattached chat is `busy` only after its relay sends its first line, and a tick before that can send a carried batch into a held turn. — Reason: the test then controls the order, also on a busy machine.

## Hard rules

- **Restart after dashboard changes:** not needed. The plan changes only a test file, docs and plan files; `apps/dashboard/server.mjs` and `apps/dashboard/page/` do not change.
- **No npm dependencies:** the test keeps its Node built-in imports; `package.json` does not change.
- **Public repo: no private data:** the test keeps its made-up groups (`cd-*`), repos and `example.test` values; no new names or paths.
- **Global rules affect every project:** not touched. No change to the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name:** the tests stop servers by their child handle (`stop(child)`) and relays through their sockets (`killRelay()`), as today.
- **Tests for logic changes:** no server or script logic changes. The plan changes tests only; the converted file is the evidence, with a source check that guards the change (Tests section).
- **Docs: current state only:** `apps/dashboard/AGENTS.md` changes one sentence of the rule that plan 1 adds, in simple English, with no history.

## Contracts

None. The plan uses plan 1's route `POST /api/test/tick` (answer `200 { "tick": <n>, "ran": <true|false> }`) and the env variable `DASH_TEST_TICK`, as plan 1 defines them. It adds no route, field or env variable.

## Reference implementation

- Closest existing pattern: `apps/dashboard/test/watcher.test.mjs` after plan 1 (#56): `envFor()` with `DASH_TEST_TICK: '1'`, the helpers `tick()`, `ticks()`, `settle()`, `quiet()`, `restartMain()`, `CHILD_MS`, and the section rules of plan 1 step 11 ("Which wait changes", "Which server", "Time", "During a tick", "The timer itself", "Checks that something did not happen", "Sleeps that only wait for timer ticks", "Races between servers", "Restarts").
- Files read end to end: `.plans/20261206-114058-tick-on-demand.md` (plan 1, all of it); `apps/dashboard/test/conductor.test.mjs` → the harness (`TICK`, `freePort()`, `envFor()`, `startServer()`, `stop()`, `until()`, `newHome()`, `register()`, `setPrs()`, `call()`, `world()`, `leadOf()`, `before()`, `after()`), the tests from "e2e: the conductor is off by default" to "e2e: a second dashboard with the same HOME refuses …", the lead restart tests, `mpRepo()` and "dash merge-parent …", "dash ask …", and the sprints section; `apps/dashboard/server.mjs` → `watchTick()`, `startWatcher()`, `conductorDeliver()`, `conductorDeliverOnce()`, `conductorAck()`, `conductorSoon()`, `chatIdleNow()` (the 3 quiet seconds, from `lastLineAt` that `chatOnLine()` sets), `chatOnLine()` (the result of a conductor turn calls `conductorSoon()`).
- Mirror:
  - `watcher.test.mjs` `envFor()` (`DASH_TEST_TICK: '1'`) → `conductor.test.mjs` `envFor()`.
  - `watcher.test.mjs` `tick()`, `ticks()`, `settle()`, `quiet()`, `restartMain()`, `CHILD_MS` → the same names and bodies in `conductor.test.mjs`, with `call()` of this file for the request.
  - Plan 1 step 11 rules → step 3 of this plan, section by section.
  - The source check of plan 1 ("tick on demand" section) → one source check in `conductor.test.mjs`.
- Deviations:
  - `settle()` sleeps 150 ms after a failed check, as `until()` of this file does (plan 1 uses 100 ms, as its own `until()`) — each file keeps the step of its own `until()`.
  - No hook tests of the route here — plan 1 tests the route itself in `watcher.test.mjs`; this file only uses it.
  - `restartMain(ready)` takes an optional async `ready` function that runs after the start and before the first tick — a restart test with a live chat must see the reattached chat (`live`, and `busy` for a held turn) before the watcher can deliver to it.

## Affected files

- `apps/dashboard/test/conductor.test.mjs` — modified: `envFor()` sets `DASH_TEST_TICK: '1'`; new helpers `tick()`, `ticks()`, `settle()`, `quiet()`, `restartMain()` and the constant `CHILD_MS`; `before()` asks the first tick; `world()`, `w.merge()`, the new `w.mergeRows()` and the waits for watcher work use `settle()`; timer sleeps become `ticks(n)`; the 15 s tick test is rewritten; servers with the watcher off get `DASH_TEST_TICK: ''`; one new source-check test.
- `apps/dashboard/AGENTS.md` — modified: the last sentence of the rule "**Watcher tests ask for ticks.**" (added by plan 1).
- `docs/roadmap.md` — modified: the "Parallel runs" line (added by plan 1) says that plan 2 is built.
- `.plans/20261206-114057-parallel-runs-parent.md` — modified: Plans item 2 points at `.plans/done/20261206-151431-server-tests-on-ticks.md` and says "(built)".
- `changelog.d/20261206-server-tests-on-ticks.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new helpers are local functions of `conductor.test.mjs`, and the file is already in the `npm test` glob `apps/*/test/*.test.mjs` (`package.json` → `scripts.test`).

## Breaking changes

None. No production code changes. `TICK` keeps its value (it is still `DASH_WATCH_MS`, which sets `QUESTION_TTL` in `server.mjs`). No other file imports the helpers of `conductor.test.mjs`.

## Steps

> Before the start: plan 1 (#56) is merged. Read the merged helpers of `apps/dashboard/test/watcher.test.mjs` and the route in `apps/dashboard/server.mjs` first, and mirror their real code where it differs from plan 1's text. `origin/main` must have `POST /api/test/tick`, `DASH_TEST_TICK`, `scripts/test-cost.mjs`, its allow rule `Bash(node scripts/test-cost.mjs*)` in `.claude/settings.json`, the new rule in `apps/dashboard/AGENTS.md` and the "Parallel runs" line in `docs/roadmap.md`. When one is missing, stop and report BLOCKED.

1. **Baseline.** Run `node scripts/test-cost.mjs apps/dashboard/test/conductor.test.mjs` in the background (Bash `run_in_background: true`) and wait for its notification. The file is not changed yet. Write its row and `cores available` into the run report as "before".
2. `apps/dashboard/test/conductor.test.mjs` → harness:
   - `envFor()`: add `DASH_TEST_TICK: '1'` before `...extra`.
   - After `until()`, add the helpers, with the bodies of the same helpers in `watcher.test.mjs` (plan 1 step 10): `tick(p = port)` (`call(p, '/api/test/tick', { method: 'POST', body: {} })`, asserts status 200, returns the body), `ticks(n, p = port)` (`n` sequential `tick(p)` calls), `settle(fn, what, ms = WAIT_MS, p = port)` (until the deadline: `await tick(p)`, then `last = await fn()` in a `try`; return `last` when truthy; keep a thrown error; `await sleep(150)`; after the deadline throw `timed out waiting for <what> (ticks asked: <n>)` with the message of the last error), `quiet()` (`sleep(CHILD_MS)`, with `const CHILD_MS = 1500` and the comment "the fake claude, the fake gh and the notifier write their logs in child processes: their lines come after the tick answers"), `restartMain(ready = null)` (`await stop(server)`, `server = await startServer(envFor(home, port))`, `if (ready) await ready()`, `await tick()`).
   - `before()`: after `server = await startServer(envFor(home, port))`, add `await tick()`, so the main server holds the watcher lock from the start.
   - `world()`: the wait "the first tick of <api>" becomes `settle(…, WAIT_MS, p)`. Split `w.merge()`: the new `w.mergeRows(...ns)` sets the rows to merged and calls `setPrs(api, rows)`; `w.merge(...ns)` calls `w.mergeRows(...ns)` and then `settle(…, 40000, p)` with the same condition as today.
   - `leadOf()` needs no change (its waits read chat state that no tick writes).
   - Run `node --test --test-name-pattern "conductor is off by default" apps/dashboard/test/conductor.test.mjs`.
3. `apps/dashboard/test/conductor.test.mjs`, section by section (the `// ----------` headings): end to end, lead chats, up to 3 lead chats, the go, sprints, the board. In each section, apply the rules of plan 1 step 11:
   - **Which wait changes.** An `until()` whose condition needs watcher work (a `pr-merged` or other watcher event, a batch that `conductorDeliver()` sends, a `sprint-checkpoint` or `sprint-checkpoint-missed` event, `sprint-state.json`, `watch.json` of a project (also outside `world()`, for example "the first tick of cd-mp-api" in "dash merge-parent …"), a lead event that `leadFlush()` writes, the gen reset of `conductorDeliverOnce()`, a queue or sending file that a tick changes, a board read of the watcher) becomes `settle()` with the same condition and text, unless the next rule ("Counts and repeated attempts") says otherwise. The `3 * TICK + 20000` and `2 * TICK + 20000` limits become the default `WAIT_MS`. An `until()` for a chat state that a request or a chat turn changes (`w.idle()`, `l.idle()`, the user lines of a sent message, a card, a server start) stays.
   - **Counts and repeated attempts.** A `settle()` condition must stay true when more ticks come, because `settle()` asks one tick per check. (a) An exact count of something that a further tick can repeat (`w.starts().length === 1` after a claude that ends at start, `w.batches(n).length === 1` when no chat holds the batch) asks for its ticks with `tick()` or `ticks(n)` and waits with `until()`. Example: "e2e: a claude that ends at start puts the batch back, and the next tick delivers it": the chat is gone after the exit, so the idle check of `conductorDeliverOnce()` does not hold the next tick back. `w.mergeRows(11)`, one `await tick()`, `until(() => w.starts().length === 1, …)`, remove the marker, `until()` for the log line, then `settle(() => w.batches(11).length === 1, …)` (the marker is gone, so a further tick cannot fail again) and the ack wait. (b) A wait for state that only further delivery attempts reach, and that stays true once reached (`w.ask().paused === true`, `w.ask().fails === 1` when each tick ends one attempt), becomes `settle()` on the right port. Example: "e2e: a throw in the chat start during a delivery …" (`home-nostart`): both its `fails === 1` and its `paused === true` waits use `settle(…, WAIT_MS, p)`: each tick fails once before any send, so 3 asked ticks pause the conductor. (c) The `fails === i` loop of "3 failed deliveries pause the conductor …" and the wait "the batch back in the queue" of "a failed turn puts the batch back …" use `settle()`: they are safe because `chatIdleNow()` holds every delivery for 3 quiet seconds after a failed result, so the ticks right after it deliver nothing. Each such `settle()` gets a comment that names this rule.
   - **Which server.** A test with its own server (`startServer(envFor(h, p …))`: `home-nostart`, `home-retry`, `home-ask`, `home-sprint` and the others) passes `p` to `tick()`, `ticks()` and `settle()`. A second server in the same HOME (`p2`) is asked for a tick only to prove that it does not own the watcher: in "e2e: a second dashboard with the same HOME refuses the conductor chat routes …", after the second server starts, `assert.equal((await tick(p2)).ran, false)` (the main server holds the lock; the lock check reads the PID, not the time), so the check "the second server started no chat" can still fail. No other test asks `p2` for a tick.
   - **Time.** A sleep for real time stays, with a comment that names the rule: `sleep(3500)` before a merge or after a turn ("the conductor delivers only to a chat with 3 quiet seconds" — `chatIdleNow()`; "`conductorSoon()` tries 3.5 s after a turn"), the `sleep(5500)` of "a dashboard with no watcher …", the `sleep(2500)` after a restart (the relay replays the turn), the `sleep(500)` while the dashboard is down ("a lead turn that ends while the dashboard is down …") and the `sleep(500)` of the lead slots section, the `sleep(1000)` of "dash ask …" and of "lead-asks …" (a late second card or notification), and the `sleep(1500)` of the context save.
   - **Sleeps that only wait for timer ticks.** `sleep(n * TICK + 500)` becomes `ticks(n, p)`. `sleep(2 * TICK + 3500)` becomes `sleep(3500)` (with the comment of the 3 quiet seconds) and then `ticks(2, p)`. `sleep(TICK)` and `sleep(TICK + 300)` become `ticks(1, p)`. A check of a child-process log after them (`w.users()`, `w.batches()`, `l.users()`, the notify log, the fake `gh` board log) calls `await quiet()` first; a check of server state (`w.cond()`, `w.ask()`, events, `sprint-state.json`, the queue files) does not.
   - **The timer itself.** A server with `DASH_WATCH_MS: '0'` ("a dashboard with no watcher …", the second dashboard of "sprints: the routes …") also gets `DASH_TEST_TICK: ''`.
   - **Restarts.** A restart of the main server (`await stop(server); server = await startServer(envFor(home, port));`) becomes `await restartMain(ready)`. When a chat lives across the restart, `ready` is the test's existing reattach wait (for example "the reattached lead chat (lead: meta)" with `c.live && c.busy`, or the `live` and `busy` state of a conductor chat with a held turn); with no live chat, `ready` is left out. A restart that must happen while the files are changed between the stop and the start ("a lead event that waits in the lead chat state …", "a lead turn that ends while the dashboard is down …") keeps its own stop and start, waits for its reattach when a chat lives, and then calls `await tick()`.
   - **During a tick.** A test that acts while a delivery runs inside the tick does not use `w.merge()` (its `settle()` answers only after the whole tick, so after the delivery). It writes the merged rows itself (`setPrs()`), starts `const t = tick()` without `await`, waits for the side effect with `until()`, acts, then `await t`, and then waits with `settle()`. This holds for "e2e: the switch off and on during the context refresh: that delivery sends nothing": start `const t = tick()`, `until(() => refreshes() >= 1, …)`, `w.on(false)`, `w.on(true)`, `await t`, then `settle(() => w.batches(18).length === 1, …)`. Add a helper `w.mergeRows(...ns)` in `world()` that only writes the rows (the first half of `w.merge()`), and let `w.merge()` call it.
   - **"Within a tick".** "e2e: an idle open chat gets the batch within a tick …": keep the `sleep(3500)` before the merge. Then `w.mergeRows(17)`, exactly one `await tick()` (the tick reads the merge, queues the event and delivers it to the idle chat), and `until(() => w.batches(17).length === 1, 'the batch', CHILD_MS + 3500)`, which asks for no more ticks. The old time assertion (`Date.now() - t0 < TICK + 5000`) goes: one asked tick is the proof.
   - After each section, run `node --test --test-name-pattern "<a test name of the section>" apps/dashboard/test/conductor.test.mjs` for its changed tests.
4. `apps/dashboard/test/conductor.test.mjs` → the test "e2e: a failed turn is not sent again at once: it waits for the next watcher tick (15 s)": rename it to "e2e: a failed turn is not sent again at once: it waits for the next watcher tick", its HOME to `home-retry` and its server variable to `retry`. Its server starts with `envFor(h, p)` (no `DASH_WATCH_MS: '15000'`). The tick that sends the first copy is under the test's control, in this order: `await w.on(true)`, `await w.send('warm')`, `await w.idle()`, `await sleep(3500)` (the 3 quiet seconds of `chatIdleNow()` after `warm`), `w.mark('fail-next')`, `w.mergeRows(9)`, then exactly one `await tick(p)` (it reads the merge, queues the event and delivers the batch to the idle chat). Then wait for the failed batch back in the queue with `until()` (no tick asked; the same condition as today). Then `await sleep(5000)` with the comment "more than the 3.5 s of conductorSoon(): a retry after a failed result would show here; no tick runs, the test asks for none", and assert one copy. Then exactly one `await tick(p)`, and `until(() => w.batches(9).length === 2, 'the resend at the next tick', CHILD_MS + 3500)` (no more ticks asked), and the ack wait as today.
5. `apps/dashboard/test/conductor.test.mjs`: new test "conductor.test.mjs asks for ticks: no timer sleeps, and the tick hook in envFor()" after the end-to-end harness. It reads its own file (`readFileSync(fileURLToPath(import.meta.url), 'utf8')`) and asserts: no `* TICK +` sleep, no `sleep(TICK`, no `DASH_WATCH_MS: '15000'`, and `envFor()` sets `DASH_TEST_TICK: '1'`. It builds the searched texts from pieces (for example `'sleep(' + 'TICK'`), so its own lines do not match. Run `node --test --test-name-pattern "asks for ticks" apps/dashboard/test/conductor.test.mjs`.
6. Run `node --test apps/dashboard/test/conductor.test.mjs` (the whole file) in the background and wait for its notification. Fix each failure by the rules of step 3.
7. Run `node scripts/test-cost.mjs apps/dashboard/test/conductor.test.mjs`, then `node scripts/test-cost.mjs --busy 14 apps/dashboard/test/conductor.test.mjs`, each in the background, and wait for each notification. Write both rows into the run report as "after" and "after, 14 busy processes", next to the "before" row of step 1, with `cores available`. On a machine with another core count, use its `cores available` value for `--busy`.
8. `apps/dashboard/AGENTS.md` → the rule "**Watcher tests ask for ticks.**": replace its sentence "`test/conductor.test.mjs` and `test/dashboard.test.mjs` still use timers." with "`test/conductor.test.mjs` uses the same helpers; `test/dashboard.test.mjs` starts its servers with the watcher off, so it has no tick to ask for." When the rule text differs from plan 1 step 15, change only the sentence about these two files.
9. `docs/roadmap.md` → the "Parallel runs" line: change "plans 2 to 4 are not written yet" (or the text that plan 1 left about plan 2) so that it says plan 2 (conductor server tests on ticks, `.plans/done/20261206-151431-server-tests-on-ticks.md`) is built and plans 3 and 4 are not. In `.plans/20261206-114057-parallel-runs-parent.md` → Plans item 2, change the path to `.plans/done/20261206-151431-server-tests-on-ticks.md` and add "(built)" (the pipeline moves the plan to `.plans/done/`).
10. Release note: run `/changelog-entry` (`changelog.d/20261206-server-tests-on-ticks.yaml`, `audience: internal`).

## Tests

### Unit tests

None: no logic changes. The source check of step 5 guards the change:

- `conductor.test.mjs` has no `* TICK +` sleep, no `sleep(TICK`, no 15 s watcher server, and `envFor()` sets `DASH_TEST_TICK: '1'`. Revert check: put back one `sleep(2 * TICK + 500)` → the test fails.

### End-to-end tests

- Every existing test of `conductor.test.mjs` passes with the hook (step 6). The tests keep their assertions; only their waits change.
- "a failed turn is not sent again at once: it waits for the next watcher tick": the first copy comes from one asked tick; with no tick asked after the failure, one copy after 5 s; after exactly one more asked tick, two copies (the wait for the second copy asks for no tick). Revert check: in `chatOnLine()` of `server.mjs`, change `if (!putBack) conductorSoon(proj.group);` (the result of a conductor turn) to `conductorSoon(proj.group);` → the 5 s check sees two copies and the test fails. Run this revert check on an idle machine: the 5 s window is about 1.5 s more than the 3.5 s of `conductorSoon()`.
- "a claude that ends at start …": the start count waits with `until()` after one asked tick, and only the last batch wait uses `settle()` (rule (a) of step 3).
- "a second dashboard with the same HOME …": `tick(p2)` answers `ran: false`.
- "an idle open chat gets the batch within a tick": the batch comes after exactly one asked tick, and the wait for it asks for no more.
- "the switch off and on during the context refresh": the delivery that runs inside the asked tick sends nothing, and the batch comes from a later tick (the assertion of today on the count of context refreshes).
- Checks that something did not happen ("nothing is sent while paused", "no batch while the turn runs", "no message while off", "missed once", "added once") run after `ticks(n)` and, for a child-process log, `quiet()`. Revert check of one of them: in "3 failed deliveries pause the conductor …", remove `a.paused ||` from the first early-return check of `conductorDeliverOnce()` (the line with `(ch && ch.carrying)`) and the `if (a.paused) return;` after the context refresh → the test fails: the batch goes out while paused (`queued` is not 2, or the user count grew).
- Load: the file passes with `--busy 14` (step 7), one test file at a time as `apps/dashboard/AGENTS.md` requires.

### Harness constraints

- The conductor's real-time rules (3 quiet seconds of `chatIdleNow()`, the 3.5 s of `conductorSoon()`, the relay replay after a restart) keep their sleeps; a later plan can add test hooks for them. This plan does not.
- A child process (the fake `claude`, the fake `gh`, the notifier) writes its log after the tick answers; `quiet()` (1.5 s) covers it. A check of server state needs no `quiet()`, and a check that something did happen waits for the log line with `until()`. A negative check of a child-process log has no completion signal to wait for: `quiet()` is the bound, and where the server keeps the same fact as state (`w.cond().queued`, `w.ask()`, events), the test checks that state too.
- `settle()` asks for ticks back to back (150 ms apart). Each tick in the main HOME runs a fake `gh` per registered project, so a long `settle()` costs CPU; a test that knows how many ticks its work needs asks for them with `ticks(n)` and waits with `until()`.
- `--busy` makes CPU load only, not memory pressure or slow disks.

### AI output

None.

## Browser test

None — no page change (only a test file, one rule sentence and plan files).

## How to verify

```bash
node --test apps/dashboard/test/conductor.test.mjs
node scripts/test-cost.mjs apps/dashboard/test/conductor.test.mjs
node scripts/test-cost.mjs --busy 14 apps/dashboard/test/conductor.test.mjs
npm test
node .claude/scripts/changelog-validate.mjs --base origin/main
```

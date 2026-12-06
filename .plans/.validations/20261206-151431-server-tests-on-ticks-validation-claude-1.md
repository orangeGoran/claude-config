**Validation round:** 1

## Plan validation: 20261206-151431-server-tests-on-ticks.md

**Verdict:** APPROVE WITH CHANGES

Scope: plan 1 (`.plans/20261206-114058-tick-on-demand.md`, #56) is not merged. The route `POST /api/test/tick`, `DASH_TEST_TICK`, `runTestTick()`, `scripts/test-cost.mjs`, the `watcher.test.mjs` helpers, the AGENTS.md rule and the roadmap "Parallel runs" line were checked against plan 1's text. Everything else was checked against the current tree.

### Blocking issues

- [Edge cases / missing rule] Step 3 leaves out plan 1's "During a tick" rule, and one conductor test needs it. In "e2e: the switch off and on during the context refresh: that delivery sends nothing" (`apps/dashboard/test/conductor.test.mjs:1158-1177`), the test sleeps 3.5 s, sets `slow-context`, calls `w.merge(18)`, then switches the conductor off and on "during the 2 s of the answer" (`:1169-1171`). The delivery runs inside the watcher tick: `watchTick()` → `await conductorDeliver(g)` (`apps/dashboard/server.mjs:4577`) → `await chatContextRefresh(ch)` (`server.mjs:6724`), and that awaits the 2 s answer (`server.mjs:5980`). Plan 1's `runTestTick()` answers only after the whole `watchTick()` (plan 1 step 8). So `w.merge()` → `settle()` comes back only after the refresh, the gen check (`server.mjs:6727-6728`) and the send. The off/on comes too late, the first delivery sends the batch, and the assertion "the batch came from a later delivery" (`:1175`) fails. Step 6 says "fix each failure by the rules of step 3", but step 3 has no rule for this case. The Reference implementation names "During a tick" (plan line 50), but step 3 (lines 90-98) does not carry it over. — Fix: add a "During a tick" bullet to step 3, as in plan 1 step 11. For `cd-slow`: write the merged PR (`setPrs`), start `const t = tick()` without `await`, wait with `until(() => refreshes() >= 1, …)`, switch off and on, `await t`, then `settle()` for the batch of the next delivery. Also say that `w.merge()` cannot be used there, because it awaits whole ticks.

### Non-blocking concerns

- [Edge cases / race] `restartMain()` asks for a tick right after `startServer()` returns (plan step 2, line 85, and the "Restarts" rule, line 96). A reattached chat becomes `busy` only when its relay socket connects and sends `b` (`server.mjs:5463-5477`, `:6228`). That is asynchronous, and `chatAttach()` starts with `busy: false, lastLineAt: 0` (`server.mjs:6219-6221`), so `chatIdleNow()` (`server.mjs:6671`) is true until then. In "a restart with a carried batch …" (`conductor.test.mjs:1514-1529`), a tick that runs before the `b` line can send the batch into the held turn. The test then waits for `queued === 1 && sending === 0` (`:1525`) and does not get it. Today the first tick comes 2 s after the start and hides this. The PR-list reads at the start of the tick make the window small, but it is real on a loaded machine, and a loaded machine is the case this plan is about. — Suggestion: in restart tests with a live chat (`cd-restart`, `cd-lrestart`, `cd-slotev`), wait for the reattach (`c.live && c.busy`, or `c.live`) before the first tick. Do this with an option of `restartMain()` or with a plain stop/start, then the reattach wait, then `tick()`.
- [Verify step that cannot fail] The "Within a tick" step (line 97) asserts that "the server's next `tick()` answer is `before + 1`". Only the test asks for ticks, so the counter always goes up by 1. This assertion cannot fail. The real proof is the `until(…, CHILD_MS + 3500)` with no tick asked. — Suggestion: drop the counter assertion, or check the batch right after `w.merge(17)` plus one `tick()` and `quiet()`, with no `until`.
- [Wrong reference] Step 3 "Time" (line 93) cites `chatOnLine()` for the 3 quiet seconds. The check is `chatIdleNow()` (`server.mjs:6671`). `chatOnLine()` only sets `lastLineAt` (`server.mjs:6049`). The Decisions section (line 32) names `chatIdleNow()` correctly. The Reference implementation (line 51) has the same imprecision.
- [Rule list gap] "Which wait changes" (line 91) does not name `watch.json`. The wait at `conductor.test.mjs:2326` ("the first tick of cd-mp-api", in "dash merge-parent …") reads `watch.json` outside `world()`. With no timer it waits 60 s and fails. Step 6 would find it, but the rule list should name it, as plan 1 step 11 does.
- [Rule list gap] The "Time" list (line 93) does not name the two `sleep(500)` calls: `:1824`, while the server is down in "a lead turn that ends while the dashboard is down", and `:2039`, the `--lead 1` reservation in "a closing slot is not free". Both wait for real time, not for a tick, and should stay with a comment. Name them, so the implementer does not turn them into ticks.
- [Revert check precision] The `cd-pause` revert check (Tests, line 120) says "remove the `paused` check from `conductorDeliverOnce()`". There are two checks (`server.mjs:6720` and `:6730`). Also, with the check gone, the batch can go out during the ticks of `w.merge(10)`, before `before` is read (`conductor.test.mjs:970-971`). Then the test fails on `queued === 2` (`:974`), not on "the check after `ticks(2)` sees the batch". Name the line (6720), and name the assertion that catches the revert.
- [Load / CPU] `settle()` asks for ticks back to back. Each tick in the main HOME runs `refreshPrList()` for every registered project: a fake `gh` process per project, with no TTL (`server.mjs:2804-2807`, `:4523-4533`). By the end of the file the main HOME has about 60 groups. Waits that a tick does not drive (deliveries from `conductorSoon()` 3.5 s after a good turn, chat turns) should stay `until()`, so they do not spin ticks for 3.5 s or more. The plan's rule already keeps `until()` for chat state. Say the same for batches that come from `conductorSoon()` (for example `:909`, `:923`, `:976`, `:2532`), or accept the cost and let step 7 show it.
- [Naming] The rewritten 15 s test keeps `newHome('home-slowtick')` and `const slow`. This is cosmetic, but the names now say something false.

Verified as stated:
- The counts `grep -cE "await sleep\("` → 38, `grep -cE "until\("` → 175, `grep -c "startServer("` → 22 match the file.
- `TICK = 1000` (`:494`), `DASH_WATCH_MS: String(TICK)` in `envFor()` (`:637`), the 15 s server (`:1317`) with `sleep(10000)` and a 25 s wait (`:1328-1330`), and the `DASH_WATCH_MS: '0'` servers (`:1441`, `:2830`) are all in the file.
- `watchTick()` runs `leadFlush()`, then `sprintTick()` and `conductorDeliver()` per group (`server.mjs:4514`, `:4575-4577`). `conductorSoon()` waits 3.5 s (`server.mjs:6830-6836`). `if (!putBack) conductorSoon(proj.group);` is at `server.mjs:6137`, so the step 4 revert check is real: with it, a retry comes 3.5 s after the failed result, once 3 s were quiet, and the 5 s check sees two copies.
- Every server that `dashboard.test.mjs` starts from `server.mjs` uses `DASH_WATCH_MS: '0'` (`dashboard.test.mjs:190`, `:3504`, `:3567`, `:4288`, `:4327`; the spawn at `:3460`/`:3463` also has it). Plan 1's route answers 404 there. The decision to leave the file out holds.
- Second servers in the same HOME (`:1420`, `:1880`, `:2144`, `:2346`) take no lock with the hook, because they never tick. `ownsWatcher()` (`server.mjs:4624-4628`) then refuses for them while the main server holds the lock. This matches today's behavior.
- The restarts that change files or marks between stop and start (`:1821-1825`, `:1836-1841`, `:2093-2111`, `:2121-2129`, `:1491-1507`) keep their own start. With the added `tick()`, `leadFlushOne()` (`server.mjs:6899`, needs `holdsLock()`) flushes as the test expects.
- The `Waits for` line has the same format as the earlier plans (`.plans/done/20261130-150001-conductor-sprints.md:5`). `.claude/scripts/changelog-validate.mjs` exists.

### Edge cases the plan should address

- Act during a tick (`slow-context`, and any later marker that holds a delivery inside the tick): the tick answer comes after the delivery, so the test must start the tick without `await`.
- Relay reattach after a restart compared with the first tick: the first tick must not come before the reattached chat says `busy`.
- A `settle()` iteration more than 3 s after a failed result (busy machine): the tick before the check can resend, and a "back in the queue" condition (`:949`, `:1325`) then never becomes true. Keep the condition and the tick cheap (own HOME for the 15 s test, as planned). If it shows up under `--busy 14`, check before the tick.
- A main-HOME tick late in the file covers about 120 projects. `settle()` with WAIT_MS still fits, but step 7 should record the CPU of the file, as planned.
- A test that fails between `stop(server)` and the restart leaves no main server. The later `tick()` calls then fail with a fetch error, not a timeout. This is the same as today; no change is needed.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (`chatOnLine()` named for the quiet rule, see above)
- [x] Reference implementation mirrored, deviations justified (apart from the "During a tick" rule left out)
- [x] Breaking changes for changed symbols listed (consumer search done; test-only helpers, no importers)
- [x] Wiring & registration matches the code (no new wiring; the file is in the `npm test` glob)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [x] Restart after dashboard changes respected (no server or page change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (test-only change, with a source check)
- [x] Docs: current state only respected
- [x] Contracts respected (route and env names taken from plan 1)
- [x] "How to verify" commands are real and can fail (`scripts/test-cost.mjs` comes from plan 1, and the start-of-steps check covers it)

```
Update the plan at .plans/20261206-151431-server-tests-on-ticks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add a "During a tick" bullet to step 3, as in plan 1 step 11: a test that must act while a tick runs starts `const t = tick()` without await, acts, then awaits t. Apply it by name to "e2e: the switch off and on during the context refresh: that delivery sends nothing". The delivery's chatContextRefresh() awaits the 2 s slow-context answer inside watchTick(), so w.merge()/settle() comes back only after the batch is sent, and the test's off/on comes too late. New shape: setPrs with PR 18 merged, `const t = tick()`, until(refreshes() >= 1), w.on(false), w.on(true), await t, then settle() for the batch of the later delivery. Say that w.merge() is not used there. (evidence: apps/dashboard/test/conductor.test.mjs:1158-1177; apps/dashboard/server.mjs:4577, 6724-6728, 5980)

SHOULD FIX:
1. In restart tests with a live chat (cd-restart, cd-lrestart, cd-slotev), ask for the first tick only after the reattach wait (c.live && c.busy, or c.live). Give restartMain() an option for this, or keep a plain stop/start there. A reattached chat is busy only after the relay's async "b" line, and a tick before that can send the carried batch into the held turn. (evidence: apps/dashboard/server.mjs:5463-5477, 6219-6228, 6671; conductor.test.mjs:1522-1525)
2. In the "Within a tick" step, drop the assertion "the next tick() answer is before + 1": only the test asks for ticks, so it cannot fail. (evidence: plan step 3 "Within a tick")
3. Name chatIdleNow() (server.mjs:6671) as the 3-quiet-seconds rule in step 3 "Time" and in the Reference implementation. chatOnLine() only sets lastLineAt (server.mjs:6049).
4. Add watch.json to the "Which wait changes" list, and name the wait at conductor.test.mjs:2326 ("the first tick of cd-mp-api").
5. Add the two sleep(500) calls (conductor.test.mjs:1824 and :2039) to the "Time" list as real-time waits that stay, each with a comment.
6. In the cd-pause revert check, name the paused check at server.mjs:6720, and name the assertion that fails (queued === 2 at conductor.test.mjs:974, or the users count).
7. Say that waits for batches that conductorSoon() sends (3.5 s after a good turn, for example conductor.test.mjs:909, 923, 976, 2532) may stay until(), so settle() does not spin ticks over about 120 projects in the main HOME.
8. Rename newHome('home-slowtick') and `slow` in the rewritten test of step 4.

ADD THESE EDGE CASES:
- Acting while a tick runs (slow-context): the tick answers after the delivery.
- The first tick after a restart compared with the relay reattach (busy comes asynchronously).
- A settle() iteration more than 3 s after a failed result on a busy machine: the tick before the check can resend, and "back in the queue" never becomes true.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

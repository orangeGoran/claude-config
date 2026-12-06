**Validation round:** 1

## Plan validation: 20261206-114058-tick-on-demand.md

**Verdict:** NEEDS REWORK

Summary: the server hook itself is small and correctly anchored (every named server function, constant and line exists as stated). Four gaps would give wrong or vacuous test results: the nested `node --test` in `test-cost.mjs`, the extra servers that `ticks()` / `settle()` never reach, the `ticks(n)` calls that silently depend on elapsed time (QUESTION_TTL), and the tick route that can answer before its queue check ran. One more gap blocks a headless run: the measuring and verify commands have no allow rule.

### Blocking issues

1. [Edge case / wrong data] `scripts/test-cost.mjs` runs a child `node --test` with `env: { ...process.env, LC_ALL: 'C' }` (plan step 3). Under `npm test`, the parent sets `NODE_TEST_CONTEXT`, and a child `node --test` then reports to the parent and does not run its files as its own suite. The end-to-end test of `test/test-cost.test.mjs` (Tests, "End to end") then gets no TAP counts, so it fails or measures nothing. — Evidence: `skills/bootstrap-project/scripts/collect-run.mjs:340-342` ("a node --test parent (NODE_TEST_CONTEXT) makes a child node --test report to it instead of running as its own suite"; `delete env.NODE_TEST_CONTEXT`), and the same pattern in `test/bootstrap-project.test.mjs:2002-2004` and `:2033-2035`. — Fix: in step 3, build the child env as `{ ...process.env, LC_ALL: 'C' }` and then `delete env.NODE_TEST_CONTEXT`. Name `collect-run.mjs` `check()` as the reference. Add a test that runs the end-to-end case with `NODE_TEST_CONTEXT` set in the parent env.

2. [Edge case / vacuous tests] `tick()`, `ticks()` and `settle()` default to the main server (`p = port`, plan step 10). `envFor()` gives `DASH_TEST_TICK: '1'` to every server, so an extra server never ticks by itself. Many tests start extra servers with `envFor()` and wait on them, or assert "nothing happened" on them. On a server that no request ticks, a negative assertion after `ticks(n)` passes with no work done, and an `until()` / `seen()` on that server times out. — Evidence: extra servers with the watcher on at `apps/dashboard/test/watcher.test.mjs:634-635, 1081, 1114, 1132, 1193, 1200, 2051, 3673, 3705, 3724, 4001, 4406, 4514 (fleetWorld w.start), 4749, 5223`. Examples: `:1083 await seen('dash', ownHome)` (the extra server of `ownHome`); fleet `:4549 await ticks(3); assert.deepEqual(w.lines(), [], 'the baseline starts nothing')` (the fleet server is `w.port`, not `port`); `:1124-1184` "one watcher per HOME" needs both s1 and s2 to tick at the same time to test the lock race, and the waiter must tick for "a takeover after the holder stops" (`:1147-1150`) and for its log line (`:1143`); `:1186-1209` "a stale lock is taken" waits for the takeover by the timer. Step 11 covers only servers "with its own envFor(…, { DASH_WATCH_MS: … })", which none of these are. — Fix: in step 11, add a rule that every wait and every `ticks(n)` on an extra server passes that server's port, and list the tests above by name. For the lock tests (`one watcher per HOME…`, `a stale lock is taken…`), decide per test: either tick both servers explicitly (for example `Promise.all([tick(p1), tick(p2)])` for the race) or start those servers with `DASH_TEST_TICK: ''` as timer tests. Add `w.tick` / `w.settle` helpers to `fleetWorld()` (`:4511-4537`) and convert `w.ready()` (`:4531`), which waits for the baseline of the first tick, to `settle(…, w.port)`.

3. [Breaking change / vacuous tests] The plan says `ticks(n)` "keeps its name and meaning ('n ticks happened')" (Breaking changes; step 10 "replaces `sleep(n * TICK + 400)`"). Today `ticks(n)` also means that `n * 300 + 400` ms passed, and several tests use it on purpose to pass a TTL from `WATCH_MS`: `QUESTION_TTL = 5 * WATCH_MS` = 1.5 s (`apps/dashboard/server.mjs:3421`). The PO question tests call `ticks(6)` (2.2 s, more than the TTL) so that the comments are read again, then assert "one event" (`watcher.test.mjs:2484-2486`, `:2503-2505`, `:2544-2545`, `:2570`, `:2589`). With instant ticks the TTL never passes, no re-read happens, and these assertions pass without testing anything. A wait such as `:2543` (the event after the read works again) can need a re-read after the TTL; as a `settle()` with 20 instant ticks it can fail. Step 11's "a wait that needs real time keeps its sleep()" does not catch these: they have no `sleep()`, only `ticks()`. — Fix: in step 11, list each `ticks(n)` / wait that must span a time (the QUESTION_TTL cases above, the 5 s fleet slack at `:4619, 4783, 4821`, the launch gap at `:3630, 3680, 3693`, `BUTTON_MARK_MS`, `PENDING_MS` if used) and give it an explicit `await sleep(<the TTL or slack> + margin)` before its ticks. Add one assertion to each PO case that the re-read happened (for example `commentCalls(…)` grows), so the test fails if no time passed. Correct the Breaking changes sentence: `ticks(n)` no longer waits any time.

4. [Contract / race] Step 9 waits while `watching || queueing`, runs `await watchTick()`, then `await queueTick()`, and the Contract says it "answers when both end". `queueTick()` returns at once when another check runs (`if (queueing) { queueAgain = true; return; }`, `server.mjs:5111`), and runs its follow-up later through `setTimeout(queueTick, 0)` (`:5120`). A `POST /api/launch` during the watcher tick calls `queueTick()` itself (`:7908`), so the tick's own `queueTick()` can return before any check of the line ran, and the answer comes before the launch that the test waits for. The follow-up check can then start a plan after the test asserted "nothing started". The same holds for the gap timer `setTimeout(queueTick, rest + 100)` (`:5055`). — Fix: in step 9, wait again while `queueing` before `queueTick()`, and after it wait while `queueing || queueAgain` (20 ms steps), so the answer comes only when no queue check runs or is due. Better: serialize the tick requests with one promise chain (`testTickChain = testTickChain.then(run)`), so two requests can never interleave. Add a test: a `/api/launch` request and a `tick()` at the same time; after the tick answer, the plan already started.

5. [Commands / headless run] The run cannot execute several commands it needs. `.claude/settings.json` has no rule for `/usr/bin/time` and no rule for `git grep` (`grep -n "time"` on the file: no match; git rules at `.claude/settings.json:7-19` list status/diff/log/show/… but not grep), and the per-run rules in `.claude/scripts/auto-pipeline.sh:239-248` do not add them. The run takes its allow rules from the main checkout (`auto-pipeline.sh:256`), so the owner rule of step 6 must exist before launch, not after. Affected: step 1 and step 13 (`/usr/bin/time -p node --test …`), the step 6 fallback (`node --test` with `/usr/bin/time -p`: also not allowed), How to verify `node scripts/test-cost.mjs …` and `git grep -n …` / `git grep -c …`. `auto-pipeline.sh:59-61` says a verify command with no rule makes the headless run BLOCKED. — Fix: make the owner rule `Bash(node scripts/test-cost.mjs*)` a precondition (an owner action before the launch, listed in the plan header or Context), and measure before/after with `node scripts/test-cost.mjs apps/dashboard/test/watcher.test.mjs` only (it spawns `/usr/bin/time` itself). Write step 1 after step 4 (the script must exist to measure the baseline) or measure the baseline with the script on the unchanged test file before step 7. Replace the `git grep` verify lines with `node --test` assertions or with commands that have a rule (`git diff`, or the Grep tool in the run), and drop the `/usr/bin/time` fallback.

### Non-blocking concerns

1. [Edge case] `spawnSync` has a default `maxBuffer` of 1 MiB; a large TAP output or a noisy file is cut and the child is killed (`ENOBUFS`), which gives a wrong wall time and "fail". Not measured: the TAP size of the largest file. — Set `maxBuffer` (for example 256 MiB) in step 3, and treat `r.error` as a failed row.
2. [Edge case] `test-cost.mjs` gives no `cwd` to `spawnSync`, while `defaultFiles(root)` gives paths relative to `root`. Run from another folder, every default file is "not found". — Run the children with `cwd: root` (the repo root from `SELF`), and resolve user paths against `process.cwd()` before.
3. [Edge case] `costRows` computes `cores = cpuS ÷ wallS`; a file with `wallS` 0 (or a `null` parse) gives `Infinity` / `NaN`. — State the value (`0` or `null`) and test it.
4. [Hard rule conflict] The "Load check" in End-to-end tests runs two `watcher.test.mjs` at the same time. `apps/dashboard/AGENTS.md` says "Run the server test files one at a time … Two runs at the same time … load the machine, and the timing tests fail". The file still has timer-based waits after this plan (chat check timer, gap timer, the kept `sleep()` calls), so the check can fail for reasons outside the plan, and it is not an automated test. — Either drop it, or mark it as a one-off owner measurement that does not decide the run's outcome, and say why the rule does not apply.
5. [Docs accuracy] The `--help` line (step 7) and the Environment row (step 14) say the launch queue "runs no timer". `POST /api/launch` still calls `queueTick()` at once (`server.mjs:7908`) and the gap still sets `setTimeout(queueTick, rest + 100)` (`:5055`). — Say "no interval timer; a launch and the gap still start a check".
6. [Docs] `startWatcher()` doc comment (`server.mjs:4584`, "a first tick after 2 s, then one every WATCH_MS") becomes wrong with the hook. — Add it to step 8. Also `docs/plans-dashboard.md:591` ("takes over when the first one stops") is not true for a hook server that is never ticked; the Environment row could say so.
7. [Edge case] After a restart of the main server in a test (`watcher.test.mjs:535, 545, 1050, 2501, 4026`) the new server has no lock until its first tick request. The new "ran: false" test (Tests, last bullet before "converted tests") and the existing assertion `:643` ("the main server holds the lock") need a `tick()` on the main server first. — State in the test: `await tick()` on the main server before the second server is started.
8. [Edge case] `seen()` (`watcher.test.mjs:207`) and `baseline()` (`:2438`) are `until()` helpers that wait for the first tick. Step 11 says "section by section"; these shared helpers are outside a section. — Name them in step 10 (rewrite on `settle()`, with a port parameter).
9. [Verify can not fail] `git grep -c "settle(" -- apps/dashboard/test/watcher.test.mjs` passes with any count, also 1. — Give an expected floor, or drop it (the test run proves the conversion).
10. [Scope] Step 16 edits `docs/roadmap.md` to link the parent plan. The parent plan is a new untracked file today (`git status`: `?? .plans/20261206-114057-parallel-runs-parent.md`); the roadmap line belongs with the push of the parent plan, so a second plan of the parent does not change the same line. — Keep it, but say that the step is skipped when the line exists already.
11. [Wiring] `TEST_TICK` with `DASH_QUEUE_MS=0` (`watcher.test.mjs:3718-3724`): `queueOn()` is false (`server.mjs:3418`), so the tick runs only `watchTick()`. Fine, but the Contract says "runs one watcher tick and one launch-queue check". — Say "and one launch-queue check when the queue is on".

### Edge cases the plan should address

- A `/api/launch` that arrives during a tick request (queueAgain follow-up after the answer) — the answer must not come before the queue check of that launch.
- Two tick requests at the same time on one server — serialize them, so `tick` numbers and work never interleave.
- An extra server in the same HOME that is never ticked — its negative assertions pass with no work.
- A restarted main server that holds no lock until its first tick request.
- Waits that span `QUESTION_TTL` (1.5 s at `DASH_WATCH_MS=300`), the 5 s fleet slack, the launch gap — they need real time even with instant ticks.
- The first tick as the fleet and triage baseline (`watcher.test.mjs:4541`, `:4938`, `:2135`) — with no automatic first tick, the test now decides when the baseline is taken; a test that changes files before its first `tick()` takes the changed state as the baseline.
- `node --test` inside `node --test` (`NODE_TEST_CONTEXT`).
- `spawnSync` output larger than 1 MiB; `wallS` 0; a run from a folder other than the repo root.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (startWatcher `server.mjs:4585`, watchTick `:4504`, queueTick `:5109`, crossSiteReason `:189`, json `:7642`, holdsLock `:3466`, WATCH_MS `:3396`, DASH_LOAD_FILE help `:116`, Environment row `docs/plans-dashboard.md:897`, `SELF` main guard `scripts/handoff-pilot.mjs:43, 1527`, `until()` 301 and `ticks(` 105 by `grep -c`)
- [ ] Reference implementation mirrored, deviations justified (the nested `node --test` pattern of `collect-run.mjs` is not mirrored)
- [ ] Breaking changes for changed symbols listed (consumer search done) — `ticks(n)` changes meaning (no time passes)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — 404 and 403 covered; missing: a concurrent `/api/launch` + tick
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail — `node scripts/test-cost.mjs` and `git grep` have no allow rule; `git grep -c` cannot fail

```
Update the plan at .plans/20261206-114058-tick-on-demand.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 3, delete NODE_TEST_CONTEXT from the child env of scripts/test-cost.mjs (mirror check() in skills/bootstrap-project/scripts/collect-run.mjs:340-342), and add a test that runs the end-to-end case while the parent env has NODE_TEST_CONTEXT set. (evidence: skills/bootstrap-project/scripts/collect-run.mjs:340, test/bootstrap-project.test.mjs:2003)
2. In steps 10 and 11, make every wait and every ticks(n) on an extra server pass that server's port; name the tests that start extra servers with the watcher on (watcher.test.mjs:634-635, 1081, 1114, 1132, 1193, 1200, 2051, 3673, 3705, 3724, 4001, 4406, 4514, 4749, 5223); add tick/settle helpers to fleetWorld() and convert w.ready(); for "one watcher per HOME" and "a stale lock is taken", either tick both servers explicitly (concurrently for the race) or start those servers with DASH_TEST_TICK: '' as timer tests. (evidence: apps/dashboard/test/watcher.test.mjs:1124-1209, 4531, 4549)
3. Correct the Breaking changes text: ticks(n) no longer lets time pass. In step 11, list every ticks()/wait that must span QUESTION_TTL (watcher.test.mjs:2484, 2503, 2544, 2570, 2589), the 5 s fleet slack, or the launch gap, and give each an explicit sleep of the TTL plus a margin before its ticks; add an assertion that the re-read happened (comment calls grow). (evidence: apps/dashboard/server.mjs:3421)
4. In step 9, make the tick answer wait until no queue check runs or is due: wait while queueing before queueTick(), and after it wait while queueing || queueAgain; serialize tick requests with one promise chain. Add a test with a /api/launch and a tick at the same time. (evidence: apps/dashboard/server.mjs:5111, 5120, 5055, 7908)
5. Make the allow rule Bash(node scripts/test-cost.mjs*) an owner action before the launch (the run reads rules from the main checkout); measure before/after with node scripts/test-cost.mjs only, after the script exists and before the server change; remove the /usr/bin/time fallback and the git grep verify lines (no allow rule for either). (evidence: .claude/scripts/auto-pipeline.sh:59-61, 256; .claude/settings.json:7-19)

SHOULD FIX:
1. Set a large maxBuffer in the spawnSync of step 3 and treat r.error as a failed row. (evidence: plan step 3)
2. Run the children with cwd at the repo root, and resolve user file paths against process.cwd(). (evidence: plan steps 2-3)
3. Define cores when wallS is 0 or a parse is null, and test it. (evidence: plan step 2, costRows)
4. Drop the "Load check" test or mark it as a one-off owner measurement, and explain the conflict with "Run the server test files one at a time". (evidence: apps/dashboard/AGENTS.md)
5. Correct the --help line and the Environment row: no interval timer, but a launch and the gap still start a queue check. (evidence: apps/dashboard/server.mjs:5055, 7908)
6. Update the startWatcher() doc comment in step 8. (evidence: apps/dashboard/server.mjs:4584)
7. Add a tick() on the main server before a second server starts, after each restart of the main server, in the new ran:false test and before watcher.test.mjs:643. (evidence: apps/dashboard/test/watcher.test.mjs:535, 545, 643)
8. Name seen() and baseline() in step 10 and rewrite them on settle() with a port parameter. (evidence: apps/dashboard/test/watcher.test.mjs:207, 2438)
9. Remove the git grep -c "settle(" verify line or give it an expected floor. (evidence: plan How to verify)
10. Say that step 16 is skipped when docs/roadmap.md already links the parent plan. (evidence: docs/roadmap.md:37-45)
11. Say in the Contract that the tick runs a queue check only when the queue is on (DASH_QUEUE_MS > 0). (evidence: apps/dashboard/server.mjs:3418)

ADD THESE EDGE CASES:
- A /api/launch during a tick request (queueAgain follow-up after the answer).
- Two tick requests at the same time on one server.
- An extra server in the same HOME that no request ticks.
- A restarted main server with no lock until its first tick.
- Waits that span QUESTION_TTL, the 5 s fleet slack, or the launch gap.
- The first tick as the fleet / triage baseline: the test now decides when it is taken.
- node --test inside node --test (NODE_TEST_CONTEXT); spawnSync output over 1 MiB; wallS 0; a run from outside the repo root.

Do not change anything the validation did not flag.
```

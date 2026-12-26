**Validation round:** 1

## Plan validation: 20261225-220745-load-proof-start-tests.md

**Verdict:** APPROVE WITH CHANGES

### Root cause check (independent)

- **watcher-group-shares:92: confirmed in code, consistent with the log.** `gate.mjs:82` counts with `CRASH_FREE_MS` (60 s, `core/watch.mjs:293`, `:299-304`). `r1` has a report and no process (`watcher-group-shares.test.mjs:47`, `:94`). The log shows 82600 ms and `--to-pr a1.md`. A start marked in the line still counts until its plan row shows it (`gate.mjs:92-96`), so I found no gap in the start order that lets `a1` go. The log has no time for the write of `r1` or for the start of `a1`: the 60 s itself is an inference.
- **watcher-waits:700: confirmed in code, the time is an inference.** A launcher that exits 0 with no SKIP line removes its in-memory record (`features/launch/routes.mjs:98`), so `p.launch` is null for `web1/waiting` long before the restart. The restart does not make the event possible. After the restart, `watcher.mjs:250-252` is the only branch that can write it (the two branches before it need a failed launch record, which is in memory only). `duration_ms 642826` is the time of a part with 281 tests of several files, not of this file; the log does not give the time between the first test and the restart test. The saved start state works: the test still had one launcher call.
- **worker-port:140: confirmed.** The client closes at 100 ms (`worker-port.test.mjs:33`, `:143`), and `book.workers()` is empty until `book.seen()` runs (`worker-port.mjs:166`).
- **The earlier failure** (62599 ms, launch gate test) is in `20261211-204950-codex-test-implement-steps.log`, as the plan says.
- No real defect in the start order or in the saved start state found.

### Blocking issues

- [Tests] The changed `q-dead` test no longer proves "holds its place one minute" — `watcher-launch-queue.test.mjs:533-549`; plan step 4 and step 7 — with `fakeRun()` the report time is in 2099, so the first half passes with any `CRASH_FREE_MS`, also 1 ms. Step 7 itself expects the file to pass with 2000. Today a much shorter limit makes this test fail, and no other gate test covers it: `gate-live.test.mjs` has only rows of done plans, `watch.test.mjs:352-367` passes its own `stale` value, and no test names `CRASH_FREE_MS`. A change that frees the slot of a fresh report at once would pass all tests — fix: add one pure test to `apps/dashboard/features/launch/gate-live.test.mjs` with an active row (`archived: false`, `live: false`, `run: { outcome: 'running', status: 'RUNNING' }`): `reportAt` 30 s ago gives `running` 1, and 61 s ago gives 0. The fake context has no server, so load does not matter. Add the file to Affected files, Tests and How to verify, and give the `q-dead` test a name for what it still proves.

### Non-blocking concerns

- [Missed siblings] Two own fixed waits stay in files that the plan edits: `watcher-waits.test.mjs:22` (`settle(…, 'the launch', 5000)`) and `watcher-launch-queue.test.mjs:76` (`2 * TICK + 3000` = 3.6 s). The other waits have 60 s. They are the same kind as cause 3 ("its own fixed wait"), and the Goal says that no test needs its steps to end in a fixed time — drop the short limits (use the default `WAIT_MS`).
- [Tests] `watcher-group-shares.test.mjs:143` (`w.running('a', 'r2')`) only renews the report time of `r2`. With `fakeRun()` it does nothing — remove it in step 3.
- [Steps] Step 7 asks for a run of "the old version of the test" after step 5 changed it — do that run before step 5 (edit `at`, see the failure, undo), or name the way to get the old text. The headless run cannot use `git stash`.
- [Verify] `git diff --exit-code HEAD -- …` covers only `watch.mjs` and `worker-port.mjs`, and it is empty after a commit that holds a temporary edit. The temporary edits of `fakeRun()` and of the restart test are not covered — say in step 7 to check the diff of `watcher-helpers.mjs` and `watcher-waits.test.mjs` too, before the commit.
- [Claims] Context point 2 says "The test part ran 642.8 s … so the 10 minutes ended between the two counts". The part has several files — call it the most probable reading, and add the evidence `features/launch/routes.mjs:98`.
- [Steps] With a plain `report()` and `CRASH_FREE_MS` 2000, several tests of `watcher-group-shares` each wait 60 s in `settle()` before they fail, so the proof run takes many minutes. One failed test is enough — say that the run can stop there.
- [Tests] `call` answers `aborted` for every request error while `abort` is set (now `worker-port.test.mjs:32`), also for an error before the abort — answer `aborted` only after `abort` resolved, else reject with the error.

### Edge cases the plan should address

- A launcher that is slow after its `args.log` line. The script logs the arguments first and writes the report after that (`watcher-helpers.mjs:69`, `:524-525`). When the test writes the end report before that `printf`, the late `RUNNING` report now holds the slot for ever (before: 60 s). Places: `watcher-group-shares.test.mjs:268-270` (`gs12`), `watcher-launch-queue.test.mjs:57-65` (`q-batch`), `watcher-limit-resume.test.mjs:447-459` (`lr-held`). Only `quiet()` (1.5 s) protects them. `gs8` waits with `existsSync` (`:199`): do the same before each end report of a plan that a fake launcher started.
- A failed closed poll test: the 60000 ms poll timer of `worker-port.mjs:171` is not cleared when the poll never ends, so the file stays open up to 60 s after the failure. This is acceptable; step 7 can say it.

### Other checks

- **Changed tests.** `gs1` and the other share tests, the launch gate test, `q-batch`, `q-res` and `lr-held` still prove their names. The new restart test still proves that the saved record stops a second start: `web1r/again` has no report, so only `launched` in `watch.json` holds it. The closed poll test proves more than before: with a 60 s poll only the closed socket can end it.
- **Sibling search.** The only tests that set the cap are in `watcher-group-shares`, `watcher-waits`, `watcher-launch-queue` and `watcher-limit-resume`; the plan covers all four. The fixed `RUNNING` reports of `watcher-dash-launch`, `watcher-mute`, `watcher-watcher` and `watcher-blocked` do not fill the cap; the lost-run tests set the age themselves or use a live PID.
- **A report time in the future.** Its readers in the server (`runningCount()`, `itemAction()`, `markBlocked()`, the insights ledger) treat it as a fresh report. No error found.
- **Step 7.** `CRASH_FREE_MS` 2000 with the four files: expected to pass by reading. Plain `report()`: `gs1` fails, because its steps before the check take more than 2 s (`quiet()` is 1.5 s, plus ticks). The `at` edit: the old test fails through `watcher.mjs:250`, the new one does not count `web1`. Without `res.on('close', onClose)`: `polled(s, false)` ends with its error after 20 s. Not verified by a run (this review only reads).
- **Reference implementation, wiring, breaking changes.** `utimesSync` is imported and exported in `watcher-helpers.mjs`; `AHEAD` is above `RUNNING_SCRIPT` when it goes below `report()`; the three users of `RUNNING_SCRIPT` are as listed; only `worker-port.test.mjs` uses `abortAfter`.
- **Commands.** `check-slot.mjs one`, `git diff*` and `changelog-validate.mjs*` have allow rules in `.claude/settings.json` (lines 38, 8, 53), and no deny rule matches. `lane-check.mjs plan` gives `fast`.
- **Working tree.** `watcher.mjs` was read with the uncommitted changes of other sessions; the plan does not edit that file.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (not applicable: no new endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the 60 s rule of the gate loses its only test, see Blocking)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261225-220745-load-proof-start-tests.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep a test of the 60 s rule of the gate: with fakeRun() the q-dead test passes with any CRASH_FREE_MS. Add a pure test to apps/dashboard/features/launch/gate-live.test.mjs with an active RUNNING row and no process: reportAt 30 s ago gives running 1, 61 s ago gives running 0. Add the file to Affected files, Tests and How to verify, and rename the q-dead test to what it still proves. (evidence: apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:533, apps/dashboard/features/launch/gate-live.test.mjs:14)

SHOULD FIX:
1. Drop the two short fixed waits in files that the plan edits: 5000 ms and 2 * TICK + 3000. (evidence: apps/dashboard/features/watcher/watcher-waits.test.mjs:22, apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:76)
2. Remove the second w.running('a', 'r2') of the lent slot test in step 3: it only renews the report time. (evidence: apps/dashboard/features/watcher/watcher-group-shares.test.mjs:143)
3. Move the run of the old restart test (at = 11 minutes ago) before step 5. (evidence: plan step 7)
4. Check the diff of watcher-helpers.mjs and watcher-waits.test.mjs for left temporary edits too, before the commit. (evidence: plan How to verify)
5. Say in Context point 2 that 642.8 s is the time of a part with several files, so the 10 minutes are the most probable reading, and name features/launch/routes.mjs:98 (exit 0 removes the launch record) as the evidence that the restart is not the cause. (evidence: apps/dashboard/features/launch/routes.mjs:98)
6. Say in step 7 that the proof run of watcher-group-shares can stop at the first failed test. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:28)
7. Let call() answer "aborted" only after abort resolved; an earlier request error rejects. (evidence: apps/dashboard/features/test-workers/worker-port.test.mjs:32)

ADD THESE EDGE CASES:
- A fake launcher writes its RUNNING report after the end report of the test: wait until the report file exists before each end report of a plan that a fake launcher started (gs12, q-batch, lr-held), as gs8 does.

Do not change anything the validation did not flag.
```

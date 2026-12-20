**Validation round:** 1

## Plan validation: 20261220-102601-main-stays-green.md

**Verdict:** APPROVE WITH CHANGES

The root causes match the code, and most fix steps work. One fix is wrong: the fix for "a done that the coordinator never accepts" in Step 9 delays the first done answer, so that test fails more often, not less. Some other steps need small changes: the gated fake suite and the held done answer must have a bound so that a failure cannot hang the test, the check-slot wait must catch a missing ticket file, and the plan miscounts the resumes in one test.

### Blocking issues

- [Edge cases / wrong fix] Step 9, bullet "a done that the coordinator never accepts …": the fix makes the flake worse. — `apps/test-worker/worker.mjs` sendDone() (`const until = Date.now() + doneMaxMs; … if (Date.now() + doneRetryMs > until) return status;`); `apps/test-worker/test/worker.test.mjs:389` (`doneMaxMs: 250`, and the fixture default `doneRetryMs: 100` in `worker-helpers.mjs:128`). — The `until` window starts before the first request. A second call happens only when the first answer comes within about 150 ms. When the coordinator holds the first answer, the first request takes longer, so after a hold of more than about 150 ms the loop returns after 1 call and `c.calls.done.length >= 2` fails every time. Today the test fails for the same reason when the first request is slow under load. — Fix: keep the coordinator answer immediate and widen the retry window (for example `doneMaxMs: 2000, doneRetryMs: 100`), so a second call needs only one request faster than about 1.9 s. Or remove the time dependency: assert `>= 2` only together with a window that always lets a second call happen. Do not hold the first answer in this test.

### Non-blocking concerns

- [Edge cases] A gated fake suite or a held done answer can hang the test until the 600 s `--test-timeout`. — Step 8 (FAKE_GATE_DIR waits for `<dir>/end` with no limit) and Step 9 ("holds its first answer until `all` has a 'status done' line"). — When an `until()` fails, the test throws before it writes `end`. The fake suite then never exits, `runJob` never ends, and `fx.cleanup()` in `after()` waits behind it. A held done answer that never sees "status done" also never answers. Suggestion: write `quiet` and `end` in a `finally` of each gated test. Give the held done promise a timeout (for example, resolve to 500 after 10 s). Also give FAKE_GATE_DIR a maximum wait (for example 30 s) inside FAKE_SUITE.
- [Discrepancy] `readTicket()` throws when the ticket file is missing, so `?.` does not guard it. — `check-slot.selftest.mjs:135` (`JSON.parse(readFileSync(ticketPath(r, n), 'utf8'))`); the template's `until()` at `:107-113` calls `fn()` with no try/catch. — In Step 6(c), `readTicket(r, 2)?.state` throws ENOENT on the first poll when ticket 2 is not written yet, and the throw ends the wait at once. Suggestion: write it as `until(() => { try { return readTicket(r, 2).state === 'wait'; } catch { return false; } }, 15000, 'part 2 waits')`. The plan says "check first … and guard it", but the code it gives does not do that.
- [Edge cases] Step 6(b) waits only for the pids that the finally kills now, and leaves the fake part-1 suite alive. — `check-slot.selftest.mjs:1438` (`FAKE_WAIT_FILE: r.file('never')`, `FAKE_WAIT_SHARD: '1'`) and `:1454` (the finally runs `killPidFile(gc-1)` and `stopAll([w])`). — On the early-assert path, the wrapper gets SIGKILL and cannot stop its part group. The fake part 1 (`r.pids/fake-1.pid`) waits for a file that never comes and keeps its folder busy, so the folder removal can still fail and a process is left behind. Suggestion: in the finally, also kill the pid of `path.join(r.pids, 'fake-1.pid')` when the file exists, `await w.exit` (with a short bound), and wait with `running()` for the grandchild and fake-1 before cleanup().
- [Discrepancy] Step 5 says "the 3 resumes of 'engine per step'", but that test has 2 resumes. — `apps/dashboard/features/watcher/watcher-tickets.test.mjs:56` and `:65` (1 launch at `:53`). The other resume is at `:26`. — Suggestion: write "the 2 resumes of 'engine per step: …' (:56, :65) and the resume of 'cross-repo tickets: a launch and a resume …' (:26)". The Tests line ("exactly 1, 2 and 3 lines") is correct.
- [Consistency sweep] A sibling test has the same resume race and the plan does not name it. — `apps/dashboard/features/sprints/watcher-sprints.test.mjs:202-208` (a launch, then `await post('/api/resume', …)` with the answer ignored). — The same `launches` 'starting' state refuses this resume (`features/launch/routes.mjs:158`). Suggestion: apply the same `until(… .ok …)` change there, or name it under Outside this plan with a follow-up ticket. The other `/api/resume` callers assert `{ ok: true }` or call the handler directly, so they are not affected.
- [Tests] The Tests section names a new test for bootstrap-collect-run, but no step adds it, and its check method cannot work as written. — Plan Tests ("`git -C <repo> remote get-url origin` before the bare origin is set"); `test/bootstrap-collect-run.test.mjs:141` sets the bare origin inside setup(), so a test never sees the earlier value. — Suggestion: add the test to Step 4. Read the clone source from the HEAD reflog of the test repo: the oldest entry of `git -C <repo> reflog show --format=%gs HEAD` is `clone: from <source>`. Assert that the source is the fixture path and not ROOT.
- [Not verified] A `--no-local` clone of a linked worktree path. — Pipeline runs use ROOT = `../worktrees/claude-config/<slug>`, where `.git` is a file. `git upload-pack` normally accepts a gitfile and advertises the worktree's HEAD, but this review did not run it. The first test run of Step 10 in the run's worktree proves it. The fixture has only its HEAD branch, and the test clone then has fewer stale `origin/*` refs than a clone of ROOT. collect-run.mjs reads only `origin/<base>` and the collector branch after it fetches from the bare origin (`collect-run.mjs:413`, `:587-588`), so this is fine.
- [Not verified] The run-output facts for #399 (the subtest failed after 401 ms with ENOTEMPTY in the Codex run) and #379 (which three tests flaked; the ticket names `worker.test.mjs:901`, which today falls in "stop() during a measure …", `:879-900`). — This review cannot read those run outputs. The code paths that the plan describes do exist: `cleanup()` at `:91-94` has no retries, and the tick at `worker.mjs:766-781` awaits `sample()` (ps) before it computes `silentMs`.
- [Discrepancy] The plan says the load tool has no allow rule, but it has one. — `.claude/settings.json:57` has `"Bash(node scripts/test-cost.mjs*)"`. — The plan's sentence "scripts/test-cost.mjs has no allow rule for a run" is false. The reason not to use it can stay (AGENTS.md marks the stage tool as hand-run, and a load run spends test-line time), but correct the sentence.
- [Restart rule] `apps/dashboard/features/watcher/watcher-tickets.test.mjs` is a file under `apps/dashboard/features/`. — Root AGENTS.md hard rule "Restart after dashboard changes". — A test file is not served, so no restart is needed. Say that in Hard rules ("the only file under features/ is a test file, which the service does not load"), or list `npm run restart` under Open items to stay literal.

### Nits

- readProgress() is in `apps/test-worker/job-status.mjs:46`, not in worker.mjs. It ignores plain lines (only ✔, ✖, ﹣, `ok N`, `not ok N` and `ℹ`/`#` totals count), and the gate lines come after `✖ failing tests:` (inSummary), so any short plain text is safe.
- Step 9's "move the until() helper up" is not needed for correctness. worker.test.mjs has no top-level await, so the whole module runs (and `until` at `:1142` and `sleep` at `:918` are set) before node:test starts the first test function. The move is fine for reading. Note that this `until()` gives a boolean and does not throw, so each new wait needs `assert.ok(await until(…), all.join('\n'))`.
- Steps 2 and 7 (the hand copies): add the check of the earlier plan, `cmp <template> .claude/scripts/<file>` (prints nothing). Both pairs are byte-identical today (checked with `cmp`).
- "the 38 MB raw copy": the plan gives no command for this number. `git count-objects -vH` gives size-pack 37.34 MiB and 15.50 MiB of loose objects, so the number is right; name the command.
- Step 9, "a done answered 410 …": `all` must be declared before `coordinator({ done })` so the handler can read it. That is the reverse of today's order at `:1025-1027`.

### Edge cases the plan should address

- A failed `until()` in a gated worker test or in the held-done test: the job must still end (a `finally` writes `end`, and the held answer has a timeout). Otherwise one assert failure costs 10 minutes and hides the real message.
- The check-slot "signal" test fails before the SIGTERM: the fake part-1 process and the trap grandchild are still alive. Kill both and wait for both before cleanup().
- In the worker "two workers" test, a child that crashes before it prints: the parent wait must time out with an assert and end both stdins in a `finally`, so no child is left waiting on stdin.
- A resume retry while the earlier launcher is still 'starting': the plan handles this (a 409 starts nothing, `routes.mjs:155-158`). Name it in Tests: if a second launch did start, the engine log would have a fourth line, so the test would catch a double start.
- The bootstrap-collect fixture when the first setup() call throws while it makes the fixture: the next test must not reuse a half-made fixture (set the fixture path only after the clone succeeds).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; Step 5 resume count wrong; readProgress lives in job-status.mjs; test-cost allow claim wrong)
- [x] Reference implementation mirrored, deviations justified (RM_RETRY, watcher until(), earlier stale-tests plan)
- [x] Breaking changes for changed symbols listed (consumer search done: CORE_SELFTESTS only in test-line-guard.mjs and test/test-line-guard.test.mjs; coordinator()/FAKE_SUITE are test helpers)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap lists no open decisions; worker siblings deferred to #420)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [ ] Restart after dashboard changes respected (a features/ test file changes; say why no restart, or list it)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (Ana Example, example.test)
- [x] Global rules affect every project respected (template changes are generic)
- [x] Never stop processes by name respected (pid and child handle only)
- [x] Tests for logic changes respected (CORE_SELFTESTS proven by the existing failing test)
- [x] Docs: current state only respected (changelog entry only)
- [x] Contracts respected (labels taken from ENGINE_VALUE_LABELS)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at settings.json:38, `Bash(node .claude/scripts/changelog-validate.mjs*)` at :53; no deny rule matches; no bare test runner)

```
Update the plan at .plans/20261220-102601-main-stays-green.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 9, rewrite the bullet "a done that the coordinator never accepts …": do not hold the first done answer (a held answer uses up the doneMaxMs window, so the loop returns after 1 call). Keep the answer immediate and widen the window, for example doneMaxMs: 2000 with the fixture doneRetryMs 100, so a second call needs only one request faster than about 1.9 s. (evidence: apps/test-worker/worker.mjs sendDone(), "if (Date.now() + doneRetryMs > until) return status"; apps/test-worker/test/worker.test.mjs:389; worker-helpers.mjs:128)

SHOULD FIX:
1. In Steps 8 and 9, give each gated worker test a finally that writes quiet and end, give FAKE_GATE_DIR a maximum wait inside FAKE_SUITE (for example 30 s), and give the held done promise of "a done answered 410 …" a timeout (for example 500 after 10 s), so a failed assert cannot hang the test until the 600 s timeout. (evidence: worker-helpers.mjs FAKE_SUITE; package.json --test-timeout=600000)
2. In Step 6(c), use a wait that catches the missing file: until(() => { try { return readTicket(r, 2).state === 'wait'; } catch { return false; } }, 15000, 'part 2 waits'). readTicket() throws ENOENT, and until() does not catch. (evidence: check-slot.selftest.mjs:107-113, :135)
3. In Step 6(b), in the finally of "signal while one part runs and one waits", also kill the pid in r.pids/fake-1.pid when it exists, await w.exit with a short bound, and wait until the grandchild and fake-1 no longer run (running()) before cleanup(). (evidence: check-slot.selftest.mjs:1438, :1454)
4. In Step 5, correct the count: "the 2 resumes of 'engine per step: …' (:56, :65) and the resume of 'cross-repo tickets: a launch and a resume …' (:26)". (evidence: apps/dashboard/features/watcher/watcher-tickets.test.mjs:26, :56, :65)
5. Apply the same until(… .ok …) resume change to apps/dashboard/features/sprints/watcher-sprints.test.mjs:208 (a resume right after a launch, answer ignored), or name it under Outside this plan with a follow-up ticket. (evidence: watcher-sprints.test.mjs:202-208; features/launch/routes.mjs:158)
6. Add the new bootstrap-collect-run test to Step 4, and check the clone source with the oldest HEAD reflog entry (git -C <repo> reflog show --format=%gs HEAD gives "clone: from <source>"): it must be the fixture path, not ROOT. The plan's method does not work because setup() sets the bare origin itself. (evidence: test/bootstrap-collect-run.test.mjs:141)
7. Correct the Tests sentence about scripts/test-cost.mjs: it has an allow rule. Keep a different reason for running no load test. (evidence: .claude/settings.json:57)
8. In Hard rules, say that the only file under apps/dashboard/features/ is a test file, which the service does not load, so no restart is needed, or list npm run restart under Open items. (evidence: AGENTS.md hard rule "Restart after dashboard changes")

ADD THESE EDGE CASES:
- A failed until() in a gated worker test or in the held-done test still ends the job (finally writes end; the held answer has a timeout).
- The check-slot signal test fails before the SIGTERM: kill and wait for fake-1 and the trap grandchild before cleanup().
- A child of "two workers …" that crashes before it prints: the wait times out with an assert, and a finally ends both stdins.
- A second launch from a resume retry would add a fourth engine log line; the test asserts exactly 3.
- The first setup() call fails while it makes the fixture: set the fixture path only after the clone succeeds.

Do not change anything the validation did not flag.
```

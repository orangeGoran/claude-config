**Validation round:** 2

## Plan validation: 20261216-102609-worker-job-status-terminal.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan and mostly correct: the tick race guard (`st.ended`, the phase and child taken before the `ps` wait), the outcome set where the job line is said, per-field totals in `countsOf()`, sequential chunk reads with a `StringDecoder`, the `inSummary` reset, `mark('done')` at the start of `finish()`, the separate try blocks of `fileLog()`, and the warm-folders tests. Two new blocking items remain. First, the "now" files rule gives wrong data for this repo's own `npm test`. Second, the new command test fails on the Linux test worker.

### Blocking issues

- [Edge cases / wrong data] The "now" files rule collects every `.test.*` argument of every process in the tree. In this repo the runner's parent process holds all test files. — `package.json:9` (`"test": "node --test --test-timeout=600000 apps/*/test/*.test.mjs test/*.test.mjs apps/dashboard/features/*/*.test.mjs"`), `.claude/bootstrap.json:99` (`"test": "npm test"`); plan Step 1 `treeOf()` (line 118) and Decision line 57. — npm runs the script through `sh -c`. The `sh` process's args hold the literal globs (`apps/*/test/*.test.mjs` ends in `.test.mjs`). The `node --test` parent gets the glob-expanded list of all test files. In pid order these come first, so every status line of a `full` job says `now apps/*/test/*.test.mjs, test/*.test.mjs (+150)` or the first two files of the whole suite. It never shows the file that runs now, so the Goal example (`now apps/dashboard/test/state.test.mjs (+3)`) cannot come out. The `treeOf()` unit test (line 151) puts the file only on the grandchild, so it does not catch this. — Fix: in `treeOf()`, take the file of a process only when it has exactly one test-file argument and no argument with `*`. A process with 2 or more test-file arguments is a runner parent; a process with a glob is a shell wrapper; skip both. Add to the unit test a parent `node --test a.test.mjs b.test.mjs c.test.mjs` and an `sh -c node --test apps/*/test/*.test.mjs` line above the one-file children, and assert that `files` holds only the children's files.
- [Tests] The new command test (plan line 170) runs a job with no `os`. On Linux, `main()` refuses it. — `worker.mjs:616` (`if (job.os !== 'any' && platform !== 'darwin') { await finish({ refused: REFUSED.os }); return; }`), `main()` passes no `platform` (`worker.mjs:934`, so `process.platform`), `worker-helpers.mjs:124` (`fx.job()` sets no `os`). `worker.test.mjs` has no `test-worker: macos-only` mark (lines 1–13). The Linux PC is a test worker (`docs/roadmap.md:44`, plan 3 built). — On the Linux worker the job ends `refused (needs macos)` with no step and no `done exit 0` line, so the test fails there. — Fix: the job that the fake coordinator's `next` hands out gets `os: 'any'` (for example `job(shas.main, { os: 'any' })`).

### Non-blocking concerns

- [Edge cases] The tick prints `status` lines in the phases `wait` and `done` too. — Plan Steps 4, 6 and 8: `mark('done')` sets `st.phase = 'done'` at the start of `finish()`, and `sendDone()` can retry for up to `doneMaxMs` (120 s, `worker.mjs:332`). — During a slow done the worker prints `status done 30 s · cpu - · mem - · last output 30 s ago`, and after 120 s a no-output WARNING, though no step runs. Waiting in the git chain prints `status wait …`. The plan does not say if this is intended. Suggestion: say it explicitly. For example, no status line in phase `done`, and `wait` stays as a "waits for the git chain" line.
- [Edge cases] The `[check-slot] failing in part i/n (exit c):` trailer repeats the `✖` and `not ok` lines after all part blocks. — `check-slot.mjs:1016-1022` (`printParts()`). — Step 1 clears `inSummary` at any `[check-slot] ` line, so these repeat lines add to `p.fail`. The final counts stay exact only because a `ℹ fail` / `# fail` total replaces the counted value. A run that ends with no totals (a crash) shows a doubled fail count. Suggestion: a line that starts with `[check-slot] failing in part` sets `inSummary`, and only the other `[check-slot] ` lines clear it. Add this trailer to the two-block unit test (line 147), because the real wrapper output has it.
- [Tests] The submodule step test needs `FILE_ENV`. — `warm-folders.test.mjs:12` and `:466` (the existing submodule test passes `env: { ...FILE_ENV, … }`). — Without it, the file-URL submodule update fails (`protocol.file.allow`), the job is refused `submodules failed`, and no `step install` line comes. Suggestion: name `env: { ...FILE_ENV }` in the `shas.subA` case of plan line 168.
- [Tests] The first worker test runs with the real `ps`, so its summary also has `· peak cpu N%, mem X` (Step 1 `summaryText()`, `peak.rssKb > 0`). — Plan line 161 quotes the summary up to `0 skipped`. — An exact or `$`-anchored match fails. Suggestion: say that the match ends at `0 skipped` with no end anchor, or give that test a `ps` hook that returns `''`.
- [Tests] The order "step lines before the done line" in the first test needs `log` and `progress` in one array. — Plan line 161 names only "a progress array", but the done line goes to `log`. — Suggestion: push both sinks into one array, as plan line 165 does.
- [Tests] The WARNING timing is tight. — Plan line 161: `FAKE_SLEEP=600`, `silentWarnMs: 300`, `statusMs: 100`. `st.lastOut` is set at the drain tick, up to 100 ms after the write. — So the first WARNING tick can come as late as about 500 ms into a 600 ms sleep. When the test line is busy, timer drift can push it past the end of the sleep (a flaky test). Suggestion: `FAKE_SLEEP=1500`.
- [Tests] The delayed-`ps` test (line 163) does not make sure that a tick waits for `ps` while the job ends. — With `statusMs: 50` and a fixed 300 ms delay, the job can end between two ticks. Then the test passes without testing the guard (it cannot fail by mistake). Suggestion: the hook waits on a promise that the test resolves only after `runJob()` resolves. Then a tick that started in phase `test` always comes back after the end.
- [Edge cases] The `drain()` loop has no exit for a read that gives 0 bytes while `next < size` (Step 6, `readFrom()` Step 1). — Suggestion: stop the loop when `bytes.length === 0`.
- [Edge cases] In the setup phases `drain()` reads all new bytes of the setup log every tick, only to drop them (Step 6). A large install log means many 1 MB reads. — Suggestion: outside phase `test`, compare the file size only (a `statSync`).
- [Scope / merge] The worker-speed-score plan adds `--bench off` to every `spawn(process.execPath, [WORKER, …])` in the worker tests. — `.plans/20261216-100659-worker-speed-score.md:137`. — When that plan merges first, the new command test of this plan starts a speed measure. Suggestion: extend the Context merge note (line 35): the new command test gets `--bench off` when the speed plan is on `main`.

### Edge cases the plan should address

- A runner parent process with many test-file arguments, and a shell wrapper whose args hold a glob. Without this, the "now" part shows the suite list, not the running file.
- A job with no `os` on a Linux test worker in the command test.
- Status ticks during a done that retries for up to 120 s (phase `done`).
- The `[check-slot] failing in part` repeat lines after the part blocks.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`worker.mjs` 949 lines; `onStep`, `submodulesIn`, `installIn`, `takeFolder`, `applyPatch`, `finish`, `say`, `jobText`, `tailOf`, `setupLogOf`; `fixture().worker()` `...over`, `job(origin, sha, over)` wrapped as `job(sha, over)` in both test files, `coordinator({ done })`; `shas.red`, `shas.main`, `shas.a`, `shas.sameDeps`, `shas.subA`, `shas.failing`; the "the command: --budget 6 …" test; the "The worker command" and "The job lines" bullets of `docs/plans-dashboard.md`; "## Parent plans" and the "Test workers" item of `docs/roadmap.md`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `book.test.mjs` imports only `POLL_TIMEOUT_MS`, `BACKOFF_MS`)
- [x] Wiring & registration matches the code (the test glob `apps/*/test/*.test.mjs` covers the new test file)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [x] Restart after dashboard changes respected (the dashboard imports no worker code that changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the command test fails on Linux; the `treeOf()` test does not cover a runner parent)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261216-102609-worker-job-status-terminal.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the "now" files rule (Decision "The current test files…" and Step 1 treeOf()): take the test file of a process only when that process has exactly one test-file argument and no argument with "*". Skip a runner parent with 2 or more test-file arguments and a shell wrapper with a glob. Extend the treeOf() unit test with a parent "node --test a.test.mjs b.test.mjs c.test.mjs" and an "sh -c node --test apps/*/test/*.test.mjs" line above one-file children, and assert that files holds only the children's files. (evidence: package.json:9 "node --test … apps/*/test/*.test.mjs …" runs through sh and expands the glob; .claude/bootstrap.json:99 "npm test")
2. In the command test (Tests, "The command: spawn worker.mjs …"), give the job that next hands out os: 'any' (for example job(shas.main, { os: 'any' })), so the test also passes on the Linux test worker. (evidence: worker.mjs:616 refuses a job whose os is not 'any' when platform is not darwin; worker-helpers.mjs:124 sets no os; worker.test.mjs has no macos-only mark)

SHOULD FIX:
1. Say what the tick prints in the phases wait and done, for example no status line in phase done while sendDone() retries for up to 120 s. (evidence: worker.mjs:332 doneMaxMs = 120000; plan Step 8 mark('done') at the start of finish())
2. In readProgress(), let a line that starts with "[check-slot] failing in part" set inSummary, and let only the other "[check-slot] " lines clear it. Add that trailer to the two-block unit test. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1016-1022)
3. In the shas.subA case of the warm-folders tests, pass env: { ...FILE_ENV }. (evidence: apps/test-worker/test/warm-folders.test.mjs:12 and :466)
4. In the first worker test, match the summary up to "0 skipped" with no end anchor (the real ps adds a peak part), and push log and progress into one array for the order check. (evidence: plan Step 1 summaryText() peak part; plan Tests line 161)
5. Raise FAKE_SLEEP of the first worker test to 1500, so the WARNING tick always comes before the sleep ends. (evidence: plan Tests line 161, statusMs 100 and silentWarnMs 300 against a 600 ms sleep)
6. Make the delayed-ps test deterministic: the ps hook waits on a promise that the test resolves only after runJob() resolves. (evidence: plan Tests line 163)
7. In drain(), stop the loop when a read gives 0 bytes; outside phase test, compare only the file size. (evidence: plan Step 6)
8. Extend the Context merge note: the new command test gets --bench off when .plans/20261216-100659-worker-speed-score.md is on main first. (evidence: .plans/20261216-100659-worker-speed-score.md:137)

ADD THESE EDGE CASES:
- A runner parent with many test-file arguments, and a shell wrapper with a glob, in the ps tree.
- A job with no os on a Linux test worker (the command test).
- Status ticks while a done retries for up to 120 s.
- The "[check-slot] failing in part" repeat lines after the part blocks.

Do not change anything the validation did not flag.
```

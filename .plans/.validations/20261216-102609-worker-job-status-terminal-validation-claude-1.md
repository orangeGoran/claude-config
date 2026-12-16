**Validation round:** 1

## Plan validation: 20261216-102609-worker-job-status-terminal.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests / fixture] The first end-to-end test cannot pass as written. It expects "at least one `status test` line with `tests 3 passed, 1 failed`" while the fake suite sleeps. But the job of the fixture runs a 3-shard suite in one wrapper, so check-slot sends every shard's output to a temp file and prints it only after all shards end. — evidence: `apps/test-worker/test/worker-helpers.mjs:92` (the default answers are `answersOf({ shards: 3 })`); `worker-helpers.mjs:124` (`job()` sets `parts: 1`); `apps/test-worker/worker.mjs:676-677` (the worker sets CHECK_SLOT_PART only when `job.parts > 1`); `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1112-1113` (no CHECK_SLOT_PART means `s.shards` parts) and `:1143`, `:1149-1153` (`n > 1` writes each part to `shard-<i>.log`). — Why it breaks: during FAKE_SLEEP the job's `.out` file holds only the check-slot header. The counts stay 0 until the child exits, and then step 7 calls `mark('done')`, so no `status test` line ever shows `3 passed, 1 failed`. The summary assertion `3 passed, 1 failed, 0 skipped` passes only by chance: the last of the three `ℹ pass 3` blocks overwrites the totals, while the real total is 9/3. — Fix: run these status tests with a job that prints live. Either `job(shas.red, { part: 1, parts: 3 })` (CHECK_SLOT_PART=1/3, as the test at `worker.test.mjs:657-664` does) or a new commit with `answersOf()` (no shards) and exit code 1. Say which one in the Tests section.
- [Edge case: race across an async step] A status tick that is in flight when the job ends prints after the summary line, with phase `done`. — evidence: plan step 6 (`tick()` awaits `ps()` and only then calls `report(statusText({ phase: st.phase, … }))`). The only guard is "returns at once while a tick runs or the job is stopped". `clearInterval` in `finally` (`worker.mjs:704-705`) does not cancel a tick that already runs. — Why it breaks: the real `psList()` (`ps -A`) takes tens of ms, and the tests use `statusMs: 100`. A tick that starts just before the check-slot child exits resolves after the done and summary lines, so a `status done …` line comes after `summary`. That breaks the order rule in step 8 ("the summary after it") and makes the test assertion "one last `summary …` line" flaky. — Fix: add a flag such as `st.ended = true`, set before the summary `report()`. After the `await ps()`, skip the report when `st.ended` is set or `st.phase === 'done'`. Add a unit or worker assertion that no status line comes after the summary line.

### Non-blocking concerns

- [Discrepancy] Decision "A run with several parts in one wrapper (a `one` run with several path parts)" names only `one`. A `full`/`e2e` job with `parts: 1` on a sharded suite (the fixture case above) also prints at the end. In real use, `check-slot.mjs:1535` sends sharded suites as `parts: p.shards`, so CHECK_SLOT_PART is set. Name both cases in the decision and in the docs bullet.
- [Wrong data in an edge case] `readProgress()` keeps `inSummary` true after the first `✖ failing tests:` and never resets it. The totals take the last `ℹ pass N` block. So a run whose output holds several node:test blocks (several parts in one wrapper, `printParts()` at `check-slot.mjs:1008-1024`) counts nothing after the first failure block, and its summary shows the last block's totals only. Suggestion: reset `inSummary` on a `[check-slot] shard <i>/<n> exit` line or on a new `✔`/`ok` line after the summary, and add the totals of each block (when a `pass` total comes again, sum it).
- [Ambiguity → wrong outcome] Step 8: "In `finish()` set `st.outcome` to the same text as the job line". `finish()` returns early for `j.lost`/`j.stopped` and for a 404/410 done (`worker.mjs:603-605`). If `st.outcome` is set before those returns, a lost job's summary says `done exit 0`. Say: set `st.outcome` only next to `say(text)` (`worker.mjs:609`), and decide whether the `; not sent (…)` suffix goes in the outcome.
- [Order claim] "the step lines come before the done line" holds only for the done path (step 7). For a refusal after a step started (`commit not on origin` after `mark('fetch')`, `install failed` after `mark('install')`), the open step closes in `finally`, after the `refused (…)` line. Suggestion: call `mark('done')` at the start of `finish()`, or state the order for refusals. No test covers a refusal after a step.
- [readFrom/readProgress] When one tick finds more than `READ_MAX` new bytes, `readFrom()` gives only the last 1 MB. `readProgress()` then joins the old `p.rest` with a line that starts mid-way. Reset `p.rest` (and drop the first partial line) when bytes were skipped.
- [fileLog] Step 1: "renames `file` … then appends; a file error is ignored". If the whole body is in one try, a failed rename (for example ENOENT on a missing file with a first line larger than `maxBytes`) also skips the append. Rename only when the file exists, and keep the append in its own try.
- [Tests vague] Harness constraints say "one test runs with the real `psList()` and checks only that a status line has `cpu <digits>%`". No test in the end-to-end list is that test. Name it (for example: the first test asserts `cpu \d+%` on one `status test` line).
- [Test race] The command test sends SIGTERM as soon as `c.calls.done` has 1 item. The fake records the done before it answers (`worker-helpers.mjs:147`). The worker logs `done exit` and `summary` only after the 200 arrives (`worker.mjs:601-609`). A SIGTERM in that gap makes `stopJob()` set `j.stopped`, and `finish()` then logs nothing (`worker.mjs:603`). Wait until `worker.log` contains `summary` before the SIGTERM.
- [ps] `ps -A -o pid=,ppid=,pcpu=,rss=,args=` works on macOS (checked here with `-p 1`: `1 0 1.0 20672 /sbin/launchd`). Linux was not verified in this review. Consider `-ww`, so that no ps version cuts `args` to the terminal width. The file split on spaces breaks a path that has a space (acceptable; say so). A relative test path in the args is shown as it is, which is correct.
- [ps on a stripped PATH] `warm-folders.test.mjs:624` runs the worker with `PATH=[bin, nodeDir]`, so `ps` is not found there. `psList()` gives '' and the status shows `cpu -`. That is fine, but say it in step 2 (or use `/bin/ps`, which both macOS and common Linux have).
- [Shared file] `.plans/20261216-100659-worker-speed-score.md` also changes `makeWorker()` options and `main()` of `apps/test-worker/worker.mjs`. The two plans can run in parallel, but expect a merge in the option list and `main()`.
- [Test strength] The `log` stays-2-lines assertion and the "no step line" part of the refused test pass without the feature (they are regression guards). The progress assertions do fail without the feature, so the set is strong enough.

### Edge cases the plan should address

- A tick in flight at the job end (blocking issue 2): no status line after the summary.
- A job lost through a 404/410 on done: the summary outcome is `lost`, not `done exit …`.
- A refusal after a setup step: the step line comes before the refused line (or the plan states the order), and the summary has the steps.
- Output growth of more than 1 MB between two ticks (FAKE_BIG prints 2 MB): the counts must not join a partial line.
- Several node:test summary blocks in one output: the counts and totals.
- Two jobs at the same time: each job has its own `st` and ticker, and there is one `ps` call per job per tick (fine; say it).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`runJob`, `finish`, `onStep`, `submodulesIn`, `installIn`, `takeFolder`, `applyPatch`, `main`, `jobText`, `makeWorker` options, `fixture().worker` with `...over`, `FAKE_SUITE`, `coordinator()`, `runPart()`, `failLines()`; `worker.mjs` is 949 lines)
- [x] Reference implementation mirrored, deviations justified (the new `job-status.mjs` is justified)
- [x] Breaking changes for changed symbols listed (consumer search done: `makeWorker` only in worker-helpers; `book.test.mjs` imports only constants; `onStep` is internal)
- [x] Wiring & registration matches the code (the npm test glob `apps/*/test/*.test.mjs` picks up the new test)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope (no HTTP change; the worker tests have the fixture flaw above)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; all three test files are in the test line)

```
Update the plan at .plans/20261216-102609-worker-job-status-terminal.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the status end-to-end tests use a job whose output is live: the default fixture commit has 3 shards and job() sets parts 1, so check-slot writes each shard to a temp file and prints it only at the end; no "status test … tests 3 passed, 1 failed" line can show during FAKE_SLEEP, and the summary totals are only the last shard's. Use job(shas.red, { part: 1, parts: 3 }) (CHECK_SLOT_PART) or a new commit with answersOf() and exit code 1, and say which. (evidence: apps/test-worker/test/worker-helpers.mjs:92, :124; apps/test-worker/worker.mjs:676-677; check-slot.mjs:1112-1113, :1143, :1149-1153)
2. Guard the status tick against a job that ended while the tick awaited ps(): set st.ended before the summary report and skip the status report after the await when st.ended is set or st.phase is 'done'; add an assertion that no status line comes after the summary line. (evidence: plan step 6; apps/test-worker/worker.mjs:704-705 clearInterval does not cancel a running tick)

SHOULD FIX:
1. In the decision about several parts in one wrapper, name also a full/e2e job with parts 1 on a sharded suite, not only a one run with several path parts. (evidence: check-slot.mjs:1112-1113, :1535)
2. Make readProgress() handle several node:test blocks: reset inSummary at a "[check-slot] shard <i>/<n> exit" line and add the totals of each block. (evidence: check-slot.mjs:1008-1024)
3. Set st.outcome only next to say(text) in finish(); a lost done (404/410) gives the outcome 'lost'. Decide whether "; not sent (…)" goes in the outcome. (evidence: apps/test-worker/worker.mjs:603-609)
4. State the order for a refusal after a step started, or call mark('done') at the start of finish(), so the step line comes before the refused line. (evidence: apps/test-worker/worker.mjs:628-629, :665-669)
5. When readFrom() skips bytes (more than READ_MAX new bytes), reset p.rest and drop the first partial line. (evidence: plan step 1 readFrom/readProgress)
6. In fileLog(), rename only when the file exists, and keep the append in its own try, so that a failed rename does not drop the line. (evidence: plan step 1 fileLog)
7. Name the worker test that uses the real psList() and asserts "cpu \d+%". (evidence: plan Harness constraints)
8. In the command test, wait until worker.log has the summary line before the SIGTERM. A SIGTERM between the recorded done and its 200 answer stops the job, and then there is no done line. (evidence: worker-helpers.mjs:147; apps/test-worker/worker.mjs:601-609)
9. Consider ps -ww (no cut of args) and say that a missing ps gives "cpu -". (evidence: apps/test-worker/test/warm-folders.test.mjs:624 runs with a PATH that has no /bin)

ADD THESE EDGE CASES:
- A tick in flight at the job end prints no status line after the summary.
- A job lost on done (404/410) has the summary outcome lost.
- A refusal after a setup step: the order of its step line and the refused line, and the steps in its summary.
- More than 1 MB of new output between two ticks.
- Several node:test summary blocks in one output.

Do not change anything the validation did not flag.
```

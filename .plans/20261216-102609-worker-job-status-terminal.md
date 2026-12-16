# Plan: the test worker prints status, step and summary lines of a running job

- **Base**: main
- **Parent**: `.plans/20261216-102608-worker-job-status-parent.md`
- **Tickets**: #344
- **Sprint**: test-workers
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

While a job runs, the test worker prints what the job does, on its terminal and in its own log file, so the owner on the Mac mini sees if a job is stuck, how much CPU and memory it uses, which test files run now and how far it is. This is plan 1 of the parent plan (terminal and log file first; the dashboard view is plan 2).

Example, end to end: the worker `mini` gets the job `100-7-1` (claude-config `e4f5a6b`, `full`). It prints:

```
test worker mini: 2026-12-16 10:30:00 job 100-7-1 got job claude-config e4f5a6b full
test worker mini: 2026-12-16 10:30:02 job 100-7-1 step fetch 2.1 s
test worker mini: 2026-12-16 10:30:03 job 100-7-1 step checkout 0.4 s
test worker mini: 2026-12-16 10:30:30 job 100-7-1 status test 30 s · cpu 388% · mem 1.2 GB · 11 procs · tests 41 passed, 0 failed · now apps/dashboard/test/state.test.mjs (+3) · last output 1 s ago
test worker mini: 2026-12-16 10:33:00 job 100-7-1 status test 180 s · cpu 2% · mem 310 MB · 3 procs · tests 233 passed, 1 failed · now apps/test-worker/test/worker.test.mjs · WARNING: no output for 135 s
test worker mini: 2026-12-16 10:35:12 job 100-7-1 step test 309.0 s
test worker mini: 2026-12-16 10:35:12 job 100-7-1 done exit 1 in 312 s
test worker mini: 2026-12-16 10:35:12 job 100-7-1 summary done exit 1 in 312 s · steps fetch 2.1 s, checkout 0.4 s, test 309.0 s · tests 410 passed, 1 failed, 3 skipped · peak cpu 780%, mem 3.1 GB
```

The same lines go to `~/.cache/claude-test-worker/logs/worker.log`.

## Context

- Parent plan sections: Plans (plan 1), Decisions taken for the owner.
- Sprint parent: `.plans/20261213-231135-test-workers-parent.md` (the worker app, the job lines of plan 7, the warm folders and setup log of plan 6).
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: the status in Shipyard (plan 2); a stop of a silent job (parent, Open decisions).
- Old data: none. The plan adds a new log file and new lines; it reads no stored data.
- Merge: `.plans/20261216-100659-worker-speed-score.md` also changes the options of `makeWorker()` and `main()` in `apps/test-worker/worker.mjs`; the plan that merges second runs `/merge-parent` and keeps both sets of options. When that plan merges first, the new command test of this plan also passes `--bench off` (that plan's new option).

## Research (what comparable agents show while a job runs)

- GitLab Runner: named sections with a start and end Unix time per job step (`section_start` / `section_end`), so each step shows its duration. → the step lines. Source: https://docs.gitlab.com/ci/jobs/job_logs
- Buildkite agent: log groups (`---`) per step, a time stamp on each log line; Datadog turns each group into a step with its duration. → the step lines and the time stamp of every line. Source: https://buildkite.com/docs/builds/managing-log-output
- CircleCI: `no_output_timeout`, default 10 min with no output, then the step stops. → the "no output for N s" warning (here only a warning). Source: https://support.circleci.com/hc/en-us/articles/360045268074
- Travis CI: "No output has been received in the last 10m0s, this potentially indicates a stalled build". → the same warning text style. Source: https://issues.apache.org/jira/browse/AVRO-2390 (a quoted build log)
- Bazel: "Still waiting for N jobs to complete" progress lines; CI configs set `--show_progress_rate_limit=60` "to show that the build isn't stuck, but not so often that we produce a long log file". → the periodic status line and its interval. Source: https://bazel.googlesource.com/bazel/+/HEAD/src/test/shell/integration/progress_reporting_test.sh and https://opensecura.googlesource.com/3p/lowrisc/opentitan/+/refs/heads/master/ci/.bazelrc
- GitHub Actions self-hosted runner: one `Worker_*.log` per job in `_diag`. → one worker log file. Source: https://docs.github.com/en/enterprise-server@3.3/actions/hosting-your-own-runners/monitoring-and-troubleshooting-self-hosted-runners
- node:test reporters: the `spec` reporter prints `✔` / `✖` per test and `ℹ pass N` / `ℹ fail N` totals; the `tap` reporter prints `ok N` / `not ok N` and `# pass N`; the events `test:pass`, `test:fail`. → the test counts. Source: https://nodejs.org/download/release/v22.4.1/docs/api/test.html
- vitest default reporter: a running summary at the bottom (`Test Files 2 passed (4)`, `Tests 10 passed | 3 skipped`, `Duration`) and the files that run now with `3/5`. → the counts and the "now <file>" part. Source: https://vitest.dev/guide/reporters

Chosen small set: one status line per job every 30 s (phase, elapsed time, CPU, memory, process count, test counts, the test files that run now, the time since the last output, a warning after 120 s with no output), one step line per setup step with its time, one summary line per job, and one rotated log file. Not taken: collapsible groups and ANSI codes (a plain terminal and a plain file), a stop on silence (the parent keeps it open), an ETA (the worker has no history of the suite).

## Decisions taken for the owner

- **Terminal and log file only in this plan; Shipyard in plan 2.** — The owner's first need is the Mac mini terminal; the beat and drawer change touches the coordinator and the page, and ships on its own.
- **The new lines go to a separate sink (`progress`), the job lines stay on `log` unchanged.** — The docs and the existing tests read the job lines (`got job`, `done exit …`, `refused (…)`, `lost (…)`, `stopped`, `again; already running`); a separate sink keeps their text and count. The command (`main()`) sends both sinks to the terminal and the log file.
- **Status every 30 s, the warning after 120 s with no output, only a warning.** — See the research: Bazel 60 s, CircleCI and Travis 10 min; the worker stops nothing.
- **"Output" is the growth of the job's output file (test phase) or of the setup log (submodules, install).** — The worker already sends these to files (`<home>/jobs/<id>.out`, `<home>/logs/<key>-<n>-setup.log`), so it reads their size and new bytes; the child stdio does not change. The start of a new phase counts as output.
- **CPU and memory come from one `ps -A -ww -o pid=,ppid=,pcpu=,rss=,args=` call per tick (`-ww`: the full command line, so a long test path is not cut; a missing or failing `ps` gives `cpu - · mem -`), summed over the process tree of the job child.** — Works on macOS and Linux with no dependency (check-slot.mjs already calls `ps`); a tree walk by parent pid, because check-slot.mjs starts its test children in their own process groups. On Linux `pcpu` is the average since each process started; the line says `cpu`, not "now".
- **The current test files come from the same `ps` output: a process in the tree with exactly one argument that ends in `.test.<js|mjs|cjs|ts|mts|cts>` and no argument with `*` gives that file, shown relative to the job folder, at most 2 names and `(+N)`.** — node:test runs each test file in its own child process with the file path as an argument; the spec reporter of Node 22+ prints no file names, so the output does not tell the file. The `sh -c` of `npm test` carries the globs and the `node --test` parent carries the whole file list: the one-file rule skips both. A test path with a space is not found (the arguments are split on spaces); the repos of the workers have no such paths.
- **Status lines also show in the phases `wait` (the job waits for the git work of another job of the same repo) and `done` (the done request, retried for up to 2 min).** — Both can take long, and the owner sees that the job is still alive.
- **Test counts from the output lines: `✔` passed, `✖` failed, `﹣` skipped (spec), `ok N` / `not ok N` (tap, `# SKIP` skipped); the final totals `ℹ pass N` / `# pass N`, `ℹ fail N`, `ℹ skipped N` replace the counts of their own part, each one on its own (a total that did not come keeps the counted value of that part); the counts of the parts are added.** — While the run goes, the counts also count a passed `describe` block; the final totals are exact. A part starts at the line `[check-slot] shard <i>/<n> exit <code>` (check-slot.mjs `printParts()`). Lines after `✖ failing tests:` (the repeat list of the spec reporter) and after `[check-slot] failing in part …` (the repeat list of the wrapper) do not count, until the next part start line.
- **The output is read in order, with no gap.** — Each tick reads all new bytes from the last offset in chunks of at most 1 MB, and the parser keeps a UTF-8 decoder (`node:string_decoder`), so a character cut between two reads is not lost and the final counts are exact. A read that gives no bytes ends the loop and keeps the offset (the next tick tries again), so a read error never holds the worker.
- **A run with several parts in one wrapper prints its output only at the end**: a `one` run with several path parts, and a `full` or `e2e` job with `parts: 1` on a suite with shards (the worker sets `CHECK_SLOT_PART` only when `job.parts > 1`). Its status shows no counts while it works and the warning can show; the CPU and the "now" files still show. — check-slot.mjs writes each part to its own temp file when it has more than one part (`runPart()`); a worker job with `CHECK_SLOT_PART` runs one part and prints live.
- **A status tick never prints after the end of its job.** — The tick takes the child and the phase before it waits for `ps`; after the wait it drops its result when the job ended (`st.ended`), the phase changed or `j.child` is another child. `finally` sets `st.ended` before the summary.
- **The summary outcome is the job line that the worker printed.** — `finish()` sets it at the same place as the job line (with `; not sent (…)` when the done rule ended with no 200); the lost and stopped paths set `lost` and `stopped`. So a job lost or stopped while its done was in flight never has a `done` summary.
- **The log file: `<home>/logs/worker.log`, before a write that makes it larger than 5 MB it is renamed to `worker.log.1` (an older `.1` is replaced).** — At most about 10 MB; `warmFolders()` deletes only `<key>-<n>-setup.log` names, so it keeps both files. A write error of the file is ignored (the terminal line still shows).
- **No new command option.** — The interval and the warning time are constants with test hooks (`statusMs`, `silentWarnMs`), as `beatMs` is today.

## Hard rules

- **Restart after dashboard changes.** Not touched: the plan changes only `apps/test-worker/` and docs; the dashboard service does not import the worker. The owner restarts the worker on the Mac mini and the PC after the merge (listed under After merge in the changelog note).
- **No npm dependencies.** Only Node built-ins (`node:child_process` `execFile` for `ps`, `node:fs`).
- **Public repo: no private data.** The tests use made-up names (`mini`, `100-7-1`) and temp folders; the docs use the existing example values.
- **Global rules affect every project.** Not touched: no change to the root CLAUDE.md or skills/.
- **Never stop processes by name.** The plan stops no process; the existing stop by group PID stays.
- **Tests for logic changes.** New unit tests in `apps/test-worker/test/job-status.test.mjs`; worker tests in `apps/test-worker/test/worker.test.mjs`.
- **Docs: current state only.** `docs/plans-dashboard.md` gets the new lines and the log file in the "Test workers" section, in ASD-STE100, one line per paragraph.

## Contracts

None. The poll, beat and done requests do not change. The job lines on `log` do not change.

## Reference implementation

- Closest existing pattern: the beat timer and the job lines in `makeWorker()` → `runJob()` of `apps/test-worker/worker.mjs` (`setInterval(beat, beatMs)`, cleared in `finally`; `say()` through `jobText()`), and the pure exported helpers of the same file (`lastBytes()`, `tailOf()`, `stamp()`) with their unit tests in `apps/test-worker/test/worker.test.mjs`.
- Files read end to end: `apps/test-worker/worker.mjs`, `apps/test-worker/test/worker-helpers.mjs` (the `fixture()` worker and the fake suite), the job line tests of `apps/test-worker/test/worker.test.mjs` ("a job of an allowed origin logs got job and done exit…"), `failLines()` and `runPart()` of `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs`.
- Mirror: `beat` timer → the status `tick` timer in `runJob()`; `say()` / `jobText()` → `report()` with the same `jobText()` prefix on the `progress` sink; `tailOf()` (read bytes of a file at an offset) → `readFrom()` in `job-status.mjs`; `failLines()` (line rules for `✖` and `not ok`) → `readProgress()`; `git()` (async `execFile`, never throws) → `psList()`.
- Deviations: the pure helpers go to a new file `apps/test-worker/job-status.mjs`, not into `worker.mjs` — `worker.mjs` has 949 lines (`wc -l apps/test-worker/worker.mjs`) and the parsers and formatters are a unit of their own that plan 2 reuses.

## Affected files

- `apps/test-worker/job-status.mjs` — new: the constants, the progress parser, the process tree reader, the line formatters and the rotated file log.
- `apps/test-worker/worker.mjs` — modified: the phase marks, the status tick, the step and summary lines on the new progress sink, the ps call, and main() writes all lines to the log file too.
- `apps/test-worker/test/job-status.test.mjs` — new: unit tests of the helpers.
- `apps/test-worker/test/worker.test.mjs` — modified: tests of the status, step and summary lines of a real job, and of the log file of the command.
- `apps/test-worker/test/warm-folders.test.mjs` — modified: tests of the install and submodules step lines and of a refusal after a setup step.
- `apps/test-worker/test/worker-helpers.mjs` — modified: the fake suite prints spec-style test lines when FAKE_TESTS is set.
- `docs/plans-dashboard.md` — modified: the "Test workers" section names the new lines and the log file.
- `docs/roadmap.md` — modified: one line that links the parent plan.
- `changelog.d/20261216-test-worker-job-status.yaml` — new: the changelog entry.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| the helpers of `job-status.mjs` | `apps/test-worker/job-status.mjs` | named exports | `apps/test-worker/worker.mjs` (import), the test file | none: the test runs through the glob apps/*/test/*.test.mjs of the npm test script |
| `progress`, `statusMs`, `silentWarnMs`, `ps` options | `makeWorker()` in `apps/test-worker/worker.mjs` | `makeWorker` | `main()` (passes `progress`), `worker-helpers.mjs` `fixture().worker()` (through `...over`) | none |

## Breaking changes

None. `makeWorker()` gets new options with defaults (`progress` defaults to a no-op, so the existing callers and tests get no new lines on `log`). `main()` keeps its signature; its log lines also go to the log file.

## Steps

1. Create `apps/test-worker/job-status.mjs` with a header comment and doc comments (ASD-STE100) and these named exports:
   - `STATUS_MS = 30000`, `SILENT_WARN_MS = 120000`, `LOG_MAX = 5 * 1024 * 1024`, `READ_MAX = 1024 * 1024` (the most new output bytes one tick reads).
   - `newProgress()` → `{ decoder: new StringDecoder('utf8'), rest: '', inSummary: false, parts: [newPart()] }` (`StringDecoder` from `node:string_decoder`); `newPart()` (not exported) → `{ pass: 0, fail: 0, skip: 0, totals: {} }`.
   - `readProgress(p, bytes)`: decodes the Buffer `bytes` with `p.decoder.write()` (a character cut at the end waits for the next call), adds the text to `p.rest`, takes each complete line (a `\r` at the end removed), keeps the last part in `p.rest` (a part longer than 64 KB is dropped: it is no test line); per line, trimmed at the start, with `cur` the last item of `p.parts`: a line `/^\[check-slot\] shard \d+\/\d+ exit \d+$/` pushes a new part when `cur` already has a count or a total (else it keeps `cur`) and clears `inSummary`; `✖ failing tests:` and a line that starts with `[check-slot] failing in part` set `inSummary`; when not `inSummary`: `✔ ` → `cur.pass`, `✖ ` → `cur.fail`, `﹣ ` → `cur.skip`, `/^ok \d+\b/` → pass (skip when the line has `# SKIP`), `/^not ok \d+\b/` → fail; any line `/^(?:ℹ|#) (tests|pass|fail|skipped|cancelled|todo) (\d+)$/` adds `<number>` to `cur.totals[<word>]`. Gives `p`.
   - `countsOf(p)` → `{ pass, fail, skip }`: the sum over `p.parts` of `part.totals.pass ?? part.pass`, `part.totals.fail ?? part.fail` and `part.totals.skipped ?? part.skip` (each value and each part on its own).
   - `readFrom(file, offset, max = READ_MAX)` → `{ bytes, next, size }`: at most `max` bytes (a Buffer) from `offset`, `next` = `offset + bytes.length`, `size` the file size; a missing file or a read error gives an empty Buffer, `next = offset`, `size = offset`; never throws.
   - `readAll(file, offset, onChunk, { max = READ_MAX, read = readFrom } = {})` → the new offset: calls `read(file, offset, max)` in a loop and `onChunk(bytes)` for each chunk with bytes, and moves the offset to `next`; the loop ends when `next >= size` or a read gives no bytes (the offset stays, so the next call tries again). No byte is skipped and the loop never runs without progress.
   - `treeOf(psText, rootPid, folder)` → `null` when `rootPid` is not in the list, else `{ procs, cpu, rssKb, files }`: parses each line as `pid ppid pcpu rss args` (`/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.*)$/`), takes the root and every process whose parent chain reaches it, sums `pcpu` (rounded) and `rss` (KB); for each such process whose arguments (split on spaces) have exactly one argument that ends in `.test.js|.mjs|.cjs|.ts|.mts|.cts` and no argument with `*`, it takes that file, shown as `path.relative(folder, arg)` when the argument is inside `folder`, with no duplicates, in pid order.
   - `bytesText(kb)` → `310 MB` below 1 GB (whole MB), else `1.8 GB` (one decimal).
   - `statusText({ phase, elapsedMs, tree, counts, silentMs, silentWarnMs })` → `status <phase> <s> s · cpu <n>% · mem <bytesText> · <procs> procs` (tree null: `cpu - · mem -`, no procs part) `· tests <pass> passed, <fail> failed` (`, <skip> skipped` only when > 0; the tests part only in phase `test`) `· now <file1>, <file2> (+N)` (only when files) and last `· last output <s> s ago`, or `· WARNING: no output for <s> s` when `silentMs >= silentWarnMs`. Seconds are whole (`Math.round`).
   - `stepText(name, ms)` → `step <name> <s.s> s` (one decimal).
   - `summaryText({ outcome, elapsedMs, steps, counts, peak })` → `summary <outcome> in <s> s · steps <name> <s.s> s, …` (no steps part when empty) `· tests <pass> passed, <fail> failed, <skip> skipped` (only when a test phase ran: `counts` not null) `· peak cpu <n>%, mem <bytesText>` (only when `peak.rssKb > 0`).
   - `fileLog(file, { maxBytes = LOG_MAX, write = (l) => console.error(l) } = {})` → a function `(line)`: calls `write(line)`, then makes the folder of `file` (recursive), and when the file size plus the line bytes + 1 is more than `maxBytes`, renames `file` to `file + '.1'`; then appends `line + '\n'`. The folder, the rename and the append each have their own try: a failed rename does not stop the append, and no file error throws.
2. In `apps/test-worker/worker.mjs` import these helpers from `./job-status.mjs`, and add a module function `psList()`: `execFile('ps', ['-A', '-ww', '-o', 'pid=,ppid=,pcpu=,rss=,args='], { timeout: 5000, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' } })`; resolves the stdout, or '' on an error; never throws.
3. In `makeWorker()` add the options `progress = () => {}`, `statusMs = STATUS_MS`, `silentWarnMs = SILENT_WARN_MS`, `ps = psList`, and add them to its doc comment (the progress sink gets the step, status and summary lines; `log` keeps only the job lines).
4. In `runJob()` add the job state `st = { phase: 'wait', at: started, steps: [], peak: { cpu: 0, rssKb: 0 }, progress: newProgress(), counts: null, src: null, size: 0, lastOut: started, outcome: null }`, `report = (text) => progress(jobText(job.id, text))`, and `mark(name)`: when `st.phase` is not `wait` and not `done`, push `{ name: st.phase, ms: now - st.at }` and `report(stepText(…))`; then set `st.phase = name`, `st.at = now`, `st.lastOut = now`. `mark('done')` closes the current step and starts no new one.
5. Call the marks: `mark('fetch')` inside the setup `serial()` closure before the clone or the fetch; `mark('checkout')` before `takeFolder()`; `mark('patch')` before `applyPatch()`; change `onStep` to `onStep(name)` (it sets `stepStarted` and calls `mark(name)` when `st.phase !== name`), and pass `'submodules'` in `submodulesIn()` and `'install'` in `installIn()` (both call `onStep()` today before a step starts); after the setup log is made set `st.src = logFile`, `st.size = 0`; before the check-slot spawn: `mark('test')`, `st.src = outFile`, `st.size = 0`, `st.counts = { pass: 0, fail: 0, skip: 0 }`.
6. Add the tick in `runJob()`: `const ticker = setInterval(tick, statusMs)` next to the beat timer, cleared in `finally`. Add a helper `drain()` in `runJob()`: when `st.src` is set and the phase is `test`, `st.size = readAll(st.src, st.size, (bytes) => { st.lastOut = now; readProgress(st.progress, bytes); })`, then `st.counts = countsOf(st.progress)`; in another phase it only reads the size of `st.src` (`statSync`, an error ignored) and, when it grew, sets `st.lastOut = now` and `st.size` to it. `tick()` returns at once while a tick runs, the job is stopped or `st.ended` is set; else it calls `drain()`, takes `child = j.child` and `phase = st.phase`, and when `child?.pid` it runs `treeOf(await ps(), child.pid, folder)`. After the wait it returns with no line when `st.ended` is set, `st.phase !== phase` or `j.child !== child`; else it keeps the peak `cpu` and `rssKb` and calls `report(statusText({ phase, elapsedMs: now - started, tree, counts: phase === 'test' ? st.counts : null, silentMs: now - st.lastOut, silentWarnMs }))`. A thrown error inside the tick is caught (no unhandled rejection).
7. Right after the check-slot child ends (after the `finally` that closes `fd`, before the `if (j.stopped)` branch that removes `outFile`): call `drain()` once more (it reads all bytes up to the end of `outFile`, also for a stopped or lost job), then `mark('done')`.
8. Outcome and order. At the start of `finish()` (before `sendDone()`), call `mark('done')`, so the step lines always come before the done or refused line. In `finish()` set `st.outcome` only at the place where the job line is said: the text of `say()` without the `in <s> s` part (`done exit <code>`, `refused (<reason>)`, each with `; not sent (<status or no answer>)` when that is in the line); where `finish()` logs the lost line, set `st.outcome = 'lost'`. Where the beat logs the lost line, set `st.outcome = 'lost'` too. In `finally`: set `st.ended = true` first, then (after the `stopped` line) `mark('done')` and `report(summaryText({ outcome: st.outcome ?? (j.lost ? 'lost' : j.stopped ? 'stopped' : 'ended'), elapsedMs, steps: st.steps, counts: st.counts, peak: st.peak }))`. The job lines on `log` keep their text and order; the step lines come before the done line and the summary after it, as the last progress line of the job.
9. In `main()`, right after `takeLock()` (before the token file is read): `const out = fileLog(path.join(o.home, 'logs', 'worker.log'), { write: log })`, and use `out` for every later line of `main()` (the token file errors, `warmFolders()`, `makeWorker({ …, log: out, progress: out })` and the `asks … for work` line). The lines before the lock (bad options, a bad URL, a failed --gh-login check, a busy home) stay on the terminal only. Update the header comment of `worker.mjs` (the status lines and the log file).
10. In `apps/test-worker/test/worker-helpers.mjs` make the fake suite print, when `FAKE_TESTS` is set, `✔ fake test <i> (1ms)` for i = 1..3, one `✖ fake test 4 (1ms)` line, then `✖ failing tests:`, `✖ fake test 4`, and `ℹ pass 3`, `ℹ fail 1`, `ℹ skipped 0` (before the FAKE_SLEEP wait, so a status tick in the sleep sees them). Update its comment.
11. Write `apps/test-worker/test/job-status.test.mjs` (see Tests).
12. Add the worker tests to `apps/test-worker/test/worker.test.mjs` and `apps/test-worker/test/warm-folders.test.mjs` (see Tests).
13. Update `docs/plans-dashboard.md`, section "Test workers": after the bullet "The job lines", add the bullet "The status lines" (the step lines, the status line every 30 s with each part, the warning after 120 s with no output, the summary line, with the example of the Goal; the counts come from `✔`/`✖`/`ok`/`not ok` lines and the final `ℹ pass` totals; the "now" files come from the processes of the job; a run with several parts in one wrapper shows its output at the end) and the bullet "The worker log" (`<home>/logs/worker.log`, all lines of the worker after its start, renamed to `worker.log.1` at 5 MB). Also add `--home` … log file to the bullet "The worker command" where it names the home folder.
14. Add one line in `docs/roadmap.md` → "## Parent plans", after the "Test workers" item: `- **Test worker job status** — [.plans/20261216-102608-worker-job-status-parent.md](../.plans/20261216-102608-worker-job-status-parent.md): the test worker shows what a running job does (status every 30 s, step times, a summary, a warning when no output comes for 2 min) on its terminal and in its log file; later in Shipyard (#344). Two plans; plan 1 (.plans/20261216-102609-worker-job-status-terminal.md) is written; plan 2 (the status in Shipyard) is not written yet.`
15. Add the changelog entry `changelog.d/20261216-test-worker-job-status.yaml` with `/changelog-entry` (kind: added, audience: both, scope: test-workers; the internal note names `job-status.mjs`, the `progress` sink, the 30 s / 120 s constants, `worker.log` and its rotation, and After merge: pull and restart the worker on each worker computer).

## Tests

### Unit tests

In `apps/test-worker/test/job-status.test.mjs`:

- `readProgress()` with spec text (Buffers) split in the middle of a line over two calls: counts 3 passed, 1 failed, 1 skipped (`﹣`); the lines after `✖ failing tests:` do not add a fail; `ℹ pass 3`, `ℹ fail 1`, `ℹ skipped 1` set the totals, and `countsOf()` gives the totals.
- `readProgress()` with the 3 bytes of one `✔` split over two calls (1 byte, then 2 bytes and the rest of the line): the pass counts once.
- `readProgress()` with two part blocks (each `[check-slot] shard <i>/2 exit <c>`, test lines, totals `ℹ pass 2` / `ℹ fail 1`, then `✖ failing tests:` and a repeat `✖` line): `countsOf()` gives pass 4, fail 2; the `✖` line of block 2 (after the part start line ended the summary of block 1) counts.
- `readProgress()` with mixed totals: part 1 has 2 `✔` lines and `ℹ pass 2`; part 2 has 3 `ok` lines and no totals: `countsOf()` gives pass 5 (part 2 keeps its counted value).
- `readProgress()` with a wrapper repeat list: tap part output with `not ok 2 - b` and no fail total, then `[check-slot] failing in part 1/1 (exit 1):` and `not ok 2 - b` again: fail 1, not 2.
- `readProgress()` with tap text: `ok 1 - a`, `not ok 2 - b`, `ok 3 - c # SKIP`, `# pass 1` → pass 1, fail 1, skip 1, totals pass 1; a line with `\r\n` counts once; `countsOf()` gives pass 1 (the total), fail 1 and skip 1 (the counted values: no fail or skipped total came).
- `countsOf()` with no totals gives the counted values.
- `readFrom()`: reads from an offset; a file that grew by more than `max` gives `max` bytes and `next = offset + max`, and a second call from `next` gives the rest up to `size` (all bytes of a 2.5 × `max` file come back in 3 calls, joined equal to the file); a missing file gives an empty Buffer and the old offset.
- `readAll()`: a 2.5 × `max` file comes back whole in `onChunk` calls and the result is its size; an offset past the end (a cut file) gives the same offset and no call; a `read` hook that gives no bytes with `next < size` ends the loop at once (one call) and gives the old offset.
- `treeOf()` with a made-up ps text: root 100 (`sh -c node --test apps/*/test/*.test.mjs`) → child 101 (`node --test /tmp/job/apps/a/test/x.test.mjs /tmp/job/apps/b/test/y.test.mjs`) → grandchild 102 (`node /tmp/job/apps/a/test/x.test.mjs`) and an unrelated pid 200 with 99% cpu: gives procs 3, the summed cpu and rss of the three only, files `['apps/a/test/x.test.mjs']` (not the glob of 100, not the list of 101); a root that is not in the list gives null.
- `statusText()`: the normal line has each part in order and `last output 4 s ago`; with `silentMs` 135000 and `silentWarnMs` 120000 it ends with `WARNING: no output for 135 s` and has no `last output` part; with 3 files it shows 2 names and `(+1)`; with tree null it has `cpu - · mem -`; in phase `fetch` it has no tests part.
- `bytesText()`: 317440 KB → `310 MB`, 1887437 KB → `1.8 GB`.
- `stepText()` and `summaryText()`: the exact text of the Goal example; no steps part with no steps; no tests part with counts null.
- `fileLog()`: each line goes to `write` and to the file; a line that would pass `maxBytes` (a test value of 200) renames the file to `.1` first (the new file has only the new line, `.1` has the old lines); a second rotation replaces `.1`; a file path in a folder that cannot be made (a path under a file) still calls `write` and does not throw; a rename that fails (`file + '.1'` is a folder) still appends the line.

### End-to-end tests

The project has no HTTP API change. The worker tests run the real worker against the fake coordinator of `worker-helpers.mjs` (`coordinator()`), in `apps/test-worker/test/worker.test.mjs`:

- A job `job(shas.red, { part: 1, parts: 3 })` (so the worker sets `CHECK_SLOT_PART=1/3` and check-slot.mjs runs one part with live output) with `FAKE_TESTS=1`, `FAKE_SLEEP=1500`, `statusMs: 100`, `silentWarnMs: 300`, a `log` array and one array that gets both `log` and `progress` lines: the `log` array stays exactly `got job … full part 1/3` and `done exit 1 in <n> s` (a red commit) — the existing count of 2; in the joined array `step fetch <s> s`, `step checkout <s> s`, `step test <s> s` come in this order before the done line, at least one `status test` line has `tests 3 passed, 1 failed`, one line has `WARNING: no output for` (the sleep is longer than `silentWarnMs`), and the last line matches `summary done exit 1 in <n> s · steps fetch …, checkout …, test … · tests 3 passed, 1 failed, 0 skipped` (no end anchor: a peak part can follow).
- The same job with a fake `ps` option that gives a tree under the job child pid (the hook reads `j.child.pid` through a text built from the real pid: `ps` returns `${pid} 1 250.0 204800 node /x/apps/a/test/x.test.mjs`): a status line has `cpu 250% · mem 200 MB · 1 procs` and the summary has `peak cpu 250%, mem 200 MB`. (The test builds the text in the hook from `w.jobs.get(id).child.pid`.)
- A job with a `ps` hook that waits until `runJob()` has resolved (the test resolves a promise after `await w.runJob(j)`, and the hook awaits it), `statusMs: 50` and `FAKE_SLEEP=300`: a tick is in its `ps` wait when the job ends; the last progress line is the `summary` line, and no `status` line comes after it (the test checks 200 ms after it resolved the promise).
- A refused job (an origin not in `--repo`): the progress has one `summary refused (origin not allowed) in <n> s` line and no step line.
- In `apps/test-worker/test/warm-folders.test.mjs`, a refusal after a setup step (`shas.failing`, its install exits 3): the `step install <s> s` line comes before the `refused (install failed)` job line (the test pushes `log` and `progress` into one array), and the summary says `summary refused (install failed) in <n> s`.
- A done answered 410 (`coordinator({ done: () => 410 })`): the job line is `lost (the coordinator answered 410)` and the summary says `summary lost in <n> s`, not `done`.
- A done the coordinator never accepts (`done: () => 500`, `doneMaxMs: 250`): the summary says `summary done exit 0; not sent (500) in <n> s`.
- In `apps/test-worker/test/warm-folders.test.mjs` (it has the install commits): a job of `shas.a` has `step install <s> s` between `checkout` and `test` in its progress; a next job of `shas.sameDeps` in the same home has no install step line; a job of `shas.subA` (with `env: { ...FILE_ENV }`, as the existing submodule tests of that file use it) has `step submodules <s> s` before `step install`.
- A job `job(shas.main, { part: 1, parts: 3 })` (live output) with `FAKE_TESTS=1`, `FAKE_SLEEP=20000` and `statusMs: 60000` (no tick runs), stopped with `stop()` during the sleep: the summary says `summary stopped in <n> s` and has `tests 3 passed, 1 failed` (the final drain read the output before the stopped branch removed the file).
- The command: spawn `worker.mjs` as the existing test "the command: --budget 6 …" does (its env plus `fx.gitEnv`), with stderr piped and a fake coordinator whose `next` hands one job of `shas.main` with `os: 'any'` at the first poll (so a Linux test worker does not refuse it with `needs macos`); wait until `<home>/logs/worker.log` has the `summary` line (poll the file, at most 10 s), then send SIGTERM. `<home>/logs/worker.log` holds the `asks … for work` line, the `got job` line, the `step` lines, the `done exit 0` line and the `summary` line, and stderr has the same lines.
- A job with the real `psList()` (no `ps` hook), `FAKE_SLEEP=600` and `statusMs: 100`: at least one `status test` line has `cpu \d+%` and `mem `.
- `fileLog()` rotation through the worker is covered by the unit test; no worker test writes 5 MB.

### Harness constraints

- The real `ps` is not asserted for exact values (CPU and memory change from run to run): the CPU, memory and "now" file values are asserted through the `ps` hook; one test runs with the real `psList()` and checks only that a status line has `cpu <digits>%`.
- The 30 s interval and the 120 s warning are asserted through the test hooks `statusMs` and `silentWarnMs`; the defaults are asserted as constants (`STATUS_MS === 30000`, `SILENT_WARN_MS === 120000`, `LOG_MAX === 5 * 1024 * 1024`).
- Linux `ps` output is not run on the Mac test line: `treeOf()` parses the common column form that both systems give with `-o pid=,ppid=,pcpu=,rss=,args=`, and its unit test covers the parse.

### AI output

None.

## Browser test

None — the change has no screen: it changes the worker terminal and its log file only.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/test-worker/test/job-status.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/warm-folders.test.mjs
grep -n "worker.log" docs/plans-dashboard.md
grep -n "worker-job-status-parent" docs/roadmap.md
grep -n "scope: test-workers" changelog.d/20261216-test-worker-job-status.yaml
```

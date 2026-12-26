# Plan: Start and worker tests do not depend on the speed of the computer

- **Base**: main
- **Tickets**: #508
- **Sprint**: fast-dashboard
- **Lane**: fast

## Goal

The three tests of #508 pass on a busy computer, because no test needs its steps to end inside a time rule of the server. The start rules of the dashboard do not change.

Example: a test writes a fake `RUNNING` report for the plan `r1` of the group `acme`, and the run limit is 2. Today, when the test needs 82 s, the server stops counting `r1` after 60 s and starts `a1` too early. After this change the fake run counts until the test ends it, so `a1` waits at any speed.

## Context

**There is no real defect behind the three failures.** The start order and the saved start state work as written. Each test meets a time rule of the server (or its own fixed wait) when the computer is slow:

1. **`watcher-group-shares.test.mjs`, the first shares test.** `runningCount()` with `CRASH_FREE_MS` (60 s, `apps/dashboard/core/watch.mjs`, used by `globalRunning()` in `apps/dashboard/features/launch/gate.mjs`) stops counting a `RUNNING` report with no process 60 s after its last write. That is wanted: a crashed run frees its slot. The fake run `r1` has only a report and no process. The test took 82.6 s, so `r1` can stop counting before the check; then one slot of 2 is free, and `a1` starts by the rules. Checked with the real `runningCount()` and a report age of 82 s: total 1 of 2, gate open. With an age of 30 s: total 2 of 2, gate closed.
2. **`watcher-waits.test.mjs`, the restart test.** The first test of the file starts the plan `web1/waiting` with a fake launcher that writes no run report, so its record in `watch.json` stays `pending`. After `PENDING_MS` (10 minutes, `apps/dashboard/server.mjs`) `watchProject()` reports it as `no run started`. That is wanted too, and `watcher-watcher.test.mjs` tests it. The test part with this file and others ran 642.8 s (`duration_ms 642826` in the log of the source run), so the 10 minutes most probably ended between the two counts of the restart test. That gives the one new `web1 auto-launch-failed` event. The restart is not the cause: a fake launcher that exits 0 has no in-memory launch record before the restart either (the `exit` handler of `runLauncher()` in `apps/dashboard/features/launch/routes.mjs`). The log does not show the output text of the event, but with no launch record the 10-minute branch is the only one that can write it.
3. **`worker-port.test.mjs`, the closed poll test.** The client closes its request 100 ms after the call. On a busy computer the request did not reach the book in that time, so `workers()` was empty.

An earlier run has the same failure as number 1: the launch gate test of `watcher-waits.test.mjs` got `runningNow()` 0 in place of 4 after 62.6 s.

- Parent plan sections: none. The sprint fast-dashboard has the parent plan of the plan state in memory; this plan is independent of it.
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: None.
- Open pipeline tickets with another symptom, not covered: #210 (a 3 s launch gap), #399, #458, #479, #503 and #505. Their causes are not checked here.
- Old data: none. The plan changes only tests and one rule text.
- Seen while reading, not part of the failures and not proven: when the dashboard restarts while a launcher still installs packages for more than 60 s, its `LAUNCHED` report has no process with the run mark, so the gate can count one run too few for that time.

## Decisions taken for the owner

- **Fake runs get a modify time in the future; the server gets no new setting.** A `DASH_CRASH_FREE_MS` value would add a production setting only for tests. The report time is what the server reads, and the tests already set it to make a report old.
- **The restart test uses its own fresh plan.** A run report for `web1/waiting` would also stop the event, but then the report alone stops a second start, and the test would no longer prove that the saved start record does it.
- **The same defect in sibling tests is fixed here.** The other tests that fill the run limit with fake runs use the same helper, else the same ticket comes back with another test name.

## Hard rules

- **Restart after dashboard changes.** Not needed: only test files and `apps/dashboard/AGENTS.md` change, and the server imports none of them.
- **No npm dependencies.** Only Node built-ins and the `touch` command.
- **Public repo: no private data.** The tests use made-up names (`acme`, `beta`, `web1r`).
- **Global rules affect every project.** Not touched.
- **Never stop processes by name.** The tests stop their servers with the present helpers.
- **Tests for logic changes.** No logic changes. The changed tests are proven with the temporary checks of step 7.
- **Docs: current state only.** One rule in `apps/dashboard/AGENTS.md` describes how a test makes a fake run.

## Contracts

None.

## Reference implementation

- Closest existing pattern: the test `launch queue: a "running" report with no process holds its place one minute, then the next plan takes it` in `watcher-launch-queue.test.mjs`, which sets the report time with `utimesSync()`; and `polled()` in `worker-port.test.mjs`, which waits for the state of the book.
- Files read end to end: `apps/dashboard/features/watcher/watcher-group-shares.test.mjs`, `apps/dashboard/features/test-workers/worker-port.mjs`, `apps/dashboard/features/launch/gate.mjs`, `apps/dashboard/features/launch/group-share.js`, `apps/dashboard/features/watcher/watcher.mjs`. Read in the parts that matter: the other files below.
- Mirror: `utimesSync(…, old, old)` of the launch queue test → `fakeRun()` with a time in the future; `polled(s)` → `polled(s, open)`.
- Deviations: None.

## Affected files

- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: AHEAD and fakeRun, RUNNING_SCRIPT writes the report first, with its time ahead, both names exported
- `apps/dashboard/features/watcher/watcher-group-shares.test.mjs` — modified: the fake runs use fakeRun, and the resume branch of SCRIPT writes its report first, with the time ahead
- `apps/dashboard/features/watcher/watcher-waits.test.mjs` — modified: the launch gate test uses fakeRun, one short wait goes, the restart test starts its own plan
- `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs` — modified: the two tests with a fake run in the cap use fakeRun, one test gets a new name, one short wait goes
- `apps/dashboard/features/launch/gate-live.test.mjs` — modified: one test of the 60 s rule with a report on each side of the limit
- `apps/dashboard/features/watcher/watcher-limit-resume.test.mjs` — modified: RESUME_RUNNING writes its report first, with the time ahead
- `apps/dashboard/features/test-workers/worker-port.test.mjs` — modified: the closed poll test waits for the book, not for a time
- `apps/dashboard/AGENTS.md` — modified: one rule for fake runs and time rules in tests
- `changelog.d/20261225-load-proof-start-tests.yaml` — new: the changelog entry (internal)

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `fakeRun`, `AHEAD` | `watcher-helpers.mjs` | its `export { … }` list | the watcher test files that use them | none |

## Breaking changes

None. `RUNNING_SCRIPT` keeps its output and its arguments log; the modify time of the report and the order of the two writes change. The report is written before the arguments line, so a test that sees the line also finds the report. Its users are `watcher-group-shares.test.mjs`, `watcher-launch-queue.test.mjs` and `watcher-quota.test.mjs`. The quota test writes its reports itself and starts no plan, so nothing changes there.

## Steps

1. In `apps/dashboard/features/watcher/watcher-helpers.mjs`, below `report()`, add these two and add both names to the `export { … }` list:

   ```js
   // the modify time of a fake run's report, for `touch -t` in a fake launcher
   const AHEAD = '209901010000';
   /**
    * Makes a fake run of `slug` that counts as running until the test writes its report again with report().
    * The launch gate stops counting a RUNNING report with no process 60 s after its last write (CRASH_FREE_MS), and a test
    * on a loaded computer takes longer, so the modify time of the report is far in the future.
    */
   const fakeRun = (root, slug) => {
     report(root, slug, 'RUNNING');
     const at = new Date('2099-01-01T00:00:00Z');
     utimesSync(path.join(root, '.plans', 'auto-runs', slug + '.md'), at, at);
   };
   ```

2. In the same file, change `RUNNING_SCRIPT`: its report loop runs before the `echo "$*"` line of `PIPE_SCRIPT` (today it runs after it), and it runs `touch -t ${AHEAD} ".plans/auto-runs/$a"` directly after its `printf`. Build it with `PIPE_SCRIPT.replace('echo "$*"', () => …)`; a function as the second argument keeps each `$` of the shell text. The order matters: a test waits for the arguments line and then writes its end report, and a slow launcher must not write `RUNNING` over that report, because it would now hold the slot for ever.
3. In `watcher-group-shares.test.mjs`: import `AHEAD` and `fakeRun`; make `running` of the scene `(id, slug) => fakeRun(roots[id], slug)`; put the `--resume` branch of `SCRIPT` before its `echo "$*"` in the same way, with `touch -t` and `AHEAD` for `".plans/auto-runs/$2.md"` after its `printf`. `ends` stays: a new `report()` sets the time of now. Remove the second `w.running('a', 'r2')` of the test `a lent slot stops no run …`: it only made the report fresh again.
4. In `watcher-launch-queue.test.mjs`, import `fakeRun` and use it for the plan `dead` of `q-dead` and the plan `busy` of `q-res`. The `utimesSync()` call of the `q-dead` test stays 2 minutes in the past, so the test proves that an old report frees its slot. It no longer proves the length of one minute, so rename it to `launch queue: an old "running" report with no process frees its place for the next plan`. In the test `an eligible item starts at once …`, remove the `2 * TICK + 3000` limit, so `settle()` uses its 60 s. In `watcher-limit-resume.test.mjs`, import `AHEAD` and change `RESUME_RUNNING` as `SCRIPT` in step 3.
   In `apps/dashboard/features/launch/gate-live.test.mjs`, add the test `gateNow: a "running" report with no process counts for one minute after its last write`: two calls of `withGate()` with one active row (`archived: false`, `live: false`, `run: { outcome: 'running', status: 'RUNNING' }`), with `ctx.pipelineLive = async () => false`. A `reportAt` of 30 s ago gives `running` 1, and 61 s ago gives 0. A slow computer only makes a report older, so take `reportAt` directly before the check; the first case has 30 s of room.
5. In `watcher-waits.test.mjs`, first do the old-version check of step 7 for the restart test. Then import `fakeRun` and:
   - In the first test, remove the `5000` limit of the wait for `the launch`, so `settle()` uses its 60 s.
   - In the test `the launch gate: a met plan waits while the cap of runs …`, make the four fake runs `r1` to `r4` with `fakeRun()`.
   - In the test `a restart keeps the state: …`, before the first count, make the repo `web1r` with `makeRepo('web1r', { plans: { again: planText(['api1 PR #7 merged']) } })`, register it, and wait with `settle()` until `argsOf()` of it has one line. PR #7 of `api1` is merged since the first test of the file.
   - Count the events of `api1`, `web1r` and `web7`, not of `web1`. Check that the count before the restart has one `web1r auto-launch` and one `web1r wait-met`.
   - After the restart, check `waits` null for `web1r/again`, and `['--to-pr again.md']` for the arguments of `web1r`, in place of the `web1/waiting` checks. The `web7` checks stay.
   - In the `finally`, unregister `web1r` too.
   - Add a comment: the plan starts in this test, because a start with no run report counts as failed after 10 minutes, and the file can run that long.
6. In `apps/dashboard/features/test-workers/worker-port.test.mjs`:
   - `polled(s, open = true)` waits until a worker of the book has `polling === open`; the message names the state it waits for.
   - Replace the option `abortAfter` (ms) of `call` with `abort` (a promise): the request closes when it resolves. When it rejects, `call` rejects with that error and closes the request. `call` gives `aborted` only for a request error that comes after `abort` resolved; an earlier request error rejects. Update the comment of `call`. No other test uses `abortAfter`.
   - The closed poll test starts with a poll time of 60000 ms, so only the closed socket can end a poll inside the 20 s of `polled()`, and with `makeBook({ now: () => 1_000_000 })`, so the 10 s reservation does not end on a slow computer.
   - First poll: `abort: polled(s)`; check `aborted`; then `await polled(s, false)`.
   - Second poll: `abort` is a promise that the test resolves. `await polled(s)`, `offer()` gives `reserved`, resolve it, await the closed request, `await polled(s, false)`, then `confirm()` gives `waiting`. The last `call('GET', NEXT)` gets the job. All fixed waits of the test go.
7. Prove the changes with these temporary edits, and undo each one right after its run. After the last one, read `git diff` of `watch.mjs`, `worker-port.mjs`, `watcher-helpers.mjs` and `watcher-waits.test.mjs`, and check that no temporary edit is left.
   - `CRASH_FREE_MS` in `apps/dashboard/core/watch.mjs` set to `2000`: the files `watcher-group-shares`, `watcher-launch-queue`, `watcher-limit-resume` and `watcher-waits` pass. With `fakeRun()` also changed to a plain `report(root, slug, 'RUNNING')`, `watcher-group-shares.test.mjs` fails. Some of its waits then run for 60 s each, so stop that run after the first failed test.
   - In the restart test, before the first count, write the `at` of `launched.waiting` in the `watch.json` of `web1` to 11 minutes ago: the test passes. The same edit in the old version of the test, made before step 5 changes it, gives the failure of #508.
   - In `worker-port.mjs`, take out `res.on('close', onClose)`: the closed poll test fails.
8. In `apps/dashboard/AGENTS.md`, after the rule **A test puts the process id in a run mark**, add one rule: a fake run that must keep its slot is made with `fakeRun()` (or a fake launcher with `touch -t ${AHEAD}`), because the gate frees a `RUNNING` report with no process after 60 s; and a test that compares events before and after a step starts its plan inside that test, because a start with no run report counts as failed after 10 minutes. Name `fakeRun()` in `features/watcher/watcher-helpers.mjs` and the restart test as the examples.
9. Add the release note with `/changelog-entry`: `changelog.d/20261225-load-proof-start-tests.yaml`, `kind: fixed`, `audience: internal`.

## Tests

### Unit tests

- `gate-live.test.mjs`: a `RUNNING` report with no process counts 30 s after its last write and not 61 s after it.
- `worker-port.test.mjs`, closed poll: a closed socket ends the poll in the book; a job reserved for a poll that then closes is `waiting`, and the next poll gets it.

### End-to-end tests

- `watcher-group-shares.test.mjs`: all present cases, with fake runs that count at any speed.
- `watcher-launch-queue.test.mjs`: the cap holds the third plan of the batch; a report with a time 2 minutes ago still frees its slot.
- `watcher-limit-resume.test.mjs`: the held resume waits while the first resumed run holds the one slot.
- `watcher-waits.test.mjs`: four fake runs in two projects fill the cap; after a restart a plan with a saved start and no run report does not start again and gives no new event.

### Harness constraints

The tests cannot make a computer slow on demand. The temporary edits of step 7 make the time rules short or the records old in place of that. They are not part of the commit.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-group-shares.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-launch-queue.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-limit-resume.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-waits.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-quota.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/gate-live.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/worker-port.test.mjs
git diff --exit-code HEAD -- apps/dashboard/core/watch.mjs apps/dashboard/features/test-workers/worker-port.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```

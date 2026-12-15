# Plan: test workers — a job that the worker never got is not lost, and both sides log each job

- **Base**: main
- **Parent**: `.plans/20261213-231135-test-workers-parent.md`
- **Tickets**: #316
- **Sprint**: test-workers
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Fix #316: the first real job of the Mac mini worker was lost. The branch suite of claude-config `main` (started 2026-12-15 14:16:36) printed `[check-slot] part 1/1 sent to worker <mini>`, then `[check-slot] part 1/1: worker <mini> lost; in line again`, then `started after 289s`, and ran all 10 cores on the laptop. `GET /api/workers` afterwards showed the mini `polling: true`, so the worker process was alive.

This plan makes a handed job count as received only when the worker answers (its first beat), gives a job that the worker never got to the worker's next poll, makes the expiry stall-aware, names the reason of each lost job, and makes the worker and the coordinator print one line per job. It serves the parent plan's goal "test runs that would wait run on other computers" (plan 1 is merged, [PR #309]).

## Root cause

The wrapper prints `lost` in three cases. The facts of #316 (no timestamps in `server.log`, no per-job line on the worker) do not tell which case it was. The plan fixes the most likely chain and makes the other two visible.

1. **Most likely: the job went into a poll that the worker no longer read.**
   - `book.mjs` → `hand()`: it sets the job to `run`, sets `j.beat = now()`, and resolves the poll with the job. Nothing proves that the worker got the answer.
   - `worker-port.mjs` → the `GET /worker/next` route: `alive()` is `!req.socket.destroyed && !res.destroyed && !res.writableEnded`. A long poll that is half-open (the worker side is gone, the laptop saw no FIN, for example after a Tailscale path change or a sleep of the mini) is still "alive", so `offer()` reserves this worker and `confirm()` hands the job; `send(res, 200, job)` writes into a socket that nobody reads.
   - `worker.mjs` → `makeWorker()`: the poll request has `timeout: pollTimeoutMs` = 70000 (socket idle time). The port answers every poll after `pollMs` = 50000 (`startWorkerPort()`), so the worker sees a dead poll only after 70 s and asks again then.
   - The worker never runs `runJob()`, so no beat comes. `expire()` makes the job `lost` 30 s after the hand (`BEAT_MS`). The wrapper reads `{ state: 'lost' }` in `spillStep()` of the template `check-slot.mjs` and prints the lost line.
   - A job that `confirm()` keeps as `waiting` (no live poll) has the same gap: `WAITING_MS` = 60 s is shorter than the worker's 70 s idle timeout plus its 5 s back-off.
2. **Possible: the coordinator stalled for 30 s or more.** The worker port and the main port run in the dashboard process. `server.log` has `launch gate: slow check` lines of 89630 ms and 360572 ms (`grep -n "slow check" ~/.claude/pipeline-dashboard/server.log`), and the dashboard code has 24 sync subprocess calls (`grep -rn "execFileSync\|spawnSync\|execSync" apps/dashboard/server.mjs apps/dashboard/core apps/dashboard/features --include=*.mjs`, test files left out). After a stall, the expire timer of `testWorkersRoutes()` (every 5 s) and every book call run `expire()` before the queued beats are read, so a running job is lost although its beats wait in the socket. The wrapper's `jobState()` also gets no headers in 2 s and gives null; 30 s of nulls (`CHECK_SLOT_LOST_MS`) also print the lost line.
3. **Possible: the dashboard restarted.** The book lives in memory. After a restart `GET /api/workers/job` answers 404, and `jobState()` of `check-slot-remote.mjs` maps 404 to `{ state: 'lost' }`. The live dashboard started at 14:32:21 (`ps -o lstart -p <pid>`), after the lost line; `server.log` has no timestamps, so a restart between 14:16 and 14:22 cannot be excluded.

**Evidence from the Mac mini (owner, conductor chat 2026-12-15).** The worker terminal of that run shows only the start line `test worker <mini>: asks <tailscale address>:4897 for work` and nothing after it: no error and no `a job cleanup failed`. This excludes a crash or an error in `runJob()` (its catch sends a refusal and its cleanup error prints that line), and it fits chain 1: the worker never got the job. The worker ran with `--repo https://github.com/orangeGoran/claude-config.git`; the laptop origin is the SSH form of the same repo, which `normalizeOrigin()` turns into the same HTTPS origin, and an origin mismatch would print `refused (origin not allowed)`, not `lost`. The commit of the mini's checkout is not known yet; the plan does not wait for it.

## Context

- Parent plan sections: Goal, Owner decisions ("Pull workers over HTTP", "2A — the worker port listens on the Tailscale address"), Plans (items 1–7), Open decisions.
- Plan 1 code (merged, read for this plan): `makeBook()` of `apps/dashboard/features/test-workers/book.mjs`, `startWorkerPort()` of `worker-port.mjs`, `testWorkersRoutes()` of `routes.mjs`, `makeWorker()` and `runJob()` of `apps/test-worker/worker.mjs`, `jobState()` of the template `check-slot-remote.mjs`, `spillStep()` of the template `check-slot.mjs`.
- Decisions taken for this plan: see "Decisions taken for the owner".
- Open decisions this plan does not take: None.
- **Conflicts with the other test-workers plans** (all four are open; the plan that merges second runs `/merge-parent`; no plan waits for another, because none needs the code of the other):
  - #297 (`.plans/20261215-132248-test-workers-linux-pc.md`, running now in its worktree): `book.mjs` — `hand()` (its OS check ends the job as `lost`; after the merge that path sets `j.reason`, for example `wrong os`, and calls `note()`; it runs before this plan's `handed` state is set), `confirm()` (it gives null for a job that `hand()` ended `lost`; this plan adds `handed` → `given` to the same function), `wait()` (it tries every waiting job; this plan's re-hand uses the same hand-out) and `offer()`; `runJob()` of `worker.mjs` (its `needs macos` refusal gets the new `refused` log line through `finish()`); `spillStep()` of the template `check-slot.mjs` (its offer body; this plan changes the lost line of the same function).
  - #311 (`.plans/20261215-124858-test-workers-offer-queue.md`): `book.mjs` — `confirm()`, `cancel()`, `job()` and `expire()` (this plan adds the `handed` state and the lost reason to the same functions). After the merge `handed` is in `HOLDS` (it holds cores) and `queued` stays out of `HOLDS` (#311: a queued job holds no cores); its `match()` calls stay at the end of `expire()`, after this plan's re-hand, and the stall shift of `expire()` also moves the clock of its queued entries. `spillStep()` of the template `check-slot.mjs`.
  - #296 (`.plans/20261214-145213-test-workers-uncommitted-changes.md`): `book.mjs` — `confirm()`, `done()` (this plan lets `done()` accept a `handed` job) and the job payload; `worker-port.mjs` — the `GET /worker/next` route (its `caps`); `worker.mjs` — `runJob()` (its patch steps go between the checkout and the wrapper check, next to the new log lines) and `ask()`.
  - #314 (`.plans/20261215-133937-test-workers-install-and-submodules.md`): `worker.mjs` — `runJob()` (install and submodule steps; the refusal texts of `REFUSED` that the new `refused` log line prints) and `makeWorker()` options. This plan does not change `main()` or `parseOptions()`.

## Decisions taken for the owner

- **Receipt by the first beat, not a new ack route.** The worker already sends a beat at once when `runJob()` starts. A `handed` job becomes `run` at its first beat or done. Reason: no new route, no protocol change for the worker, an old worker works with the new book.
- **A job that the worker did not get goes back to the same worker's next poll, at most 2 hands.** After 15 s with no receipt (`RECEIPT_MS`) the job goes back to `waiting`; when the worker has a live poll at that time (always a newer poll: `hand()` clears the poll it used), the job goes to it at once. After the second hand with no receipt it is lost with the reason `not received`. Reason: a half-open poll is gone at the worker's next poll; a third try would only hold the part longer than the local line needs.
- **A late receipt counts.** A beat or a done of the job's own worker for a `waiting` job that was handed before (`hands >= 1`) is a receipt: the job becomes `run` (or ends with the done). Reason: the worker's first beat can take up to 30 s (its request timeout); a 410 for it would stop a test that really runs.
- **The worker ignores a job id that it runs already.** Reason: when the first copy arrived and only its beats failed, a second hand must not start the same part twice. An old worker (before this plan) has no such check: it can run the part twice; the second done of the same id changes nothing (`done()` of a done job gives `ok`). This costs worker cores only, and ends when the mini runs the new `worker.mjs` (Open items).
- **A dashboard stall of 30 s or more still puts the part in the local line.** The wrapper keeps its 30 s no-answer rule (`CHECK_SLOT_LOST_MS`), prints `lost (no answer)`, cancels the job and runs the part locally. A cancel that reaches the book after the stall makes the worker's next beat 410, and the worker stops its copy (plan 1 path). When the one cancel of the wrapper is lost too, the reader rule (Step 5a: no `job()` read for 60 s → `lost (no reader)`) ends the job, and the worker stops its copy at its next beat. A 404 keeps the reason `dashboard restarted`: the book forgets a job only 10 min after it ended (`KEEP_MS`), and a live wrapper reads its job every second, so a 404 of a job that it reads is a restart. The stall-aware book covers the shorter stalls (10 s to 30 s), where the wrapper still waits. Reason: the local line is the safe fallback; a longer wrapper wait would hold a part on a dashboard that does not answer. An old wrapper behaves the same (it prints the old lost line).
- **The worker's poll timeout becomes 55 s (the port's 50 s plus 5 s).** Reason: the worker sees a dead poll 15 s sooner, and a job back in `waiting` (15 s after the hand) meets the next poll at most 55 + 5 − 15 = 45 s later, inside `WAITING_MS` (60 s).
- **Stall-aware expiry is an option of the book that the routes turn on.** `makeBook({ stallMs })`: when the time since the last `expire()` is more than `stallMs` (routes: 10000, twice the 5 s timer), the book adds the gap to the clocks of the jobs it holds before it judges them. Default off, so the fake-clock tests of the book keep their meaning. Reason: a stall of the dashboard is not a sign of a dead worker.
- **The wrapper names the reason in the lost line.** `part <i>/<n>: worker <name> lost (<reason>); in line again`, with the reasons `no beat`, `not received`, `no poll`, `no reader`, `cancelled`, `dropped` (from the book), `dashboard restarted` (404) and `no answer` (30 s of failed reads). A lost answer with no reason (an old dashboard) keeps the old line. Reason: the next lost job tells which chain it was.
- **Per-job lines with a local timestamp on both sides.** The worker prints them to stderr (the terminal of the mini); the coordinator writes them to the dashboard log (`server.log`). Reason: #316 could not be decided because neither side logged a job.

## Questions for the owner

None.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/features/test-workers/book.mjs` and `routes.mjs`. The run is in a worktree, so the report lists `npm run restart` under Open items. The Mac mini worker also needs a `git pull` of its checkout and a restart of `worker.mjs` (Open items).
- **No npm dependencies.** Node built-ins only; no new package.
- **Public repo: no private data.** The log lines hold the job id (`<pid>-<ticket>-<try>`), the worker name, the repo name (the last part of the origin path), the short sha, the suite, the exit code and fixed reason texts. No token, no URL with a login, no address. Tests use made-up names (`mini`) and fake data.
- **Global rules affect every project.** The template `check-slot.mjs` and `check-slot-remote.mjs` reach every project at its next upgrade. The change is only inside the spill (a valid `remote.json`): only the text of the lost line changes. No change to the root CLAUDE.md or a global skill text.
- **Never stop processes by name.** No step stops a process. The worker tests stop their fake coordinators with `close()`, as today.
- **Tests for logic changes.** New cases in `apps/dashboard/features/test-workers/book.test.mjs`, `routes-test-workers.test.mjs`, `apps/test-worker/test/worker.test.mjs` and `test/check-slot-remote.test.mjs`.
- **Docs: current state only.** The "Test workers" part of `docs/plans-dashboard.md` gets the new lost line, the receipt rule and the job lines, as current state, one line per paragraph.

## Contracts

The project has no shared contract source. The changed shapes, all inside this repo:

- `GET /api/workers/job` (main port): a `lost` answer gets `reason` (`no beat`, `not received`, `no poll`, `no reader`, `cancelled`, `dropped`). A read of a held job also marks it as read (the reader rule, Step 5a). A held job can answer the new state `handed`. Consumer: `jobState()` of the template `check-slot-remote.mjs` (a state that is not `done`, `lost` or `refused` keeps the wrapper waiting, so an old wrapper works).
- `GET /api/workers` (main port): `held` and `jobs` count `handed` jobs too (it is in `HOLDS`). Consumers: none in the page today (`grep -rn "api/workers" apps/dashboard/page apps/dashboard/features --include=*.js`).
- `POST /worker/beat` and `POST /worker/done` (worker port): a beat or a done of a `handed` job gives 200 (it was 410 for a state that is not `run`). Consumer: `runJob()` of `worker.mjs`.
- `jobState()` of the template `check-slot-remote.mjs`: 404 gives `{ state: 'lost', reason: 'dashboard restarted' }`. Consumer: `spillStep()` of the template `check-slot.mjs`.

## Reference implementation

- Closest existing pattern: the `reserved` → `waiting` → `run` states of `makeBook()` in `book.mjs` (a state with its own clock and a timeout in `expire()`), the refusal reason (`j.reason`, `body.refused`) of `done()`, and the `log` option of `startWorkerPort()` and `makeWorker()`.
- Files read end to end: `apps/dashboard/features/test-workers/book.mjs`, `apps/dashboard/features/test-workers/worker-port.mjs`, `apps/dashboard/features/test-workers/routes.mjs`, `apps/test-worker/worker.mjs`; `jobState()`, `call()`, `confirmPart()` and `cancelJob()` of the template `check-slot-remote.mjs`; `spillStep()`, `confirmStep()`, `toLine()` and `reasonText()` of the template `check-slot.mjs`; the test names of `book.test.mjs` and `worker.test.mjs`; the lost tests of `test/check-slot-remote.test.mjs`; the "Test workers" part of `docs/plans-dashboard.md`.
- Mirror:
  - the `waiting` state and `WAITING_MS` → the `handed` state and `RECEIPT_MS` in `book.mjs`.
  - `j.reason` of a refused job → `j.reason` of a lost job, given by `job()`.
  - `reasonText()` of the refused line → the reason of the lost line in `spillStep()`.
  - the `log` option of `makeWorker()` → the per-job lines; the `log` option of `testWorkersRoutes()` → the `note` option of `makeBook()`.
- Deviations:
  - The book gets a `note(event, fields)` callback instead of a `log` text function — the book stays pure (no text, no clock format); `routes.mjs` makes the text.
  - `testWorkersRoutes()` builds its default book inside the function, not in the parameter default — a parameter default cannot read `log`, which comes after `book` in the same parameter list.

## Affected files

- `apps/dashboard/features/test-workers/book.mjs` — modified: the handed state, RECEIPT_MS, MAX_HANDS, the receipt in beat() and done(), the lost reasons, the stallMs option, the note option, READ_MS and the reader rule, wait() ends the old poll first, the doc comment of makeBook().
- `apps/dashboard/features/test-workers/book.test.mjs` — modified: the receipt, the second hand, not received, the stall, the reasons, the notes.
- `apps/dashboard/features/test-workers/routes.mjs` — modified: builds the book with stallMs 10000 and a note that logs one timestamped line per job event; exports jobLine().
- `apps/dashboard/features/test-workers/routes-test-workers.test.mjs` — modified: the log lines of a job and the default book.
- `apps/test-worker/worker.mjs` — modified: POLL_TIMEOUT_MS 55000, BACKOFF_MS, a duplicate job id is ignored, one line per job (got job, done exit, refused, lost, stopped), stamp().
- `apps/test-worker/test/worker.test.mjs` — modified: the job lines, the duplicate id, the poll timeout default.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs` — modified: jobState() gives the reason dashboard restarted on 404.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs` — modified: the lost line names the reason; the header comment.
- `test/check-slot-remote.test.mjs` — modified: the lost lines with and without a reason.
- `skills/bootstrap-project/references/contracts.md` — modified: the lost message with its reason and the 404 meaning, part "Test line".
- `docs/plans-dashboard.md` — modified: the "Test workers" part (the lost line, the receipt, the job lines).
- `changelog.d/20261215-test-workers-lost-first-job.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `makeBook()` gets two options (`stallMs`, `note`) that only `testWorkersRoutes()` passes; `routes.mjs` gets one new export (`jobLine()`) that only its test imports. The feature entry `test-workers` in `apps/dashboard/features/index.mjs` stays as it is.

## Breaking changes

- `makeBook()` (`book.mjs`): new options, defaults keep today's behavior (`stallMs` 0 = off, `note` a no-op). Consumers: `routes.mjs` (`testWorkersRoutes()`), `book.test.mjs`, `routes-test-workers.test.mjs` (`grep -rn "makeBook" apps test skills`).
- `hand()` now sets `handed`, not `run`; `confirm()` answers `given` for a `handed` job as before. `beat()` and `done()` of a `handed` job give `ok` (a beat was `gone` for any state that is not `run`). Consumers: `worker-port.mjs` (maps `ok` to 200), `runJob()` of `worker.mjs`.
- `job()` of a lost job adds `reason`, and `job()` of a held job sets its read time (a held job with no read for 60 s is lost with `no reader`). Consumers: the `GET /api/workers/job` route, `jobState()` of the template `check-slot-remote.mjs`.
- Existing tests that change with the `handed` state: in `book.test.mjs`, "a worker with budget 6 takes need 10 (min rule); its poll gets the job only after confirm" (expects `run` after the confirm → `handed`), the `running()` helper and "no beat for 30 s makes the job lost and frees the cores; beat and done of it give gone" (a job must get its first beat before the 30 s no-beat rule applies; the helper sends that beat; its deepEqual of the lost answer gets `reason: 'no beat'`; a test that runs 60 s with no job read also needs reads, by the reader rule); in `routes-test-workers.test.mjs`, "confirm gives the job to the poll; cancel of a running job → …" (expects `run` → `handed`).
- The lost line of the wrapper: `lost (<reason>); in line again` when the answer has a reason. Consumers: `test/check-slot-remote.test.mjs` (3 asserts, `grep -n "lost; in line again" test/check-slot-remote.test.mjs`: the 404 test and the no-answer test get the new reason text; the plain lost answer keeps the old line), `docs/plans-dashboard.md`, `skills/bootstrap-project/references/contracts.md`. No page code reads it (`grep -rn "in line again" apps/dashboard/page apps/dashboard/features --include=*.js`).
- `makeWorker()` default `pollTimeoutMs` 70000 → 55000. Consumers: `main()` of `worker.mjs` (passes no value), `worker.test.mjs`.
- The rendered `.claude/scripts/check-slot.mjs` and `.claude/scripts/check-slot-remote.mjs` of claude-config get the change at the next `/bootstrap-project --upgrade` (owner, by hand; the run cannot write `.claude/`). Until then the laptop prints the old lost line; the book and the worker fixes work without it.

## Steps

1. In `apps/dashboard/features/test-workers/book.mjs`: export `RECEIPT_MS = 15 * 1000` and `MAX_HANDS = 2` with doc comments. Add `'handed'` to `HOLDS`. In `hand()`: set `j.state = 'handed'`, `j.handedAt = now()`, `j.hands = (j.hands || 0) + 1`, keep `j.beat = now()`, resolve the poll, and call `note('handed', { id, worker, hands })`.
2. In `book.mjs` → `beat()`: a `handed` job, or a `waiting` job with `j.hands >= 1`, of the same worker becomes `run` (`j.beat = now()`, `note('received', …)`) and gives `ok`. In `done()`: accept such a job as a `run` job (a refused done can come before a beat that failed). In `confirm()`: a `handed` job gives `'given'`.
3. In `book.mjs` → `expire()`: a `handed` job with `t - j.handedAt >= RECEIPT_MS` goes back to `waiting` (`j.at = t`, `note('again', …)`) when `j.hands < MAX_HANDS`, and goes at once to the worker's live poll when it has one (`hand(j)`); else it ends `lost` with `j.reason = 'not received'`. Set `j.reason` on the other lost paths: `waiting` timeout → `no poll`, `run` with no beat → `no beat`; the reservation timeout → `dropped`. `cancel()` sets `j.reason = 'cancelled'` only for a held job (a cancel of a job that ended keeps its reason: the wrapper cancels after every lost read). Every path sets `j.reason` before `end()`. `end()` calls `note(state, { id, worker, reason, code })` for `lost`, `done`, `refused`, `cancelled` and `dropped`.
4. In `book.mjs` → `job()`: the lost answer is `{ state: 'lost', worker, reason }` (reason when set). Update the doc comment of `makeBook()`: the `handed` state, the receipt, the reasons, the options.
5. In `book.mjs` → `makeBook({ now, stallMs = 0, note = () => {} })`: keep `last` (the time of the last `expire()` run; it starts at `now()` when the book is made). In `expire()`, when `stallMs > 0` and `t - last > stallMs`, add `gap = t - last` to `j.at` (reserved, waiting), `j.handedAt` and `j.beat` (handed, run) and `j.read` of each held job before the checks; then set `last = t`. Call `note` inside try/catch, so a log error never leaves a job half changed.
5a. In `book.mjs`, the reader rule (the fence for a wrapper that gave up): `confirm()` sets `j.read = now()`, and `job(id)` sets `j.read = now()` for a held job. Export `READ_MS = 60 * 1000`. `expire()` ends a held job (`waiting`, `handed`, `run`) with no read for `READ_MS` as `lost` with `j.reason = 'no reader'`; the worker's next beat gets 410 and the worker stops its copy. The wrapper reads each job every poll (1 s), so a live wrapper never meets this rule; a wrapper that printed `lost (no answer)` after a stall, and whose one cancel did not arrive, stops reading, and its job ends 60 s after the stall.
5b. In `book.mjs` → `wait()`: end the old poll of the same name (resolve null) before `expire()` runs, so a re-hand in `expire()` never goes to the poll that this request replaces.
6. In `apps/dashboard/features/test-workers/book.test.mjs`: the cases of "Unit tests" for the book.
7. In `apps/dashboard/features/test-workers/routes.mjs`: export `jobLine(event, fields, at = new Date())` that gives `test workers: <YYYY-MM-DD HH:MM:SS> job <id> <text>` (`handed to <worker> (try <hands>)`, `received by <worker>`, `back in the queue (not received)`, `lost (<reason>)`, `done exit <code>`, `refused (<reason>)`, `cancelled`, `dropped`), local time; a reason that does not match `^[a-z ]{1,40}$` prints as `unknown` (the refusal text comes from the worker). In `testWorkersRoutes(ctx, { book, … })`: drop the parameter default of `book`; when no book is given, build `makeBook({ stallMs: 2 * EXPIRE_MS, note: (e, f) => log(jobLine(e, f)) })`. Update its doc comment.
8. In `apps/dashboard/features/test-workers/routes-test-workers.test.mjs`: the routes cases of "Unit tests".
9. In `apps/test-worker/worker.mjs`: export `POLL_TIMEOUT_MS = 55000` (doc comment: the port's 50 s poll plus 5 s) and make it the default of `pollTimeoutMs` in `makeWorker()`. Add `stamp(at = new Date())` (local `YYYY-MM-DD HH:MM:SS`). In `ask()`: when `jobs.has(r.body.id)`, log `test worker <name>: <stamp> job <id> again; already running` and start no second run.
10. In `worker.mjs` → `runJob()`: log `got job <id> <repo> <sha7> <suite>` (repo: the last path part of the normalized origin without `.git`; `part <i>/<n>` added when `parts > 1`) at the start; `done exit <code> in <s> s` after `finish()` with a code; `refused (<reason>)` for each refusal (through `finish()`); `lost (the coordinator answered <404|410>)` in `beat()` before `stopJob()` (it also sets `j.lost = true`); `stopped` when the job ends with `j.stopped` and not `j.lost` (the `stop()` path), so a 410 prints only the `lost` line. Export `BACKOFF_MS = [5000, 30000]` and make it the default of `backoffMs`. Every line starts with `test worker <name>: <stamp> job <id>`.
11. In `apps/test-worker/test/worker.test.mjs`: the worker cases of "Unit tests".
12. In the template `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs` → `jobState()`: 404 gives `{ state: 'lost', reason: 'dashboard restarted' }`; update its doc comment.
13. In the template `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs` → `spillStep()`: for a lost part, the reason is `j.reason` (or `no answer` when `j === null`); the line is `part <i>/<n>: worker <name> lost (<reason>); in line again` when the reason matches `^[a-z ]{1,40}$`, else the old `part <i>/<n>: worker <name> lost; in line again`. Update the header comment (the lost line).
14. In `test/check-slot-remote.test.mjs`: the wrapper cases of "Unit tests".
15. In `skills/bootstrap-project/references/contracts.md`, part "Test line": in the "A remote part" item, a 404 is `lost (dashboard restarted)` and no answer for `CHECK_SLOT_LOST_MS` is `lost (no answer)`; in the "Messages of the test workers" item, the lost message is `part <i>/<n>: worker <name> lost (<reason>); in line again`, and `lost; in line again` when the answer has no reason.
16. In `docs/plans-dashboard.md`, part "Test workers": replace the "A lost worker" item (receipt by the first beat, a second hand to the next poll, the reader rule of 60 s, the lost reasons, the lost line), add an item "The job lines" (the worker's lines on its terminal and the `test workers:` lines in `server.log`, with one example of each), and name the worker's 55 s poll timeout in "The worker command".
17. Run `/changelog-entry`: `changelog.d/20261215-test-workers-lost-first-job.yaml` (kind fixed, scope test-workers).
18. (owner, by hand, after the merge) `npm run restart` on the laptop; `git pull` in the mini's checkout and a restart of `worker.mjs`; `/bootstrap-project --upgrade` in claude-config for the rendered `.claude/scripts/check-slot.mjs` and `check-slot-remote.mjs`.

## Tests

### Unit tests

`apps/dashboard/features/test-workers/book.test.mjs` (fake clock):

- A hand makes the job `handed`; `job()` gives `handed`; the first beat makes it `run` and gives `ok`. Fails with the old book (the state is `run` at once).
- A handed job with no beat for 15 s goes back to `waiting`; the next `wait()` of the same worker gets the same payload; a beat then makes it `run`.
- A handed job with no beat for 15 s while the worker already has a newer live poll goes to that poll at once (`hands` 2), with no wait for the poll's end.
- A late receipt: the job goes back to `waiting` after 15 s, then the first beat of its own worker comes → `ok`, the job is `run`; the same with a refused done → `refused`. A beat of another worker name → `gone`. Fails with a book that accepts beats only in `handed` or `run`.
- A job handed twice with no receipt is `lost` with `reason: 'not received'` and frees the cores; its beat gives `gone`.
- A cancel after the job ended `lost` keeps the reason (`no beat`), and the `note` of the lost event has the reason.
- The timing rule: `POLL_TIMEOUT_MS` (imported from `apps/test-worker/worker.mjs`, not a dashboard feature file, so the feature import rule of `apps/dashboard/AGENTS.md` is kept) is more than 50000 (the port's poll) and `POLL_TIMEOUT_MS + BACKOFF_MS[0] - RECEIPT_MS < WAITING_MS` (`BACKOFF_MS` imported from the same file). Fails with the old 70000.
- A done with `refused` of a `handed` job (no beat before it) gives `ok` and `refused`.
- `job()` reasons: no beat for 30 s → `no beat`; waiting for 60 s → `no poll`; `cancel()` → `cancelled`.
- `stallMs: 10000`: a running job, the clock moves 40 s with no `expire()` call, then a beat → `ok` and the job runs (with `stallMs` 0 the same steps give `gone`).
- `stallMs: 10000`: calls every 5 s and no beat for 30 s → still `lost` with `no beat` (the stall rule does not hide a dead worker).
- `note` order of a job that is received on its second hand and then done: `handed`, `again`, `handed`, `received`, `done` (with the code).
- `note` order of a job that is never received: `handed`, `again`, `handed`, `lost` (reason `not received`).
- A `note` that throws does not change the job state (the job is still handed).
- A beat that comes exactly at the second receipt timeout → `gone` (every call runs `expire()` first, so the job is lost first; the worker stops on 410).
- The reader rule: a running job with beats but no `job()` read for 60 s → `lost` with `no reader`; a job read every 5 s stays `run`. With `stallMs: 10000`, a 40 s gap with no calls does not count against the reader rule.
- `wait()` of a worker whose old poll is still open and whose handed job is at its receipt timeout: the old poll gets null, the new poll gets the job.

`apps/dashboard/features/test-workers/routes-test-workers.test.mjs`:

- `jobLine('lost', { id: '1-2-1', worker: 'mini', reason: 'no beat' }, new Date(2026, 11, 15, 14, 18, 2))` gives `test workers: 2026-12-15 14:18:02 job 1-2-1 lost (no beat)`; the other events give their texts. A reason that does not match `^[a-z ]{1,40}$` (a newline, `sk-test-0000`, 200 characters) prints `unknown`: a worker sets the refusal text (`done()` keeps any string), so the log line never prints it unchecked.
- With no `book` option, a job offered, confirmed to a waiting poll of the worker port and beaten writes the `handed to mini` and `received by mini` lines to the `log` option.

`apps/test-worker/test/worker.test.mjs` (the fake coordinator of the file):

- A job of an allowed origin logs `got job <id> <repo> <sha7> full` and `done exit 0 in <n> s` (with `log` collecting the lines).
- A refused origin logs `refused (origin not allowed)`.
- A 410 beat while the job runs logs `lost (the coordinator answered 410)`.
- The same job id from two polls while the first runs → one run, one done, and one `again; already running` line.
- `POLL_TIMEOUT_MS` is 55000 and `BACKOFF_MS[0]` is 5000 (the exported constants that `makeWorker()` uses as defaults; the timing rule itself is in `book.test.mjs`).
- A 410 beat logs only the `lost` line, no `stopped` line; `stop()` of a running job logs `stopped`.
- A poll that the fake coordinator never answers, with `pollTimeoutMs: 300`, ends and the worker asks again (the next poll arrives): proves that the option is the request timeout of the poll. The fake coordinator of the file (it answers each poll within 30 ms today) gets a "hold the poll" mode for this case.

`test/check-slot-remote.test.mjs`:

- A job answer `{ state: 'lost', worker: 'mini', reason: 'no beat' }` → `part 1/1: worker mini lost (no beat); in line again`.
- A job answer 404 → `lost (dashboard restarted)`.
- A job answer `{ state: 'lost', worker: 'mini' }` (no reason, an old dashboard) → the old line `lost; in line again`.
- A reason with a character outside `[a-z ]` → the old line.

### End-to-end tests

None — the project has no end-to-end harness ("Test (end to end)" is "not available yet" in AGENTS.md). The worker port, the book and the worker meet in the unit tests through real HTTP on loopback.

### Harness constraints

A half-open TCP connection over Tailscale cannot be made on loopback in a unit test. The book tests prove the receipt rule with a poll whose promise is resolved but never read (the worker side is a fake); the real proof is the owner's next branch suite with the mini (Open items).

### AI output

None.

## Browser test

None — no page change. The change is in the coordinator, the worker command and the wrapper's text lines.

## How to verify

Start each test row in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait with `node .claude/scripts/check-slot.mjs wait <its output file>`; run them one after another, not at the same time.

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs one test/check-slot-remote.test.mjs
grep -n "handed" apps/dashboard/features/test-workers/book.mjs
grep -n "lost (" docs/plans-dashboard.md
```

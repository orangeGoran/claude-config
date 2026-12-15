# Plan: test workers 5 — a waiting part waits in the dashboard queue

- **Base**: main
- **Parent**: `.plans/20261213-231135-test-workers-parent.md`
- **Tickets**: #311
- **Sprint**: test-workers
- **Waits for**: claude-config plan 20261213-231135-test-workers-coordinator merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Plan 5 of the parent plan (Plans item 5). In plan 1, a waiting part that finds no free worker gets 204, and the wrapper offers it again after 5 s (`CHECK_SLOT_OFFER_GAP_MS`). This plan puts such a part into a queue in the dashboard instead. The dashboard gives the oldest queued part to the first worker that has enough free cores, at the moment the cores are free. The wrapper sends the offer once and then reads the job state at each poll of its line (1 s, a GET that does not clear the `/api/state` cache). This is the pattern of GitHub Actions runners, Buildbarn and Shopify ci-queue: the job waits in the queue, it is not offered again and again (research 2026-12-15, owner chat).

Example (claude-config; the laptop and the Mac mini `mini` with budget 8, as in plan 1):

1. At 11:00:00 `mini` runs part 3 of a full run (need 6), so it has 2 free cores. Its poll `GET /worker/next` is open (a worker polls again at once while it runs a job).
2. At 11:00:01 a second run on the laptop has part 2 (need 6) waiting. The wrapper sends `POST /api/workers/offer` once. No worker has 6 free cores, but `mini` has a poll now, so the dashboard queues the part and answers 202 `{ state: "queued" }`.
3. The wrapper reads `GET /api/workers/job?id=…` at each line poll (1 s). The answer is `{ state: "queued" }`. Each read keeps the queue entry alive.
4. At 11:00:40.2 `mini` sends `done` for part 3. Its 6 cores are free, its poll is open, and the `match()` at the end of `done()` reserves the queued part 2 for `mini` at once (oldest queued part first).
5. At 11:00:41 the wrapper reads `{ state: "reserved", worker: "mini" }`, checks the tree again, takes its ticket out of the line (`withdraw()`) and confirms, as in plan 1. The part waited about 1 s for the free worker. With plan 1 it waited up to 5 s.
6. Other case: at 11:00:20 the laptop's own line has cores for part 2. The ticket starts here; the wrapper sends `POST /api/workers/cancel`, and the dashboard removes the queue entry.
7. Other case: the wrapper process dies at 11:00:20. No read keeps the entry alive, and the dashboard drops it at the first expiry check after 11:01:20 (60 s; the expiry runs at each book call and every 5 s).

## Context

- Plan 1 code (merged): `apps/dashboard/features/test-workers/book.mjs` (`offer()` reserves only a worker with a live poll and enough free cores, else gives null), `routes.mjs` (`POST /api/workers/offer` → 200, 204, 400 or 410; `GET /api/workers/job`), `worker-port.mjs` (`GET /worker/next` calls `book.seen()` and `book.wait()`), the template `check-slot-remote.mjs` (`offerPart()` maps 200 to `reserved`, 204 to `none`, 410 to `expired`, 400 to `bad`, a network error or a timeout to `error`, and any other status to `other`; `jobState()`), and the offer steps of `main()` in the template `check-slot.mjs` (awaited inline in the poll loop; one offer at a time per run; `nextOffer` after the gap).
- An old wrapper (a project that did not upgrade) maps 202 to `other`, waits the gap and sends the same id again while that part is still its highest waiting part (`idOf(p)` is `<pid>-<ticket>-<try>`, and `other` does not change `p.try`). The book must answer a known queued id with 202 again (and with 200 `reserved` once it is reserved), so an old wrapper keeps working, and each such offer keeps its entry alive.
- `POST` on the main port clears the `/api/state` cache (plan 1, F5). The new flow sends one POST per part; the reads are GETs.
- Plan 2 (`.plans/20261214-145213-test-workers-uncommitted-changes.md`, #296) changes the same offer steps (the patch upload after `reserved`). Its reasons name "the offers repeat every 5 s". The patch path starts at `reserved`, which this plan keeps. The plan that merges second runs `/merge-parent` and adapts.

## Decisions taken for the owner

- **Queue style, as a plan of its own after plan 1.** Owner, 2026-12-15 chat ("queue style is better", "make a ticket/plan for it and add it to the sprint").
- **The wrapper reads the job state at each line poll (1 s), with no long poll on the main port.** A long poll would block the inline offer steps of the poll loop, or need a background promise; a GET each second on loopback is cheap and does not clear the state cache. The wait after a free worker is at most about 1 s.
- **A queue entry lives 60 s after its last offer or read (was 15 s; validation round 1).** One loop of a live wrapper can take more than 15 s (a job body read waits up to 20 s, the line lock up to 10 s, the git checks up to 5 s each), and a live wrapper must not lose its place. A dead wrapper's entry costs at most one 10 s reservation before it is dropped.
- **Queue only when a worker has a poll now or was seen in the last 60 s.** With no worker known, the answer stays 204 and the wrapper waits the gap as in plan 1: a queue entry that no worker can take only costs reads. `w.seen` is set only at the start of a poll that can last 50 s, so a worker with an open poll always counts (validation round 1).
- **One queued or offered part per run, the part with the highest number, as in plan 1.** Queuing every waiting part of a run is a later choice (Open decisions of the parent).
- **The queue is first in, first out across all runs.** A new id joins the end of the queue and the same `match()` runs, so a new offer never takes cores before an older queued part that fits (validation round 1). A part that does not fit the worker with the most free cores does not block a later, smaller part: the match walks the queue oldest first (insertion order of the book's job map, so equal times keep their order) and reserves each part that fits. A large part can then wait while smaller parts keep passing; the docs name this limit.
- **The 10 s confirm window starts at the match, not when the wrapper reads `reserved` (validation round 2).** The wrapper reads each second, so it has about 9 s; a wrapper loop slower than that loses the reservation (the confirm gives `dropped`) and the part goes back to the line, as a slow confirm does in plan 1. No longer window: a dead wrapper must not hold worker cores.
- **No `queued()` count in this plan (validation round 1).** Nothing reads it before plan 4; plan 4 adds what its view needs.
- **The old wrapper is not made to cancel its entries.** An old wrapper never cancels a queued id; its entry lives 60 s after its last offer and can hold worker cores for one 10 s reservation. That is acceptable until the project upgrades (Breaking changes).

## Hard rules

- **Restart after dashboard changes.** The plan changes files of `apps/dashboard/features/test-workers/`. The run is in a worktree, so the report lists `npm run restart` under Open items.
- **No npm dependencies.** Node built-ins only.
- **Public repo: no private data.** Tests use temp repos, `mini`, `laptop` and `sk-test-0000`-style tokens.
- **Global rules affect every project.** The template `check-slot.mjs` and `check-slot-remote.mjs` reach every project at its upgrade. With no `remote.json` nothing new runs. An old wrapper keeps working against the new dashboard (Context).
- **Never stop processes by name.** No new process stop.
- **Tests for logic changes.** New and changed cases in the plan-1 test files (Tests).
- **Docs: current state only.** `docs/plans-dashboard.md` "Test workers" and `skills/bootstrap-project/references/contracts.md` "Test line".

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/workers/offer` | POST | Unchanged: main dashboard port, loopback only and the cross-site check of `server.mjs`. New: the 202 answer; the new wrapper sends one offer per part (an old wrapper still sends one every 5 s). |
| `/api/workers/job` | GET | Unchanged access. The new wrapper reads it each second while a part is queued. |
| `/api/workers/confirm`, `/api/workers/cancel` | POST | Unchanged. |

## Contracts

- `POST /api/workers/offer`: 200 `{ state: "reserved", worker }` (a worker is free now, or the queued id was reserved), 202 `{ state: "queued" }` (new: no worker free now, a worker has a poll now or was seen in the last 60 s; the same id again gives 202 and keeps the entry alive), 204 (no worker with a poll and none seen in the last 60 s, or no project with `testWorkers` has this origin), 400, 410 (unchanged).
- `GET /api/workers/job?id=`: the answer gets the state `queued` (no other key). A read of a queued id keeps its entry alive. A dropped or cancelled queue entry answers as a dropped reservation today (`lost`).
- `POST /api/workers/confirm` of a queued id: 410 `{ state: "dropped" }` (the book gives null), so no wrapper takes a queued id for a job that went to a worker.
- `POST /api/workers/cancel` ends a queued entry as `cancelled` (true for a known id, as today).
- `offerPart()` gives `{ kind: 'queued' }` on 202 (by the status alone: `call()` reads a body only on 200).

## Reference implementation

- Closest existing patterns: the `waiting` state of `book.mjs` (a job that waits for a worker poll, handed out oldest first in `wait()`); the `reserved` path and the `remote` read loop of `spillStep()` in the template `check-slot.mjs`.
- Files read end to end: `apps/dashboard/features/test-workers/book.mjs`, `apps/dashboard/features/test-workers/routes.mjs`, `main()` of the template `check-slot.mjs` (the poll loop, `spillStep()`, `confirmStep()`, `cancelRemote()`), `offerPart()`, `jobState()` and `call()` of the template `check-slot-remote.mjs`.
- Mirror:
  - the hand-out of `waiting` jobs in `wait()` (oldest first) → `match()` (queued jobs oldest first, reserve the worker that fits).
  - the `reserved` branch of `spillStep()` (tree check, `withdraw()`, `confirmStep()`) → the queued part whose read gives `reserved` (the same code, moved into one helper that both paths call).
  - the `remote` read loop of `spillStep()` (`jobState()`, `nullSince`, `lostMs`) → the read of a `queued` part.
  - the `remote` branch of `cancelRemote()` → the cancel of a `queued` part.
- Deviations:
  - A lost queue entry does not use `toLine()` — the part's ticket is still in the line (it was never withdrawn), and `toLine()` forces a second `enqueue`.

## Affected files

- `apps/dashboard/features/test-workers/book.mjs` — modified: the state queued, QUEUE_MS (60 s), SEEN_MS (60 s), match(), offer() queues, confirm(), cancel(), job() and expire() of a queued job; the doc comment of makeBook().
- `apps/dashboard/features/test-workers/routes.mjs` — modified: the 202 answer; the route doc comment.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs` — modified: offerPart() kind queued.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs` — modified: the part state queued in main(); the header comment.
- `apps/dashboard/features/test-workers/book.test.mjs` — modified: the queue cases; the plan-1 cases that expect null with a seen worker.
- `apps/dashboard/features/test-workers/routes-test-workers.test.mjs` — modified: 202, 204, the queued job read, the old-wrapper call sequence.
- `test/check-slot-remote.test.mjs` — modified: the queued wrapper cases.
- `docs/plans-dashboard.md` — modified: "Test workers".
- `skills/bootstrap-project/references/contracts.md` — modified: "Test line".
- `docs/roadmap.md` — modified: the Test workers line.
- `changelog.d/20261215-test-workers-offer-queue.yaml` — new: the release note.

## Wiring & registration

No new wiring — no new route, feature entry, module or export. The offer route of `routes.mjs` gets one more answer, and the wrapper uses the existing `jobState()` and `cancelJob()` of `check-slot-remote.mjs`.

## Breaking changes

None for callers: a new dashboard answers 202 where it answered 204, and an old wrapper treats 202 as "try again after the gap" and sends the same id, which the book answers correctly (Context). An old wrapper never cancels a queued id: when its queued part starts locally, or the wrapper gets a signal, the entry lives 60 s after its last offer, can be reserved in that time and then holds the worker's cores until its 10 s confirm window ends; when its next highest part is offered, the run can have two entries for that time. The plan-1 book tests that expect null with a seen worker change to `queued`: "an offer with no waiting worker gives null" (`book.test.mjs:18`) and the second spec of "the same offer id twice gives one reservation; a second spec while the cores are reserved gives null" (`book.test.mjs:40`). No routes test changes: the only 204 assert there is the origin case (`routes-test-workers.test.mjs:211-215`), and that answer stays 204. `worker-port.test.mjs` calls `book.offer()` only after a `wait()`, so its offers stay `reserved`.

## Steps

1. Read the merged plan-1 code of the files above and their tests. Note in the run report each name or shape that differs from this plan, and follow the code.
2. In `book.mjs`:
   - Add the state `queued` (not in `HOLDS`: it holds no cores; a queued job has no `worker`). Add `QUEUE_MS` (60 s) and `SEEN_MS` (60 s).
   - `offer(spec)`: a known id → `reserved` while it holds, `queued` while queued (refresh its `alive` time), `expired` when ended. A new id: when no worker has a poll now and none was seen in the last `SEEN_MS`, give null and store nothing. Else store it as `queued` with `alive` = now at the end of the job map, run `match()`, and give `{ state: 'reserved', worker }` when the match reserved it, else `{ state: 'queued' }`.
   - Add `match()`: for the queued jobs in the insertion order of the job map (oldest first), pick the worker with a live poll and the most free cores that fits `min(need, budget)` (the same rule as `offer()` today), and reserve it (`state: 'reserved'`, `worker`, `hold`, `at` = now, so the 10 s confirm window starts at the reservation). A job that does not fit stays queued, and the walk goes on.
   - Call `match()` on every path that can free cores or add a poll: at the end of `wait()`, on both returns of `done()` that end a job (`done` and `refused`), in `cancel()` after a held job ends, and at the end of `expire()` (after the drops, so an ended entry is never reserved). Every call runs `expire()` first, so a read of `GET /api/workers` can also reserve a queued part; that is correct.
   - `expire()` drops a queued job with no offer or read for `QUEUE_MS` (`dropped`).
   - `confirm(id)` of a queued job gives null. `cancel(id)` of a queued job ends it as `cancelled`. `job(id)` of a queued job refreshes `alive` and gives `{ state: 'queued' }`.
   - `workers()` is unchanged. Update the doc comment of `makeBook()`.
3. In `routes.mjs`: the offer row answers 202 `{ state: 'queued' }` for a `queued` result. Update the route doc comment.
4. In `check-slot-remote.mjs`: `offerPart()` gives `{ kind: 'queued' }` on 202. Update its doc comment.
5. In `main()` of the template `check-slot.mjs` (the remote ID stays in `p.job`; there is no `p.id`):
   - Move the code after a 200 `reserved` (the tree check, `withdraw()`, `confirmStep()`) into one helper that the offer path and the queued path call. The offer path sets `p.state = 'wait'` before this code today; the helper sets it itself on each failure exit, so a queued part does not stay `queued` with a cancelled job: a tree change → `cancelJob()`, `noSpill`, `p.state = 'wait'`, `p.job = null`; `withdraw()` false or a signal → `cancelJob()`, `p.state = 'wait'`, `p.job = null`, `p.try` + 1.
   - On `queued`: set `p.state = 'queued'`, `p.job = id`, `p.nullSince = null`.
   - Add `queued` to `LIVE`, so the loop does not exit while the only part is queued.
   - The one-offer guard counts `queued` with `offering` and `confirming` (no second offer while a part is queued).
   - In `spillStep()`, for each `queued` part, call `jobState()`: `reserved` → the helper; `queued` → nothing; `lost` (a 404 too) or any other state at once, or null answers for longer than `CHECK_SLOT_LOST_MS` → `cancelJob()`, the part back to `wait` with `p.job = null`, `p.try` + 1 and `nextOffer` after the gap. Do not call `toLine()`: the ticket is still in the line.
   - The start scan reads the ticket of a `queued` part as it reads a `wait` part: a ticket in `run` for this pid → `cancelJob()`, `p.job = null`, then the local start as today; a gone ticket → `cancelJob()`, `p.job = null`, the part back to `wait`, then the gone path as today. A queued part is not in `waitingNow` and is not the `first` part of `ticketsAhead()`.
   - `cancelRemote()` (a signal, a lasting pool error, a setup error) cancels a `queued` part, sets it back to `wait` with `p.job = null`, so the release of the waiting tickets after it gives its ticket back.
   - Update the header comment.
6. Write the test cases of the Tests section, change the two plan-1 book cases of Breaking changes that expect null with a seen worker, and run each file with the "Test (one file)" row.
7. Docs: `docs/plans-dashboard.md` "Test workers" (the queue, the 202, the 60 s rules, the example of the Goal, the limit that a large part can wait while smaller parts pass, the old-wrapper entries of Breaking changes; short); `contracts.md` "Test line" (the `queued` state of the wrapper, the 202, the 410 of a confirm of a queued id); `docs/roadmap.md` (the Test workers line).
8. Add the release note with `/changelog-entry`.
9. (owner, by hand, on the PR branch before the merge) `/bootstrap-project --upgrade`, so `.claude/scripts/check-slot.mjs` gets the template change and `.claude/scripts/check-slot-remote.mjs` is added (this repo's `.claude/scripts/` has no copy of it yet).
10. (owner, by hand, after the merge) `git pull` and `npm run restart`.

## Tests

### Unit tests

- `book.test.mjs` (fake clock):
  - a full worker → `queued`; its `done()` reserves the oldest queued part; a `done()` with `refused` and a `cancel()` of a held job reserve it too; a later `wait()` of a freed worker with no open poll at `done()` reserves it too;
  - two queued parts are reserved in offer order, also with the same clock time;
  - a new offer that fits does not take the cores of an older queued part that fits (FIFO);
  - a part that does not fit does not block a later smaller part;
  - a queued entry with no read for 60 s → `dropped`, its `job()` → `lost`, and a later poll does not reserve it; a read at 59 s keeps it;
  - `cancel()` of a queued id → true, `job()` → `lost`, a later poll does not reserve it;
  - `confirm()` of a queued id → null;
  - the same id again → `queued`, then `reserved` after the match;
  - no worker with a poll and none seen for 60 s → null; a worker with an open poll that was seen 61 s ago → `queued`;
  - the 10 s confirm window counts from the reservation, not from the offer.

### End-to-end tests

- `routes-test-workers.test.mjs` (real book):
  - 202 with a seen but full worker, 204 with no worker seen, `GET /api/workers/job` gives `queued`, a confirm of a queued id gives 410;
  - the call sequence of an old wrapper: offer → 202, the same id after 5 s → 202 (the entry stays alive), the worker frees its cores → the same id → 200 `reserved`, confirm → `given`.
- `test/check-slot-remote.test.mjs` (fake coordinator):
  - a queued part ends on the worker after the fake answers `reserved` to a job read, with exactly one offer POST (count the offers and check the order offer → reads → confirm; a wide time limit, no timing assert);
  - a queued part whose local ticket starts first → a cancel and one local run;
  - a queued part reads `reserved`, then its local ticket starts before `withdraw()` → a cancel, no confirm and one local run (as the offer-path test at `test/check-slot-remote.test.mjs:433`);
  - a queued part reads `reserved`, then the tree changes → a cancel, no confirm, no more offers and one local run;
  - the only part of a run is queued → the run does not exit before the fake reserves it;
  - a `lost` answer and a 404 → a cancel and the next offer after the gap with the next try id, with no second ticket in the line;
  - an offer answer 503 (kind `other`) → the same id again after the gap (the path that an old wrapper takes for 202);
  - SIGTERM while queued → a cancel and exit 143.

### Harness constraints

- The book tests use a fake clock; the 60 s and 10 s rules are checked by the clock, not by real time.
- The wrapper tests use a fake coordinator on 127.0.0.1 (`coordinator()` of `test/check-slot-remote.test.mjs`), so the real book and the wrapper meet only in the routes test (the old-wrapper call sequence) and not in one process test.
- No plan-1 copy of the wrapper is in the tree after the change (the test runs the template), so the old-wrapper behavior is checked by its call sequence against the real book and by the 503 case.
- "Test (end to end)" is not available in this repo.

## Browser test

None — the plan changes no screen (the worker view is plan 4).

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/worker-port.test.mjs
node .claude/scripts/check-slot.mjs one test/check-slot-remote.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs full
node .claude/scripts/changelog-validate.mjs --base origin/main
```

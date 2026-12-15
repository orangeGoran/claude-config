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

1. At 11:00:00 `mini` runs part 3 of a full run (need 6), so it has 2 free cores. Its poll `GET /worker/next` is open.
2. At 11:00:01 a second run on the laptop has part 2 (need 6) waiting. The wrapper sends `POST /api/workers/offer` once. No worker has 6 free cores, but `mini` polled in the last 60 s, so the dashboard queues the part and answers 202 `{ state: "queued" }`.
3. The wrapper reads `GET /api/workers/job?id=…` at each line poll (1 s). The answer is `{ state: "queued" }`. Each read keeps the queue entry alive.
4. At 11:00:40.2 `mini` sends `done` for part 3. Its 6 cores are free. Its next poll arrives at 11:00:40.3, and the dashboard reserves the queued part 2 for `mini` at once (oldest queued part first).
5. At 11:00:41 the wrapper reads `{ state: "reserved", worker: "mini" }`, checks the tree again, takes its ticket out of the line (`withdraw()`) and confirms, as in plan 1. The part waited about 1 s for the free worker. With plan 1 it waited up to 5 s.
6. Other case: at 11:00:20 the laptop's own line has cores for part 2. The ticket starts here; the wrapper sends `POST /api/workers/cancel`, and the dashboard removes the queue entry.
7. Other case: the wrapper process dies at 11:00:20. No read keeps the entry alive, and the dashboard drops it at 11:00:35 (15 s).

## Context

- Plan 1 code (merged): `apps/dashboard/features/test-workers/book.mjs` (`offer()` reserves only a worker with a live poll and enough free cores, else gives null), `routes.mjs` (`POST /api/workers/offer` → 200, 204, 400 or 410; `GET /api/workers/job`), `worker-port.mjs` (`GET /worker/next` calls `book.seen()` and `book.wait()`), the template `check-slot-remote.mjs` (`offerPart()` maps 204 to `none` and any other status to `other`; `jobState()`), and the offer steps of `main()` in the template `check-slot.mjs` (awaited inline in the poll loop; one offer at a time per run; `nextOffer` after the gap).
- An old wrapper (a project that did not upgrade) maps 202 to `other`, waits the gap and sends the same id again. The book must answer a known queued id with 202 again (and with 200 `reserved` once it is reserved), so an old wrapper keeps working, and each such offer keeps its entry alive.
- `POST` on the main port clears the `/api/state` cache (plan 1, F5). The new flow sends one POST per part; the reads are GETs.
- Plan 2 (`.plans/20261214-145213-test-workers-uncommitted-changes.md`, #296) changes the same offer steps (the patch upload after `reserved`). Its reasons name "the offers repeat every 5 s". The patch path starts at `reserved`, which this plan keeps. The plan that merges second runs `/merge-parent` and adapts.

## Decisions taken for the owner

- **Queue style, as a plan of its own after plan 1.** Owner, 2026-12-15 chat ("queue style is better", "make a ticket/plan for it and add it to the sprint").
- **The wrapper reads the job state at each line poll (1 s), with no long poll on the main port.** A long poll would block the inline offer steps of the poll loop, or need a background promise; a GET each second on loopback is cheap and does not clear the state cache. The wait after a free worker is at most about 1 s.
- **A queue entry lives 15 s after its last offer or read.** A dead wrapper must not hold a place in the queue; 15 s covers a slow poll of a busy machine.
- **Queue only when a worker was seen in the last 60 s.** With no worker known, the answer stays 204 and the wrapper waits the gap as in plan 1: a queue entry that no worker can take only costs reads.
- **One queued or offered part per run, the part with the highest number, as in plan 1.** Queuing every waiting part of a run is a later choice (Open decisions of the parent).
- **The queue is first in, first out across all runs.** A part that does not fit the worker with the most free cores does not block a later, smaller part: the match walks the queue oldest first and reserves each part that fits.

## Hard rules

- **Restart after dashboard changes.** The plan changes files of `apps/dashboard/features/test-workers/`. The run is in a worktree, so the report lists `npm run restart` under Open items.
- **No npm dependencies.** Node built-ins only.
- **Public repo: no private data.** Tests use temp repos, `mini`, `laptop` and `sk-test-0000`-style tokens.
- **Global rules affect every project.** The template `check-slot.mjs` and `check-slot-remote.mjs` reach every project at its upgrade. With no `remote.json` nothing new runs. An old wrapper keeps working against the new dashboard (Context).
- **Never stop processes by name.** No new process stop.
- **Tests for logic changes.** New and changed cases in the plan-1 test files (Tests).
- **Docs: current state only.** `docs/plans-dashboard.md` "Test workers" and `skills/bootstrap-project/references/contracts.md` "Test line".

## Contracts

- `POST /api/workers/offer`: 200 `{ state: "reserved", worker }` (a worker is free now, or the queued id was reserved), 202 `{ state: "queued" }` (new: no worker free now, a worker was seen in the last 60 s; the same id again gives 202 and keeps the entry alive), 204 (no worker seen in the last 60 s, or no project with `testWorkers` has this origin), 400, 410 (unchanged).
- `GET /api/workers/job?id=`: the answer gets the state `queued` (no other key). A read of a queued id keeps its entry alive. A dropped queue entry answers as a dropped reservation today (`lost`).
- `POST /api/workers/cancel` removes a queued entry (true for a known id, as today).
- `offerPart()` gives `{ kind: 'queued' }` on 202.

## Affected files

- `apps/dashboard/features/test-workers/book.mjs`: the state `queued`, `QUEUE_MS` (15 s), `SEEN_MS` (60 s), one `match()` that runs in `wait()`, `done()`, `cancel()` and `expire()`; `offer()` queues; `job()` keeps a queued entry alive.
- `apps/dashboard/features/test-workers/routes.mjs`: the 202 answer.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs`: `offerPart()` kind `queued`.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs`: the part state `queued` in the offer steps.
- Tests: `book.test.mjs`, `routes-test-workers.test.mjs`, `test/check-slot-remote.test.mjs`.
- Docs: `docs/plans-dashboard.md`, `skills/bootstrap-project/references/contracts.md`, `docs/roadmap.md` (the Test workers line), the changelog entry.

## Breaking changes

None for callers: a new dashboard answers 202 where it answered 204, and an old wrapper treats 202 as "try again after the gap" and sends the same id, which the book answers correctly (Context). A test of plan 1 that expects 204 with a seen worker changes to 202.

## Steps

1. Read the merged plan-1 code of the files above and their tests. Note in the run report each name or shape that differs from this plan, and follow the code.
2. In `book.mjs`: add the state `queued` (not in `HOLDS`: it holds no cores). `offer(spec)`: a known id → `reserved` while it holds, `queued` while queued (refresh its `alive` time), `expired` when ended; a new id → reserve as today when a worker fits; else, when a worker was seen in the last `SEEN_MS`, store it as `queued` with `at` and `alive` = now and give `{ state: 'queued' }`; else null. Add `match()`: for the queued jobs oldest first, pick the worker with a live poll and the most free cores that fits `min(need, budget)`, and reserve it (`state: 'reserved'`, `at` = now, so the 10 s confirm window starts at the reservation). Call `match()` at the end of `wait()`, `done()`, `cancel()` and `expire()`. `expire()` drops a queued job with no offer or read for `QUEUE_MS` (`dropped`). `job(id)` of a queued job refreshes `alive` and gives `{ state: 'queued' }`. `workers()` is unchanged; add `queued()` → the count, for plan 4's view. Update the doc comment of `makeBook()`.
3. In `routes.mjs`: the offer row answers 202 `{ state: 'queued' }` for a `queued` result. Update the route doc comment.
4. In `check-slot-remote.mjs`: `offerPart()` gives `{ kind: 'queued' }` on 202. Update its doc comment.
5. In `main()` of the template `check-slot.mjs`: on `queued`, set `p.state = 'queued'` and keep `p.id`. At each poll, for a part in `queued`, call `jobState()`: `reserved` → the path of a 200 `reserved` today (the tree check, `withdraw()`, confirm); `queued` → nothing; `lost` or null for longer than `CHECK_SLOT_LOST_MS` → the part back to `wait`, the next offer after the gap with `<try>` + 1. A part in `queued` that gets its local ticket first → `cancelJob()`, then the local run. A signal → `cancelJob()`. `queued` counts as "this run has an offer out" (no second offer), is skipped like `offering` by the gone scan and `ticketsAhead()`, and is not ended. Update the header comment.
6. Write the test cases of the Tests section, change the plan-1 cases that expect 204 with a seen worker, and run each file with the "Test (one file)" row.
7. Docs: `docs/plans-dashboard.md` "Test workers" (the queue, the 202, the 15 s and 60 s rules, the example of the Goal, short); `contracts.md` "Test line" (the `queued` state of the wrapper, the 202); `docs/roadmap.md` (the Test workers line).
8. Add the release note with `/changelog-entry`.
9. (owner, by hand, on the PR branch before the merge) `/bootstrap-project --upgrade`, so `.claude/scripts/check-slot.mjs` and `check-slot-remote.mjs` ship with the template change.
10. (owner, by hand, after the merge) `git pull` and `npm run restart`.

## Tests

- `book.test.mjs` (fake clock): a full worker → `queued`; its poll after a `done` reserves the oldest queued part; two queued parts are reserved in offer order; a part that does not fit does not block a later smaller part; a queued entry with no read for 15 s → `dropped`, its `job()` → `lost`; a read at 14 s keeps it; `cancel()` removes it; the same id again → `queued`, then `reserved` after the match; no worker seen for 60 s → null; the 10 s confirm window counts from the reservation, not from the offer.
- `routes-test-workers.test.mjs`: 202 with a seen but full worker, 204 with no worker seen, `GET /api/workers/job` gives `queued`.
- `test/check-slot-remote.test.mjs`: a queued part runs on the worker within about 2 s after the fake frees the worker, with one offer POST (count the offers); a queued part whose local ticket starts first → a cancel and one local run; an old-style flow (the fake answers 202, the wrapper is the plan-1 copy) still ends on the worker; a `lost` answer → the next offer after the gap; SIGTERM while queued → a cancel and exit 143.

## Browser test

None — the plan changes no screen (the worker view is plan 4).

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one test/check-slot-remote.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs full
node .claude/scripts/changelog-validate.mjs --base origin/main
```

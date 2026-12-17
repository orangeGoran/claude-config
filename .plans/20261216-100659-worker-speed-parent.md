> **Master plan.** This file holds no implementation steps.

# Parent plan: the speed of each test worker, and placement by speed

- **Tickets**: #342
- **Sprint**: test-workers
- **Related parent**: `.plans/20261213-231135-test-workers-parent.md` (the coordinator, the queue and the spill that this work changes)

## Goal

The coordinator knows how fast each test worker and this Mac are, and it sends a waiting test part to the machine that ends it first. Today `bestFor()` in `apps/dashboard/features/test-workers/book.mjs` takes the worker with the most free cores, and the queue (#311) and the branch suite spill (#319) do not know the speed of a worker.

Example: worker `mini` (8 cores) runs the fixed workload in 40 s, worker `pc` (16 cores) in 70 s, this Mac in 45 s. Plan 1 shows `mini 40 s`, `pc 70 s` and `this Mac 45 s` in the 🧪 Test line drawer. Plan 2 sends a waiting part to `mini` first, also when `pc` has more free cores, and keeps the part in the local line when this Mac frees its cores sooner than `pc` would end the part.

## Decisions taken for the owner

- **The workload.** A fixed set of synthetic test files in `apps/test-worker/bench/` (CPU work, JSON, file I/O, child processes: the work that the real suites do), run with `node --test --test-concurrency=2`. The same files on every machine, with a version number (`BENCH_V`); a new version makes every old score stale. Reason: the real suites change each day, so their run time cannot compare two machines; concurrency 2 keeps the score a per-part speed, not a core count (the cores already count in the placement).
- **The score.** The average wall time (ms) of 3 runs, with the time of the measure and the version. A lower number is a faster machine. A run during which the machine's own test line had a running ticket is dropped and measured again (at most 6 tries); fewer than 3 clean runs keep the old score. Reason: a busy machine gives a slow number that is not its speed.
- **The refresh.** A worker measures at its start (before its first poll) when it has no score, the score is older than 24 h, or the version changed; then once a day, between two polls, while it holds no job. This Mac is measured by the dashboard, only while the worker port is on, the score is missing, older than 24 h or of an old version, and the local test line has no ticket (a check every 10 min). Real run times do not change the score in plan 1. Reason: a daily measure in a quiet moment costs about 1–2 min of one machine and needs no history; real run times mix the speed with the size of each suite.
- **The placement rule (plan 2).** Among the workers that fit a part now (not off, a live poll, enough free cores, OS and caps), the worker with the lowest score wins; a tie goes to the most free cores; a worker with no score comes after every worker with a score. A worker that is slower than this Mac takes a part only after the part waited in the local line for at least the extra time that the worker needs: `wait ≥ (score_worker / score_here − 1) × the part's expected local time`. A part with no known local time uses 60 s. With no score for this Mac, the rule is "fastest worker first" only. Reason: a fast machine ends a part sooner even with fewer cores; a slow worker is still better than a long local wait.

## Plans

1. **The speed score: benchmark, scores and the drawer column** — `.plans/20261216-100659-worker-speed-score.md`. The benchmark script and its workload, the score file of each worker and of this Mac, the score in the worker's poll, the score in `GET /api/workers`, and a Speed column plus a "This Mac" line in the 🧪 Test line drawer (the Shipyard workers view of #298). The placement does not change. The owner can try it first: the drawer shows the three numbers.
2. **Placement by speed** — `.plans/20261216-103818-worker-speed-placement.md`. Waits for plan 1 merged. The match of `book.mjs` uses the placement rule above (fastest worker first, the slow-worker wait rule). Decisions of the plan: the rule lives only in the book (the offer of `check-slot.mjs` does not change; the wait counts from the time the book queued the entry); the expected local time is the last run time of the same part on a worker, scaled by the two scores, else 60 s (in memory, at most 200 parts); real run times do not correct the score; the branch suite spill (#319) keeps its count of free workers (the book places the spilled part), and `freeWorkers()` gets two fixes (it reads `seenAt` and skips an off worker).

3. **This Mac in the owner's order** — `.plans/20261217-125906-this-mac-in-worker-order.md`. In My order the owner moves This Mac like a worker; a worker above This Mac gets a part before it starts here (an ahead offer before the line join), a worker below gets it only from the line spill. Owner decisions (2026-12-17): only My order changes the placement (Fastest first keeps this Mac first); the speed score is only for display.

## Open decisions

- A score per project (a project whose tests need a lot of memory can be slow on a machine that the workload calls fast) is not part of this parent.

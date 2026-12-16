# Plan: place test parts by worker speed

- **Base**: main
- **Parent**: `.plans/20261216-100659-worker-speed-parent.md`
- **Tickets**: orangegoran/claude-config#342
- **Sprint**: test-workers
- **Waits for**: claude-config plan 20261216-100659-worker-speed-score merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

The coordinator gives a waiting test part to the machine that ends it first. Today `bestFor()` in `apps/dashboard/features/test-workers/book.mjs` takes the free worker with the most free cores. After this plan it takes the fastest free worker (the lowest speed score of plan 1), and a worker that is slower than this Mac gets a part only after the part waited long enough that the worker still ends it sooner. This is plan 2 of the parent plan ("Placement by speed").

Example: `mini` (8 cores, score 40 s) and `pc` (16 cores, score 70 s) both poll with free cores; this Mac scores 45 s. The `full` suite of claude-config, part 1/1, waits in the local line and is offered.
1. `mini` is the fastest free worker and faster than this Mac: the offer gets `reserved` for `mini` at once (today it would go to `pc`, which has more free cores).
2. `mini` is busy; only `pc` is free. `pc` is slower than this Mac: ratio 70 / 45 = 14/9. The last run of this part on a worker took 140 s on `mini`, so the expected local time is 140 × 45 / 40 = 157.5 s, and the part must wait (14/9 − 1) × 157.5 = 87.5 s. The offer is queued (202). When this Mac frees cores first, the local ticket starts and the wrapper cancels the entry (today's queue rule). When the part waited 87.5 s and is still queued, the book reserves `pc`.

## Context

- Parent plan sections: Decisions taken for the owner ("The placement rule (plan 2)"), Plans item 2, Open decisions (the source of the expected local time; real run times as a correction).
- Decisions taken for this plan: see Decisions taken for the owner below; they also close the two open decisions of the parent plan for plan 2.
- Open decisions this plan does not take: a score per project (out of the parent's scope).
- Depends on plan 1 (`.plans/20261216-100659-worker-speed-score.md`, not merged when this plan was written): `book.seen()` keeps `w.speed` (`{ ms, at, v }` or null), `apps/test-worker/bench.mjs` exports `BENCH_V`, and `testWorkersRoutes()` keeps the live `makeHereSpeed()` (`state().speed` of this Mac). The names below are the names that plan 1 defines; the implementer opens them in the merged code first and stops with an Open item when one differs.
- Pipeline tickets: none of the open `from-pipeline` tickets touches the placement (`gh issue list --label from-pipeline --state open`, read on 2026-12-16). #333 (two workers with the same name) touches `book.seen()`, but has another cause.
- Defects found on the way (fixed here because this plan changes the same function): `freeWorkers()` in `apps/dashboard/features/test-line/branch-suite-core.mjs` reads `w.seen`, but `book.workers()` gives `seenAt` (`book.mjs` `workers()`), so a worker between two polls never counts as free; and it does not skip an off worker (`off: true`), so the branch suite can start a spill job for a worker that gets no part.
- Old data: none. The run-time history is in memory only (it starts empty after each dashboard restart); the score files come from plan 1.

## Decisions taken for the owner

- **The rule lives only in the book (no wrapper change).** The order and the slow-worker wait are decided in `match()` of `book.mjs`; the offer body of `check-slot.mjs` does not change. The wait counts from the time the book first queued the entry (`j.queuedAt`, the time of the offer). Reason: no template change for every project, and the wrapper already reads a queued entry each second, so a later reservation reaches it.
- **The order.** Of the workers that fit a part now (`fits()`: on, a live poll, enough free cores, OS and caps), a worker with a valid score (its `v` is this dashboard's `BENCH_V`) comes first, the lowest `ms` first; a tie goes to the most free cores, and a full tie keeps the book order (a stable sort, as the first-found rule of today's `bestFor()`). A worker with no valid score comes after every scored worker, the most free cores first (today's rule). Reason: the parent rule; with no scores at all the book acts as today.
- **The slow-worker wait.** When this Mac has a valid score and a scored worker is slower (`w.ms > hereMs`), that worker can take a queued part only when `now − j.queuedAt ≥ (w.ms / hereMs − 1) × expectedLocal(spec)`, compared with no rounding. A worker with no score has no wait (it is not known to be slower). With no valid score for this Mac (also `hereMs` ≤ 0) there is no wait. A queued part that waits for a slow worker does not block a younger part that another worker can take now (the match walks every queued entry, as today). A part offered again with a new id (after its entry was lost or dropped) starts its wait again; this is accepted (the wrapper reads its entry each second, so a loss is rare). Reason: the parent rule.
- **The expected local time (parent open decision 1).** The book keeps the run time of the last done job of the same part on a worker (key: origin, suite, part, parts and args), scaled to this Mac: `run time × hereMs / workerMs` (both scores valid at the done time; else it keeps nothing). With no kept time the default is 60 s. The run time is the time from the first hand (a new field `j.firstAt`, set by the first `hand()` only; `handedAt` changes on each hand) to the done; the stall rule moves `j.firstAt` too. A part that runs on this Mac keeps no time. At most 200 keys; the oldest goes first. Reason: real times of the same part, with no new file and no wrapper change; the local line does not record run times today.
- **Real run times do not correct the score (parent open decision 2).** The score changes only through the benchmark of plan 1. Reason: a run time mixes the speed with the size of the suite and the fetch time; the scaled run time above already uses it where it counts.
- **The branch suite spill keeps its count.** `freeWorkers()` still counts the free Mac workers (the start rule of #319 needs only "one is free"); the book places the part by the rule above. Two defects of `freeWorkers()` are fixed (it reads `seenAt`, and it skips an off worker). Reason: the branch suite never picks a worker by name, so an order there would change nothing; the parent wording "picks a free worker by the same order" is met by the book, which places the spilled part.
- **The match runs at least each 5 s.** A queued part that waits for the slow-worker time is reserved at the first `expire()` after the time is reached (the 5 s timer of `routes.mjs`, or any call). Reason: the existing timer; no new timer.
- **The drawer is unchanged.** The scores show from plan 1; a part that waits for a faster machine shows as a waiting run row as today. Reason: no new screen state; the docs explain the rule.
- Your order vs. the slow-worker wait: option B (a worker in the owner's order gets parts in that order, with no slow-worker wait), from the owner's answer in the plan chat. Decided by the owner.
- Which PR for the owner's order: option B (add it to PR #351), from the owner's answer in the plan chat. Decided by the owner.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/features/test-workers/` and `apps/dashboard/features/test-line/branch-suite-core.mjs`. The run is in a worktree, so its report lists `npm run restart` under Open items.
- **No npm dependencies.** Only plain JavaScript in existing modules.
- **Public repo: no private data.** Tests and docs use the made-up names `mini`, `pc`, `mini-test`, `pc-test` and `https://github.com/example/claude-config.git`.
- **Global rules affect every project.** Not touched: no change to the root `CLAUDE.md`, `skills/` or the check-slot templates.
- **Never stop processes by name.** No process is started or stopped by this plan.
- **Tests for logic changes.** A new `apps/dashboard/features/test-workers/book-placement.test.mjs`; new cases in, `apps/dashboard/features/test-workers/routes-test-workers.test.mjs` and `apps/dashboard/features/test-line/branch-suite-core.test.mjs`; the worker fixtures of `branch-suite-core.test.mjs`, `branch-suite-spill.test.mjs` and `branch-suite-merge-back.test.mjs` move from `seen` to `seenAt`.
- **Docs: current state only.** `docs/plans-dashboard.md` "Test workers" gets the placement rule in ASD-STE100, one line per paragraph; the check text that says "the coordinator gives a part to the worker with the most free cores" changes to the new rule.

## Contracts

- `makeBook()` gets two options: `benchV` (default null: no score is valid, so the book acts as today) and `hereSpeed` (a function that gives this Mac's score `{ ms, at, v }` or null; default `() => null`; not named `here`, because `testWorkersRoutes()` of plan 1 has an option `here` that is a `makeHereSpeed()` object). Consumer: `testWorkersRoutes()` in `routes.mjs`.
- `freeWorkers(list, now)` reads `seenAt` (not `seen`) and skips `off: true`. Consumer: `branch-suite.mjs` (`freeNow()`), and its tests.
- No HTTP change: the offer, confirm, job and poll bodies and answers stay the same. A queued answer (202) can now come while a slower worker is free.

## Reference implementation

- Closest existing pattern: `bestFor()` and `match()` in `book.mjs` (the queue match of #311), with `fits()`, `heldBy()` and the fake clock tests of `book.test.mjs`; the OS and caps filters (`osFits()`, `capsFit()`) as small exported rules.
- Files read end to end: `apps/dashboard/features/test-workers/book.mjs`, `apps/dashboard/features/test-workers/routes.mjs`, `apps/dashboard/features/test-line/branch-suite-core.mjs` (`freeWorkers()`, `startKind()`), the head of `apps/dashboard/features/test-workers/book.test.mjs` (`fake()`, `spec()`), the `freeWorkers` cases of `branch-suite-core.test.mjs` and the `MAC` fixture of `branch-suite-spill.test.mjs`, and plan 1.
- Mirror:
  - `osFits(w, spec)` (an exported rule) → `speedOf(w, benchV)` (the valid score ms or null) and `slowWait(workerMs, hereMs, expectMs)` (the wait in ms, 0 when not slower), exported from `book.mjs`.
  - `bestFor(spec)` → `bestFor(spec, j)`: the same `fits()` filter, then the new order and the slow-worker wait.
  - The kept ended jobs (`KEEP_MS`) → the kept run times (a `Map` of at most `RUN_KEYS` = 200 keys).
- Deviations: `match()` gets the job (for `j.queuedAt`) — the wait needs the queue time of the entry; `bestFor()` is used only by `match()` (checked with grep for `bestFor(` in `book.mjs`).

## Affected files

- `apps/dashboard/features/test-workers/book.mjs` — modified: options benchV and hereSpeed; speedOf(), slowWait(), RUN_KEYS, DEFAULT_LOCAL_MS; the new order and wait in bestFor() and match(); j.queuedAt and j.firstAt; the run-time history in done(); the doc comment of makeBook().
- `apps/dashboard/features/test-workers/book-placement.test.mjs` — new: the placement cases (book.test.mjs has 1024 lines already).
- `apps/dashboard/features/test-workers/routes.mjs` — modified: passes benchV and hereSpeed to makeBook().
- `apps/dashboard/features/test-workers/routes-test-workers.test.mjs` — modified: the wiring case.
- `apps/dashboard/features/test-line/branch-suite-core.mjs` — modified: freeWorkers() reads seenAt and skips an off worker; its doc comment.
- `apps/dashboard/features/test-line/branch-suite-core.test.mjs` — modified: the freeWorkers cases use seenAt; an off case.
- `apps/dashboard/features/test-line/branch-suite-spill.test.mjs` — modified: the MAC fixture and the "seen 2 min ago" case use seenAt.
- `apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs` — modified: its worker fixture uses seenAt (it passes today only because it polls).
- `docs/plans-dashboard.md` — modified: "Test workers": the placement rule, the queue text, and the check text of "Add a test worker computer"; "Branch suites" (Spill): a free worker is also not off.
- `docs/roadmap.md` — modified: the Test worker speed line says plan 2 is written.
- `changelog.d/20261216-test-workers-speed-placement.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `speedOf`, `slowWait`, `RUN_KEYS`, `DEFAULT_LOCAL_MS` | `apps/dashboard/features/test-workers/book.mjs` | named exports | used inside `book.mjs`; `book-placement.test.mjs` | none |
| `makeBook({ benchV, hereSpeed })` | `book.mjs` | `makeBook` | `routes.mjs` (`book ??= makeBook({ … })`), with `BENCH_V` that plan 1 imports into `routes.mjs` and the live here of plan 1 | none |

No new route, module, queue or `CTX` key.

## Breaking changes

- `makeBook()`: new optional options; every caller with none (the tests, a `book` passed to `testWorkersRoutes()`) keeps today's order (no score is valid with `benchV` null).
- The placement: with scores, a part can go to a worker with fewer free cores, and a slow worker can get a part later than today. Consumers: the wrapper (`check-slot.mjs` reads queued entries; no change needed) and the branch suite spill (counts only). With only a free worker that is slower than this Mac, a spill suite starts as today, but its part waits in the queue for the slow-worker time and can start here first when this Mac frees cores.
- Plan 1's book case "two workers with speeds 40000 and 70000 → the one with 8 free cores" stays as it is: it makes the book with no `benchV`, so no score is valid and the old order holds. The new cases below pass `benchV: 1`.
- `freeWorkers()`: a list item with `seen` but no `seenAt` (only the old test fixtures) no longer counts as seen; the real list from `book.workers()` has `seenAt`.

## Steps

1. Open the merged plan 1 code and check its names: `w.speed` in `book.mjs` `seen()`, `BENCH_V` in `apps/test-worker/bench.mjs`, its import in `routes.mjs`, and the live here variable and `state()` in `routes.mjs`. A name that differs: use the merged name and write it in the run report.
2. In `apps/dashboard/features/test-workers/book.mjs` add, with doc comments: `DEFAULT_LOCAL_MS = 60 * 1000`; `RUN_KEYS = 200`; `speedOf(w, benchV)` → `w.speed.ms` when `benchV` is a number, `w.speed` is an object and `w.speed.v === benchV`, else null; `slowWait(workerMs, hereMs, expectMs)` → 0 when one score is null, `hereMs <= 0` or `workerMs <= hereMs`, else `(workerMs / hereMs - 1) * expectMs` with no rounding (a fraction of a ms stays, so the compare never lets a worker in before the minimum).
3. In `makeBook()` add the options `benchV = null` and `hereSpeed = () => null`; a helper `hereMs()` gives `speedOf({ speed: hereSpeed() }, benchV)` (an error of `hereSpeed()` gives null); `match()` calls it once per run and passes the value to `bestFor()`, and `done()` calls it once (plan 1's `state()` reads `test-speed.json` on each call, and `match()` runs on every book call). Add `runKey(spec)` = `JSON.stringify([origin, suite, part, parts, args])` and a `runs` Map. In `offer()`, set `j.queuedAt = now()` on a new entry. In `hand()`, set `j.firstAt ??= now()` next to `j.handedAt = now()`.
4. Change `bestFor(spec, j, here)` (`here` = the `hereMs()` value of this match run): collect the workers that `fits()`; sort them with a stable sort (`Array.prototype.sort` is stable): scored (speedOf not null) before unscored, the lower ms first, then the more free cores; drop a scored worker when `now() − j.queuedAt < slowWait(ms, here, expected(spec))` (`expected(spec)` = `runs.get(key)` when `runs.has(key)` — a kept 0 counts — else `DEFAULT_LOCAL_MS`); give the first one (with `free` and `hold` as today) or null. In `match()` compute `const here = hereMs()` once, then `bestFor(j.spec, j, here)` for each queued entry (a null still means `continue`, so a younger part behind it is tried). In the stall rule of `expire()`, add the gap to `j.queuedAt` of a queued entry (as to `j.alive`), and to `j.firstAt` of every held job where `j.firstAt !== undefined` (also a `waiting` job after a hand; a reserved job that was never handed has no `firstAt` and gets none), so a dashboard stall counts neither as wait time nor as run time.
5. In `done()` (the `{ code, output }` path, not a refusal), when `j.firstAt` is a number, the worker's `speedOf()` and `hereMs()` are both not null: put `runKey(j.spec)` → `(now() − j.firstAt) × hereMs / workerMs` into `runs` (delete it first, so the newest key goes last; when `runs.size > RUN_KEYS`, delete the first key).
6. Update the doc comment of `makeBook()`: the options, the new order in the match text, the slow-worker wait and the run-time history.
7. Add the cases of Tests → book to a new file `apps/dashboard/features/test-workers/book-placement.test.mjs` (`book.test.mjs` has 1024 lines, `wc -l`; the rule of `apps/dashboard/AGENTS.md` keeps a file under about 800 lines), with its own `fake()` and a `spec(id, { need, args, os })` helper as in `book.test.mjs`; `npm test` picks it up through `apps/dashboard/features/*/*.test.mjs`.
8. In `apps/dashboard/features/test-workers/routes.mjs` pass `benchV: BENCH_V` and `hereSpeed: () => <the live here of plan 1>?.state()?.speed ?? null` to the default `makeBook({ … })` (a `book` option of a test stays as given). Update the doc comment of `testWorkersRoutes()`, also the `POST /api/workers/offer` line: 202 can also come while a slower worker is free (the slow-worker wait). Add the case of Tests → routes to `routes-test-workers.test.mjs`.
9. In `apps/dashboard/features/test-line/branch-suite-core.mjs` change `freeWorkers()`: `Number.isFinite(w.seenAt) && now - w.seenAt < SEEN_MS` and `w.off !== true`; update its doc comment and example. Change the `freeWorkers` cases of `branch-suite-core.test.mjs`, the `MAC` fixture and the "seen 2 min ago" case of `branch-suite-spill.test.mjs`, and the worker fixture of `branch-suite-merge-back.test.mjs` from `seen` to `seenAt`, and add the cases of Tests → branch suite.
10. Change `docs/plans-dashboard.md` "Test workers": a paragraph **The placement.** (the order, the slow-worker wait with the example of the Goal, the expected local time and its default, that a part run on this Mac keeps no time, that a dashboard restart empties the run-time history, that a part offered again with a new id waits again, that a worker with no score keeps today's rule), a sentence in **The queue.** (a part can be queued while a slower worker is free), and the check text in "Add a test worker computer" ("the coordinator gives a part to the worker with the most free cores") changes to "the fastest free worker (with no scores: the one with the most free cores; a worker slower than this Mac gets it only after the slow-worker wait)". In "Branch suites", the **Spill** text "A worker is free when it polls or polled less than 60 s ago, holds no cores and runs macOS" adds "and is not off".
11. Change the Test worker speed line of `docs/roadmap.md` (plan 1 adds it): "plan 2 (placement by speed, `.plans/20261216-103818-worker-speed-placement.md`) is written". (The parent plan already names this plan; the planning chat updated it.)
12. Add `changelog.d/20261216-test-workers-speed-placement.yaml` with `/changelog-entry` (a waiting test part goes to the fastest free worker; a slower worker waits until it still ends the part sooner).

## Tests

### Unit tests

Book (`book-placement.test.mjs`, the `fake()` clock; `fake({ benchV: 1, hereSpeed: () => hereScore })`; workers get scores through `seen(name, { budget, os: 'darwin', caps: [], speed })`). Keep-alive rule for every long case: a queued or held entry is read with `book.job(id)` at least every 30 s of fake time (`QUEUE_MS` and `READ_MS` are 60 s), and a running job gets `book.beat(name, id)` at least every 20 s (`BEAT_MS` is 30 s), so the existing expiry never ends it before the assertion:
- `speedOf()`: a score with `v` 1 and `benchV` 1 → its ms; `v` 2 → null; `benchV` null → null; no speed → null. `slowWait()`: (70000, 35000, 122500) → 122500; (40000, 35000, 60000) → 8571.428… (no rounding); (30000, 35000, 60000) → 0; `hereMs` 0 → 0; a null score → 0.
- Fastest first: `mini` (budget 8, speed 40000) and `pc` (budget 16, speed 70000) both poll; no here score → the offer is reserved for `mini`. Fails with today's most-free-cores rule (it gives `pc`).
- A tie of scores: `pc` (budget 4, speed 40000) calls `seen()` and polls first, then `mini` (budget 8, speed 40000) → `mini` (more free cores). Fails without the tie-break (the stable sort would keep `pc`).
- Unscored after scored: `mini` with no speed (budget 16) and `pc` with speed 70000 (budget 8), no here score → `pc`. Two unscored workers → the most free cores (the existing cases at "the OS filter" and the `1-2-1` case of the off test keep passing unchanged: they have no speeds).
- An old score counts as no score: `mini` (budget 16, speed `{ ms: 40000, v: 2 }`) and `pc` (budget 8, speed `{ ms: 70000, v: 1 }`), `benchV` 1, no here score → `pc`. Without the `v` check it would be `mini`.
- The slow-worker wait, with here 35000 and only `pc` (70000) polling, no kept run time (wait 60 s): the offer gives `{ state: 'queued' }`; `tick(30000)`, `book.job(id)` → `queued`; `tick(29000)` (59 s), `book.job(id)` → still `queued`; `tick(2000)` (61 s after the offer), `book.job(id)` → `reserved` for `pc`. Fails without the wait.
- The wait uses a kept run time (the Goal example): here 45000; a job of the same spec reserved for `mini` (speed 40000), confirmed, handed, beaten each 20 s and read each 20 s, and done 140 s after its first hand → a later offer of the same spec with only `pc` (70000) free waits (70000 / 45000 − 1) × 157500 = 87500 ms: read at 30 s, 60 s and 87 s → `queued`; at 88 s → `reserved` for `pc`. A different `args` (another key) uses the 60 s default.
- The first hand counts: here 45000, `mini` 40000; a job handed to `mini`, not received for 15 s (`RECEIPT_MS`), handed again to its live poll, then beaten each 20 s and done 100 s after its first hand → kept 100000 × 45000 / 40000 = 112500. A later offer of the same spec with only `pc` (70000) free waits (70000 / 45000 − 1) × 112500 = 62500 ms: read at 30 s, 60 s and 62 s → `queued`, at 63 s → `reserved` (the 85 s from the second hand would give 53125 ms and a reservation at 54 s).
- A kept time of 0 counts: a job on `mini` done with no tick after its hand → kept 0; a later offer of the same spec with only `pc` → reserved at once (with a `||` fallback it would wait the 60 s default).
- A fraction of a ms: here 35000, only `mini` (40000) polling, no kept time → the wait is 8571.43 ms: at 8571 ms after the offer the read gives `queued`, at 8572 ms `reserved`. A worker with speed 30000 (faster than this Mac) → reserved at once.
- A waiting part does not block a younger one: here 35000; part A (need 2) waits for `pc` (70000, budget 8); then `mini` (40000) is busy, and part B with `os: 'any'` is offered while an unscored Linux worker `lx` polls → B is reserved for `lx` at once, A stays queued.
- A worker with no score has no wait: here 35000, only an unscored `pc` → reserved at once.
- No here score: only `pc` (70000) → reserved at once.
- `hereSpeed()` that throws → no wait, no throw.
- The history cap: here 45000; 201 jobs with 201 different args, each on `mini` (40000) with `tick(1000)` before its done (kept 1125 each, wait 625 ms on `pc`) → a later offer with the first args and only `pc` (70000) is still `queued` at 1 s (the default wait 33333.3 ms: the key is gone); one with the last args is `reserved` at 1 s.
- A refused job keeps no run time: here 45000; a job on `mini` received, beaten, and refused 30 s after its hand → a later offer of the same spec with only `pc` is still `queued` at 20 s (the default wait 33333.3 ms; a kept 33750 would give 18750 ms).
- A stall does not count as wait time: `stallMs: 10000`, here 35000, only `pc` (70000), wait 60 s: `tick(70000)` in one step (a stall longer than the wait), `book.job(id)` → still `queued`; then reads after each `tick(10000)` (not a stall) → `queued` at 50 s after the stall; `tick(10000)`, `tick(1000)` → `reserved` at 61 s. Fails without the `j.queuedAt` shift (the old `j.alive` shift alone keeps the entry, but not the wait).
- A stall does not count as run time: `stallMs: 10000`, here 45000; a job on `mini` (40000) received, then `tick(40000)` (a stall), then beats and reads after each `tick(10000)` for 50 s, then done → kept (50000) × 45000 / 40000 = 56250; a later offer with only `pc` waits 31250 ms: `queued` at 30 s, `reserved` at 32 s (reads each 10 s, then 2 s). Without the `j.firstAt` shift the kept time would be 101250.
- A stall while a job is only reserved: `stallMs: 10000`, here 45000; a job reserved for `mini` (no confirm yet), `tick(20000)` (a stall), confirm → handed: `j.firstAt` is a number (not `NaN`); done 20 s later → kept 22500; a later offer with only `pc` is `reserved` after 12500 ms (`queued` at 10 s, `reserved` at 13 s).
- The book case of plan 1 (no `benchV`) keeps its result unchanged.

Routes (`routes-test-workers.test.mjs`):
- The default book of `testWorkersRoutes()` gets the here score of plan 1: no `book` option (the default book), a fake `here` with `state()` → `{ speed: { ms: 35000, at: <now>, v: 1 }, measuring: false }`, `start() {}` and `stop() {}`, a real worker port on `127.0.0.1`; `await made.started`; one poll of `pc` with `budget=6&os=darwin&caps=patch&speed=70000&speedAt=<now>&speedV=1` (extend the file's `poll()` helper with an optional extra query, or add a helper); then an offer of claude-config gives 202 (queued, the slow-worker wait), not 200. Fails without the wiring (the book would reserve `pc` at once).

Branch suite (`branch-suite-core.test.mjs`):
- `freeWorkers()`: `polling: false, seenAt: now − 30000` → free; `seenAt: now − 61000` → not free; a worker with `seen` but no `seenAt` and no poll → not free; `off: true` (polling, held 0) → not free.

### End-to-end tests

- None: the project has no end-to-end harness ("Test (end to end)" is "not available yet"). The wiring case runs against a real worker port in `routes-test-workers.test.mjs`.

### Harness constraints

- Real machines of different speeds are not in the harness: the book tests use made-up scores and the fake clock. The owner sees the effect in the drawer and in `server.log` (`handed to mini`) after the merge.

### AI output

None.

## Browser test

None — no screen changes: the drawer, the pill and Settings draw the same data as after plan 1.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book-placement.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-core.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-spill.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```

**Validation round:** 2

## Plan validation: 20261216-103818-worker-speed-placement.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round 1 fixes are in, and they agree with each other: the Goal example (45 s, 87.5 s), the keep-alive rule, `j.firstAt`, no rounding, the changelog check, the merge-back fixture, the docs, the `hereSpeed` name, the stable sort and `hereMs <= 0`. The numbers are right. One test cannot fail: the stall case uses a 40 s gap, and the wait is 60 s, so it passes without the new stall shift. Some cases also leave out the scores and times they need, so as written they can pass without their feature.

### Round 1 fixes: check

- F1 Goal example: `mini` 40 s < here 45 s, so `mini` has no wait. `pc` waits (70/45 − 1) × 157.5 = 87.5 s. The kept time is 140000 × 45000 / 40000 = 157500, exact in float. The wait (70000/45000 − 1) × 157500 is about 87500.00000000001 in float. The reads at 87 s and 88 s are clear of it, so the float error does not matter. Consistent in the Goal, Decisions, Tests and step 10.
- F2 keep-alive: `QUEUE_MS`, `READ_MS` (60 s) and `BEAT_MS` (30 s) match `book.mjs:22,30,8`. Reads each 30 s and beats each 20 s keep each long case alive. Reads at 30/60/87/88 s have gaps ≤ 30 s.
- F3 `j.firstAt`: `hand()` sets `handedAt` on each hand (`book.mjs:201`), so `firstAt ??=` in `hand()` is right. The retry flow can happen: no receipt for 15 s → `waiting` (`book.mjs:270-275`). The next `wait('mini')` gives it out again (`book.mjs:319-320`; `wait()` runs `expire()` before it sets the new poll, so the second hand comes from `wait()`). `MAX_HANDS` 2 allows this second hand.
- F4 no rounding: (40000/35000 − 1) × 60000 = 8571.428571… The read at 8571 gives queued and the read at 8572 gives reserved. `Math.round` (8571) fails the 8571 read. Correct.
- F5 to F14: in the plan (How to verify line 163; Affected files line 74; step 10; Breaking changes lines 91-92; Contracts line 51; decision line 31; step 2).
- `slowWait` unit numbers: (70000, 35000, 122500) → 122500, correct.

### Blocking issues

- [Tests / verify cannot fail] The stall case cannot fail without its feature. Plan line 130: `stallMs: 10000`, here 35000, only `pc` 70000, so the wait is (2 − 1) × 60000 = 60 s. The case runs `tick(40000)` and then expects `queued`. Without the new `j.queuedAt += gap`, `now − queuedAt` = 40000 < 60000, so the entry still stays queued. The `j.alive` shift that exists today (`book.mjs:256`) also keeps it out of the `QUEUE_MS` drop (40 s < 60 s, `book.mjs:269`). So the case passes on today's shift alone, and the new step 4 logic has no test that can fail. The `j.firstAt` stall shift (step 4) has no test at all. That breaks the hard rule "Tests for logic changes". Fix: use a gap bigger than the wait. For example, `tick(70000)` in one step gives `queued`, but without the queuedAt shift it gives `reserved`. Then `tick(30000)` read gives `queued`, and `tick(31000)` gives `reserved` for `pc` (61 s of real wait). Add a run-time stall case: a running job beaten each 20 s, one 40 s stall, then done. The kept time leaves out the 40 s, and a later offer with a slow worker shows this through its wait.

### Non-blocking concerns

- [Tests / can pass without the feature] Several cases leave out the values that make them fail without their feature:
  - "The first hand counts" (line 122), "The history cap" (line 128) and "A refused job keeps no run time" (line 129) do not give here, the worker scores or how the kept time is seen. The first job must go to a worker that is not slower than this Mac, or it waits. The kept time can only be seen through the wait of a later offer to a slower worker. Give the numbers. For example: here 45000 and `mini` 40000 for the first job; then a later offer with only `pc` 70000 free. The first-hand case keeps 100000 × 45000 / 40000 = 112500, so the wait is 62500 ms; the 85 s from the second hand would give a wait of 53125 ms. Read at 62 s → queued, at 63 s → reserved. The refused case needs a run time other than zero, so its wait differs from the default 33333.3 ms.
  - "A tie of scores → the worker with more free cores" (line 117): with a stable sort, the case passes without the tie-break when the worker with more free cores comes first in the book. Put the worker with fewer free cores in the book first (it calls `seen()` first).
  - "An old score counts as no score" (line 119) has no setup. Example: `mini` v2 40000 (budget 16) and `pc` v1 70000 (budget 8) give `pc`. Without the `v` check the result would be `mini`.
- [Edge case / zero kept time] The fake clock makes run time 0 easy to get (`done` with no tick, as in the 201-job cap case). A kept time of 0 gives a wait of 0. When `expected(spec)` uses `runs.get(key) || DEFAULT_LOCAL_MS`, a kept 0 falls back to 60 s. Step 4 should say: "`runs.has(key)` → the kept value, else DEFAULT_LOCAL_MS" (or use `??`). The cap case should tick before each done, so that a kept time is not 0.
- [Performance] `hereMs()` calls `hereSpeed()` on each `bestFor()` (step 3/4). `match()` runs on each book call (`book.mjs:293`), and the wrapper reads each queued part each second. Plan 1's `state()` reads `test-speed.json` from disk on each call (plan 1 step 9: `state()` → `{ speed: readScore(file, now()), … }`). With 16 queued parts that is about 16 match runs a second, and in each run every queued entry reads the file once: about 256 sync file reads a second. Compute `hereMs()` once per `match()` run and pass it to `bestFor()`, or read it only when a scored worker is slower.
- [File size] `apps/dashboard/features/test-workers/book.test.mjs` has 1024 lines (`wc -l`), already over the "about 800 lines" rule of `apps/dashboard/AGENTS.md`. Plan 1 adds cases too, and this plan adds about 17 more. Put the placement cases in a new `apps/dashboard/features/test-workers/book-placement.test.mjs` (`npm test` picks up `apps/dashboard/features/*/*.test.mjs`, `package.json:9`), with its own `fake()`/`spec()` (a `spec` with an `args` parameter for the key cases). Add it to Affected files and to How to verify. Or name the split as an Open item.
- [Routes test detail] Line 134: the existing `poll()` helper hard-codes `budget=6&os=…` with no speed (`routes-test-workers.test.mjs:336-348`), so the case needs a query option or a new helper. The case must also `await made.started` before it polls and offers, because plan 1 sets the live here only in the `ready` callback. The fake here needs `start()` and `stop()` too (plan 1 calls `start()` on a given here). It must use the default book (no `book` option), unlike the case at line 350, which passes `book: makeBook()`.
- [Wording] Step 4: "add the gap … to `j.firstAt` of a held job (as to `j.handedAt`)". Today `handedAt` moves only for `handed`/`run` (`book.mjs:260`). A job that went back to `waiting` after a hand also has `firstAt`. Say "every held job with `firstAt` set", so a stall in `waiting` is not counted as run time.
- [Key] Step 3: "joined" names no separator. Use `JSON.stringify([origin, suite, part, parts, args])`, so two keys can never run together.

### Edge cases the plan should address

- A kept run time of 0 ms (fake clock, or a done right after the hand): it must count as a kept time, not as missing.
- A stall bigger than the slow-worker wait: the entry must not be reserved at the end of the stall.
- A stall while a job runs, or while it waits after a first hand: the kept time leaves out the gap.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`bestFor`, `match`, `fits`, `hand`, the stall loop, `freeWorkers` `w.seen`, `book.workers()` `seenAt`, the docs texts at `docs/plans-dashboard.md:232,422,471`, the fixtures at `branch-suite-spill.test.mjs:13,90`, `branch-suite-merge-back.test.mjs:70`). Plan 1 names (`w.speed`, `BENCH_V`, the live here) are planned, not verified; step 1 checks them.
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search: `makeBook(` only in test-workers files; `freeWorkers` only in `branch-suite.mjs` and its tests; `watcher-branch-suite.test.mjs` polls with no speed, so its workers are unscored and do not wait)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the plan closes the parent's two open decisions for plan 2, as the parent item 2 says)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: no new endpoint; n/a
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the stall shift has no case that can fail)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38` and in `RUN_EXTRA_ALLOW`; `Bash(node .claude/scripts/changelog-validate.mjs*)` at `.claude/settings.json:49`; no deny rule matches)

```
Update the plan at .plans/20261216-103818-worker-speed-placement.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the stall case able to fail: use a gap bigger than the 60 s wait (for example tick(70000) in one step → queued; then tick(30000) → queued; tick(31000) → reserved for pc). Add a run-time stall case: a running job beaten each 20 s, one 40 s stall, then done; the kept time leaves out the 40 s, and a later offer to a slower worker shows this through its wait. (evidence: plan line 130; book.mjs:256,269 — the existing alive shift alone keeps a 40 s gap queued)

SHOULD FIX:
1. Give the scores, here and the way the kept time is seen in "The first hand counts", "The history cap" and "A refused job keeps no run time". The first job goes to a worker that is not slower than this Mac (for example here 45000, mini 40000), and the kept time is read through the wait of a later offer with only pc 70000 (first-hand case: 112500 kept → 62500 ms wait, read at 62 s queued, 63 s reserved). (evidence: plan lines 122, 128, 129)
2. In the tie case, put the worker with fewer free cores in the book first; give the old-score case a setup that fails without the v check (mini v2 40000 budget 16, pc v1 70000 budget 8 → pc). (evidence: plan lines 117, 119)
3. In step 4, use `runs.has(key)` (or `??`) for the kept time, so a kept 0 is not replaced by the 60 s default; tick before each done in the cap case. (evidence: plan line 100)
4. Compute hereMs() once per match() run (or only when a scored worker is slower) and pass it to bestFor(); plan 1's state() reads test-speed.json on each call. (evidence: plan steps 3-4; book.mjs:293; plan 1 step 9)
5. Put the placement cases in a new apps/dashboard/features/test-workers/book-placement.test.mjs (book.test.mjs has 1024 lines; apps/dashboard/AGENTS.md "about 800 lines"), add it to Affected files and How to verify, or name the split as an Open item.
6. In the routes case, say: the default book (no book option), `await made.started` before the poll and the offer, a fake here with start() and stop(), and a poll helper with the speed query. (evidence: routes-test-workers.test.mjs:336-357; plan line 134)
7. In step 4, move `j.firstAt` for every held job that has it (also `waiting` after a hand), not only next to `j.handedAt`. (evidence: book.mjs:260)
8. In step 3, build runKey with JSON.stringify([origin, suite, part, parts, args]). (evidence: plan line 99)

ADD THESE EDGE CASES:
- A kept run time of 0 ms counts as kept, not as missing.
- A stall bigger than the slow-worker wait does not reserve the entry at the end of the stall.
- A stall during a run, or in waiting after a first hand, is not run time.

Do not change anything the validation did not flag.
```

**Validation round:** 1

## Plan validation: 20261216-103818-worker-speed-placement.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the code well. `bestFor()`/`match()`/`fits()`/`offer()`/`done()`/`expire()` in `book.mjs` are as described. The new order with `benchV` null keeps today's most-free-cores order, so the existing `book.test.mjs` cases keep passing. The two `freeWorkers()` defects are real. The routes wiring test and the `freeWorkers` tests each fail without their feature. One blocking item: the plan's own Goal example (which step 10 copies into the docs) contradicts the plan's own slow-worker rule.

### Blocking issues

- [Discrepancy / Docs] Goal step 1 says the offer "gets `reserved` for `mini` at once". In that example this Mac scores 35 s and `mini` 40 s, so by the plan's own rule (Decisions, "The slow-worker wait": `w.ms > hereMs` → wait `(w.ms / hereMs − 1) × expectedLocal`) `mini` is slower than this Mac. It must wait (40/35 − 1) × 60 s ≈ 8.6 s with no kept time, or ≈ 17.5 s with the 122.5 s kept time of step 2. It is not "at once". The book test bullet "A faster worker is never held: here 35000, only `mini` (40000) … reserved after 8571 ms" has the same contradiction in its title: the case is right, but the label says `mini` is "faster". — plan lines 15, 120; rule at plan line 32; `slowWait()` of plan step 2. — Step 10 copies "the example of the Goal" into `docs/plans-dashboard.md`, so the guide would describe a behaviour the code does not have, and an implementer who follows the example could skip the wait for `mini`. (The parent's example at `.plans/20261216-100659-worker-speed-parent.md:13` has the same wording; it is context only.) — Fix: make the Goal example agree with the rule. For example, give this Mac 45 s (then `mini` 40 s is faster and gets the part at once, `pc` 70 s waits (70/45 − 1) × expected). Or keep 35 s and say that `mini` gets the part after ≈ 8.6 s (17.5 s with the kept time). Then rename the test bullet to "A slightly slower worker waits a short time", and keep the `30000` case as "a faster worker → at once".

### Non-blocking concerns

- [Test / Edge] The kept-run-time case ("stays queued at 120 s and is reserved at 123 s") and any other long wait must read the entry at least once every 60 s. `expire()` drops a queued entry when `t − j.alive >= QUEUE_MS` (`book.mjs:269`, `QUEUE_MS` 60 s at `book.mjs:22`), before `match()` runs. So a single `tick(120000)` gives `lost (dropped)`, not `queued`. The wrapper reads each second (`check-slot.mjs:1487-1501`), so this is only a test-harness trap. — Write in the test bullet: tick in steps of at most 59 s, with a `book.job(id)` after each step.
- [Discrepancy] "The run time is the time from the first hand (`handedAt`)". `hand()` sets `j.handedAt = now()` on every hand (`book.mjs:201`), so after a second hand it is the time of the last hand. The last hand is the right start (the first hand was never received). Only the wording is wrong. Also, the stall rule moves `handedAt` by the gap (`book.mjs:260`), so a stall is not counted. — Say "the last hand (`j.handedAt`)".
- [Breaking changes] `apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs:70` has a `freeWorkers` fixture with `seen: T0`, and the plan does not list it. It keeps passing because it has `polling: true`, but it leaves an old field name behind. — Move it to `seenAt` with the spill fixture, or name it as unchanged on purpose.
- [Docs] `docs/plans-dashboard.md:471` (branch suite **Spill.**) says "A worker is free when it polls or polled less than 60 s ago, holds no cores and runs macOS." After step 9 a worker must also not be off. Step 10 does not change this line. — Add "is not off" there.
- [Docs] The check text at `docs/plans-dashboard.md:422` changes to "the fastest free worker". With one worker that is slower than this Mac, the waiting part now goes to it only after the slow-worker wait (≥ 60 s × (ratio − 1) with no kept time). The owner's check can look stuck during that time. — Add one sentence there: a worker that is slower than this computer gets the waiting part only after the wait of **The placement.**
- [Breaking changes] The branch suite spill (#319) starts a spill job when one Mac worker is free (`branch-suite.mjs:485`). When that worker is slower than this Mac, its part now waits in the dashboard queue, and it can start here when the local line frees first. That is the intended rule, but the plan says the spill change is "counts only" (plan line 90). — Name this effect in Breaking changes (a spill to a slow worker can wait, or run here).
- [Plan 1 interaction] Plan 1's book test "The match is unchanged: speeds 40000 (4 free) and 70000 (8 free) → the one with 8 free cores (… plan 2 changes this case)" (`.plans/20261216-100659-worker-speed-score.md:183`) keeps passing because `fake()` passes no `benchV`. The plan does not say whether that case stays or changes. — State that it stays (no `benchV` → today's order), or change it to the new order with `benchV: 1`.
- [Naming] In `routes.mjs`, plan 1 adds an option `here` to `testWorkersRoutes()` (a `makeHereSpeed()` object, plan 1 step 10). This plan adds a `makeBook()` option `here` that is a function giving a score. Both live in the same function. — Name the book option `hereScore` (or similar), or say in step 8 which `here` is which.
- [Edge / Order] The tie rule must keep today's first-wins order (`free > best.free` at `book.mjs:222` keeps the first worker in Map order on a tie). A stable `Array.prototype.sort` with a comparator that gives 0 on a full tie does this. — Write "a full tie keeps the first worker in book order (today's rule)" in step 4.
- [Edge] `slowWait(workerMs, hereMs, …)` divides by `hereMs`. Plan 1 bounds a score's `ms` to 1–3600000, so 0 cannot come from the poll or the file. But a book test can pass any value. — Treat `hereMs <= 0` as "no score" (wait 0).
- [Accuracy of the estimate] The kept run time is measured from the hand to the done on the worker. It includes the worker's fetch, checkout and install, so the expected local time is too high, and slow workers wait longer than the rule means. The decision accepts this (Decisions, "Real run times do not correct the score"). — Optional: say so in the docs paragraph.

### Edge cases the plan should address

- A part offered again with a new id (the entry is lost: a dashboard restart gives 404 → `unqueue(p, true)` and the next try id at `check-slot.mjs:1505` and `1385`; or an `expired` answer, `check-slot.mjs:1542`) gets a new `j.queuedAt`, so its slow-worker wait starts again. After a restart the history is empty too. Say that this is accepted (rare, and the part can still start here).
- A patch offer reserved after the slow-worker wait: the book's reservation window counts from `j.at` set in `match()` (`book.mjs:238`, `reserveLimit()` at `book.mjs:162-165`), and the wrapper's patch window counts from its last read that gave `queued` (`check-slot.mjs:1501, 1503`). Nothing changes, but one book test (a patch spec that a slow `caps=patch` worker gets after the wait, then the upload within 30 s gives `ok`) would show that the wait does not eat the patch window.
- The wrapper's own local start: when the local ticket starts first, the wrapper cancels the queued entry (`check-slot.mjs:1592`). No run time is kept for a part that ran here (the history comes only from worker done jobs). The docs paragraph should say this, so the owner knows why the 60 s default can stay in use.
- An older queued part that waits for a slow worker must not block a younger part that a fast worker can take now. The walk goes on (`book.mjs:233-234` `continue`), but no test checks it with the new wait. Add one case: part A waits for `pc`, part B (another args) is offered, `mini` (faster) polls → B goes to `mini`, A stays queued.
- A worker that becomes off while a part waits for it: `fits()` already skips it (`book.mjs:179`). No change needed; one line in the doc comment is enough.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (plan 1 names are judged against plan 1's text; not in the code yet)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `branch-suite-merge-back.test.mjs:70` fixture and the spill wait effect are not named
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the plan closes the parent's two open decisions for plan 2, as the parent's Plans item 2 lists them)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; no HTTP change)
- [x] Restart after dashboard changes respected (Open items in the run report)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected: the Goal example (copied into the docs) contradicts the rule, and `docs/plans-dashboard.md:471` misses the off rule
- [x] Contracts respected (no shared contract source; `BENCH_V` is imported, not written by hand)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38`; no deny rule matches)

```
Update the plan at .plans/20261216-103818-worker-speed-placement.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the Goal example agree with the slow-worker rule. With this Mac at 35 s, mini (40 s) is slower, so it gets the part only after (40/35 − 1) × expected (about 8.6 s with the 60 s default, about 17.5 s with the kept 122.5 s), not "at once". Either change this Mac's score in the example (for example 45 s, so mini is faster and pc waits (70/45 − 1) × expected), or describe the short wait for mini. Rename the book test bullet "A faster worker is never held" to say that mini (40000) is slightly slower than here (35000) and waits 8571 ms; keep the 30000 case as the faster worker that gets the part at once. Step 10 copies the Goal example into docs/plans-dashboard.md, so the docs must show the corrected example. (evidence: plan lines 15, 32, 120; parent .plans/20261216-100659-worker-speed-parent.md:13 has the same wording)

SHOULD FIX:
1. In the kept-run-time test (and in every long-wait test), tick in steps of at most 59 s with a book.job(id) read after each step; a single tick over 60 s drops the queued entry before match() runs. (evidence: apps/dashboard/features/test-workers/book.mjs:22, :269)
2. Change "the time from the first hand (handedAt)" to "the last hand (j.handedAt)": hand() sets handedAt on every hand. (evidence: book.mjs:201, :260)
3. Move the freeWorkers fixture of branch-suite-merge-back.test.mjs from seen to seenAt (or name it as left unchanged on purpose), and list it in Affected files and Breaking changes. (evidence: apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs:70)
4. In step 10, also change the branch suite Spill paragraph: a free worker is also not off. (evidence: docs/plans-dashboard.md:471)
5. In step 10, add to the check text of "Add a test worker computer" that a worker slower than this computer gets the waiting part only after the slow-worker wait. (evidence: docs/plans-dashboard.md:422)
6. In Breaking changes, name the effect on the branch suite spill: with only a slow free worker, the spilled part waits in the queue and can start here when the local line frees first. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:485)
7. Say what happens to plan 1's book case "The match is unchanged … plan 2 changes this case": it stays as it is (no benchV → today's order), or it changes to the new order with benchV 1. (evidence: .plans/20261216-100659-worker-speed-score.md:183)
8. Rename the makeBook() option `here` (for example `hereScore`), or say in step 8 how it differs from plan 1's testWorkersRoutes() option `here` (a makeHereSpeed() object). (evidence: plan 1 step 10; apps/dashboard/features/test-workers/routes.mjs:208-209)
9. In step 4, say that a full tie keeps the first worker in book order (today's first-wins rule); use a stable sort. (evidence: book.mjs:222)
10. In slowWait(), treat hereMs <= 0 (or not finite) as no score. (evidence: plan step 2)

ADD THESE EDGE CASES:
- A part offered again with a new id after its entry was lost (dashboard restart → 404, or an expired answer) starts its slow-worker wait again; say that this is accepted (check-slot.mjs:1505, :1542).
- A patch spec that a slow caps=patch worker gets after the wait still has its full 30 s upload window from the reservation (book.mjs:162-165, :238); add one book test.
- A part that runs here (its local ticket started first, check-slot.mjs:1592) keeps no run time; say so in the docs paragraph.
- An older part that waits for a slow worker does not block a younger part that a faster worker can take now; add one book test.

Do not change anything the validation did not flag.
```

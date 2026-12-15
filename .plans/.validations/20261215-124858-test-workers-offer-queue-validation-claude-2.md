**Validation round:** 2

## Plan validation: 20261215-124858-test-workers-offer-queue.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in, and the new book rules agree with each other and with `book.mjs`. The new-id flow (join the queue, then `match()`), the confirm and cancel of a queued id, `QUEUE_MS` 60 s and the rule "a poll now or seen in 60 s" all fit the code. There is no blocking issue. The main gap is in step 5: it does not say which state a queued part goes back to when the shared "reserved" helper fails. In the offer path that state comes from `check-slot.mjs:1323`, which runs before the helper.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / step 5] The shared "after reserved" helper has two failure exits. One is a tree change (noSpill, cancel, return). The other is when `withdraw()` gives false (cancel, `p.try++`, return). Both exits depend on `p.state = 'wait'`, which the offer path sets before them. — template `check-slot.mjs:1323` (`p.state = 'wait'`), `:1328-1339` (the exits), `:1342` (`p.job = id` only on success). When the queued path calls the same code with `p.state === 'queued'`, the part stays `queued` and keeps a cancelled `p.job`. The next read then gives `lost` and runs a second `cancelJob()`. In the withdraw case it also gives a second `p.try++` and an unneeded offer gap. — Fix: in step 5, give the helper `(p, id, worker)`. Before it runs (or on each failure exit), set a queued part to `p.state = 'wait'` and `p.job = null`. Then a tree change leaves the part in `wait` with `noSpill`, and a failed withdraw leaves it in `wait` with `p.try + 1`, as in the offer path.
- [Parent plan] Item 5 of the parent plan still says "an entry with no read for 15 s is dropped" and "the dashboard reserves the oldest queued part for the first worker". This plan now uses 60 s and the rule "a poll now or seen in the last 60 s". — `.plans/20261213-231135-test-workers-parent.md:33`, plan line 35-36. — Update the parent's item 5 line (60 s, the seen rule), so the parent and the child agree.
- [Breaking changes, accuracy] "a routes test that expects 204 with a seen worker changes to 202": no such test exists. The only 204 assert is the origin case (no project with `testWorkers`), and that answer does not change. — `routes-test-workers.test.mjs:211-215` (the only `204`). The book names "seen but not polling" and "cores reserved" are assert messages or test names. The tests are `book.test.mjs:18-23` (line 22) and `:40-48` (line 47). — Correct the sentence, and name the two book tests by their lines or titles.
- [How to verify] `worker-port.test.mjs` calls `book.offer()` directly, and the new `match()` in `expire()`, `wait()` and `done()` runs under it. The plan does not list it. — `apps/dashboard/features/test-workers/worker-port.test.mjs:72,89,104,119,136`. — Add `node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/worker-port.test.mjs`. The full run covers it too, but a scoped run gives a faster signal.
- [Context] The list of `offerPart()` kinds leaves out `error` (a network error or a timeout, and with it no gap change in the wrapper path other than `nextOffer`). — `check-slot-remote.mjs:145-156`. — Add `error` to the list in Context. The 202 → `other` reasoning for an old wrapper stays correct.
- [Step 9] The repo's own `.claude/scripts/` has `check-slot.mjs` but no `check-slot-remote.mjs`, so the repo's own wrapper never spills today (the import fails and `client` is null, at `check-slot.mjs:1245`). The step says that the upgrade "ships" both files. That is true only when the upgrade adds the missing file. — Checked with `ls` (only `check-slot.mjs` exists). — Say "adds `check-slot-remote.mjs` and updates `check-slot.mjs`". Also note that the How-to-verify runs do not depend on it, because the tests run the template.
- [Tests] No wrapper test covers this queued path: a job read gives `reserved`, then `withdraw()` fails because the local line started the ticket in between. The plan-1 offer path has this test at `test/check-slot-remote.test.mjs:433`. — Add the case "a queued part, the read gives reserved, the ticket starts here before the withdraw → a cancel, no confirm, one local run". It checks the first concern above.
- [Step 5] The plan does not say what the wrapper does when a read of a queued part gives any other state (`waiting`, `run`, `done`, `refused`). The book cannot give these for a queued id, because only this wrapper confirms, but the code needs a defined branch. — Treat any other state as `lost` (cancel, back to `wait`, next try after the gap).

### Edge cases the plan should address

- The 10 s confirm window starts at the match, but the wrapper sees `reserved` only at its next read. That can be one whole loop later (the line lock up to 10 s, git checks), and then `spillNow()` and `withdraw()` also take time. A slow loop can lose the reservation before the confirm: `confirmStep` gets `dropped` → `toLine()`. That is correct because the ticket was withdrawn, but the part goes into the line again at the end. Name this in the docs step, or (a later choice) put a dropped reservation of a queued id back into the queue.
- `GET /api/workers` (`workers()` → `expire()` → `match()`) can now reserve parts. A page read of the worker list can change the book. This is harmless, but say it in the `makeBook()` doc comment.
- A queued id whose wrapper gets `reserved` after the tree changed: `noSpill` is set, so the run makes no more offers. Make sure the part also leaves `queued` (first concern above).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the routes "204 with a seen worker" test, which does not exist)
- [x] Reference implementation mirrored, deviations justified (`toLine()` deviation explained)
- [x] Breaking changes for changed symbols listed (consumer search done: `book.offer` in routes.mjs and worker-port.test.mjs; `offerPart` only in the template check-slot.mjs)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent's open item "queue every waiting part" stays open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (access unchanged; 202, 204, 410 and the queued read are covered)
- [x] Restart after dashboard changes respected (step 10, Hard rules)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (template change; an old wrapper keeps working)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`; no deny rule matches)

```
Update the plan at .plans/20261215-124858-test-workers-offer-queue.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 5, define the shared "after reserved" helper as (p, id, worker) and say that a queued part goes to p.state = 'wait' with p.job = null on each failure exit: a tree change → wait with noSpill; withdraw() false → wait with p.try + 1. Today the offer path gets 'wait' from the line before the helper code. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1323, :1328-1339, :1342)
2. Update item 5 of the parent plan: 60 s instead of 15 s, and the rule "a worker has a poll now or was seen in the last 60 s". (evidence: .plans/20261213-231135-test-workers-parent.md:33)
3. Correct Breaking changes: no routes test expects 204 with a seen worker (the only 204 assert is the origin case and does not change); name the two book tests by their titles. (evidence: apps/dashboard/features/test-workers/routes-test-workers.test.mjs:211-215; book.test.mjs:18-23, :40-48)
4. Add `node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/worker-port.test.mjs` to How to verify; that file calls book.offer() directly. (evidence: worker-port.test.mjs:72,89,104,119,136)
5. Add the kind `error` to the offerPart() kinds in Context. (evidence: check-slot-remote.mjs:145-156)
6. Step 9: say that the upgrade adds .claude/scripts/check-slot-remote.mjs (it does not exist in the repo's .claude/scripts/ today) and updates check-slot.mjs.
7. Step 5: a read of a queued part that gives any state other than queued, reserved or lost is treated as lost.
8. Add a wrapper test: a queued part, the job read gives reserved, the local ticket starts before the withdraw → a cancel, no confirm, one local run. (pattern: test/check-slot-remote.test.mjs:433)

ADD THESE EDGE CASES:
- The 10 s confirm window counts from the match, but the wrapper sees `reserved` up to one loop later; a slow loop can lose the reservation (confirm → dropped → toLine). Name it in the docs step.
- GET /api/workers runs expire() → match(), so a read of the worker list can reserve parts; say so in the makeBook() doc comment.

Do not change anything the validation did not flag.
```

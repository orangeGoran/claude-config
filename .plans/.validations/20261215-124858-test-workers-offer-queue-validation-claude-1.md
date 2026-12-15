**Validation round:** 1

## Plan validation: 20261215-124858-test-workers-offer-queue.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The Context is accurate. Plan-1 code behaves as the plan says: 204/other mapping, the offer gap, `lost` for a dropped job, `HOLDS`, the 10 s confirm window from `at`, and `seen()`/`wait()`. An old wrapper really sends the same id again after a non-200/204/400/410 answer. The plan needs fixes in four places. Three template sections are missing. The "old-style flow" wrapper test has no plan-1 wrapper to run. Two book functions (`cancel()`, `confirm()`) do the wrong thing for a `queued` job unless the steps name them. The wrapper steps do not name the code points that must learn the new state (`LIVE`, the start scan, `cancelRemote()`, the offer guard), and they do not say that `toLine()` must not be used.

### Claims checked against the code (all hold)

- `book.mjs:128-139` `offer()`: a known id gives `reserved` while in `HOLDS`, else `expired`; a new id is reserved only for a worker with `w.poll` and `free >= min(need, budget)`, else null. Correct.
- `book.mjs:16` `HOLDS = reserved, waiting, run`; `book.mjs:90` drops a reservation at `t - j.at >= RESERVE_MS` (10 s), so setting `at` at match time starts the window at the reservation. Correct.
- `book.mjs:196-205` `job()` gives `lost` for `dropped`/`cancelled`. Correct.
- `routes.mjs:179-187` offer → 400 / 204 (no project) / 204 (null) / 410 / 200. Correct.
- `worker-port.mjs:69-71` `/worker/next` calls `book.seen()` then `book.wait()`. Correct.
- `check-slot-remote.mjs:149-156` `offerPart()`: 200 reserved, 204 none, 410 expired, 400 bad, network error `error`, anything else `other`. The Context sentence "any other status to `other`" is a simplification (410 and 400 have their own kinds) but the 202 point is right.
- `check-slot.mjs:1326` (template) any kind other than `reserved` (after `bad`/`expired`) sets `nextOffer = now + gap`; `p.try` is not changed, and `idOf()` (`:1252`) is `<pid>-<ticket>-<try>`, so the old wrapper sends the same id again, as long as the same part is still the highest waiting part. Verified.
- `server.mjs:688-689` any non-GET clears the state cache; a GET does not. Correct.
- `apps/test-worker/worker.mjs:380-397`: the worker polls again at once after it gets a job, so a worker that runs a job keeps an open poll. This supports the "live poll" match.
- Waits for: `.plans/done/20261213-231135-test-workers-coordinator.md` exists and PR #309 is merged (commit c6367077).
- Parent plan item 5 (`.plans/20261213-231135-test-workers-parent.md:33`) matches the Goal; the open decision (`:37`, queue every waiting part) is kept open (Decisions, bullet 5). No roadmap open decision is taken.
- How to verify: every command goes through `check-slot.mjs` (allow rule `.claude/settings.json:38` and `RUN_EXTRA_ALLOW` in `auto-pipeline.sh:81`) or `changelog-validate.mjs` (allow rule `.claude/settings.json:49`; documented in `changelog.d/AGENTS.md:8`). All test files exist. No direct test-runner command.
- Consumers of the changed symbols (`book.offer`, `/api/workers/offer`, `offerPart`): only `book.test.mjs`, `routes-test-workers.test.mjs`, `worker-port.test.mjs`, `routes.mjs`, the template wrapper and `contracts.md`. `worker-port.test.mjs` always offers after `wait()`, so it keeps working. `book.test.mjs:22` ("seen but not polling" → null) and `book.test.mjs:47` (cores reserved → null) become `queued`. The plan covers this in general words.

### Blocking issues

- [Template gaps] The plan has no **Reference implementation**, no **Wiring & registration** and no **Harness constraints** section (and no End-to-end note). Plan 1 has all of them (`.plans/done/20261213-231135-test-workers-coordinator.md:84,125,171,175`). — plan lines 50-91 — A run and the rule audit check these sections. — Add "Reference implementation" (mirror: the `waiting` state and `wait()` hand-out of `book.mjs:118-120` for `match()`; the `reserved` path of `spillStep()` at template `check-slot.mjs:1327-1345` for the queued → reserved path; the `remote` read loop at `:1288-1308` for the queued read), "Wiring & registration: No new wiring (no new route, feature entry or export besides `queued()`)", and "Harness constraints" (fake clock in the book; a fake coordinator on 127.0.0.1 for the wrapper; "Test (end to end)" not available).
- [Tests / feasibility] The test "an old-style flow (the fake answers 202, the wrapper is the plan-1 copy) still ends on the worker" has no plan-1 wrapper to run. After step 4/5 the template is the new code, and `.claude/scripts/check-slot.mjs` is older than plan 1 (`git diff --no-index --stat` against the template: 222 lines removed, no remote code). A copy of plan-1 `check-slot.mjs` (1464 lines) and `check-slot-remote.mjs` as a fixture, or `git show <sha>:` in a test, is heavy or fragile. Also, a fake that answers 202 tests only the old client, not the new book. — `test/check-slot-remote.test.mjs:20` (`SCRIPT` is the template) — The step cannot be done as written. — Replace it with: (a) a `routes-test-workers.test.mjs` case with the real book that plays the old wrapper's calls: offer → 202, the same id again → 202 (entry alive after 14 s), free the worker → the same id → 200 `reserved`, confirm → `given`; and (b) a new-wrapper case where the fake answers 503 (kind `other`), which shows that the same id is sent again after the gap (the code path the old wrapper uses for 202).
- [Discrepancy / book logic] Step 2 does not change `cancel()` and `confirm()`, but both do the wrong thing for a `queued` job. `cancel()` ends only a job in `HOLDS` (`book.mjs:192`), so a queued entry is not removed (Contracts line 54 and the Tests line say it is). `confirm()` of a `queued` id falls through to `return 'given'` (`book.mjs:153`), so a confirm sent before the match tells the wrapper that a job went to a worker when it did not. — `book.mjs:144-153,188-194` — Wrong data for the wrapper and a queue entry that a cancel does not remove. — In step 2: "`cancel(id)` of a queued job ends it as `cancelled`"; "`confirm(id)` of a queued job gives null (410)"; and add both to the book tests.

### Non-blocking concerns

- [Wrapper code points] Step 5 says what must happen, but does not name the code. Each point below breaks the run when it is missed: add `queued` to `LIVE` (template `check-slot.mjs:1251`), or the loop exits at `:1382` while a part is queued and its code is null. The start scan skips every part that is not `wait` (`:1363`), so the "local ticket first → cancel, local run" case needs a change there. The one-offer guard (`:1311`) must count `queued`. `cancelRemote()` (`:1350`) must cancel a `queued` part on a signal, a pool error and a setup error. Its ticket is still in the line, so it must also be released (the `wait` release at `:1432` or the final loop at `:1435`). Do not call `toLine()` (`:1254`) for a lost queue entry: the ticket is still in the line, and `toLine` forces a second `enqueue` (`:1399`). Name these points in step 5. Also, the plan says `p.id`, but the code uses `idOf(p)` / `p.job`.
- [Gone scan] Step 5 says that the gone scan skips `queued`. Then a queued part whose ticket vanished never comes back to the line until the entry is reserved (withdraw fails) or lost. Suggest: a gone ticket of a queued part → `cancelJob()`, then the normal gone path.
- [Goal example] Step 4 says that the reservation happens at mini's "next poll" at 11:00:40.3. A worker keeps an open poll while it runs a job (`worker.mjs:380-397`), and `match()` runs at the end of `done()`, so the reservation happens at 11:00:40.2 at `done`. Fix the example text.
- [Decision: 15 s] One loop iteration of the wrapper can take more than 15 s: `jobState()` of a remote part waits up to 20 s for a body (`check-slot-remote.mjs` `JOB_BODY_TIMEOUT_MS`), `withLineLock()` tries up to 10 s (`contracts.md:108`), and `spillable()` git calls up to 5 s each. A live wrapper can then lose its queue place (dropped → `lost` → back of the queue after the gap). Consider `QUEUE_MS` of 30-60 s, or say why 15 s is enough.
- [SEEN_MS] `w.seen` is set only at the start of a poll (`book.mjs:112`), and a poll lasts up to 50 s (`worker-port.mjs:60`), so a live worker can be 50 s "old". 60 s works, but "seen in the last 60 s or has a poll now" is safer.
- [Old wrapper orphans] An old wrapper never cancels a queued id (it has no `p.job` after `other`). When its part starts locally or it gets SIGTERM, the entry lives 15 s after its last offer, can still be reserved, and then holds worker cores for 10 s more. When its highest part starts locally, it offers the next part with a new id: the run can then have 2 entries. This is acceptable, but put it in the Context or Breaking changes.
- [Scope] `queued()` "for plan 4's view" adds an export that nothing reads yet (plan 4 is not written). Leave it to plan 4, or expose it in `GET /api/workers` and test it.
- [Tests] "within about 2 s after the fake frees the worker" is a timing claim on a loaded machine. Assert the order and the count of offers (one POST), with a wide time limit.
- [Endpoint access] The project has an HTTP API and plan 1 has an Endpoint access table. The access does not change, but one row for `/api/workers/offer` (new 202, one POST per part) keeps the table current.
- [Starvation] "A part that does not fit does not block a later smaller part" lets a large part wait forever while small parts keep coming. Name it as a known limit in the docs step.
- [Owner upgrade] Step 9 is correct (owner, by hand). Note that the installed `.claude/scripts/check-slot.mjs` does not have the plan-1 remote code yet either, so the claude-config suite does not spill until an upgrade.

### Edge cases the plan should address

- A confirm of a queued id (before the match) — today it gives `given` (`book.mjs:153`).
- A cancel of a queued id — today it does not remove it (`book.mjs:192`).
- A dashboard restart while queued → 404 → `lost` → offer again after the gap with `<try>` + 1 (covered by "lost", but add a test with 404).
- A wrapper loop iteration longer than `QUEUE_MS` (slow body read or line lock) — the part loses its queue place.
- A queued part whose ticket vanished (gone scan).
- The only part of a run is queued — the loop must not exit (`LIVE`).
- An old wrapper whose queued part starts locally — an orphan entry can hold worker cores up to about 25 s.
- Two queued parts of different runs and one worker that frees exactly enough cores for the second only (the no-block rule) — already in Tests; add a large part that waits while small parts pass (starvation, documented).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (small wording points: `p.id`, the `offerPart` mapping summary, example step 4 timing)
- [ ] Reference implementation mirrored, deviations justified (section missing)
- [x] Breaking changes for changed symbols listed (consumer search done; only plan-1 tests change)
- [ ] Wiring & registration matches the code (section missing; no new wiring in fact)
- [x] Scope stays inside the goal; no open decision is taken silently (`queued()` is a small extra)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; 404 → lost is covered by plan 1)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (one test is not feasible as written)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261215-124858-test-workers-offer-queue.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add the missing sections: "Reference implementation" (mirror the waiting-job hand-out in wait() of book.mjs:118-120 for match(), the reserved path of spillStep() in the template check-slot.mjs:1327-1345 for queued → reserved, and the remote read loop at :1288-1308 for the queued read), "Wiring & registration" ("No new wiring"), and under Tests a "Harness constraints" part (fake clock for the book, a fake coordinator on 127.0.0.1 for the wrapper, "Test (end to end)" is not available). (evidence: .plans/done/20261213-231135-test-workers-coordinator.md:84,125,175)
2. Replace the test "an old-style flow (the fake answers 202, the wrapper is the plan-1 copy)". No plan-1 wrapper exists in the tree after the change (test/check-slot-remote.test.mjs:20 runs the template, and .claude/scripts/check-slot.mjs is older than plan 1). Instead: (a) a routes-test-workers.test.mjs case with the real book that plays the old wrapper: offer → 202, the same id → 202 (alive after 14 s), free the worker → the same id → 200 reserved, confirm → given; (b) a check-slot-remote.test.mjs case where the fake answers 503 (kind other) and the wrapper sends the same id after the gap. (evidence: test/check-slot-remote.test.mjs:20)
3. In step 2, say that cancel(id) of a queued job ends it as cancelled (today cancel ends only HOLDS states), and that confirm(id) of a queued job gives null (today it falls through to 'given'). Add both cases to the book tests. (evidence: apps/dashboard/features/test-workers/book.mjs:192, :153)

SHOULD FIX:
1. In step 5, name the code points: add 'queued' to LIVE (template check-slot.mjs:1251); the start scan at :1363 must handle a queued part whose ticket is 'run' (cancelJob, then start it); the one-offer guard at :1311 counts queued; cancelRemote() at :1350 cancels a queued part on a signal, a pool error and a setup error, and its ticket is released; a lost queue entry sets the part back to 'wait' with p.try + 1 and does NOT call toLine() (the ticket is still in the line; toLine forces a second enqueue at :1399). Use idOf(p)/p.job, not p.id. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1251,1254,1311,1350,1363,1399)
2. Fix Goal example step 4: the worker keeps an open poll while it runs a job, so match() at the end of done() reserves at 11:00:40.2, not at a later poll. (evidence: apps/test-worker/worker.mjs:380-397)
3. Check the 15 s QUEUE_MS against one wrapper loop iteration (jobState body up to 20 s, line lock up to 10 s, git up to 5 s). Raise it to 30-60 s or give the reason why 15 s is enough. (evidence: check-slot-remote.mjs JOB_BODY_TIMEOUT_MS; skills/bootstrap-project/references/contracts.md:108)
4. For a queued part whose ticket is gone, do cancelJob() and then the normal gone path. Do not skip the part in the gone scan.
5. Treat "seen in the last 60 s" as "seen in the last 60 s or has a poll now": w.seen is set only at the start of a poll that lasts up to 50 s. (evidence: book.mjs:112; worker-port.mjs:60)
6. Name the old-wrapper orphan entry in Context or Breaking changes: no cancel on a local start or a SIGTERM, up to about 25 s of held worker cores, and a second entry when the next part is offered.
7. Drop queued() (plan 4 is not written), or expose it in GET /api/workers with a test.
8. Replace "within about 2 s" in the wrapper test with an order-and-count check (one offer POST) and a wide time limit.
9. Add an Endpoint access row for /api/workers/offer (unchanged access; new 202; one POST per part).

ADD THESE EDGE CASES:
- Confirm of a queued id before the match gives null (410).
- Cancel of a queued id removes it (job → lost).
- Dashboard restart while queued: job 404 → lost → next offer after the gap with <try> + 1.
- A wrapper loop iteration longer than QUEUE_MS.
- The only part of a run is queued: the loop does not exit.
- A large queued part that waits while smaller parts keep passing (starvation; name it in the docs as a limit).

Do not change anything the validation did not flag.
```

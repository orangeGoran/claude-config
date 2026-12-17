**Validation round:** 2

## Plan validation: 20261217-125906-this-mac-in-worker-order.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan and mostly correct. Step 9 moves the setup variables, step 11 handles the signal and the pool error, step 8 checks the tree, step 7 cancels on `error`, and step 13 adds This Mac to `byName`. Two new problems need a fix. (1) The SIGTERM and pool-error wrapper tests use one part, but with one sent part the join is skipped, so step 11 never runs in them. (2) An owner who already uses My order gets This Mac put at the bottom on their next Save, and that turns the ahead offers on without the owner asking for it.

### Blocking issues

- [Tests / edge case] The two new step 11 tests cannot reach the code they test. — Plan Tests, End-to-end, the last two bullets ("a reserved part, then SIGTERM while the wrapper waits for the busy line lock of the join" and "a reserved part, then a pool error at the join"), against plan step 10 ("when no part is left, skip the join and set `joined = { made: [], ... }`"). The template `check-slot.mjs:1179-1197` (the join loop and its `catch` that sets `reason`) runs only for parts that joined. — With 1 part (the default `repo()`, `test/check-slot-remote.test.mjs:47-72`), a reserved and confirmed ahead part leaves no part for the join. SIGTERM then goes through the main loop and `cancelRemote()` (`check-slot.mjs:1652-1653`), not through step 11(a). A read-only pool then gives the poll-loop pool error (`check-slot.mjs:1637-1639`, `poolFail` after `CHECK_SLOT_POOL_ERROR_MS`), not step 11(b). The test that expects `worker job cancelled (pool error); runs here` fails, or the implementer changes it and step 11 stays untested. — Fix: run both tests with `repo({ shards: 3 })` and the offer answers reserved, 204. Part 3 goes to the worker, and parts 2 and 1 join the line. Then the SIGTERM test holds the lock with `tryLineLock(r.pool)`, and the pool-error test makes the pool read-only in the second offer handler.
- [Behaviour change with old data] On the next Save, an existing My order puts This Mac last and turns the ahead offers on. — Plan step 13 says `startOrder()` treats This Mac as one more entry `{ name, rank: w.hereRank, ... }`. `workers-card.js:34-38` puts an entry with no rank in `rest` (the speed order), after all ranked workers. `panel.js:243` (`ranksOf(ord, wkNames)`) and `panel.js:402` (`saveRanks(... rankChanges(rankSaved, rankNow()))`) post every changed place on each "Save changes", also when the owner changed something else. Example: an owner has `{"rank":{"mini":1}}` today, so This Mac runs first and `mini` gets only the spill. They clear a worker box and click Save. The page posts `{name:'@here', rank:2}`, `aheadNow()` is true, `remote.json` gets `ahead: true`, and every run now offers to `mini` first. That contradicts plan "Old data" (line 28) and Breaking changes line 102. — Fix: in `startOrder()`, put This Mac with no place at place 1 when the mode is `mine` (that is the behaviour of today: This Mac first), so a Save without a move keeps today's placement. Add a unit test: `{ workers: [mini rank 1], hereRank: null }` gives `order: ['@here', 'mini']`, and `ranksOf` gives `@here: 1`, so `aheadNow()` stays false.

### Non-blocking concerns

- [Edge case] An ahead offer answered `queued` (202) or `other` ends the walk but leaves the entry in the book. — Plan step 7. `offerPart()` gives `queued` on 202 (`check-slot-remote.mjs:361`). The new book never queues an ahead offer, but a dashboard that is restarted to an older version between the `remote.json` read and the offer does. Its `offerOf()` (`routes.mjs:196-212`) ignores `ahead`, so it queues the entry, and the match can reserve a worker that nobody confirms for 10 s. — Suggestion: call `client.cancelJob()` for the id on `queued` and `other` too, as on `error`.
- [Clarity] `aheadOffers({ ..., need, ... })`: `need` must be the per-part function. — Plan steps 7 and 10. In `main()`, `need` is `(p) => needOf(...)` (`check-slot.mjs:1176`), and a `one` part's need depends on `p.paths`. The stub ticket of step 10 needs the number `need(p)`. — Suggestion: write "`need` (the function `need(p)` of the join)" and "stub ticket `need: need(p)`".
- [Clarity] The ahead call must run only on the line path. — Plan step 10 ("after `budget` is known and before the join loop"). `noLineReason()` (`check-slot.mjs:977-982`) gives `CI` or `nested`, and then `budget` is not set. — Suggestion: say "inside the `if (!reason)` try block, after `budgetOf()`". Then a CI or nested run makes no ahead offer, and an exception goes to the step 11(b) `catch`. Step 9 should also say "at function scope before `if (!reason)`", so that `client`, `remote` and `spill` stay visible after the join.
- [Test wording] "the test holds `line.lock`". — Plan Tests, the SIGTERM bullet. The line lock is the folder `reclaim.lock/` (`check-slot.mjs:500-524`). The existing tests take it with `tryLineLock(r.pool)` (`test/check-slot-remote.test.mjs:505`). A lock older than 10 s is broken (`breakReclaimLock`, `check-slot.mjs:479-491`), so send SIGTERM within 10 s. — Suggestion: name `tryLineLock(r.pool)`.
- [Browser test data] The test dashboard can fail to write `remote.json`. — Plan Browser test. (a) `workers.json` with only `bind` uses `WORKER_PORT` 4897 (`routes.mjs:22`, `:299`). When the real dashboard's worker port is on, the listen fails, `listening` stays false, and the check "`remote.json` of the test pool has `ahead: true`" fails. I could not check whether the real worker port is on, because I did not read the owner's `workers.json`. (b) The pool is `CHECK_SLOT_DIR`, else `<HOME>/.cache/claude-check-slots` (`check-slot.mjs:177-179`). When the run env has `CHECK_SLOT_DIR` set to the real pool, `otherLive()` (`routes.mjs:152-155`) keeps the real file, and the check fails. (c) The allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`auto-pipeline.sh:82`) matches only when `DASH_PORT=` comes first. — Suggestion: add `"port": <free port>` to the seeded `workers.json`. Write the command as `DASH_PORT=<p> HOME=<tmp> CHECK_SLOT_DIR=<tmp>/pool DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`.
- [Contracts text] The drawer reads more than "`workers` and `here` only". — Plan Contracts, the GET line. `features/test-line/workers-view.js:47,68,101` also reads `jobs` and `benchV`. That is still no break, because it ignores extra keys. Fix the wording.
- [Test harness] The routes-rank `remote.json` test needs a worker port and no speed measure. — `routes-rank.test.mjs:31-44` `build()` has no `start`. The plan points to "the existing build with a fake start", which is `routes-test-workers.test.mjs:57,77` (`fakeStart`, `fakeHere()`). — Suggestion: name that helper and keep the `here` fake. That follows the dashboard rule "A test with a worker port turns off the speed measure".
- [Latency] With `ahead: true`, every `check-slot.mjs one <file>` run also first makes the git checks, an HTTP offer and, on a dirty tree, a patch build and upload before it runs. This is the owner's choice (1A), but it costs time in the implement loop. — Suggestion: one sentence in the `docs/plans-dashboard.md` **Your order.** text, so the owner knows.
- [Step size] Steps 8 and 13 are each still more than 5 minutes of work. Splitting them is optional.

### Edge cases the plan should address

- An existing My order with no `@here` and a Save of an unrelated setting — the placement must not change (blocking item 2).
- An ahead offer answered 202 or another status by an older dashboard — the entry must be cancelled.
- A CI or nested run (`noLineReason`) with `remote.json` `ahead: true` — no ahead offer.
- The worker port is not listening (listen error, or another live dashboard owns `remote.json`) while the owner saves an order with This Mac — `saveRank()` must not write the file (step 5 covers this through `listening` and the pid check; add it to the routes test).

### Round 1 fixes checked

- Step 9 (setup move): `gapMs` … `nextOffer` and the `CHECK_SLOT_NO_REMOTE` block are at `check-slot.mjs:1268-1288`, after the join. The move is complete, and `spillNow`/`osNow` (`:1290-1292`) only read them. Correct, with the scope note above.
- Step 10 (stub ticket): `toLine()` (`:1299`), the gone check `p.toLine` before `readLock` (`:1578`), `!p.toLine && existsSync(...)` (`:1621`) and `p.ticket.need` (`:1622`) all work with `{ number: 0, need, released: true, file: null }`. `idOf()` (`:1297`) is not reached before the new ticket, because `spillStep()` filters `!x.toLine` (`:1512`). `p.try = 1` is set again at `:1293`, which does no harm. `joined.made.forEach` (`:1234`) needs the mapping that step 10 describes. Correct.
- Step 11(a) and (b): the signal return at `:1180` and the `catch` at `:1195-1197` are the right places. Correct, but not reached by the current tests (blocking item 1).
- Step 8: it mirrors `takeReserved()` (`:1413-1422`) and `patchStep()` (`:1318-1327`). Correct.
- Step 7: the `error` cancel mirrors `dropUnsure()` (`:1392-1397`). Correct.
- Step 5 `listening`: `routes.mjs:301-314` has no listen flag today, and the plan's placement (after the write, before `startHere()`, not set on the `otherLive()` return) is right.
- Step 13 `byName`: `workers-card.js:80-83` keeps only names in `byName`. The fix is right.
- Browser test: the off-file seeding works. `book.workers()` lists an off name with no poll (`book.mjs:572-574`). The command fixes are listed above.
- Roadmap: `docs/roadmap.md:49` says "Two plans". Step 16 changes it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the "line.lock" name and the drawer wording)
- [x] Reference implementation mirrored, deviations justified (commits 83bef667 and 93c30363 exist)
- [x] Breaking changes for changed symbols listed (consumer search done: `remoteOf` only in the template, `.claude/scripts/check-slot.mjs`, `test/check-slot-remote.test.mjs`, and an unrelated local function in `scripts/artifact-copies.mjs`; `GET /api/workers` readers: workers-card.js, panel.js, workers-view.js, drawer.js; the branch suite reads `book.workers()`, which does not change)
- [x] Wiring & registration matches the code
- [ ] Scope stays inside the goal; no open decision is taken silently (the place of This Mac with no place in My order is not decided: blocking item 2)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local-only routes with no auth; the 400 and 204/410 cases are listed)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the step 11 tests do not reach step 11: blocking item 1)
- [x] Docs: current state only respected
- [x] Contracts respected (`hereName` comes from the API, not from a literal on the page)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW`; all seven test files exist)

```
Update the plan at .plans/20261217-125906-this-mac-in-worker-order.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the two End-to-end tests "SIGTERM while the wrapper waits for the busy line lock of the join" and "a pool error at the join" so that at least one part joins the line: use repo({ shards: 3 }) with the offer answers reserved, 204 (part 3 goes to the worker, parts 2 and 1 join). With one sent part, step 10 skips the join, so step 11(a) and 11(b) never run. Hold the lock with tryLineLock(r.pool), not "line.lock". (evidence: plan step 10 "when no part is left, skip the join"; check-slot.mjs:1179-1197; check-slot.mjs:1637-1653; test/check-slot-remote.test.mjs:505)
2. In step 13, make startOrder() put This Mac with no place (hereRank null) at place 1 when the mode is 'mine', so a Save of an existing order ({"rank":{"mini":1}}) keeps This Mac first and does not turn on the ahead offers by itself. Add a workers-card unit test: workers [mini rank 1], hereRank null → order ['@here', 'mini'], ranksOf gives @here 1. (evidence: workers-card.js:34-38; panel.js:243 and :402 post every changed place on each Save)

SHOULD FIX:
1. Step 7: on the ahead answers `queued` and `other`, call client.cancelJob() for the id too (an older dashboard ignores `ahead` and queues the entry). (evidence: check-slot-remote.mjs:361; routes.mjs:196-212)
2. Steps 7 and 10: say that `need` is the per-part function need(p) of the join, and that the stub ticket gets need: need(p). (evidence: check-slot.mjs:1176)
3. Steps 9 and 10: put the moved setup at function scope before `if (!reason)`, and the aheadOffers() call inside the `if (!reason)` try block after budgetOf(), so a CI or nested run makes no ahead offer. (evidence: check-slot.mjs:977-982, :1169-1197)
4. Browser test: seed workers.json with "port": <free port> as well as bind, and write the command as `DASH_PORT=<p> HOME=<tmp> CHECK_SLOT_DIR=<tmp>/pool DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (DASH_PORT first, so the allow rule matches; its own pool and its own worker port, so remote.json can be written). (evidence: routes.mjs:22, :299, :152-155; check-slot.mjs:177-179; auto-pipeline.sh:82)
5. Contracts, the GET line: the drawer workers-view.js also reads `jobs` and `benchV` (it ignores extra keys). (evidence: features/test-line/workers-view.js:47, :68, :101)
6. Tests, routes-rank: name the fakeStart and fakeHere() helpers of routes-test-workers.test.mjs for the remote.json test, so no speed measure starts. (evidence: routes-test-workers.test.mjs:57, :77; routes-rank.test.mjs:31-44)

ADD THESE EDGE CASES:
- An existing My order with no @here, and a Save of an unrelated setting: the placement does not change.
- An ahead offer answered 202 or another status by an older dashboard: the entry is cancelled.
- A CI or nested run with remote.json ahead: true: no ahead offer.
- A Save of an order with This Mac while the worker port does not listen, or remote.json names another live dashboard: remote.json is not written (routes test).

Do not change anything the validation did not flag.
```

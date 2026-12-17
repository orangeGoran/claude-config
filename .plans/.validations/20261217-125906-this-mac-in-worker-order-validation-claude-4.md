**Validation round:** 4

## Plan validation: 20261217-125906-this-mac-in-worker-order.md

**Verdict:** APPROVE WITH CHANGES

The round 3 edits to steps 5, 8, 11(a) and 13 match the code. Step 14 adds a new defect: a fake saved baseline that can leave old places on the server. One test bullet also contradicts step 13. Both are short edits.

### Blocking issues

- [Edge cases / wrong data] Step 14 sets `rankSaved` to the shown places at open (when My order has no `@here` place). After that, `saveRanks()` posts only the names whose new place differs from that fake baseline, so the server keeps an old place for a name whose real place differs from its shown place. Example with the panel test's own data (`mini` 1, `pc` 2, `hereRank: null`): the form shows [This Mac, mini, pc]. The fake baseline is `{ "@here": 1, mini: 2, pc: 3 }`. The owner moves This Mac down once to get [mini, This Mac, pc]. `rankChanges()` posts `mini: 1` and `@here: 2`, but not `pc` (3 equals the fake 3). The file becomes `{"mini":1,"pc":2,"@here":2}`, which is a tie. `saveRank()` accepts ties. On the next open, `startOrder()` sorts the tie by input order, so the card can show `pc` above This Mac, while the book's `below` rule treats `pc` (place 2, not lower than 2) as below This Mac. The card then shows an order that the placement does not use. — evidence: `apps/dashboard/features/settings/panel.js:239` (`rankSaved[x.name] = x.rank ?? null`), `panel.js:402-403` (posts `rankChanges(rankSaved, rankNow())`), `apps/dashboard/page/js/workers-card.js:126-130` (`rankChanges` posts only the differences), `workers-card.js:36` (a sort by rank only, no tie rule), `apps/dashboard/features/test-workers/routes.mjs:368-375` (`saveRank` has no uniqueness check); plan line 119 — why it breaks: the saved order differs from the order the owner saw and saved, and the card later shows a wrong order. — fix: keep two maps. `rankSaved` keeps the real server places (as today, plus `@here` → `wk.hereRank ?? null`) and is the base of the posts. A new `rankOpen` holds the shown places at open (`ranksOf(ord, wkNames)` when the mode is `mine` and `hereRank` is null, else a copy of `rankSaved`) and is the base of `workersDirty()` only. Save posts `rankChanges(rankSaved, rankNow())` and, after a good save, sets both maps to `rankNow()`. Add a panel test with the data above: move This Mac down once, then Save. The test expects the posts `@here: 2` and `pc: 3`, and the file has no tie.

- [Template gaps / propagation] The `workers-card.test.mjs` bullet says "`startOrder()` … with no place → speed mode, This Mac at its speed place". Step 13 (round 3) says that This Mac with no place goes to place 1 of `order` "in both modes (the Fastest first rows still come from `speedOrder()`)". The panel test bullet also expects "a switch from Fastest first to My order shows This Mac at place 1". A test written from the first bullet checks the behaviour that step 13 removed, and that brings back round 3 F2. — evidence: plan line 140 against plan line 118 and line 144 — fix: change the bullet to: "with no place and no ranked worker → `mode: 'speed'`, `order[0]` is `@here`; `workersInnerHtml()` in Fastest first lists This Mac at its speed place".

### Non-blocking concerns

- [Breaking changes] `remoteOf()` has one more consumer: `skills/bootstrap-project/scripts/suggest.mjs` imports it (line 12) and uses it at line 393 (`remoteOf(dir) !== null`). This use does not break with `{ url, ahead }`. But step 6 says "confirm `main()` and the tests are the only users", and the Breaking changes section says that no other caller exists. The grep of step 6 will find this file. — evidence: `skills/bootstrap-project/scripts/suggest.mjs:12,393`; plan lines 100 and 111 — suggestion: name `suggest.mjs` in Breaking changes and in step 6 as a consumer that only checks for null.
- [Tests] The panel test bullet "My order, move This Mac up once, Save → … `This Mac moved to place 1 of 2.`" uses the answer `mini` 1, `pc` 2, `hereRank: null`. In that answer This Mac is at place 1 of 3, so its up button is disabled. "of 2" needs one worker. — evidence: plan line 144; `workers-card.js:93` (`disabled` at i === 0) — suggestion: give this case its own answer, for example `mini` rank 1 and `hereRank: 2`. Then a move up posts `@here: 1` and `mini: 2`, and the live line says `This Mac moved to place 1 of 2.`
- [Edge cases] Step 5: the expire tick rewrite after `remoteStale` does not check the file again. `saveRank()` checks that the file names this process (`readJson(remoteFile)?.pid === process.pid`), but the tick does not. Also, "logs … once" does not say whether a failed tick write logs again every 5 s. — evidence: `routes.mjs:331` (the timer callback is `book.expire()` only) — suggestion: in the tick, do the same pid check before `writeRemote()`, and do not log a failed tick write (the save already logged).
- [Edge cases] A failed `remote.json` write at start (`routes.mjs:305-309`) leaves no file of this process. After that, `saveRank()` skips `writeRemote()` because of its pid check, so the `ahead` key never reaches the wrappers until a restart. Today this failure has no recovery either, but this plan makes `remote.json` carry placement state. — suggestion: set `remoteStale = true` in the start write's error path too, so the tick tries again.
- [Tests / timing] `EXPIRE_MS` is a fixed 5000 (`routes.mjs:26`) and the timer is not injectable. So the `remote.json` recovery test (both directions) waits at least two real ticks (about 10 s or more) in a file that `npm test` runs. — suggestion: name the wait in the test (for example, poll the file for up to 12 s). Or make the tick interval an option of `testWorkersRoutes()` for tests, as `stallMs` is an option of the book.

### Edge cases the plan should address

- A tie in the rank file (hand-edited, or left by an older save): `startOrder()` sorts by rank only (`workers-card.js:36`), and the book's `below` rule counts a worker at the same place as This Mac as below. Pick one tie rule (for example: This Mac comes after the workers of its place) and use it in both `startOrder()` and the doc.
- `OFF_MAX` (64) now also counts `@here` in `saveRank()` (`routes.mjs:371`): 64 workers plus This Mac gives 400. This is a very small case, but the doc comment should say it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the `remoteOf` consumer list, see above)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `suggest.mjs` is not named
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local routes with no auth layer; 204/400/410 covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the startOrder bullet contradicts step 13; the panel save test does not cover the fake-baseline case
- [x] Docs: current state only respected
- [x] Contracts respected (`HERE_NAME` comes from `book.mjs`; the page reads `hereName` from the answer)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json` and `RUN_EXTRA_ALLOW`; the test dashboard uses `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`)

```
Update the plan at .plans/20261217-125906-this-mac-in-worker-order.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Step 14: do not overwrite rankSaved with the shown places. Keep rankSaved as the real server places (plus "@here" → wk.hereRank ?? null), and use it as the base of the posts of saveRanks(). Add a rankOpen map (the shown places at open, ranksOf(ord, wkNames), when the mode is "mine" and hereRank is null; else a copy of rankSaved), and use it as the base of workersDirty() only. After a good save, set both maps to rankNow(). Add a workers-panel test: answer mini 1, pc 2, hereRank null; move This Mac down once; Save → the posts are @here 2 and pc 3, and the rank file has no two names at one place. (evidence: apps/dashboard/features/settings/panel.js:239, 402-403; apps/dashboard/page/js/workers-card.js:126-130 and 36; apps/dashboard/features/test-workers/routes.mjs:368-375)
2. Tests, workers-card.test.mjs: change "startOrder() … with no place → speed mode, This Mac at its speed place" to "with no place and no ranked worker → mode 'speed', order[0] is '@here'; workersInnerHtml() in Fastest first lists This Mac at its speed place", so the test agrees with step 13. (evidence: plan line 140 against lines 118 and 144)

SHOULD FIX:
1. Breaking changes and step 6: name skills/bootstrap-project/scripts/suggest.mjs as a remoteOf() consumer that only checks for null (no change needed). (evidence: skills/bootstrap-project/scripts/suggest.mjs:12, 393)
2. Tests, workers-panel.test.mjs: give the "move This Mac up once … place 1 of 2" case its own answer (mini rank 1, hereRank 2), because in the mini 1 / pc 2 / hereRank null answer This Mac is already at place 1 of 3 and its up button is disabled. (evidence: plan line 144; workers-card.js:93)
3. Step 5: before the tick calls writeRemote(), it does the same pid check as saveRank(), and a failed tick write does not log again. Also set remoteStale = true when the start write after ready fails. (evidence: routes.mjs:305-309, 331)
4. Tests, routes-rank.test.mjs: the remote.json recovery case waits for real 5 s ticks (EXPIRE_MS is fixed at routes.mjs:26). Name the wait (poll the file for up to 12 s), or make the tick interval an option of testWorkersRoutes() for tests.

ADD THESE EDGE CASES:
- A tie of places in the rank file: pick one tie rule (This Mac after the workers of its place) for startOrder() and for the doc, so that the card and the book's "below" rule agree.
- OFF_MAX (64) now counts "@here" in saveRank(); say it in the doc comment.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

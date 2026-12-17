**Validation round:** 3

## Plan validation: 20261217-125906-this-mac-in-worker-order.md

**Verdict:** APPROVE WITH CHANGES

The round 2 edits are correct against the template `check-slot.mjs`: the cancel on `queued`/`other`/`error` (step 7), the pool-error exit 2 (step 11b, which matches `poolFail` at check-slot.mjs:1658), the function-scope move (step 9) and the ahead call inside the `try` (step 10) all fit the code. The 3-shard SIGTERM and pool-error tests can run and can fail. One new defect comes from the step 13 fix (round 2 F2): with an order file of today, the Settings form is "dirty" as soon as it opens.

### Blocking issues

- [Edge case / regression from round 2 F2] With an order file of today, the Settings form has unsaved changes as soon as it opens. — `apps/dashboard/features/settings/panel.js:237-244` (`rankSaved[x.name] = x.rank ?? null`, `workersDirty = () => … rankChanges(rankSaved, rankNow()).length > 0`), `panel.js:266-268` (`settingsDirty` includes `workersDirty()`), `panel.js:203` (`openSettings()` does not load the form again while `settingsDirty()`), `panel.js:365` and `:383` (ask before the form is left), `apps/dashboard/page/js/workers-card.js:126-130` (`rankChanges`). Step 13 puts This Mac with no place at place 1, so the order file `{"rank":{"mini":1,"pc":2}}` shows `[@here, mini, pc]`, and `ranksOf()` gives `{ '@here': 1, mini: 2, pc: 3 }`. Step 14 saves `rankSaved` as `{ '@here': null, mini: 1, pc: 2 }`, so 3 changes exist before the owner touches anything. — Each owner who uses My order today gets the "unsaved edits would be lost" question on every close of Settings, and a later open does not refresh the form. A Save also rewrites every place with no reason. — Fix: in step 14, when `startOrder(wk)` gives `mode: 'mine'` and `wk.hereRank` is null, set the saved places to the shown places at open (`Object.assign(rankSaved, ranksOf(ord, wkNames))` after `wkNames` holds `hereName`). The form is then clean until the owner moves a row. A Save after a move posts only the places that changed. A file with no `@here` still means "This Mac first", which is the same behaviour the card shows. Add a panel test: open with `{"mini":1}` and no `@here` → `settingsDirty()` is false; move `mini` up → Save posts `mini` 1 and `@here` 2. Change the step 13 sentence "an order file of today then saves `@here` at place 1 on the next Save" to match.

### Non-blocking concerns

- [Edge case] `aheadOffers()` must never throw. — Step 10 calls it inside the `try` whose `catch` sets `reason = pool: …` (check-slot.mjs:1173-1197). The function gives back `sent` only at its end, so a throw after a confirmed part loses that part: the no-line path (or step 11b, which sees no sent part) runs it here too, and the worker job is not cancelled. The client calls of today mostly do not throw (`offerPart`, `confirmPart`, `cancelJob`, `uploadPatch` and `buildPatch` catch their errors, in check-slot-remote.mjs:246-402). In the main loop, `spillNow`/`osNow` (check-slot.mjs:1290-1292) and the `.catch()` of the patch job (:1437) wrap them. — Suggestion: say in step 7 that the walk wraps `spillable()`, `markedFiles()`, `macOnlyOf()` and `buildPatch()` as those closures do, so the function gives back `{ sent, spill, stop }` and never throws.
- [Performance] The ahead walk is sequential and runs before the line join. For a tree with changes, each reserved part builds its own patch (up to `PATCH_WINDOW_MS` 25 s) and waits for its confirm (up to `CHECK_SLOT_CONFIRM_MS` 10 s) while the local parts have not joined the line yet. — check-slot-remote.mjs:216-223. — Suggestion: build the patch once per walk (the tree is the same; the step 8 re-check already proves it) and upload it per id, or name the delay in the docs.
- [Browser test] "with a throwaway HOME": the allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (auto-pipeline.sh:82) matches only when `HOME=…` also comes after `DASH_PORT=…`, as the plan says for `CHECK_SLOT_DIR`. — Suggestion: say so for `HOME` too.
- [Wording] Browser test: "not 4897, the port of the real dashboard". 4897 is the default worker port (docs/plans-dashboard.md:224); the real dashboard serves on 4899. — Suggestion: "not 4897, the worker port of the real dashboard".
- [Edge case] When the owner switches from Fastest first to My order, the order he sees (This Mac at its speed place) is saved as it is. If a faster worker is above This Mac, the ahead offers start at once. This is what the owner sees, so it is acceptable, but no test covers it. — workers-card.js:254 (the mode change keeps `ord.order`). — Suggestion: add one `workersInnerHtml()`/panel case.

### Edge cases the plan should address

- An order file of today, Settings opened and closed with no edit → no "unsaved edits" question (see the blocking issue).
- A throw inside the ahead walk after a confirmed part → the part must not also run here.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`spillStep`, `takeReserved`, `patchStep`, `confirmStep`, `remoteOf`, `tryLineLock`, `withLineLock`, `bestFor`, `match`, `offer`, `known`, `readRank`, `rankOf`, `offerOf`, `saveRank`, `startOrder`, `workersInnerHtml`, `ranksOf`, the docs lines)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local-only routes; 400/204/410 named)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (missing: no dirty form at open for an order file of today)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38 and in RUN_EXTRA_ALLOW; all 7 test files exist)

```
Update the plan at .plans/20261217-125906-this-mac-in-worker-order.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 14, when startOrder(wk) gives mode 'mine' and wk.hereRank is null, set the saved places to the shown places at open (Object.assign(rankSaved, ranksOf(ord, wkNames)) after wkNames holds hereName). The form is then not dirty at open for an order file of today. A Save after a move posts only the changed places. Change the step 13 sentence about "saves @here at place 1 on the next Save" to match. Add a workers-panel test: open with {"mini":1} and no @here → settingsDirty() false; move mini up and Save → posts mini 1 and @here 2. (evidence: apps/dashboard/features/settings/panel.js:237-244, :266-268, :203, :365; apps/dashboard/page/js/workers-card.js:126-130)

SHOULD FIX:
1. In step 7, say that aheadOffers() never throws: it wraps spillable(), markedFiles(), macOnlyOf() and buildPatch() as spillNow/osNow and the patch job .catch() do, so a confirmed part is never lost to the join catch. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1173-1197, :1290-1292, :1437)
2. In the Browser test, say that HOME= also comes after DASH_PORT=… so the allow rule matches. Change "not 4897, the port of the real dashboard" to "not 4897, the worker port of the real dashboard". (evidence: .claude/scripts/auto-pipeline.sh:82; docs/plans-dashboard.md:224)
3. Build the patch once per ahead walk and upload it per id, or name the delay before the line join for a tree with changes. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:216-223)

ADD THESE EDGE CASES:
- An order file of today: Settings opens and closes with no edit → no unsaved-edits question.
- Fastest first → My order with a faster worker above This Mac → the shown order is saved, and remote.json gets ahead: true (one card or panel test).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

**Validation round:** 2

## Plan validation: 20261206-160714-dashboard-routes-sprints.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes checked against the tree. They are in the plan and correct:
- The six call sites in five functions are real: `ledgerState()` (server.mjs:1746, call at :1817), `readBoard()` (:3006, call at :3034), `watchProject()` (:4229, call at :4432), `watchTick()` (:4504, calls at :4570 and :4575), `sprintHold()` (:7136, call at :7138). No other code outside the moved section names a moved function. `grep -w` of all moved names in server.mjs gives only these six lines, the moved section (:1927–:2309) and the moved `GET /api/sprint` / POST blocks (:7801–:7811, :8050–:8074).
- The step 6 grep and the `node -e` regex: the only comments that name the moved functions (:1930 `(sprintTick)`, :1990, :2128, :7809 `loadSprints()`) are all inside the code that moves or is deleted. On correct code both checks give nothing or pass. A call left at any of the six sites matches `\b(loadSprints|activeSprints|sprintTick|sprintsState)\(`, so the `node -e` check fails as it should. But see Blocking 1: a headless run cannot run `node -e`.
- Unit cases: a fresh `fakeCtx(over)` per case. The `next-demo` lock case gives 200 and one `sprint-confirmed` event (`sprintStatus`, :2148–:2177). The discard-on-active case gives 409 with the file kept (:2232). The note case proposes first (:2024–:2027).
- The `fileState` → `'error'` tick case, traced through `sprintTick` (:2271–:2309): `saved = { moving: … }`, `loadSprints` gives `[]` (no sprints dir, :1964), `gone` is false because `fileState(moving.md) === 'error'` (:2281), `safeSprintName('moving')` is true, `s` is undefined. So `changed` stays false, there are no events (`st` is null), and the function returns at :2294 before `fence()`. The assertions are correct. The first tick case: `gone` is true → `fence()` once → write. The second tick reads `{}` → no `fence`. Also correct.
- Cross-site paths: `crossSiteReason(req)` runs at :7662–:7663, before `body(req)` and before any route code. So `/api/sprint/deadline`, `/discard` and `/note` with an `Origin: https://evil.example` header give 403 before any check. The loop at conductor.test.mjs:2825–:2827 runs while `demo` is still proposed. A discard that slips through would also break :2833.

### Blocking issues
- [Commands / How to verify] The only verify line that fails on a call left behind is `node -e "…"`, and a headless pipeline run cannot run it. The same is true of every `node --check` in steps 2, 4, 5 and 6. Evidence: the `--allowedTools` list comes from `.claude/settings.json` `permissions.allow` plus `RUN_EXTRA_ALLOW` (.claude/scripts/auto-pipeline.sh:59–62, :252–263). `.claude/settings.json`:7–43 has `Bash(node --test*)` but no `node -e` and no `node --check`. auto-pipeline.sh:60–61 says: "A command the plan's 'How to verify' uses must be here or in .claude/settings.json, or the headless run is BLOCKED." The earlier run report .plans/auto-runs/20261130-130003-po-questions.md:47 shows this happened: "the plan's `node -e` form and `node --check` need approval headless, so grep and the server-starting tests stood in for them". Why it matters: the round 1 F4/F9 fix (a call left in `ledgerState()`, `readBoard()` or `sprintHold()`) is then proved by nothing that runs. `ledgerState()` catches the ReferenceError and gives `[]` (:1817). The dashboard.test.mjs source-text case only checks `const loadSprints`, `const sprintTick`, `path: '/api/sprint` and `sprints.tick(`. Fix: move the check into the new source-text case of `dashboard.test.mjs`, which runs under the allowed `node --test`: `assert.doesNotMatch(server, /\b(loadSprints|activeSprints|sprintTick|sprintsState)\(/)`, plus `assert.match` for `sprints.state(group, st)`, `sprints.load(group)` (twice) and `sprints.active(`. Then drop the `node -e` line from How to verify, or mark it "by hand only". In the steps, replace `node --check <file>` with "run the next `node --test`" (a syntax error fails it at import or at server start), or say that `node --check` needs approval headless and is skipped there.

### Non-blocking concerns
- [Discrepancy, parent] The parent plan says "the eight `/api/sprint…` rows" (.plans/20261205-210714-dashboard-split-parent.md:31). The child plan and the code say seven (server.mjs:7801 and :8051–:8074). This planning session already edits the parent. Change "eight" to "seven" there.
- [Discrepancy] Decisions says `test/watcher.test.mjs` has "('sprints: …', two tests)". There are three: the loop at watcher.test.mjs:5303–5322 makes two tests (`active`, `proposed`), and there is one more at :5324. Say "three tests". Tests → End-to-end names "sprints: with sprint s1 …" as one test. Say it is the two tests of the loop.
- [Tests] The unit-test text calls `contextProblems(fakeCtx, SPRINTS_NEEDS, 'sprints')`, but `fakeCtx` is a helper function `fakeCtx(over)`. Write `fakeCtx()`. Also give `fakeCtx` a default `holdsLock: () => false`. "`holdsLock` per case" leaves the key unset for cases that do not override it, and then the `contextProblems(...) → []` case fails.
- [Tests] The `fileState` → `'error'` case: say that the fake gives `'error'` only for the path ending in `/acme/sprints/moving.md` and uses the real `fileState` for every other path. Call `tick('acme', null, new Map())` explicitly, as in the first tick case.
- [How to verify] `grep -n "sprintsRoutes(CTX)"` passes after step 4, so it cannot fail on half-done work. Keep it only as a wiring check: the extended source-text test is the check that can fail.

### Edge cases the plan should address
- A call left behind in `ledgerState()`: it is caught at server.mjs:1817 and gives `sprints: []` with only a log line. No HTTP test fails loudly unless a sprint test reads the `sprints` field of `GET /api/ledger` with a sprint present. The source-text assertion (Blocking 1) covers it.
- A headless run that is refused `node --check`: the step must not stop the run. Say what stands in for it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (plan 1 and plan 2 names checked against their plan files)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: only server.mjs and the sprints.mjs header name them)
- [x] Wiring & registration matches the code (the 8 plan 2 keys + 11 new = the 19 of `SPRINTS_NEEDS`; every declaration is above the request handler)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (existing e2e plus three cross-site paths; no auth or tenant model)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (`node -e` and `node --check` are refused in a headless run)

```
Update the plan at .plans/20261206-160714-dashboard-routes-sprints.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Move the "no call left behind" check into the new source-text case of apps/dashboard/test/dashboard.test.mjs: assert.doesNotMatch(server, /\b(loadSprints|activeSprints|sprintTick|sprintsState)\(/), and assert.match for sprints.state(group, st), sprints.load(group) and sprints.active(. Remove the node -e line from How to verify, or mark it "by hand only". In steps 2, 4, 5 and 6, replace node --check with the next node --test run, or say that node --check needs approval in a headless run and the tests stand in for it. (evidence: .claude/settings.json:7-43 has no node -e and no node --check rule; .claude/scripts/auto-pipeline.sh:60-61; .plans/auto-runs/20261130-130003-po-questions.md:47)

SHOULD FIX:
1. In the parent plan item 3a, change "the eight /api/sprint… rows" to "seven". (evidence: .plans/20261205-210714-dashboard-split-parent.md:31; server.mjs:7801, :8051-:8074)
2. In Decisions, change "('sprints: …', two tests)" to three tests, and in Tests → End-to-end say that "sprints: with sprint s1 …" is the two tests of a loop. (evidence: apps/dashboard/test/watcher.test.mjs:5303-5324)
3. In Unit tests, write contextProblems(fakeCtx(), …), and give fakeCtx a default holdsLock: () => false. (evidence: plan Tests → Unit tests)
4. In the fileState 'error' tick case, say that the fake gives 'error' only for .../acme/sprints/moving.md and the real result for every other path, and call tick('acme', null, new Map()). (evidence: server.mjs:2281)

ADD THESE EDGE CASES:
- A call left in ledgerState() is caught (server.mjs:1817) and gives sprints: [] with no failing request; the source-text assertion must catch it.
- A headless run refuses node --check: say what stands in for it.

Do not change anything the validation did not flag.
```

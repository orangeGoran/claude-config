**Validation round:** 1

## Plan validation: 20261206-160714-dashboard-routes-sprints.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the current tree in most places. SPRINTS_NEEDS covers every server name that the moved code reads. The step 6 import list is correct. The test names exist. One real problem: one of the outside callers is put in the wrong function, and the step 6 check would not find a call that was left behind. Some unit test fixtures are also unclear. Nothing is unsafe, and the existing watcher test would catch the caller mistake, so this is not NEEDS REWORK.

### Blocking issues

- [Discrepancy / Wiring] The plan puts `activeSprints(proj.group, cache)` in `watchTick`. It is in `watchProject` (the slot order of step 6, auto-starts). `watchTick` has only `activeSprints(g, cache)` and `sprintTick(g, st, cache)`. So there are five call sites in five functions, not "four outside callers": `ledgerState()` (server.mjs:1817), `readBoard()` (server.mjs:3034), `watchProject()` (server.mjs:4432), `watchTick()` (server.mjs:4570, 4575) and `sprintHold()` (server.mjs:7138). The wrong text is in plan lines 71, 89, 97 and step 4 (line 111): "in `watchTick`, both `activeSprints(…)`". The step 6 check (`grep -n -E "const (loadSprints|sprintTick|sprintsState|activeSprints|SPRINT_MAX)\b"`) finds only declarations, and `node --check` does not find an undefined name. — evidence: apps/dashboard/server.mjs:4229 (`const watchProject`), :4432, :4504 (`const watchTick`), :4570, :4575 — why it breaks: an implementer who follows step 4 word for word leaves `activeSprints(` in `watchProject`. At run time this is a ReferenceError. The per-project `try`/`catch` in `watchTick` (server.mjs:4536-4537) catches it, so the auto-starts of every project with a group stop with only a log line. The watcher test "sprints: with sprint s1 …" would catch it, but the plan's own checks would not. — fix: (a) name `watchProject()` (`sprintsNow` of the slot order, `sprints.active(proj.group, cache)`) and `watchTick()` (`sprints.active(g, cache)`, `sprints.tick(g, st, cache)`) as two separate callers in Goal/Deviations, Wiring, Breaking changes and step 4. Call the lead-chat caller by its name, `sprintHold()`. (b) Make the step 6 check find calls: `grep -n -w -E "loadSprints|sprintsOnce|activeSprints|sprintsState|sprintTick|sprintPropose|sprintStatus|sprintDeadline|sprintDiscard|sprintNote|sprintOpen|sprintFile|sprintsDir|SPRINT_MAX|ENDED_SHOWN" apps/dashboard/server.mjs` gives only comment lines.

### Non-blocking concerns

- [Tests: fixtures] Unit cases share one sprint `lang-demo` with no stated fixture order. The `load` case writes an active `lang-demo.md` with `@nobody`. A `propose` on that file gives 409 (`sprintPropose`, server.mjs:2115), not 200. Next, "The same with `holdsLock: () => true`" calls setStatus to `active` on a sprint that the previous call already made active, and that gives 409 (server.mjs:2160). — evidence: plan lines 128, 130-131 — suggestion: give each case its own `mkdtempSync` LEDGER_DIR (or name the order of the cases). For the `holdsLock: () => true` case, propose a second sprint first (for example `next-demo`). Make the fake `ctx` a plain mutable object, so that a case can change `holdsLock`, which `sprintsRoutes()` reads at call time.
- [Discrepancy] Decision 1 (plan line 32) says "six tests" of "e2e: sprints: …" in conductor.test.mjs. The file has seven (conductor.test.mjs:2506, 2612, 2624, 2651, 2697, 2732, 2771), and the Tests section lists seven. — suggestion: write "seven".
- [Discrepancy] "the three 'e2e: dash board: …' tests" (plan line 141): conductor.test.mjs has nine "e2e: dash board:" tests (2872-3039). Three of them name the sprint overlap (2872, 2912, 2928). — suggestion: name the three tests.
- [Browser test] The "End sprint…" button of an active sprint is inside a `<details>` fold (page/app.js:7793), and End shows a native `confirm()` (page/app.js:7982). — suggestion: say "open the fold of `lang-demo`, then End sprint…, accept the `confirm` dialog (`page.on('dialog')`)", so both dashboards get the same steps.
- [Verify] `grep -n "sprintsRoutes(CTX)" apps/dashboard/server.mjs` passes as soon as step 4 is done, also when the old section is still there. — suggestion: add a check that fails while the old code is still there, for example `grep -c -E "^const (loadSprints|sprintTick) " apps/dashboard/server.mjs` must print 0. The new dashboard.test.mjs source-text case already covers this partly.
- [Docs] Step 9 depends on the roadmap sentence that plan 2 adds. Today docs/roadmap.md:16 has no route-module sentence, and :45 still says "Five plans … plans 2 to 5 are not written yet". The plan handles this ("if the merged text differs"). Only confirm that the run reads the merged roadmap first.

### Edge cases the plan should address

- A call that is left behind (not a declaration) after the move: `node --check` does not find it. The step 6 grep must find calls (see blocking item).
- Two child plans of item 3 (3a and 3b to 3f) that run at the same time both add keys to `CTX` and rows to `ROUTES`. The parent plan says that the second one merges `main` first. Step 4 already says "keys that plan 2 or another merged plan already put there are not added twice". This is fine. Keep it.
- Between step 4 and step 5, the old functions and the module object both exist. The sprints section has no module-level mutable state (only `const`s, server.mjs:1933-2309), so there is no split state. This is fine. A short note in the plan would help the reviewer.

### Checks that passed (evidence)

- SPRINTS_NEEDS is complete for the moved code. Server names that the code reads in server.mjs:1933-2309, :7801-7811 and :8051-8074: `LEDGER_DIR`, `CONDUCTOR_IO`, `allProjects`, `tilde`, `loadJson`, `groupChatProj`, `groupProjects`, `STALE_RUN_MS`, `holdsLock`, `addEvents`, `conductorSoon`, `fileState`, `openFolderInVsCode`, `fence`, `canNotify`, `mutedNow`, `notifyMac`, `buildStateBody`, `json`. All 19 are in the list. `process.pid` is a global. The 8 keys from plan 2's CTX plus the 11 new keys make the 19.
- The step 2 imports match what the moved code uses: the fs functions, `path`, the 11 sprints.mjs helpers, `safeGroup` and `planRows`, `noteRecover` and `writeIfUnchanged`, and `redact`.
- Step 6 import deletions: `safeSprintName`, `parseTime`, `parseSprint`, `sprintText`, `setSprintStatus`, `setSprintHeader`, `sprintView`, `checkpointChanges`, `sprintRefKey`, `SPRINT_NOTE_MAX`, `planRows` and `writeIfUnchanged` occur only in the moved lines (or in comments, for example :7149). The names that must stay are used elsewhere: `parseSprintLine` :695/:736/:7137, `slotOrder` :4434, `sprintOverlaps` and `parseRef` :3037-3039, `plansSprintTicket` :7151, `safeGroup` :253, `noteRecover` :1777, `redact` in many places.
- Load order: `conductorSoon` (:6830), `buildStateBody` (:815) and `json` (:7642) are all above `const server` (:7658), so they are above plan 2's `CTX`. `LOST_LOCK` identity is kept because `ctx.fence` is the server's own `fence` (:3467).
- Name `sprints` is free: `grep -n -w sprints` shows only the object key at :1815, strings and comments.
- The header text `(server.mjs, section "sprints")` exists at sprints.mjs:1.
- Outside the server, no consumer uses the moved names (grep of docs, apps, skills, scripts, test, .claude/scripts).
- Test names exist: conductor.test.mjs:2506-2771, watcher.test.mjs:5304 and :5324, dashboard.test.mjs:559 (the mute guard at :666-667, widened to routes/*.mjs by plan 2 step, plan 2 line 162). `ctx.notifyMac(voice, …` matches the `(?!proj, |voice, )` guard.
- The unit test values are consistent with the code: `safeGroup('Bad Group')` is false (groups.mjs:15); the 64 KB entry has `text: ''` and one error (server.mjs:1979); `noteRecover` links back `old.md` (conductor.mjs:491); the `tick` drop of `gone` calls `fence` once, and a second tick returns before `fence` (server.mjs:2281-2295).
- Example step 1 matches the dash.mjs syntax (dash.mjs:22). LEDGER_DIR is `CENTRAL/groups` (server.mjs:1668).

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (wrong function for one caller; "six" vs seven tests)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the `watchProject` call site is wrongly put under `watchTick`
- [x] Wiring & registration matches the code (declared, exported, imported, registered), apart from the caller naming above
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local-only app; the existing e2e suites cover the 403 cross-site and the 400/404/409 cases; no new endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (the `sprintsRoutes(CTX)` grep is weak, see above)

```
Update the plan at .plans/20261206-160714-dashboard-routes-sprints.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Name the callers correctly. `activeSprints(proj.group, cache)` is in `watchProject()` (the `sprintsNow` of the slot order), not in `watchTick()`. The call sites are: ledgerState() `sprintsState(group, st)`; readBoard() `loadSprints(group)`; sprintHold() `loadSprints(group)`; watchProject() `activeSprints(proj.group, cache)`; watchTick() `activeSprints(g, cache)` and `sprintTick(g, st, cache)`. Fix the Goal, Deviations, Wiring table, Breaking changes and step 4. Call the lead-chat check `sprintHold()`. (evidence: apps/dashboard/server.mjs:1817, :3034, :4229, :4432, :4504, :4570, :4575, :7136-7138)
2. In step 6, replace the declaration-only grep with a grep that finds calls too: `grep -n -w -E "loadSprints|sprintsOnce|activeSprints|sprintsState|sprintTick|sprintPropose|sprintStatus|sprintDeadline|sprintDiscard|sprintNote|sprintOpen|sprintFile|sprintsDir|SPRINT_MAX|ENDED_SHOWN" apps/dashboard/server.mjs` must give only comment lines. node --check does not find an undefined name. (evidence: plan line 113; server.mjs:4536-4537 catches the ReferenceError per project)

SHOULD FIX:
1. In Tests → Unit tests, give each case its own mkdtempSync LEDGER_DIR (or state the order of the cases). For the setStatus case with `holdsLock: () => true`, use a second proposed sprint: a second confirm of an already active sprint gives 409. Say that the fake ctx is a mutable object, so a case can change holdsLock. (evidence: server.mjs:2115, :2160; plan lines 128-131)
2. In Decision 1, change "six tests" to "seven tests" (evidence: test/conductor.test.mjs:2506, 2612, 2624, 2651, 2697, 2732, 2771).
3. Name the three "e2e: dash board:" tests that check the sprint overlap (conductor.test.mjs:2872, 2912, 2928). The file has nine such tests.
4. In the Browser test, open the fold of the active sprint before End sprint…, and accept the native confirm() with page.on('dialog') (evidence: page/app.js:7793, :7982).
5. In How to verify, add a check that fails while the old section is still in server.mjs, for example `grep -c -E "^const (loadSprints|sprintTick) " apps/dashboard/server.mjs` prints 0.

ADD THESE EDGE CASES:
- A call to a moved function that is left behind (not a declaration): the step 6 grep must find it.
- Between step 4 and step 5 the old functions and `sprints` both exist. This is safe because the section has no module-level mutable state. Write that down.

Do not change anything the validation did not flag.
```

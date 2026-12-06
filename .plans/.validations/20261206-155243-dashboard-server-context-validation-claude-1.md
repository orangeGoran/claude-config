**Validation round:** 1

## Plan validation: 20261206-155243-dashboard-server-context.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Discrepancy / Wiring] `scoutUnmute` calls `safeName`, a server function, but `safeName` is not in `SCOUT_NEEDS` (plan line 108) or in the `CTX` literal (plan line 120). Plan step 2 (line 109) says to read each server name from `ctx`, and the module imports only Node built-ins, `plistScript` and `NOTIFIERS`. — `apps/dashboard/server.mjs:2684` (`if (!safeName(b.project) || !projByName(b.project))`), `safeName` declared at `apps/dashboard/server.mjs:7656` and not exported. — If the code follows the plan's lists, the moved `unmute()` throws (a ReferenceError on a bare `safeName`, or a TypeError on `ctx.safeName`). `node --check` does not catch this, and the `contextProblems()` startup check does not catch it either, because the key is missing from the list it checks. The unit test `unmute({ project: 'nope', … })` and the e2e "Unmute lets the scout…" test would fail, but the plan says its lists are complete. — Add `safeName` to `SCOUT_NEEDS` and to `CTX`, and read it as `ctx.safeName` in `unmute`. I checked every other free name in the moved Scout, proposal and Fleet code against the lists, and they match.

### Non-blocking concerns
- [Tests for logic changes / sibling guard] The source-text guard "no `notifyMac(` call without `proj` or `voice`" reads only `server.mjs`, and the `fleetTick` notice call moves to `routes/fleet.mjs`. — `apps/dashboard/test/dashboard.test.mjs:666-667`, `apps/dashboard/server.mjs:4786`, and the rule at `apps/dashboard/AGENTS.md:12` ("A page test fails on a `notifyMac(` call that does not pass `proj` or `voice`"). — After the move, the guard no longer covers the fleet notice. Make the test also read `routes/*.mjs` (with a `ctx.notifyMac(` match), or add the same assert for `routes/fleet.mjs`. The `>= 3` count still passes: 10 calls stay in `server.mjs`.
- [Docs: current state only] Plan 1 adds the rule "A new endpoint is one row of `ROUTES`. Add `{ method, path, handler }` to `ROUTES` in `server.mjs` … Examples: the `/api/scout` row (GET)" (`.plans/20261205-210714-dashboard-route-table.md:95`). After this plan, that example row lives in `routes/scout.mjs`, and step 10 adds a second rule that names a different place. — Step 10 should also update plan 1's rule: name a row that stays in `server.mjs` (for example `/api/archive`) and point area endpoints to the new rule.
- [Docs] Step 11 says "keep the rest of the line" in the roadmap Parent plans line. That line now says "plans 2 to 5 are not written yet" (`docs/roadmap.md:45`). With plan 2 built and plan 4 written (`.plans/20261205-210714-dashboard-split-parent.md:31`), that text becomes false. — Tell step 11 to also fix that part, so the line gives the current state.
- [Edge / leftover comments] Step 8 deletes "from `FLEET_FILE` to the end of `fleetView` except `ownsWatcher`". This leaves the section header `// ---------- fleet waves ----------` and its guide comment (`apps/dashboard/server.mjs:4596-4599`, "Pure helpers: fleet.mjs. The state is one file…") above `ownsWatcher` only, where it is now misleading. The Scout header comment (`server.mjs:2624`) is in a similar position. Also, `unarchivePlan` (`server.mjs:2713`) directly follows `scoutRun` and must stay. — Say what happens to each section comment (delete it, or replace it with a one-line pointer to `routes/<area>.mjs`), and name `unarchivePlan` as the stop mark.
- [Tests that cannot fail] The case "Two calls of `scoutRoutes()` give two closures: `run()` of one does not see the `scoutChild` of the other (only the refusal path)" cannot fail: with no spawn, `scoutChild` is `null` in both closures. — Delete the case, or prove closure isolation through a value that the refusal path sets (for example `scout.lock` in two different `CENTRAL` folders, where one gives "already running" and the other gives "Set up").
- [Reference implementation] Steps 2 and 4 copy the bodies "as they are", with each server name read from `ctx`. Unit tests can only show that a key is present, not that the list is complete (the plan says this at line 140). — After the move, run `node --check` plus a grep for each `CTX` key name without `ctx.` in `routes/*.mjs`. This makes a missed name visible before the e2e suite runs.

### Edge cases the plan should address
- A `GIT_DIR` or `GIT_WORK_TREE` variable in the test environment (for example, a run inside a git hook) can make `git -C <tmp> rev-parse` succeed on the "not a git repo" folder. If so, the case `templatesState()` → `why` starts with `the git check failed` fails. Clear those variables in the fake setup, or say that the test assumes they are not set.
- `contextProblems()` with duplicate keys in `needs` gives duplicate texts. This does not matter, but say so in the doc comment or test it.
- The handler of the old `/api/fleet` POST row and the new one both run in the time between step 6 and step 7. Step 7 removes the old rows before the new ones are spread in, so `routeProblems()` sees no duplicate. Keep steps 6 and 7 in this order, because adding the spread before the deletion stops the server with a duplicate-row error.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all exist except that `safeName` is missing from the lists; plan 1 names checked against the plan 1 file)
- [x] Reference implementation mirrored, deviations justified (`CONDUCTOR_IO` at `server.mjs:1702`; `conductor.mjs`, `sprints.mjs` and `fleet.mjs` have 0 imports, as the plan says)
- [x] Breaking changes for changed symbols listed (consumer search done: only `apps/dashboard/AGENTS.md:14` and `apps/dashboard/fleet.mjs:1` name the moved code outside `server.mjs`; no test pulls those functions out of the server source)
- [ ] Wiring & registration matches the code (the import paths `../restart.mjs`, `../../scout/scout.mjs`, `../../../skills/bootstrap-project/scripts/render.mjs`, `../watch.mjs` and `../fleet.mjs` resolve; the load order holds, with `server.listen` at `server.mjs:8531` and then `startWatcher()`; `copyDashboard()` copies `routes/`; `safeName` is missing from `CTX`)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent records the "routes/" answer)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the existing e2e tests listed exist at `dashboard.test.mjs:3052, 3358, 3386, 3395, 3415, 4626, 4715, 4731` and the `watcher.test.mjs` fleet tests from line 4541)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the `notifyMac` guard loses coverage of the fleet call; one closure case cannot fail)
- [ ] Docs: current state only respected (the plan 1 rule example and the roadmap "plans 2 to 5" text become stale)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists; the `npm test` glob `apps/*/test/*.test.mjs` picks up `routes-*.test.mjs`)

```
Update the plan at .plans/20261206-155243-dashboard-server-context.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add 'safeName' to SCOUT_NEEDS (step 2) and to the CTX literal (step 6), and say that scoutUnmute reads it as ctx.safeName. scoutUnmute calls safeName(b.project), and safeName is a server function that is not exported. (evidence: apps/dashboard/server.mjs:2684, apps/dashboard/server.mjs:7656)

SHOULD FIX:
1. Extend the notifyMac source-text guard so that it also reads apps/dashboard/routes/*.mjs (and matches ctx.notifyMac( with proj or voice), because the fleet notice call moves there. Add it to Affected files and to Tests. (evidence: apps/dashboard/test/dashboard.test.mjs:666-667, apps/dashboard/server.mjs:4786, apps/dashboard/AGENTS.md:12)
2. In step 10, also update plan 1's rule "A new endpoint is one row of ROUTES": replace its /api/scout example with a row that stays in server.mjs, and point area endpoints to the new routes/ rule. (evidence: .plans/20261205-210714-dashboard-route-table.md:95)
3. In step 11, also fix "plans 2 to 5 are not written yet" in the roadmap Parent plans line, so the line gives the current state (plan 2 built, plan 4 written). (evidence: docs/roadmap.md:45)
4. In step 8, say what happens to the section comments "// ---------- fleet waves ----------" (with its guide lines) and "// --- the 🔭 Scout drawer …": delete each one, or replace it with a one-line pointer to routes/<area>.mjs. Name unarchivePlan as the code that stays directly after scoutRun. (evidence: apps/dashboard/server.mjs:4596-4599, 2624, 2713)
5. Delete the unit case "two calls of scoutRoutes() give two closures" or make it able to fail (for example: two factories with different CENTRAL folders, a live scout.lock pid in one only, so run() gives "already running" in one and "Set up" in the other). (evidence: apps/dashboard/server.mjs:2632-2636)
6. After steps 2 and 4, add a check: grep routes/*.mjs for each CTX key name used without the "ctx." prefix, so a missed server name shows before the e2e suite runs.

ADD THESE EDGE CASES:
- The fleet unit test of templatesState() on a folder that is not a git repo must clear GIT_DIR and GIT_WORK_TREE (or say that it assumes they are not set).
- contextProblems() with a duplicate key in needs: say what it gives (two texts).
- Keep step 7's order: delete the old Scout and Fleet rows before you spread scout.routes and fleet.routes into ROUTES. If the spread comes first, routeProblems() finds duplicate rows and the server does not start.

Do not change anything the validation did not flag.
```

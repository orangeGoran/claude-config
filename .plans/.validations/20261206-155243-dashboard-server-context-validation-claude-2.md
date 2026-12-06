**Validation round:** 2

## Plan validation: 20261206-155243-dashboard-server-context.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan and are correct against the tree (`safeName` in `SCOUT_NEEDS`/`CTX`, the `notifyMac(` guard over `routes/*.mjs`, the step 7 order, the step 8 section comments and `unarchivePlan`, the `GIT_DIR` clearing, the duplicate-key rule). No blocking issue is left. Four small gaps remain: a unit-test fake that cannot work as written, a wrong method label in the new AGENTS.md example, a roadmap line that stays out of date, and a missing field in the changelog entry.

### Blocking issues

None.

### Non-blocking concerns

- [Tests / harness] The scout unit tests say the fake `ctx` has "functions that throw for the keys a case must not call". But `scoutRoutes(ctx)` calls `ctx.planPost(…)` once for each of its two rows while it builds `routes` (step 2: "`POST /api/scout/confirm` and `POST /api/scout/dismiss`, both `ctx.planPost(…)`"). A `planPost` that throws makes every `scoutRoutes(fakeCtx)` call throw. A `planPost` that gives back a non-function makes `routeProblems(routes)` report "handler is not a function". Plan 1 defines `planPost(fn)` as a wrapper that gives back a handler (`.plans/20261205-210714-dashboard-route-table.md:86`). Suggestion: the fake `ctx` uses `planPost: (fn) => fn` (or a wrapper that gives back a function). Only `json`, `chatMessage`, `archivePlan`, `loadMeta`, `saveMeta`, `loadChat`, `saveChat` and `ENV` (with no spawn) may throw.
- [Tests / harness] The fleet fake `ctx` names only 7 keys (`CENTRAL`, `WAVE_TEMPLATES`, `allProjects`, `ownRepo`, `holdsLock`, `fence`, `ownsWatcher`). Its first case expects `contextProblems(fakeCtx, FLEET_NEEDS, 'fleet')` → `[]`, and `FLEET_NEEDS` has 17 keys. Suggestion: say that the fake has every key of `FLEET_NEEDS`, with throwing stubs for `bootstrapUpgrade`, `startBootstrapCollect`, `addEvents`, `notifyMac`, and `json` as a recorder for the POST row case.
- [Docs] Step 10 swaps the plan 1 AGENTS.md example "the `/api/scout` row (GET)" for the `/api/state` row. But `/api/state` is not a GET row. Today's chain checks no method for it (`apps/dashboard/server.mjs:7680` `if (url.pathname === '/api/state') {`), so plan 1 makes it a `'*'` row. Compare `:7676` and `:7679`, which check `req.method === 'GET'`. If the label "(GET)" stays, the rule is wrong. Suggestion: use the `/api/app` row (GET, `apps/dashboard/server.mjs:7679`), which stays in `server.mjs`. Or keep `/api/state` and drop the "(GET)" label.
- [Docs: current state only] Step 11 updates the plan statuses in the roadmap line. But the same line still says "Five plans" and "A UI library is an open decision for after plan 5" (`docs/roadmap.md:45`). The parent plan now lists 10 plans and puts the UI library question "after the page split (plans 5 to 10)" (`.plans/20261205-210714-dashboard-split-parent.md:26-41`). Suggestion: step 11 also makes the plan count and the UI library text match the parent. The plan's own Context line "UI library (after plan 5)" (plan line 26) should match the parent in the same way.
- [Commands / changelog] Step 12 names `kind`, `audience`, `scope` and a "summary". `changelog-validate.mjs` also needs a non-empty `internal` field (`.claude/scripts/changelog-validate.mjs:115`). `/changelog-entry` most likely writes it, but the plan should name it so that the verify line `node .claude/scripts/changelog-validate.mjs --base origin/main` passes.
- [Wiring / early check] The step 2 grep for names that were not changed to `ctx.` leaves out `json`, and the step 4 grep leaves out `json` too. A bare `json(` in a row handler fails only at request time. The end-to-end suite catches it, so this is acceptable. A `grep -n "[^.]json(" apps/dashboard/routes/*.mjs` check after steps 2 and 4 would catch it earlier.

### Edge cases the plan should address

- The fake `ctx.planPost` builds rows at factory time — see the first concern above. Without this, the unit test file fails for a harness reason, not a code reason.
- `ctx.fence` must be the server's own `fence`, so that `LOST_LOCK` keeps its identity. `watchTick` compares `e === LOST_LOCK` (`apps/dashboard/server.mjs:4545`). The plan does this already (the `CTX` value is the same function). A short note in the `CTX` doc comment would stop a later "wrap it for logging" change.

### Checks done (evidence)

- Every moved name exists only in the named sections: the scout proposals at `server.mjs:2512-2547`, the Scout drawer at `:2624-2712` with `unarchivePlan` at `:2713`, the fleet at `:4596-4857` with `ownsWatcher` at `:4624`. A `grep -n -w` for the 30+ moved names finds no use outside these ranges, except `fleetTick(projects)` at `:4545`.
- Each `CTX` key is a module-level `const` (`HOME` :68, `CENTRAL` :70, `DASH_REPO` :81, `ENV` :205, `WAVE_TEMPLATES` :1193, `bootstrapCache` :1211, `prLists` :2728, `json` :7642, `safeName` :7656, …). It is declared above `const server` (:7658), and no key is reassigned (grep for `prLists =`, `bootstrapCache =`, `ENV =` finds nothing). A frozen snapshot therefore stays correct. The only module state that is reassigned is `scoutChild`, `lastTemplates` and `fleetBadLogged`, and it moves into the closures.
- `SCOUT_NEEDS` and `FLEET_NEEDS` match every free server name in the moved bodies. Server-only `lockState` is reached only through `ownsWatcher`, which stays.
- The import paths from `apps/dashboard/routes/` are correct: `../restart.mjs`, `../../scout/scout.mjs`, `../watch.mjs`, `../fleet.mjs`, `../../../skills/bootstrap-project/scripts/render.mjs`. Each one guards its CLI main (`restart.mjs:41`, `scout.mjs:652`, `render.mjs:1573`), so a unit test import starts nothing.
- `templatesHash()` on an empty folder gives a hash and does not throw (`render.mjs:1044-1050`, `:1305-1314`). The fleet unit case therefore reaches the git check, and `why` starts with "the git check failed" as the plan expects.
- Consumers: `grep -rln` over `apps test scripts docs skills .claude/scripts .claude/skills` for the moved names finds only `apps/dashboard/AGENTS.md` (`templatesState()`, step 10), `apps/dashboard/fleet.mjs:1` (header, step 10), `page/app.js` (its own `scoutRun…` ids) and `test/fleet.test.mjs:211` (a comment). No test reads these names out of the `server.mjs` source. `dashboard.test.mjs:659-668` is the `notifyMac(` guard that the plan extends. `ctx.notifyMac(proj, …)` passes the `(?!proj, |voice, )` lookahead.
- `scripts/docs-media.mjs:52-64` copies `apps/` recursively and skips only `apps/<app>/test` and `node_modules`. No other script copies dashboard files by name.
- No module-level `scout`, `fleet`, `CTX` or `ctxErrs` exists in `server.mjs` today, so no name clash.
- The existing tests that the plan relies on exist: `dashboard.test.mjs:3068-3088` (confirm and dismiss), `:3363`, `:3377` (run), `:3421-3423` (unmute), and `watcher.test.mjs:4519-4523` (`w.fleet`, `w.act`) with the fleet tests from `:4541`.
- `npm test` runs `apps/*/test/*.test.mjs` (`package.json:8`), so the flat names `routes-scout.test.mjs` and `routes-fleet.test.mjs` are picked up.
- Plan 1 names (`ROUTES`, `findRoute`, `routeProblems`, `planPost`, the handler argument `c`, the AGENTS.md rule text) were checked against `.plans/20261205-210714-dashboard-route-table.md:81-95`, not against the tree.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (plan 1 names checked against the plan 1 file)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the route-module folder decision is recorded in the parent's Answered decisions)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the existing e2e cases cover the moved rows; local-only access is unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (roadmap "Five plans" and the UI library text stay out of date; AGENTS.md example label)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261206-155243-dashboard-server-context.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Tests → Unit tests (routes-scout), say that the fake ctx has planPost: (fn) => fn (a wrapper that gives back a function), because scoutRoutes(ctx) calls ctx.planPost while it builds its rows; only json, chatMessage, archivePlan, loadMeta, saveMeta, loadChat, saveChat may throw. (evidence: plan step 2 "both ctx.planPost(…)"; .plans/20261205-210714-dashboard-route-table.md:86)
2. In Tests → Unit tests (routes-fleet), say that the fake ctx has every key of FLEET_NEEDS (throwing stubs for bootstrapUpgrade, startBootstrapCollect, addEvents, notifyMac, bootstrapStatus, bootstrapStatusFresh, bootstrapRunOf; bootstrapCache a Map; prLists {}; json a recorder), so contextProblems(fakeCtx, FLEET_NEEDS, 'fleet') gives []. (evidence: plan Tests, fleet fake ctx lists 7 of 17 keys)
3. In step 10, replace the /api/scout example with the /api/app row (GET), or keep /api/state but drop the "(GET)" label: /api/state has no method check today and is a '*' row. (evidence: apps/dashboard/server.mjs:7679, :7680)
4. In step 11, also make "Five plans" and "A UI library is an open decision for after plan 5" match the parent plan (10 plans; UI library after the page split, plans 5 to 10); fix the Context line "UI library (after plan 5)" the same way. (evidence: docs/roadmap.md:45; .plans/20261205-210714-dashboard-split-parent.md:26-41)
5. In step 12, name the required internal field of the changelog entry (what changed, for developers). (evidence: .claude/scripts/changelog-validate.mjs:115)
6. After steps 2 and 4, add a check that no bare json( call is left in the route modules (grep -n "[^.]json(" apps/dashboard/routes/scout.mjs, and the same for fleet.mjs). (evidence: plan steps 2 and 4 greps leave out json)

ADD THESE EDGE CASES:
- CTX.fence must be the server's own fence (not a wrapper), so watchTick's e === LOST_LOCK check still works for fleet.tick (apps/dashboard/server.mjs:4545).

Do not change anything the validation did not flag.
```

**Validation round:** 2

## Plan validation: 20261207-204621-fleet-new-wave-wait.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Wiring / tests] Step 3 adds the new CTX key as an inline property, `watcherOn: () => WATCH_MS > 0`. The test "CTX names every key that the route modules need…" (`apps/dashboard/test/dashboard.test.mjs:679-684`) reads the CTX object with `/const CTX = Object\.freeze\(\{([^}]*)\}\);/`, splits it on `,` and trims each part. The inline property gives the part `"watcherOn: () => WATCH_MS > 0"`, not `"watcherOn"`, so `FLEET_NEEDS` (which will hold `'watcherOn'`) has a key that the test does not find, and the test fails. Every key in CTX today is a shorthand name (`apps/dashboard/server.mjs:7141-7142`). — Fix: declare a named function next to `ownsWatcher` (`server.mjs:4203`, after `WATCH_MS` at `server.mjs:2947`), for example `/** Tells if the watcher runs in this dashboard (DASH_WATCH_MS > 0; also true with DASH_TEST_TICK). */ const watcherOn = () => WATCH_MS > 0;`, and add the shorthand `watcherOn` to the CTX list after `ownsWatcher`. Add `node --test --test-name-pattern "CTX names every key" apps/dashboard/test/dashboard.test.mjs` to Step 3 and to "How to verify" (today no verify command runs that test, so the break would show only in the full suite).

### Non-blocking concerns
- [Browser test feasibility] The browser test uses the main checkout's `skills/bootstrap-project/templates` and needs `ready: true`. `templatesState()` runs `git status --porcelain --ignored -- .` there (`apps/dashboard/routes/fleet.mjs:84`). At the time of this review the main checkout has a modified `skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs` and an untracked `plan-lanes.mjs.orig` in the same folder (git status), so the test would be "not run". — Suggestion: use a throwaway templates repo inside `<test home>` (a git repo on `main` with a bare origin, one committed and pushed file, as `fleetWorld()` does at `apps/dashboard/test/watcher.test.mjs:4604-4616`) as `DASH_WAVE_TEMPLATES`. Then cases (a) and (b) always run. Keep the "not run" fallback.
- [Harness] `fakeCtx()` fills `watcherOn` with a function that throws (`apps/dashboard/test/routes-fleet.test.mjs:21,32`). This is correct today: the only `view()` case is the bad-file case, which gives `waitsFor` null before `fleetWaitText` runs. A later `view()` case with a good fleet file and a new hash would throw. — Suggestion: add one line in Harness constraints, or give `fakeCtx` `watcherOn: () => true` next to `ownsWatcher`.

### Checks of the round-1 edits (no finding)
- `WATCH_MS` exists before `CTX`: `const WATCH_MS` at `server.mjs:2947`, `CTX` at `server.mjs:7141`. The arrow reads it only when called, so the order does not matter anyway. With `DASH_TEST_TICK=1`, `WATCH_MS` must be > 0 for ticks (`server.mjs:4192`, `server.mjs:7397`), so `watcherOn()` is true in the watcher tests, as Step 3 says.
- The completeness test (`routes-fleet.test.mjs:53-57`) matches `ctx.watcherOn` and passes once `FLEET_NEEDS` lists it. `FLEET_NEEDS: the fake context has every key` (`routes-fleet.test.mjs:47-51`) passes, because `fakeCtx` fills missing keys.
- Rule 1 matches `fleetTick()` exactly. The tick returns early on `f.baseline == null && !f.waves.length && !f.force` (`fleet.mjs` route `:114`), then uses `last = newest ? newest.hash : f.baseline` and starts on `t.ready && (t.hash !== last || f.force === t.hash)` (`:117-118`). The plan's `last = f.waves.at(-1)?.hash ?? f.baseline ?? null` plus "`last == null` and `!force` → null" covers the early return (with waves present, `last` is the wave hash). "`last != null`, `hash === last`, `force !== hash` → null" is the negation of the start condition. A null `last` with `force` set starts a wave in the tick (`null !== t.hash`), and the plan gives rule 5 there. `!hash` implies not ready (`templatesState()` sets `why` when the hash fails, `:72`). `!f` and a bad file give null in `fleetView()`, and the tick writes only a baseline in those cases (`:105-113`).
- `watcherOf` is lazy and is called only after rule 1. A drawer reload with no new wave does not run `lockState()`. `ownsWatcher()` is `holdsLock() || gone || stale` (`server.mjs:4203-4207`).
- `pending`: `lastWait` is reset at the start of each tick, and the tick is synchronous, so a GET never sees a half-set value. `fleetView()` also requires `f.seen.hash === t.hash`, and the tick sets `f.seen = null` when the wave starts (`:128`), so `pending` becomes null after the start, as Step 5 asserts.
- Step 5 "one tick is enough": `bootstrapStatusFresh()` returns a result only when `checkFrom >= sinceMs` and not busy (`server.mjs:1295-1301`). `since` is the `now` of the first tick that sees the hash, so every earlier check is too old, and each candidate gives `undefined`. `checked === 0` and `total === 2` hold. `tick(p)` exists (`watcher.test.mjs:166`), and so do `w.fleet`, `w.push`, `w.settle` and `w.ready` (`watcher.test.mjs:4626-4670`).
- Step references: Contracts "see Step 1", Wiring "`FLEET_NEEDS` (Step 3)", and Tests "Step 2", "Step 4", "Step 5", "Step 7" all point to the right steps. The rule numbers in Decisions (rule 3) and Harness constraints (rules 2, 4, 5) match Step 1.
- Browser cases with `DASH_WATCH_MS=0`: `WATCH_LOCK` is under `HOME` (`server.mjs:67,69,2989`), so with `HOME=<test home>` there is no lock, `ownsWatcher()` is true, `watcherOn()` is false, and case (a) gives the rule 3 text. A superseded newest wave with the templates hash (case b) gives rule 1 null, and Start wave shows (`app.js:6908`, `w.stage === 'superseded'`).
- The existing `GET and POST /api/fleet with the watcher off` test (`dashboard.test.mjs:4518`) writes a baseline equal to the templates hash, so `waitsFor` stays null there. The existing drawer answers have no `waitsFor`, so the old Start wave asserts stay true (`dashboard.test.mjs:4579,4594`).
- Allow rules: `Bash(node --test*)` (`.claude/settings.json:37`), `Bash(node .claude/scripts/changelog-validate.mjs*)` (`:45`), `Bash(grep *)` (`:25`), `Bash(git rev-parse*)` (`:18`), and `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:68`). No deny rule matches.
- The docs anchors exist: "**Members.**" (`docs/plans-dashboard.md:447`), "**The drawer.**" (`:461`), "**Shapes.**" (`:467`), the `GET /api/fleet` line (`:472`). The `fleet.mjs` export list and the test import line (`apps/dashboard/test/fleet.test.mjs:7`) are as the plan says.

### Edge cases the plan should address
- None new. The edge cases of round 1 are covered.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the CTX key test in `dashboard.test.mjs:679` breaks with the inline form of Step 3
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): `watcherOn` must be a named const plus a shorthand CTX key
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (GET only gets two fields; access is unchanged and already tested at `dashboard.test.mjs:4549`)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: real and allowed, but no command runs the CTX key test that Step 3 affects

```
Update the plan at .plans/20261207-204621-fleet-new-wave-wait.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 3 and in the Wiring row of watcherOn, do not add an inline property `watcherOn: () => WATCH_MS > 0` to CTX. Declare `const watcherOn = () => WATCH_MS > 0;` with a one-line doc comment next to `ownsWatcher` in apps/dashboard/server.mjs, and add the shorthand `watcherOn` to the CTX list after `ownsWatcher`. Reason: the test "CTX names every key that the route modules need…" splits the CTX text on commas and needs bare names; an inline property fails it. Add `node --test --test-name-pattern "CTX names every key" apps/dashboard/test/dashboard.test.mjs` to Step 3 and to "How to verify". (evidence: apps/dashboard/test/dashboard.test.mjs:679-684, apps/dashboard/server.mjs:7141-7142, apps/dashboard/server.mjs:4203)

SHOULD FIX:
1. In the Browser test, use a throwaway templates repo inside <test home> (git repo on main with a bare origin, one committed and pushed file, as fleetWorld() builds it) as DASH_WAVE_TEMPLATES, not the main checkout's templates. Keep the "not run" fallback for ready: false. Reason: the main checkout's templates folder can have edits or untracked files (it has some now), and then ready is false and cases (a) and (b) are skipped. (evidence: apps/dashboard/routes/fleet.mjs:84, apps/dashboard/test/watcher.test.mjs:4604-4616)
2. In Harness constraints (or in Step 4), say that fakeCtx() fills watcherOn with a function that throws, so only the bad-file view() case is safe; or give fakeCtx `watcherOn: () => true`. (evidence: apps/dashboard/test/routes-fleet.test.mjs:21,32)

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

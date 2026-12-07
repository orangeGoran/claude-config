**Validation round:** 1

## Plan validation: 20261207-204621-fleet-new-wave-wait.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Browser test / feasibility] Case (b) cannot work as written. The plan says to write `watcher.lock` with "the PID of the shell that runs the browser test". In a headless run each Bash call is a new shell that exits after the call, so that PID is dead when the server reads the lock. `lockState()` gives `{ stale: true }` for a dead PID (`apps/dashboard/server.mjs:3047`), so `ownsWatcher()` stays true (`server.mjs:4203-4207`) and the drawer shows the rule 4 text, not the rule 2 text. A live PID is also not enough: `lockState()` calls the lock stale when `ps -p <pid> -o command=` differs from the lock's `cmd` field (`server.mjs:3049-3050`; the lock shape is `{ pid, port, startedAt, cmd }`, `server.mjs:3034`). To get that text the run needs `ps`, which has no allow rule (`.claude/settings.json:4-50`, `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh:68`). The result is a browser-test case that fails, or that the run works around. Fix: start a second test dashboard with the same `<test home>` and the watcher on (`DASH_PORT=<free2> HOME=<test home> DASH_NO_OPEN=1 DASH_WATCH_MS=600000 DASH_WAVE_TEMPLATES=<templates> node apps/dashboard/server.mjs`; the `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` rule allows it). Its first tick takes the real lock with the right `cmd` 2 s after the start. Then the first dashboard (watcher off) shows rule 2. Run case (b) last, because that tick also runs `fleetTick()` (the made-up projects have no GitHub origin, so a new wave would have no members and end `done` at once). Stop both servers by PID. Or keep rule 2 in the unit test only, and write that reason in Harness constraints.

### Non-blocking concerns
- [Scope / sibling plan] The plan says there is "no code dependency" with #87 (plan line 24). The behaviour overlaps. #87 rule 4 (`.plans/20261207-202948-fleet-drawer-explain.md:106`) already says "a wave for the current templates starts by itself, after each project's update status was checked again" for an older wave with ready templates. That is the same state in which this plan draws the `waitsFor` line, so after both merges the drawer says it twice. #87 browser case (b) (`fleet-drawer-explain.md:168`) also checks the **Start wave** `title` in that state, and #87 `FLEET_BTN_HELP.start` (line 92) describes the supersede. In a real test dashboard this plan hides that button in that state (no `waitsFor` in the unit fixture, so #87's unit test still passes). Suggestion: add a Context line that the run that merges second must drop one of the two texts (for example, #87's rule 4 `next` defers to `waitsFor`) and must check #87 browser case (b) again. It is not only a text conflict.
- [Docs scope consistency] Step 7 also changes "**Shapes.**" (`docs/plans-dashboard.md:467-472`), but Hard rules (plan line 42) and Affected files (plan line 77) name only "**Members.**" and "**The drawer.**". Add "**Shapes.**" to both.
- [Parent plan] The parent plan names #88 only as "outside that plan" (`.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:69`). No list item names this plan file. Add one line under "Owner wishes for phase 3" that links `.plans/20261207-204621-fleet-new-wave-wait.md` (#88), as AGENTS.md "Plans" asks for a parent plan.
- [Logic match, edge] Rule 1 gives `null` for `last == null`, but `fleetTick()` starts a wave when `f.baseline == null`, there is no wave and `f.force` is set (`routes/fleet.mjs:114-118`: the line 114 early return needs `!f.force`; then `t.hash !== last` with `last == null` is true). This state is rare (`fleetAction('start')` writes a baseline first, `routes/fleet.mjs:216`). Suggestion: make rule 1 `last == null && !force`, or write down why this case is ignored. Every other rule matches the start condition `t.ready && (t.hash !== last || f.force === t.hash)` (`routes/fleet.mjs:118`): `!ready` → null; `hash === last && force !== hash` → null; the rest → a text. `pending` is gated on `f.seen.hash === t.hash` (set at `routes/fleet.mjs:119`, cleared at line 128), so it goes to `null` on the tick that makes the wave. Correct.
- [Text truth] With the watcher off and no lock (a lone dashboard with `DASH_WATCH_MS=0`), `ownsWatcher()` is true (`server.mjs:4199-4207`), so rule 4 says "starts by itself at the next watcher tick", but that dashboard has no ticks. This is acceptable for a test setup only. Suggestion: write it down as known in the plan, or pass a "watcher runs" fact. That needs a new `CTX` key, which the plan avoids.
- [Cost] `fleetView()` now calls `ctx.ownsWatcher()` on every drawer reload (every 5 s, `app.js:6893`). In a dashboard that does not hold the lock, that call runs `lockState()`, which runs `ps` once (`server.mjs:3049`). The cost is small. Suggestion: call it only when rules 1 do not already give null (call it lazily inside the helper's input, or check rule 1 first in `fleetView()`).
- [Stop by PID] The browser test stops the test dashboard "by its PID". No allow rule matches `kill <pid>` in `.claude/settings.json` or `RUN_EXTRA_ALLOW`. Other plans have the same gap, and it can depend on `.claude/settings.local.json`, which I cannot read. Not verified. Suggestion: say how it stops (for example, the background task's own stop).
- [Tests] `routes-fleet.test.mjs` has a cheap unit place for `fleetView()` (`routes-fleet.test.mjs:98-107`: the bad fleet file view). Suggestion: add one assert there that a bad file gives `pending: null` and `waitsFor: null`. This proves the `bad` guard without a server.
- [Investigation claims] The reflog times and fleet-file times (plan lines 17-19) come from the owner's machine. They are not verified here, and they do not change any step.

### Edge cases the plan should address
- Restart of the watcher dashboard during a wait: `lastWait` is lost, but `f.seen` stays in the file. `pending` becomes null, and rule 4 says "at the next watcher tick" until the next tick fills `lastWait`. This is acceptable, but write it in the Members/Drawer doc sentence or the Context.
- A status check that never ends (the case the plan leaves out on purpose): the `waitsFor` text grows its minutes, and the same names stay in it. This works by design. The unit test could have one case with a large `m` (for example, 125 min) so the text has no hours format problem.
- `pending` of the right hash but `waiting` empty (not possible from `fleetTick()`, because it sets `lastWait` only when `waiting.length` is not 0): the unit case "an empty `waiting` leaves out `, waits for`" covers the text. Fine.
- Two dashboards: rule 2 wins over `pending` (the non-watcher dashboard never has `lastWait`). Covered by the unit test.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`fleetTick` `routes/fleet.mjs:101`, `fleetView` :255, `lastTemplates` :30, `bootstrapStatusFresh` `server.mjs:1295`, `ownsWatcher` in `FLEET_NEEDS` `routes/fleet.mjs:12` and `CTX` `server.mjs:7141`, `fleetWorld` / `w.push` / `w.fleet` / `w.settle` / `w.wave` / `w.ready` `watcher.test.mjs:4604-4672`, `tick(p)` :166, the test "fleet: a wave takes only a status checked…" :5052, the Fleet drawer test `dashboard.test.mjs:4554`, the import line and the no-imports test `fleet.test.mjs:7-12`, "Members." / "The drawer." / "Shapes." `docs/plans-dashboard.md:447/461/467`, `changelog-validate.mjs`, `fl-warn` `app.css:1622`). The only discrepancy is the Shapes paragraph that is missing from Affected files.
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `/api/fleet` is read only by `page/app.js` and the tests; no test deep-equals the full body)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (behaviour overlap with #87 not named; parent plan has no item for this plan)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (GET only gets fields; access unchanged and already tested at `dashboard.test.mjs:4549`)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the six commands are allowed: `Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(grep *)`; browser case (b) is not feasible, see Blocking)

Notes on the checks you asked for:
- Step 4 "one tick is enough" holds. With `DASH_TEST_TICK` no tick runs by itself. `w.push()` → `commitPush()` commits and runs `git push -q`, which updates the local `origin/main`, so `templatesState()` of the next tick is ready with hash `h` (`watcher.test.mjs:4625-4630`, `routes/fleet.mjs:86`). That tick sets `f.seen.at` to its own `now` (`routes/fleet.mjs:119`). Every cached check has `checkFrom` from before that moment, or it is still `busy` (also a check that `watchProject()` started earlier in the same tick). So `bootstrapStatusFresh()` gives `undefined` for both repos (`server.mjs:1298-1301`; both have `bootstrap.json` and a GitHub origin, `watcher.test.mjs:4583-4589`). `lastWait` is set in the tick, so `checked === 0` is fixed and does not depend on when the checks end. The prefix `fw` is not used by another test.
- `fleetView()` `pending` / `waitsFor` match the `fleetTick()` start condition, except the rare `baseline == null` with `force` case above.
- Hiding Start wave does not break the existing drawer test: its answers have no `waitsFor` (`dashboard.test.mjs:4571-4594`), so `start` still shows for `blocked` and stays hidden for `running`. The GET test with the watcher off (`dashboard.test.mjs:4518-4552`) checks no full body.
- Each new test fails without the feature: the `fleet.test.mjs` import throws (a missing named export); the watcher test reads `f.pending.hash` from `undefined` and `old.waitsFor === null` fails on `undefined`; the drawer test finds `data-fleet="start"`.
- Commands that touched a service or the database: none.

```
Update the plan at .plans/20261207-204621-fleet-new-wave-wait.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite Browser test case (b). A lock file with "the PID of the shell that runs the browser test" does not work: each headless Bash call is a new shell that exits, so lockState() calls the lock stale (dead PID), and a live PID also needs a `cmd` field equal to `ps -p <pid> -o command=` (no allow rule for ps). Instead, start a second test dashboard with the same <test home> and the watcher on (DASH_PORT=<free2> HOME=<test home> DASH_NO_OPEN=1 DASH_WATCH_MS=600000 DASH_WAVE_TEMPLATES=<templates> node apps/dashboard/server.mjs). Its first tick, 2 s after the start, takes the real lock. Run case (b) last (that tick runs fleetTick: with the made-up projects with no GitHub origin, a member-less wave ends done at once), then check that the first dashboard shows the rule 2 text. Stop both servers by PID. Or move rule 2 to unit test only and write why in Harness constraints. (evidence: apps/dashboard/server.mjs:3034, 3038-3052, 4203-4207; .claude/scripts/auto-pipeline.sh:68)

SHOULD FIX:
1. In Context, replace "There is no code dependency" with the real overlap: #87 rule 4 (fleet-drawer-explain.md:106) already says a new wave starts by itself in the same state, and #87 browser case (b) (line 168) checks the Start wave title in a state where this plan hides the button. Say that the run that merges second keeps one wait text (for example, #87's next text defers to waitsFor) and checks #87 browser case (b) again. (evidence: .plans/20261207-202948-fleet-drawer-explain.md:92,106,168)
2. Add "**Shapes.**" to the Hard rules docs line and to the docs/plans-dashboard.md row of Affected files, as Step 7 changes it. (evidence: plan lines 42, 77, 111; docs/plans-dashboard.md:467-472)
3. Add a list item for this plan (#88) under "Owner wishes for phase 3" in the parent plan, next to the #87 item. (evidence: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:69)
4. Make rule 1 of fleetWaitText `last == null && force !== hash` (or write why it is ignored): fleetTick starts a wave when the baseline is null and force is set. (evidence: apps/dashboard/routes/fleet.mjs:114-118)
5. In fleetView, call ctx.ownsWatcher() only when rule 1 does not already give null. On a dashboard that does not hold the lock, each 5 s reload runs ps through lockState(). (evidence: apps/dashboard/server.mjs:3049, apps/dashboard/page/app.js:6893)
6. Add one assert to the "view: a fleet file that is not JSON" test in routes-fleet.test.mjs: pending and waitsFor are null. (evidence: apps/dashboard/test/routes-fleet.test.mjs:98-107)
7. Say how the browser test stops the test dashboards by PID in a headless run (no allow rule matches `kill`). (evidence: .claude/settings.json:4-50)

ADD THESE EDGE CASES:
- A restart of the watcher dashboard during a wait: lastWait is lost, f.seen stays, and the drawer says "at the next watcher tick" until the next tick. Write it down as expected.
- A lone dashboard with DASH_WATCH_MS=0 and no lock says "at the next watcher tick", but it never ticks. Write it down as known, or handle it.
- A unit case with a long wait (for example, 125 min), so the minutes text stays right.

Do not change anything the validation did not flag.
```

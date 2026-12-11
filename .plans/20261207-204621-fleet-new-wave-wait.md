# Plan: Fleet: say what a new wave waits for, and hide Start wave while it waits

- **Base**: main
- **Parent**: `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md`
- **Tickets**: #88

## Goal

When the current templates are ready and differ from the newest wave, the 🚢 Fleet drawer says that a new wave starts by itself and what it waits for: which projects still need a fresh update status (bootstrap status) check, how many are checked, and for how long it has waited. While a new wave starts by itself, the drawer does not offer **Start wave** (that button only sets `force`, which changes nothing in this case). In a dashboard that does not run the watcher, the drawer says that the dashboard that runs the watcher starts the wave.

This serves the fleet parent plan, phase 3 (waves and the Fleet drawer), owner wish "The Fleet drawer explains itself" (#87 covers the static texts; this plan, #88, covers the live wait). The wave rules do not change.

## Context

- Parent plan sections: `docs/roadmap.md` → "Bootstrap fleet upgrade"; parent plan → "Owner wishes for phase 3"; `docs/plans-dashboard.md` → "Fleet waves" (**Members.**, **A newer hash.**, **The drawer.**).
- The investigation of #88 (2026-12-07), from the real state files (read only):
  - `~/.claude/pipeline-dashboard/bootstrap-fleet.json`: wave `e19dd4308cebf15c` started `2026-12-07T19:16:29Z` and became `superseded` at `19:28:23Z`, when wave `d132759f575450fa` started. So no wave stayed stuck: the new wave started by itself.
  - `git reflog show origin/main --date=iso`: `14cee9c` (a commit that changes `skills/bootstrap-project/templates`, `git log -- skills/bootstrap-project/templates`) reached `origin/main` at `20:24:17 +0100` (`19:24:17Z`). Before that push the templates were not "ready" for that hash (`templatesState()` in `apps/dashboard/routes/fleet.mjs` needs HEAD on `origin/<base>`).
  - So the new wave started 4 min 6 s after the templates became ready. In that time the owner saw the old wave with a ready, different hash and **Start wave**.
  - The cause of the wait: `fleetTick()` sets `f.seen` on the first tick that sees the hash, then returns early while `ctx.bootstrapStatusFresh(p.root, since)` gives `undefined` for any candidate. `bootstrapStatusFresh()` in `apps/dashboard/server.mjs` starts a new check only when none is busy, and the checks run one at a time (`bootstrapQueue`). A check that was busy before `since` must end first; then the next tick starts a fresh one; the tick after that reads it. With `WATCH_MS` 60 s (`server.mjs`) and a tick that skips while the last one still runs (`watching`), this takes several ticks. The tick time is not measured here (the server log has no timestamps).
  - The other hypotheses of #88: "the watcher runs in another dashboard" — `fleetTick()` runs only in `watchTick()` of the dashboard that holds the watcher lock; the drawer does not say which one. "The baseline/force logic" — `f.force` matters only when the hash equals the newest wave's hash (`t.hash !== last || f.force === t.hash`); with a different hash, **Start wave** changes nothing. Both get a drawer text in this plan.
- Decisions taken for this plan: see "Decisions taken for the owner".
- Open decisions this plan does not take: None.
- The sibling plan `.plans/20261207-202948-fleet-drawer-explain.md` (#87) also changes `renderFleet()` in `apps/dashboard/page/app.js` and `docs/plans-dashboard.md` "**The drawer.**". There is no code dependency: this plan adds one line and one button condition, and reads no symbol of #87. The run that merges second resolves the conflict with `/merge-parent`, and keeps both texts with one rule: the `waitsFor` line of this plan is the live wait, so when it shows, the "Held … starts by itself …" text of #87 rule 4 drops its second sentence (the wait is said once); and **Start wave** is hidden while `waitsFor` shows, so #87's browser case (b) checks the Start wave tooltip only in a state with no `waitsFor`.

## Decisions taken for the owner

- Approach: make the wait visible, and do not change the wave rules (the ticket allows "fix it or make the drawer say what the new wave waits for"). Reason: the investigation found no defect in the wave rules; the new wave started by itself after the fresh status checks, as `docs/plans-dashboard.md` "**Members.**" says.
- The wait data comes from the tick, kept in memory of the route module (`lastWait`), not from a new field in `bootstrap-fleet.json`. Reason: it is live state of one process; a file field would need a write each tick and a shape change.
- The wait text is built on the server by a pure helper in `apps/dashboard/fleet.mjs` and sent as `waitsFor` in `GET /api/fleet`, as the server already sends `why`. Reason: one place for the rule, tested in `fleet.test.mjs`, and the page change stays one line (small overlap with #87).
- **Start wave** is hidden while `waitsFor` has a text. Reason: in that case `fleetAction('start')` only sets `force`, which does not change the wait; a button that does nothing visible confused the owner. The button stays for a hash equal to a superseded or missing wave, where `force` is the only way.
- A dashboard with its watcher off (`DASH_WATCH_MS=0`) and no other watcher says so (rule 3), with a new `CTX` key `watcherOn`. Reason: `ownsWatcher()` is true there, but no tick ever runs, so "starts by itself" would be false (Codex round 1).
- The fix of a check that could never end (a synchronous throw in the `bootstrapQueue` chain) is not in this plan. Reason: no evidence that it happened; the new `waitsFor` text names the projects and the wait time, so a stuck check shows at once.

## Hard rules

- Restart after dashboard changes: the change is in `apps/dashboard/server.mjs`, `apps/dashboard/routes/fleet.mjs`, `apps/dashboard/fleet.mjs` and `apps/dashboard/page/app.js`. The pipeline run is in a worktree and does not restart; its report lists `npm run restart` under Open items.
- No npm dependencies: plain Node built-ins; `fleet.mjs` stays with no imports (its test checks that).
- Public repo: no private data: the plan and the tests use made-up project names and hashes. The real wave data above is cited by hash and time only; no file gets a member project name of the owner's machine.
- Global rules affect every project: not touched (no change to the root `CLAUDE.md` or `skills/`).
- Never stop processes by name: the tests stop their servers with `stop()`; the browser test starts each test dashboard as a background Bash command and stops it with TaskStop of that command, or by its PID.
- Tests for logic changes: `apps/dashboard/test/fleet.test.mjs` (the pure helper), `apps/dashboard/test/routes-fleet.test.mjs` (`FLEET_NEEDS`, the bad-file view), `apps/dashboard/test/watcher-fleet.test.mjs` (the tick and `GET /api/fleet`), `apps/dashboard/test/dashboard-fleet.test.mjs` (the drawer).
- Docs: current state only: `docs/plans-dashboard.md` "Fleet waves" → "**Members.**", "**The drawer.**" and "**Shapes.**" are updated in ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/fleet` | GET | Unchanged: local host names and same-origin only, like every `/api/*` route; no rate limit. Two new fields in the body. |

## Contracts

`GET /api/fleet` body gets two fields (added, no field removed or renamed):

- `pending`: `null`, or `{ hash, since, checked, total, waiting }` — `hash` the ready templates hash that waits for a new wave, `since` the ISO time of `f.seen.at`, `checked` the count of candidates with a fresh status, `total` the count of candidates, `waiting` the names of the candidates with no fresh status yet (sorted).
- `waitsFor`: `null`, or one plain sentence (see Step 1).

Consumer: `renderFleet()` in `apps/dashboard/page/app.js` (the only reader of `/api/fleet`, `grep -rn "api/fleet" apps/dashboard/page`).

## Reference implementation

- Closest existing pattern: the `why` text of `templatesState()` sent by `fleetView()` and drawn by `renderFleet()` (`fl-bad` line); the pure helpers of `apps/dashboard/fleet.mjs` (`fleetRows()`) and their tests in `apps/dashboard/test/fleet.test.mjs`; the tick test "fleet: a wave takes only a status checked after the new hash showed" in `apps/dashboard/test/watcher-fleet.test.mjs` (`fleetWorld()`).
- Files read end to end: `apps/dashboard/routes/fleet.mjs`, `bootstrapStatus()` / `bootstrapStatusFresh()` in `apps/dashboard/server.mjs`, `watchTick()` in `apps/dashboard/server.mjs`, the Fleet drawer block of `apps/dashboard/page/app.js` (`FLEET_TITLE` to the `fleetBtn` listener), `apps/dashboard/test/routes-fleet.test.mjs`, `fleetWorld()` and the test above in `apps/dashboard/test/watcher-fleet.test.mjs`, the export list of `apps/dashboard/fleet.mjs` and the test list of `apps/dashboard/test/fleet.test.mjs`.
- Mirror:
  - `fleetRows(projects, wave, statusOf, isSelf)` (pure, in `fleet.mjs`) → `fleetWaitText({ ready, hash, last, force, pending, watcherOf, now })` (pure, in `fleet.mjs`).
  - `lastTemplates` (module memory of the last tick, read by `fleetView()`) → `lastWait` (module memory of the last tick, read by `fleetView()`).
  - The `why` line of `renderFleet()` → a `waitsFor` line (`fl-warn`, the class of the paused line).
- Deviations: None.

## Affected files

- `apps/dashboard/fleet.mjs` — modified: new `export function fleetWaitText(...)`.
- `apps/dashboard/server.mjs` — modified: `watcherOn` in `CTX`.
- `apps/dashboard/routes/fleet.mjs` — modified: `'watcherOn'` in `FLEET_NEEDS`; `lastWait` in `fleetRoutes()`; `fleetTick()` sets it; `fleetView()` returns `pending` and `waitsFor`; import of `fleetWaitText`.
- `apps/dashboard/test/routes-fleet.test.mjs` — modified: the bad-file view test asserts `pending` and `waitsFor` are null.
- `apps/dashboard/page/app.js` — modified: `renderFleet()` draws the `waitsFor` line and hides **Start wave** while it has a text.
- `apps/dashboard/test/fleet.test.mjs` — modified: `fleetWaitText` cases; the import line.
- `apps/dashboard/test/watcher-fleet.test.mjs` — modified: one new `fleet:` test.
- `apps/dashboard/test/dashboard-fleet.test.mjs` — modified: the Fleet drawer test gets the `waitsFor` asserts.
- `docs/plans-dashboard.md` — modified: "Fleet waves" → "**Members.**", "**The drawer.**" and "**Shapes.**".
- `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md` — already changed by the planning chat (one list item for this plan); the run does not edit it.
- `changelog.d/20261207-fleet-new-wave-wait.yaml` — new: changelog entry.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `fleetWaitText` | `apps/dashboard/fleet.mjs` | ES `export` | `apps/dashboard/routes/fleet.mjs` (added to `import { WAVES_KEPT, memberState, newWave, stepWave, fleetRows } from '../fleet.mjs'`) and `apps/dashboard/test/fleet.test.mjs` | None |
| `ownsWatcher` (read by `fleetView()`) | `apps/dashboard/server.mjs` | `CTX` | `routes/fleet.mjs` through `ctx` | Already in `FLEET_NEEDS` and `CTX`; no change |
| `watcherOn` (new, read by `fleetView()`) | `apps/dashboard/server.mjs` (`const watcherOn = () => WATCH_MS > 0`, next to `ownsWatcher`) | `CTX` | `routes/fleet.mjs` through `ctx` | `FLEET_NEEDS` (Step 3); the server start check `contextProblems(CTX, FLEET_NEEDS, 'fleet')` |

No new route or module. One new `CTX` key (`watcherOn`).

## Breaking changes

None. `GET /api/fleet` only gets two fields. `fleetTick()` keeps its rules; `fleetAction()` does not change.

## Steps

1. In `apps/dashboard/fleet.mjs`, add `export function fleetWaitText({ ready, hash, last, force, pending, watcherOf, now })` with a doc comment (ASD-STE100). `hash` is the templates hash, `last` the hash of the newest wave or the baseline (null when the fleet file has neither), `force` the `force` field of the fleet file, `pending` the `lastWait` object or null, `watcherOf` a function that gives `'here'`, `'other'` or `'off'` (called only after rule 1, so a drawer reload with no new wave runs no `ps` of `lockState()`), `now` ms since 1970. `short(h)` = the first 8 characters. It gives, first match wins. Rule 1 is the start condition of `fleetTick()` (`t.ready && (t.hash !== last || f.force === t.hash)`, with the early return of line `if (f.baseline == null && !f.waves.length && !f.force)`):
   1. `!ready` or `!hash`, or `last == null` and `!force`, or `last != null` and `hash === last` and `force !== hash`: `null` (no new wave comes).
   2. `watcherOf() === 'other'`: `"A new wave for <short> starts in the dashboard that runs the watcher, not in this one."`
   3. `watcherOf() === 'off'`: `"A new wave for <short> waits for the watcher: it is off in this dashboard (DASH_WATCH_MS=0), so no wave starts by itself."`
   4. `pending && pending.hash === hash`: `"A new wave for <short> starts by itself after the update status of each project was checked again: <checked> of <total> checked, waits for <waiting joined by ', '> (for <m> min)."` — `m` = `Math.floor((now - Date.parse(pending.since)) / 60000)`; the part `", waits for …"` is left out when `waiting` is empty; `"(for <m> min)"` becomes `"(for less than 1 min)"` when `m` is 0.
   5. Else: `"A new wave for <short> starts by itself at the next watcher tick."` (also right after a restart of the watcher dashboard: `lastWait` lives in memory, and the next tick fills it again).
   No imports (the file's test checks it). Run `node --test apps/dashboard/test/fleet.test.mjs`.
2. In `apps/dashboard/test/fleet.test.mjs`, add `fleetWaitText` to the import and one test `fleetWaitText: no text when no new wave comes; the watcher, the checks and the next tick` with made-up hashes (`'aaaa1111bbbb2222'`, `'cccc3333dddd4444'`) and names (`api`, `web`), `watcherOf` a stub that counts its calls: each rule 1 case (not ready; null hash; null `last` with no force; same hash with no force) gives `null` and calls `watcherOf` 0 times; null `last` with a `force` gives the rule 5 text (the tick starts a wave then); same hash with `force` equal gives the rule 5 text; `'other'` gives rule 2 and wins over `pending`; `'off'` gives rule 3 and wins over `pending`; rule 4 with `{ checked: 1, total: 3, waiting: ['api', 'web'], since: <now - 150000 as ISO> }` gives `"… 1 of 3 checked, waits for api, web (for 2 min)."`; `since` 125 min ago says `(for 125 min)`; an empty `waiting` leaves out `", waits for"`; `since` 10 s ago says `less than 1 min`; a `pending` of another hash falls to rule 5; the hash in the text has 8 characters. Run `node --test apps/dashboard/test/fleet.test.mjs`.
3. In `apps/dashboard/server.mjs`, next to `ownsWatcher`, declare `const watcherOn = () => WATCH_MS > 0;` with a doc comment ("Tells if this dashboard runs watcher ticks: false with DASH_WATCH_MS=0."; true also with `DASH_TEST_TICK`, whose ticks need `WATCH_MS` > 0: `startWatcher()`). Add the bare name `watcherOn` to `CTX` (the `Object.freeze({ … })` object) next to `ownsWatcher`: every `CTX` key is a bare name, and the test "CTX names every key that the route modules need" in `apps/dashboard/test/dashboard-route-modules.test.mjs` splits that object on commas and expects bare names. Add `'watcherOn'` to `FLEET_NEEDS` in `apps/dashboard/routes/fleet.mjs`. The server checks the key at start (`contextProblems(CTX, FLEET_NEEDS, 'fleet')`). Run `node --test --test-name-pattern "CTX names every key" apps/dashboard/test/dashboard-route-modules.test.mjs`.
4. In `apps/dashboard/routes/fleet.mjs`:
   - Add `fleetWaitText` to the import from `../fleet.mjs`.
   - Next to `lastTemplates`, add `let lastWait = null;   // the wait of the last tick for a new wave: { hash, since, checked, total, waiting }, for GET /api/fleet`.
   - In `fleetTick()`: set `lastWait = null` after `const t = templatesState();`. In the block of the new wave, replace `if (checked.some(([, s]) => s === undefined)) return;` with: compute `waiting` = the sorted names of the candidates whose status is `undefined`; when `waiting.length`, set `lastWait = { hash: t.hash, since: f.seen.at, checked: checked.length - waiting.length, total: checked.length, waiting }` and `return` (same rule as before: the next tick tries again). Update the doc comment of `fleetTick()` with one clause ("it keeps the wait for GET /api/fleet").
   - In `fleetView()`: compute `last` = `f && !bad ? (f.waves.at(-1)?.hash ?? f.baseline ?? null) : null`, `pending` = `!bad && lastWait && lastWait.hash === t.hash && f?.seen?.hash === t.hash && lastWait.since === f.seen.at && ctx.holdsLock() ? lastWait : null` (the `since` match drops a wait of an earlier `seen` of the same hash, and `holdsLock()` drops the memory of a dashboard that lost the watcher lock; `holdsLock()` runs only when `lastWait` is set), and `waitsFor` = `bad || !f ? null : fleetWaitText({ ready: t.ready, hash: t.hash, last, force: f.force ?? null, pending, watcherOf: () => (!ctx.ownsWatcher() ? 'other' : !ctx.watcherOn() ? 'off' : 'here'), now: Date.now() })`. Add `pending, waitsFor` to the returned object. Update the doc comment ("… the wait for a new wave …").
   - In `apps/dashboard/test/routes-fleet.test.mjs`, test "view: a fleet file that is not JSON …": add `assert.equal(v.pending, null)` and `assert.equal(v.waitsFor, null)`. In `fakeCtx()`, add `watcherOn: () => true` next to `ownsWatcher` (so a later `view()` case does not hit the throwing stub).
   - Run `node --test apps/dashboard/test/routes-fleet.test.mjs` (the `FLEET_NEEDS` completeness test must pass with `watcherOn` listed).
5. In `apps/dashboard/test/watcher-fleet.test.mjs`, after the test "fleet: a wave takes only a status checked after the new hash showed …", add `test('fleet: GET /api/fleet says what a new wave waits for, then nothing when it started', …)`: `const w = await fleetWorld('fw', [['api', 0], ['web', 3]]);` in `try`/`finally { await stop(w.server); }`; `await w.ready()`; `const old = await w.fleet()` → `old.waitsFor === null` and `old.pending === null`; `await sleep(20)` (so every check that `w.ready()` started has a `checkFrom` at least 20 ms before the next tick's `seen.at`, not the same millisecond: `bootstrapStatusFresh()` takes `checkFrom >= since`); `const h = w.push('core.md', 'v2\n')`; ask exactly one tick with `await tick(w.port)`; `const f = await w.fleet()`: `f.pending.hash === h`, `f.pending.total === 2`, `f.pending.waiting` deep-equals the two repo names sorted, `f.pending.checked === 0`, `f.pending.since === w.file().seen.at`, and `f.waitsFor` matches `new RegExp('^A new wave for ' + h.slice(0, 8) + ' starts by itself after')` and contains both names. Then `await w.settle(() => w.wave()?.hash === h, 'the wave')`, and `GET /api/fleet` gives `pending === null` and `waitsFor === null`. Why one tick is enough: the first tick that sees the new hash sets `seen.at` to now, and every cached status started before it, so each candidate gives `undefined` (`bootstrapStatusFresh()`). Run `node --test --test-name-pattern "fleet: GET /api/fleet says" apps/dashboard/test/watcher-fleet.test.mjs`.
6. In `apps/dashboard/page/app.js`, `renderFleet()`: after the `paused` line (`if (f.paused) h += …`), add `if (f.waitsFor) h += '<div class="fl-warn">' + esc(f.waitsFor) + '</div>';`. Change the **Start wave** condition to `if (f.ready && !f.waitsFor && (!w || w.hash !== f.templatesHash || w.stage === 'superseded')) h += btn('start', 'Start wave');`. Update the doc comment of `renderFleet()` ("the wait for a new wave").
7. In `apps/dashboard/test/dashboard-fleet.test.mjs`, test "the Fleet drawer: buttons by state, …": add one drawer answer with `ready: true`, `templatesHash` different from the wave hash, and `waitsFor: 'A new wave for <b>x starts by itself …'` → the text shows escaped (`&lt;b&gt;x`) and the body has no `data-fleet="start"`; keep the old asserts (their answers have no `waitsFor`, so **Start wave** still shows there). Run `node --test --test-name-pattern "Fleet drawer" apps/dashboard/test/dashboard-fleet.test.mjs`.
8. In `docs/plans-dashboard.md`, "Fleet waves": in "**Members.**" add one sentence: "While it waits, the drawer says which projects still wait for a check, how many are checked, and for how long." In "**The drawer.**" add: the wait line for a new wave (or "in the dashboard that runs the watcher", or "the watcher is off in this dashboard"), and "**Start wave** does not show while a new wave starts by itself." In "**Shapes.**", the `GET /api/fleet` line: add `pending` (`null` or `{ hash, since, checked, total, waiting }`) and `waitsFor` (`null` or one sentence). ASD-STE100, one line per paragraph.
9. Add `changelog.d/20261207-fleet-new-wave-wait.yaml` with `/changelog-entry` (`kind: changed`, `audience: internal`, `scope: dashboard`); the internal note names the restart after the merge. Check: `node .claude/scripts/changelog-validate.mjs --base origin/main` prints `PASS`.

## Tests

### Unit tests

- `apps/dashboard/test/fleet.test.mjs`: the `fleetWaitText` cases of Step 2. Without the feature the function does not exist, so the import fails.
- `apps/dashboard/test/routes-fleet.test.mjs`: the bad-file view gives `pending` and `waitsFor` null (Step 4); `FLEET_NEEDS` stays complete with `watcherOn` (the completeness test fails when the module reads `ctx.watcherOn` and the list lacks it).

### End-to-end tests

- `apps/dashboard/test/watcher-fleet.test.mjs`, new test of Step 5 (a real server with the watcher on test ticks, a real templates repo with a push): after the push and one tick, `GET /api/fleet` gives `pending` with both candidates and the `waitsFor` text; after the wave started, both are `null`. Without the feature `pending` and `waitsFor` are `undefined`, so the test fails.
- `apps/dashboard/test/dashboard-fleet.test.mjs`, Fleet drawer test (Step 7): the line shows and **Start wave** is hidden. Without the feature the line is missing and the button shows.

### Harness constraints

- The watcher test cannot make one status check slow on purpose (the server runs the real `render.mjs --status`), so it checks the wait right after the first tick, where every candidate waits by rule; the "k of n checked" and minutes texts are checked in the unit test.
- "Another dashboard runs the watcher" (rule 2) is checked only in the unit test. `ownsWatcher()` is false only while `watcher.lock` names another live process whose command matches the lock's `cmd` (`lockState()` in `server.mjs`). A hand-written lock with the PID of a short-lived Bash shell is stale at once. A second test dashboard with the watcher on takes the lock, but its first tick also runs `fleetTick()`, which starts the wave at once (the made-up projects have no GitHub origin, so no candidate waits), so the rule 2 text never shows.
- The guard that drops `pending` after a lock transfer (`ctx.holdsLock()` in `fleetView()`) is not tested end to end: a lock transfer needs two servers and a lost lock in the middle of a wait. The `since` match is checked in the watcher test (`f.pending.since === w.file().seen.at`); the `holdsLock()` term is one condition that `/skill-4-verify` reads in review.
- The browser test uses the main checkout's templates, not a throwaway repo: a headless run has no allow rule for `git init` or `git commit` (`.claude/settings.json`), so it cannot build one. When the main checkout is not ready, the browser test is "not run" (see Browser test).
- The rule 5 text ("at the next watcher tick") shows only in the short time between a ready hash and the next tick of a dashboard with the watcher on: the watcher test reads it as `pending` after its one tick (rule 4); the browser test does not catch it.

### AI output

None.

## Browser test

- Routes: `/dashboard` → ⋯ → 🚢 Fleet, and `/dashboard?fleet=1`.
- Siblings: the Scout drawer (⋯ → Scout) shares the side pane: it must look as before.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: a test dashboard on a free port: `DASH_PORT=<free> HOME=<test home> DASH_NO_OPEN=1 DASH_WATCH_MS=0 DASH_WAVE_TEMPLATES=<templates> node apps/dashboard/server.mjs`, `<test home>` a new folder inside the worktree (never staged). `<templates>` is the main checkout's `skills/bootstrap-project/templates` (committed and on `origin/main`, so ready; find the main checkout with `git rev-parse --path-format=absolute --git-common-dir`). Registry `<test home>/.claude/pipeline-projects.json` with made-up projects (`api`, `web`) whose roots are new folders inside `<test home>`. Fleet file `<test home>/.claude/pipeline-dashboard/bootstrap-fleet.json` with `baseline` = a made-up hash and one wave of another made-up hash (shape: `docs/plans-dashboard.md` "Fleet waves" → "Shapes"). Before the first click, check that every project root of `GET /api/state` is inside `<test home>`. Check first that `GET /api/fleet` gives `ready: true`. When it gives `ready: false` (the main checkout is dirty, on another branch or not pushed), write "browser test not run: the templates are not ready (<why>)" on the Done and Open lines and skip the cases. With the watcher off there is no tick, so `pending` stays `null`, and with no lock file `ownsWatcher()` is true: (a) the drawer shows "A new wave for <8 chars> waits for the watcher: it is off in this dashboard (DASH_WATCH_MS=0), so no wave starts by itself." and no **Start wave**; (b) a fleet file whose newest wave has the current templates hash (read the full hash from `GET /api/fleet` `templatesHash`) and stage `superseded` → no wait line, **Start wave** shows. Start the test dashboard as a background Bash command and stop it with TaskStop, or by its PID.
- What to compare: "before" is one shot of the Fleet drawer of the real dashboard (http://127.0.0.1:4899, layout only); "after" is checked case by case against the texts above. At 390 px the wait line wraps and nothing scrolls sideways.

## How to verify

```bash
node --test apps/dashboard/test/fleet.test.mjs
node --test apps/dashboard/test/routes-fleet.test.mjs
node --test --test-name-pattern "fleet: GET /api/fleet says" apps/dashboard/test/watcher-fleet.test.mjs
node --test --test-name-pattern "Fleet drawer" apps/dashboard/test/dashboard-fleet.test.mjs
node --test --test-name-pattern "CTX names every key" apps/dashboard/test/dashboard-route-modules.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
grep -n "waitsFor" apps/dashboard/page/app.js apps/dashboard/routes/fleet.mjs
```

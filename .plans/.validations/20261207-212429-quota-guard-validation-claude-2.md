**Validation round:** 2

## Plan validation: 20261207-212429-quota-guard.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are correct against the code. Two consumers that the plan changes are still missing, and one of them makes a test fail: the CTX key `quotaHold: quotaHoldNow` breaks the CTX key test. Both are small fixes. No new design problem.

### Round 1 fixes checked against the code

- `usageClaudeSave` / `usageClaudeRefresh` (server.mjs:4717-4813): `usageClaudeSave(info)` merges into the saved `windows`. `usageClaudeRefresh()` calls it only when `Object.keys(wins).length` (4810). Step 8a (an optional `{ replace }`, called after an OK answer, also with no window) fits this code. The chat call at server.mjs:5433 stays as it is. A failed answer (`!r.ok`, 4802) still keeps the last reading, so the existing test at dashboard.test.mjs:1832-1836 still passes. OK.
- No login in the watcher tests: `claudeLoginToken()` (server.mjs:4780-4791) reads the Keychain only when `HOME === os.userInfo().homedir`, and the throwaway HOME has no `.credentials.json`. So `usageClaudeRefresh()` makes no call and the test file is the reading. This matches the Tests section. OK.
- `stepWave` (fleet.mjs:91, export). With `paused` it starts nothing (147, 164) and does not start the collector (177). routes/fleet.mjs:147-148 computes `held` and passes `paused: !!f.paused || held`. The `waveHeld()` extraction in step 15 fits this code. routes-fleet.test.mjs imports only `fleetRoutes, FLEET_NEEDS` today (line 10). Adding `import { stepWave } from '../fleet.mjs'` is valid. OK.
- `fakeCtx()` (routes-fleet.test.mjs:16-34) turns each missing FLEET_NEEDS key into a function that throws. `view()` (the test at line 98) would throw on `ctx.quotaHold()` without the default that step 16 adds. Step 16 adds it. OK.
- Watcher test helpers (watcher.test.mjs): `events()` (235) reads `/api/events?project=`, so it sees events.jsonl. `setCap()` (247) is an exact `deepEqual`. `resetGate()` (255) calls `setCap(6)`, so the new `quotaPct` key reaches it through `setCap`. `quiet()` (188) and `settle()` (174) exist. The `DASH_NOTIFIER` fake (275) writes `$*` to `NOTIFY_LOG`, and `notes()` (239) reads it. `mainEnv()` (153) turns notifications on for the main server only. All as the plan says.
- Grouped projects in watcher tests need no extra setup. Many existing tests register `{ name, root, group }` and nothing more (for example watcher.test.mjs:1374, 2220). `addEvents()` (server.mjs:3087-3111) writes to the conductor queue only when `loadConductor(group).on`. Triage and PO questions need an `issuesUrl`. OK.
- `notifySend(parts, query, { group })` (server.mjs:3139) matches the step 11 call. `canNotify()` runs inside it. No page test guards `notifySend(` calls; the mute guard covers only `notifyMac(` (dashboard.test.mjs:655). OK.
- The Settings test (watcher.test.mjs:4099-4117) and `setCap` changes in step 21 match the current lines. The existing bad `maxRuns` values (0, 'x', 51, 2.5) still give `maxRuns must be 1 to 50` under the step 10 rules. OK.
- Step 9 re-check: `startFromLine` spreads `gate` into `gateCheck` (server.mjs:4407). With `quota` kept in `lastGate`, the re-check stays closed. OK.
- Step 11 against D2: `hold` uses `QUOTA_EVENT_AGE_MS`. The reopen needs `reset: true` or a fresh reading below the limit. A saved window that is missing or old gives `next = saved` and no event. This is the same as D2 and the "old reading" test. OK, apart from one edge case below.
- Allow rules: `Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(node .claude/scripts/check-slot.mjs *)` are in .claude/settings.json:35-45. The browser test's `DASH_PORT=* node apps/dashboard/server.mjs*` is in `RUN_EXTRA_ALLOW` (auto-pipeline.sh:68). No deny rule matches any of them.

### Blocking issues

- [Breaking changes / Wiring] `CTX` gets a key that is not a bare name, and that breaks the CTX key test. Evidence: dashboard.test.mjs:681-684 reads `const CTX = Object.freeze({ … })`, splits it on commas, and expects every `FLEET_NEEDS` key to be one of the parts. Step 15 adds `quotaHold: quotaHoldNow` to `CTX`, which gives the part `"quotaHold: quotaHoldNow"`, and `'quotaHold'` in `FLEET_NEEDS` is not found. Why it breaks: the test "CTX names every key that the route modules need…" fails. The bare name `quotaHold` cannot be used either, because `quotaHold` is already imported from launch-gate.mjs (step 8). Fix: use one bare name everywhere. Put `quotaHoldNow` in `CTX` and in `FLEET_NEEDS`, have routes/fleet.mjs call `ctx.quotaHoldNow()`, and give `fakeCtx()` `quotaHoldNow: () => null`. Update the Wiring table, steps 15-16, Affected files and the Unit tests line.
- [Breaking changes] An exact page assertion on `settingsDirty` is not listed. Evidence: dashboard.test.mjs:991 has `assert.match(page, /settingsDirty = \(\) => JSON\.stringify\(rows\) !== savedRows \|\| gateMax !== gateSaved;/)`. Step 18 makes `settingsDirty()` also compare `quotaPct`. Why it breaks: that test fails, and the plan's Breaking changes section says only two assertions change. Fix: name this assertion in Breaking changes and in step 18 or 20, and update the regex to the new line (which still counts the quota field as an edit). Add `dashboard.test.mjs` "settingsDirty assertion" to Affected files.

### Non-blocking concerns

- [Breaking changes] The `goWhy` harness is not listed. Evidence: watch.test.mjs:259-270 picks the single line `^const goWhy = .*$` from app.js into a `new Function` body that has no `usageHold`. Step 17 makes `goWhy` read `usageHold`. No current test reaches the fallback branch (no test calls `autoChips` with a go plan), so nothing fails today. A later test would get a ReferenceError. Suggestion: list it in Breaking changes. Read the hold through a small getter, or declare `usageHold` in that harness, and add one `autoChips` case with a go plan and a hold.
- [Tests] Some assertions cannot fail as written. The "old reading" test asserts "no `quota-open` event", and the 5-hour test asserts "one `quota-open` event". The plan does not say that these tests register a grouped project, and without one no quota event goes anywhere (D7: events go only to projects with a `group`). Then the "no event" check always passes and the "one event" check never passes. Suggestion: register one grouped made-up project in each of these two tests. Also assert `quota-guard.json`, as the per-crossing test does.
- [Tests] The `stepWave` hold test uses a canary wave only. A canary wave never has `collect: true`, so the collector hold of D4 is not tested. Suggestion: add a wave in stage `collect` with `collect: null`. It gives `collect: false` with the hold and `true` without it (fleet.mjs:177-179).
- [Tests] The new dashboard.test.mjs test with a partial API answer must log in first. The fake API is called only with a token: the existing test writes `<home>/.claude/.credentials.json` with `sk-test-0000` (dashboard.test.mjs:1812-1814). Suggestion: say so in the test text, and remove the file in `finally` as the existing test does.
- [Tests] The watcher tests write `resetsAt` by hand. `usageWindows()` gives `pct: 0, reset: true` for `resetsAt < now` (server.mjs:4727-4729). Suggestion: say that the hold tests use a `resetsAt` in the future (for example +7 days), or 0, so a written file does not read as reset.
- [Context] The overlap note is not complete. `.plans/20261207-202948-fleet-drawer-explain.md` and `.plans/20261207-204621-fleet-new-wave-wait.md` also change `renderFleet()` next to the `paused` line, `FLEET_NEEDS` and the `fleetView()` return. Suggestion: name them in the Context overlap line (shared files, no code dependency, `/merge-parent`).

### Edge cases the plan should address

- The saved window is gone after a good API read. The guard holds `five_hour`, then an OK API answer without `five_hour` removes that window (D2b). Step 11 then keeps `next = saved` with no end. The gate is open, but `quota-guard.json` still says `five_hour`. When a later real crossing of `five_hour` comes, `next === saved`, so no `quota-hold` event and no notification go out. Count a window that is missing while another window has a fresh `at` (that is, the API answered in the last 10 minutes) as "known low", and send `quota-open`.
- Mixed ages after a chat-only reading. The API fails, a chat gives a fresh low `seven_day` (the saved window), and an older `five_hour` is still ≥ the limit and less than 2 hours old. The watcher sends `quota-open` ("new runs can start"), but the gate (2-hour age) still holds on `five_hour`. This is rare. Note it under Known limit, or send `quota-open` only when `quotaHoldNow()` (the gate's view) is also null.
- The guard file after the 2-hour fail-open. The gate opens, runs start, and `quota-guard.json` keeps `seven_day`. When fresh readings come back high, nothing is sent again. D2 accepts this, but write one sentence in the docs step so the owner knows that no second notification comes.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; only the bare-name CTX rule is missed)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): dashboard.test.mjs:684 and :991, and watch.test.mjs:266 are missing
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): CTX needs a bare name
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local dashboard, no auth; the cross-site 403 test exists; POST validation covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Use one bare CTX name for the fleet hold reader. Add `quotaHoldNow` (not `quotaHold: quotaHoldNow`) to CTX and to FLEET_NEEDS. Have routes/fleet.mjs call `ctx.quotaHoldNow()`, and give fakeCtx() `quotaHoldNow: () => null`. Update the Wiring table, steps 15 and 16, Affected files and the routes-fleet unit test line. Reason: the test "CTX names every key…" splits CTX on commas and expects bare names, and `quotaHold` is already the import from launch-gate.mjs. (evidence: apps/dashboard/test/dashboard.test.mjs:681-684, apps/dashboard/server.mjs:41, :7143)
2. List the exact settingsDirty page assertion under Breaking changes, and update it in a step: the new line also compares quotaPct. (evidence: apps/dashboard/test/dashboard.test.mjs:991, apps/dashboard/page/app.js:4627)

SHOULD FIX:
1. List the goWhy harness under Breaking changes. Read the hold through a getter, or declare `usageHold` in the harness, and add one autoChips case with a go plan and a hold. (evidence: apps/dashboard/test/watch.test.mjs:259-270)
2. In the "old reading" and "5-hour" watcher tests, register one made-up grouped project, so the quota-open checks can fail and can pass. Also assert quota-guard.json. (evidence: plan D7; apps/dashboard/server.mjs:3087-3104)
3. Add a stepWave case with a wave in stage `collect` and `collect: null`: no collect with the hold, collect without it. (evidence: apps/dashboard/fleet.mjs:177-179)
4. In the dashboard.test partial-answer test, write the fake login `<home>/.claude/.credentials.json` (sk-test-0000) and remove it in finally, as the existing usage API test does. (evidence: apps/dashboard/test/dashboard.test.mjs:1812-1814, 1844)
5. Say that the hold tests write a `resetsAt` in the future (or 0), so the reading does not count as reset. (evidence: apps/dashboard/server.mjs:4727-4729)
6. Name .plans/20261207-202948-fleet-drawer-explain.md and .plans/20261207-204621-fleet-new-wave-wait.md in the Context overlap line (renderFleet paused line, FLEET_NEEDS, fleetView).

ADD THESE EDGE CASES:
- An OK API answer removes the saved window (D2b) and the guard keeps `next = saved` with no end: count a missing window as known low when another window has a fresh `at`, and send quota-open.
- A fresh low chat reading of the saved window while an older high window still holds the gate (under 2 h): quota-open says "new runs can start" but the gate stays shut. Document it, or send quota-open only when quotaHoldNow() is also null.
- After the 2-hour fail-open, the guard keeps the held window, so a later high reading sends no second notification: say so in the docs step.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

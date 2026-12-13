**Validation round:** 3

## Plan validation: 20261207-212429-quota-guard.md

**Verdict:** APPROVE WITH CHANGES

TLDR: Most of the refresh to today's layout is correct. The paths, function names, `CTX` keys (`launchNow`, `usageNow`, `addEvents`, `notifyMac`), the build order, the fleet `held`/`paused` rule, the Settings test key lists and the `notifyMac` caller regex all match the code. The design and the D2 event rules hold together. But the plan does not see `features/launch/routes-launch.test.mjs`. That file pins the exact `LAUNCH_NEEDS` set, the import prefixes, the exact `/api/launch-gate` answers and the exact gate keys, and its fake context has no `usageNow`. As written, steps 10–12 break about ten existing cases there. `test/routes-usage.test.mjs` also has two checks that the plan's step 6/7 text breaks.

### Blocking issues

- [Breaking changes / Tests] `features/launch/routes-launch.test.mjs` is not in Affected files, Breaking changes or How to verify, and steps 10–12 break it in five ways:
  1. **`LAUNCH_NEEDS` must equal the `ctx.<name>` uses in `routes.mjs` only.** `routes-launch.test.mjs:14` reads only `./routes.mjs` as `SRC`, and `:95-97` asserts that `LAUNCH_NEEDS` and the set of `ctx.X` in `SRC` are equal. Step 10 adds `addEvents` and `notifyMac` to `LAUNCH_NEEDS`, but only `quota-guard.mjs` uses them (step 8), so `LAUNCH_NEEDS.filter((n) => !used.has(n))` is not empty and the test fails.
  2. **Import prefix check.** `:89-91` allows only `node:` and `../` imports in `routes.mjs`. Step 10's `import { quotaGuard } from './quota-guard.mjs'` fails it (the fleet copy of this test allows `./`, `routes-fleet.test.mjs:62`).
  3. **`fakeCtx()` has no `usageNow`, `addEvents` or `notifyMac`** (`:31-77`). Step 11 makes `gateNow()` call `ctx.usageNow().usageClaudeRefresh()`, so every case that runs `gateNow()` throws `ctx.usageNow is not a function`. These are `:137` (budget), `:226` (`?check=1`), `:237` (older/newer check), `:279`/`:293` (slow line) and the queue tick cases. `:100` (`contextProblems(fakeCtx(), LAUNCH_NEEDS)` must be `[]`) fails too.
  4. **Exact answers change:** `:128` `{ ok: true, maxRuns: 7 }`, `:129` file `{ maxRuns: 7 }` (now with `quotaPct: 90`), `:131` and `:133` the exact GET bodies (now with `quotaPct`), and `:220` the plain key list.
  5. **Exact gate keys change:** `:163` `GATE_KEYS` "only the seven gate keys" (`:226-233`), now with `quota`.

  Why it breaks: the run's full suite fails on an existing file that the plan never lists. The implementer must then make test changes the plan does not describe, and the new `LAUNCH_NEEDS` contract stays undefined.

  Fix: add `routes-launch.test.mjs` to Affected files, Breaking changes, Tests and How to verify. In it:
  - Read `routes.mjs` + `quota-guard.mjs` as the `ctx.X` source for the `LAUNCH_NEEDS` check, or move the `ctx.addEvents`/`ctx.notifyMac` uses so `routes.mjs` names them.
  - Allow `./` in the import check, as the fleet test does.
  - Give `fakeCtx()` the defaults `usageNow: () => ({ usageClaude: () => ({ windows: [] }), usageClaudeRefresh: async () => {} })`, `addEvents: never('addEvents')` and `notifyMac: never('notifyMac')`.
  - Update the exact answers and `GATE_KEYS`.
  - Add one unit case: `gateNow()` with a fake high window gives `open: false`, `reason` = the quota reason, and `quota` set, and `?check=1` gives `gate.quota`.

- [Breaking changes / Tests] Step 6/7 breaks two existing checks in `test/routes-usage.test.mjs`:
  - `:20-22` asserts that `USAGE_NEEDS` equals the keys of the destructuring line `const { HOME, CENTRAL, json } = ctx;` (`routes/usage.mjs:11`). Step 6 adds `'launchNow'` to `USAGE_NEEDS` but reads it as `ctx.launchNow?.()`, not through that line, so the check fails.
  - `:62-68` deep-compares `usageState()` and the route answer with `{ claude, codex }` exactly; the new `hold` key fails both. Breaking changes says only "may compare exactly", and step 7 does not name this case.

  Fix: in step 6, destructure `launchNow` in `routes/usage.mjs:11` (keep the `?.()` call on it for the "no launch feature" case). In step 7, update the `:64` `expected` to include `hold: null`.

- [Discrepancy / Tests] Tests line 185 says the partial-answer unit test in `test/routes-usage.test.mjs` writes `.credentials.json` "as the existing refresh test does". Harness constraints line 209 says the API read "is covered by the existing refresh test of `test/routes-usage.test.mjs`". Neither is true: that file has no refresh test with a token (`routes-usage.test.mjs:1-69`, and its only `usageClaudeRefresh()` call at `:66` has no login). The refresh test lives in `features/chat/dashboard-chat.test.mjs:429-465` and uses the `usageApi` fake server of `test/dashboard-helpers.mjs`.

  Why it breaks: the unit test has no harness to copy. `USAGE_API` is read from `process.env.DASH_USAGE_URL` inside `usageRoutes()` (`routes/usage.mjs:76`), so the test needs a local fake HTTP server and the env value set before `usageRoutes(ctx)` is called.

  Fix: either put the D2b partial-answer case in `dashboard-chat.test.mjs` next to `:429` (it has `usageApi.body`; mind the 778-line size, see below), or describe the unit harness. That harness is a `node:http` server on port 0 that answers `{ seven_day: { utilization: 10, resets_at } }`, with `process.env.DASH_USAGE_URL` set before `usageRoutes()` and restored in `finally`, and `.credentials.json` with `sk-test-0000` under `ctx.HOME`. Correct the Harness constraints line either way.

### Non-blocking concerns

- [Breaking changes] `apps/dashboard/test/dashboard-sessions-page.test.mjs:52` asserts the exact `settingsDirty` line today, so the change is certain, not "only when it asserts". Name it as modified and give the new regex in step 19.
- [Breaking changes] `test/page-modules-b.test.mjs:73` mocks `/api/launch-gate` with no `quotaPct`. With step 19's `gi.quotaPct`, the new field renders `value="undefined"`. Use `gi.quotaPct ?? 90` (or skip the field when it is missing), and add one assertion on `id="gateQuota"` there.
- [Discrepancy] Step 19 says "the hint adds …", but the gate card has no hint today (`features/settings/panel.js:225-228`: one label and one input). Say "add a hint line".
- [Consistency] The signature appears three ways: `quotaGuard(ctx, gate)` (D9), `quotaGuard(ctx)` (Affected files line 97) and `quotaGuard(ctx, gateFile)` (step 8). Use one.
- [Dashboard rules: 800 lines] `features/chat/dashboard-chat.test.mjs` is 778 lines (`wc -l`), so step 21 takes it to the cap. `features/watcher/watcher-launch-queue.test.mjs` is 560 lines, and six server tests plus the Settings additions can take it near 800. Consider a new `features/watcher/watcher-quota.test.mjs` (the `npm test` glob `apps/dashboard/features/*/*.test.mjs`, `package.json:9`, picks it up).
- [Scope-mute regex] `test/dashboard-scope-mute.test.mjs:195-200` reads every non-test `.mjs` of `routes/` and `features/*/`, comments included. A comment such as "`notifyMac()` checks …" in `quota-guard.mjs` or in the new `notifyMac` doc comment fails `/notifyMac\((?!proj, |voice, )/`. Add one line to step 8/9: write `notifyMac(proj, …)` in comments too, or name it without parentheses.
- [Tests harness] Step 9's `routes-watcher-notify` case needs more than the plan says:
  - `takeLock()` first (`notifyMac` calls `fence()`, `watcher-notify.mjs:164`);
  - `mutedNow: () => false` (`setup()` defaults to `true`, `routes-watcher-notify.test.mjs:31`);
  - a fake `DASH_NOTIFIER` script that logs its args, with `DASH_NO_NOTIFY` removed;
  - a wait for the async `notifyFirst()` write.

  Name these so the case can fail for the right reason.
- [Performance] `gateNow()` now awaits `usageClaudeRefresh()`. Once per 50 s that can take up to 5 s (Keychain `security` timeout, `routes/usage.mjs:85-86`) plus 5 s (fetch timeout, `:102`). `slowGateLine()` (`features/launch/routes.mjs:392-396`) then logs a slow check that names only the machine and project times. Consider adding the usage read time to that line, or say in the plan that this is accepted.
- [How to verify] Add `node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/routes-launch.test.mjs`, `.../apps/dashboard/test/page-modules-b.test.mjs` and `.../apps/dashboard/test/dashboard-sessions-page.test.mjs`. All are covered by the existing allow rule `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`).

### Edge cases the plan should address

- First crossing from a reading 10 min to 2 h old (the API fails, the last chat reading is 15 min old at 94 %). With `saved` null and no fresh hold, step 8 gives `next = null = saved`, so there is no event and no notification, but `quotaHoldNow()` (2 h) closes the gate. The owner sees only the gate text and the chip. State this as accepted (D2) or add it to docs "Launch queue".
- An OK API answer with no window that the plan knows (an API shape change, or both fields `null`). D2b removes both windows: the guard turns off without a sign and the header pill shows "–". Say this is accepted, or remove only when the answer has at least one of the two keys.
- An empty or bad "Hold new runs at Claude usage" field posts `quotaPct: null` → 400 `quotaPct must be 50 to 100`, and the alert blocks Save of the other settings. That is fine, but the Browser test should try it once.
- A `quota-hold` while the conductor of a group is off: `addEvents()` writes only `events.jsonl` (`watcher-notify.mjs:100`). Say in docs "The conductor" that the conductor does not see a crossing that happened while it was off.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all symbols and paths exist; the "existing refresh test of `test/routes-usage.test.mjs`" does not; the hint in step 19 does not exist)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (`routes-launch.test.mjs`, `routes-usage.test.mjs:20-22/:62-68`, `dashboard-sessions-page.test.mjs:52`, `page-modules-b.test.mjs:73` missing or conditional)
- [ ] Wiring & registration matches the code (`CTX` has `launchNow`, `usageNow`, `addEvents`, `notifyMac` at `server.mjs:504-513`; features are built at `:526` before `usage` at `:530`, and all calls are lazy, so this is fine. But the `LAUNCH_NEEDS` / `USAGE_NEEDS` test contracts are not met as written)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local dashboard, no auth; validation errors covered; 404 not applicable)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the unit test of the D2b API path has no working harness as described)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`check-slot.mjs *` at `.claude/settings.json:38`, `changelog-validate.mjs*` at `:49`, the Browser test server command matches `RUN_EXTRA_ALLOW` `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` at `.claude/scripts/auto-pipeline.sh:81`; no deny rule matches)

Verified as correct (no change needed):
- `gateNow()`, `loadGate()`, `saveGate()`, `GATE_FILE`, both `/api/launch-gate` rows (`features/launch/routes.mjs:42,288-292,369-387,575-590,630-638`; 671 lines).
- The `startFromLine()` re-check spreads `gate` (`:461`), and `queuedLaunch()` reason is `lastGate.reason` (`:546`).
- `usageClaudeSave/usageClaudeRefresh/usageState/usageWindows` (`routes/usage.mjs:18-120`), including the empty-`wins` skip at `:111`.
- `watchTick()` and `refreshOrder()` (`features/watcher/watcher.mjs:345-392`); `launchNow` is in `WATCHER_NEEDS` (`:1`).
- `notifyMac(proj, parts, query)` passes no opts (`watcher-notify.mjs:161-166`); `notifySend` takes `{ extra, group }` (`:142-148`); the `CTX` wrapper forwards extra args (`server.mjs:504`).
- `fleetTick` `held` (`features/fleet/routes.mjs:137-138`); `stepWave` `paused` stops canary, followers and collector (`fleet.mjs:147,164,177`); `fleetView()` (`:245-260`); `FLEET_PROJ` (`:26`).
- `eventLine()` and `hhmm()`, and the "No imports" header (`features/conductor/conductor.mjs:2,99-162`).
- `slotWhy = gateText(launch.lastGate())` (`routes/project-runs.mjs:231`); `slotReason()` (`page/js/slot-wait.js:37`); `lineWhy`/`goWhy` (`page/js/ship/plan-rows.js:14,17`).
- `usagePeek()` (`page/js/shell/top-menu.js:47-57`) and `renderFleet()` paused line (`features/fleet/drawer.js:48`).
- `setCap`, `inLineWith`, `notes()` and `mainEnv()` with `DASH_NOTIFIER` (`watcher-helpers.mjs:151,236,244,534`); Settings test key lists (`watcher-launch-queue.test.mjs:445,449`).
- D2 rules: walked through fresh hold, old reading (30 min and 3 h), 5-hour reset, window switch, removed window, limit raised, and gate-still-holds. Each case gives the event the tests expect.

```
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add apps/dashboard/features/launch/routes-launch.test.mjs to Affected files, Breaking changes, Tests and How to verify. Add a step that:
   (a) makes the LAUNCH_NEEDS check read routes.mjs plus quota-guard.mjs as the ctx.<name> source (or keeps ctx.addEvents/ctx.notifyMac uses in routes.mjs), because the test compares LAUNCH_NEEDS with routes.mjs only;
   (b) allows './' imports in the import-prefix test, as routes-fleet.test.mjs:62 does;
   (c) gives fakeCtx() the defaults usageNow: () => ({ usageClaude: () => ({ windows: [] }), usageClaudeRefresh: async () => {} }), addEvents: never('addEvents'), notifyMac: never('notifyMac');
   (d) updates the exact answers at :128, :129, :131, :133, :220 and GATE_KEYS at :163 (add quotaPct / quota);
   (e) adds one gateNow() unit case with a fake high window (open false, quota reason, quota set) and one for ?check=1 gate.quota.
   (evidence: features/launch/routes-launch.test.mjs:14, :31-77, :89-100, :118-135, :163, :220-233)
2. In step 6, destructure launchNow in the ctx line of routes/usage.mjs (const { HOME, CENTRAL, json, launchNow } = ctx) and call launchNow?.()?.quotaHoldNow?.(), because test/routes-usage.test.mjs:20-22 requires USAGE_NEEDS to equal that line. In step 7, update the exact expected object of the "missing usage files" case to include hold: null. (evidence: routes/usage.mjs:11; test/routes-usage.test.mjs:20-22, :62-68)
3. Fix the reference to "the existing refresh test of test/routes-usage.test.mjs" (Tests line 185 and Harness constraints line 209): that file has no token/API test; the refresh test is features/chat/dashboard-chat.test.mjs:429-465 with usageApi. Either move the D2b partial-answer case there, or describe the unit harness: a node:http server on port 0, process.env.DASH_USAGE_URL set before usageRoutes() and restored after, and .credentials.json with sk-test-0000 under ctx.HOME. (evidence: test/routes-usage.test.mjs:1-69; routes/usage.mjs:76)

SHOULD FIX:
1. List apps/dashboard/test/dashboard-sessions-page.test.mjs as modified (it asserts the exact settingsDirty line today) and give the new regex in step 19. (evidence: dashboard-sessions-page.test.mjs:52)
2. In step 19 use gi.quotaPct ?? 90 for the field value, so the page-modules-b mock without quotaPct does not render "undefined"; add an assertion for id="gateQuota" there. (evidence: test/page-modules-b.test.mjs:73)
3. Step 19: say "add a hint line" (the gate card has no hint today). (evidence: features/settings/panel.js:225-228)
4. Use one signature for quotaGuard (D9 says (ctx, gate), Affected files says (ctx), step 8 says (ctx, gateFile)).
5. Put the quota server tests in a new features/watcher/watcher-quota.test.mjs and keep the dashboard-chat test addition small (dashboard-chat.test.mjs is 778 lines; the cap is about 800). (evidence: wc -l; package.json:9 glob)
6. Add to steps 8/9: comments in routes/ and features/ modules never write notifyMac( without "proj, " (the scope-mute guard reads comments too). (evidence: test/dashboard-scope-mute.test.mjs:195-200)
7. Step 9 test: name the harness — takeLock() first, mutedNow: () => false, a fake DASH_NOTIFIER script that logs args with DASH_NO_NOTIFY removed, and a wait for the async write. (evidence: watcher-notify.mjs:164; routes-watcher-notify.test.mjs:31)
8. Add routes-launch.test.mjs, test/page-modules-b.test.mjs and test/dashboard-sessions-page.test.mjs to How to verify (check-slot one rows).
9. Say how the slow gate line treats the usage API time that gateNow now awaits (up to 5 s Keychain + 5 s fetch), or accept it explicitly. (evidence: routes/usage.mjs:85-86,102; features/launch/routes.mjs:385,392-396)

ADD THESE EDGE CASES:
- A first crossing seen only in a reading 10 min to 2 h old: the gate holds with no event and no notification (state it as accepted, docs "Launch queue").
- An OK API answer with neither known window (shape change or both null) removes both windows and turns the guard off: accept it or remove only when one known key is present.
- An empty Settings quota field posts null and gets 400; try it once in the Browser test.
- A quota-hold while a group's conductor is off reaches only events.jsonl; say so in docs "The conductor".

Do not change anything the validation did not flag.
```

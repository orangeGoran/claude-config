**Validation round:** 1

## Plan validation: 20261207-212429-quota-guard.md

**Verdict:** APPROVE WITH CHANGES

Most symbols, signatures and line references in the plan are correct: `USAGE_FILE`, `usageClaudeSave`, `usageWindows`, `usageClaude`, `USAGE_API_MS`, `claudeLoginToken`, `usageClaudeRefresh`, `usageState` (server.mjs:4716-4814), `GATE_FILE`, `MIN_FREE_PCT`, `DEFAULT_MAX_RUNS` (2960, 2977-2978), `writeJsonFile`, `loadGate`, `saveGate` (4220, 4283-4287), `lastGate`, `gateNow`, `startFromLine` and its gap re-check (4348-4410), `queuedLaunch` (4498), `watchTick` and `refreshOrder` (4101, 4133), `addEvents`, `notifySend`, `notifyMac`, `fence`, `LOST_LOCK` (3022-3162), `CTX` and the context check (7143-7146), the routes (7199, 7237, 7431), `gateCheck` (launch-gate.mjs:24), `FLEET_NEEDS`, the `held` rule and `fleetView` (routes/fleet.mjs:12, 147, 255), `eventLine` (conductor.mjs:110), `usagePeek`, `usagePill`, `USAGE_LONG`, `goWhy`, `lineWhy`, `openSettings`, `renderFleet` (app.js:8910, 8899, 8893, 413, 410, 4610, 6897), and the test helpers `envFor`, `settle`, `inLineWith`, `notes`, the fake notifier and `fakeCtx`. The throwaway HOME claim also holds. `HOME = os.homedir()` (server.mjs:67) follows the test's `HOME`, so `claudeLoginToken()` finds no `.credentials.json`, and it skips the Keychain because `HOME !== os.userInfo().homedir` (4783). `envFor()` sets no credentials (watcher.test.mjs:119-130), so `usageClaudeRefresh()` makes no fetch. There is no TDZ problem with `usageHold` vs `goWhy`: `goWhy` reads it only in its body, and the first render is `refresh()` at app.js:9430, after the usage block at about 8893.

The blocking items: two existing test assertions break and the plan does not list them; the conductor-queue check in the watcher test cannot work as written; and a stale reading sends a false "quota OK again" event.

### Blocking issues

- [Breaking changes] Two existing assertions in `watcher.test.mjs` break, and neither "Breaking changes" nor "Affected files" names them. — `apps/dashboard/test/watcher.test.mjs:247`: `setCap` does `assert.deepEqual(await postTo(p, '/api/launch-gate', { maxRuns: n }), { ok: true, maxRuns: n })`. After step 10 the answer is `{ ok: true, maxRuns, quotaPct }`, so `setCap` fails. `resetGate()` (line 255) and many queue tests call it. Also `apps/dashboard/test/watcher.test.mjs:4112`: `assert.deepEqual(Object.keys(g.gate).sort(), ['cores', 'load', 'memFree', 'open', 'reason', 'running'])`. Step 10 adds `quota` to `gate`. — Why it breaks: the plan says "Breaking changes: None" and "all existing … cases still pass", but `node --test apps/dashboard/test/watcher.test.mjs` fails at the first `setCap`. — Fix: list both consumers under Breaking changes. Add a step that changes `setCap` to `{ ok: true, maxRuns: n, quotaPct: 90 }` (or checks `ok` and `maxRuns` only), and adds `'quota'` to the key list at line 4112. Add `watcher.test.mjs` to these edits in Affected files.

- [Tests / harness] The test "one event and one notification per crossing" reads the conductor queue in `watcher.test.mjs`, but that file has no conductor-queue tests to copy, and the queue does not stay put. — `grep conductor-queue.jsonl` finds it only in `apps/dashboard/test/conductor.test.mjs` (helper `queue()` at line 906). In the server, `watchTick()` calls `conductorDeliver(g)` for every group at the end of each tick (server.mjs:4175-4180). With `on: true` and no pause, `conductorDeliverOnce()` moves the queue into the sending file and starts a conductor chat with the fake claude (server.mjs:6104-6112 and after). — Why it breaks: "after 2 ticks exactly one `quota-hold` line in the group's conductor queue" reads an empty or moved file, so the result depends on timing. It also starts a chat that the test must clean up. — Fix: check the event in `events.jsonl` through the existing `events(name)` helper (watcher.test.mjs:235): exactly one `quota-hold` on the first group project, and none on a second project of the same group (that second project checks D7). Check the conductor path apart from that: in `conductor.test.mjs` with `world()` and a paused chat, or as an `eventLine()` unit test only, with a note that `addEvents()` already has queue tests.

- [Dashboard rule: no event from an old cached value] When the saved hold goes away only because the reading is older than 2 hours, `quotaWatch` sends `quota-open` ("Claude quota OK again … new runs can start"), and the real usage is not known. — apps/dashboard/AGENTS.md: "A watcher event never comes from a cached value that can be old … A watcher step treats both as 'not known': it keeps its saved key and sends no event." Step 11 compares only `hold?.window ?? null` with the saved window, so a stale reading gives `null` and a reopen event. A failed usage API keeps the last reading (server.mjs:4792-4793, 4802). — Why it breaks: the conductor gets wrong data ("quota OK again") and can start plans with `dash launch` while the account is still at 94 %. — Fix: make `quotaHold()` (or a small helper) tell "stale" apart from "below the limit". In `quotaWatch`, a stale held window counts as "not known": keep `quota-guard.json`, send no event. The gate still opens (D2). Add a unit case and a watcher-test assertion: an old reading gives no `quota-open` event.

### Non-blocking concerns

- [Contracts / shape] `usageClaude().windows` is an array of `{ name, pct, resetsAt, at, reset? }` (server.mjs:4727-4729), not an object keyed by name. — Step 2 says "checks `seven_day`, then `five_hour`" and does not say how. — State that `quotaHold` finds each window by `name` in the array, and that the unit tests use the array shape.
- [Reference] Step 11 uses "USAGE label ('weekly' or '5-hour')", but the server has no such constant. `USAGE_LONG` is in the page (app.js:8893) and says `Weekly`, with a capital W. — Add a small map in `launch-gate.mjs` (for example next to `quotaNote`), or give the subtitle text literally.
- [Pattern] `conductor.mjs` says "No imports and no side effects" (conductor.mjs:2). Step 13 allows an import of `quotaWhen` from `./launch-gate.mjs`. — Use a local helper (the file already has `hhmm`), or update the header comment in the same step.
- [Tests for logic changes] Step 15 changes the fleet `tick()` held rule (routes/fleet.mjs:147), but no test covers it. Only `view().quota` gets a test. — Add a case in which an active wave with `quotaHold` returning a hold starts no member (`bootstrapUpgrade` not called), or name the existing fleet watcher test (watcher.test.mjs, about line 4646) that gets a hold variant.
- [Test hygiene] All watcher tests share one HOME. A quota test that leaves `usage-claude.json` at 94 %, or `quota-guard.json` with a window, holds or adds events in later tests. `notes()` reads the shared notifier log (watcher.test.mjs:239). — Each quota test: in `finally`, remove the usage file and settle until `quota-guard.json` says `{ "window": null }` (or remove it), and count only notifier lines that hold `plans-quota` or the quota message.
- [Test timing] Test 4 sets `resetsAt` 1 s ahead and then waits for the `5-hour quota 97%` reason with `inLineWith`/`settle`. Launch plus one tick can take more than 1 s, so the hold can be gone before the first check. — Use about 8 s, then sleep until the reset, then ask for the tick (the AGENTS.md "a check that needs real time sleeps that time" rule).
- [Test coverage] The title of test 3 says "a go plan and a Waits for plan are held", but the body covers only the Waits for plan. — Add the go plan (pattern: watcher.test.mjs:4270), or rename the test.
- [Endpoint edge] `POST /api/launch-gate { maxRuns: 3, quotaPct: 49 }` must save nothing. The plan does not say what `quotaPct: null` does. — Validate both values before `saveGate`, define "given" as `!== undefined`, and add the mixed case to the dashboard test.
- [Overlap with open plans] `.plans/20261207-154301-dashboard-routes-launch.md` moves `gateNow`, `lastGate`, `loadGate`, `saveGate`, `GATE_FILE`, `MIN_FREE_PCT`, `DEFAULT_MAX_RUNS` and both `/api/launch-gate` rows into `routes/launch.mjs` (its lines 45, 111). `.plans/20261207-123013-run-slot-wait-and-hold.md` changes `lastGate` and replaces the `goWhy` reasons with `slotReason`. — Add a Context line about these plans. If either one merges first, steps 7-10 and 17 go to the moved code, and `usageClaudeRefresh` and `quotaHoldNow` become `CTX` keys in `LAUNCH_NEEDS`.
- [Dashboard rule: a server notification names its project] D6 skips `notifyMac(proj, …)`. The reason is sound, and the page test (dashboard.test.mjs:655) checks only `notifyMac(` calls, so nothing fails. — Name the apps/dashboard/AGENTS.md rule in the Deviations line, and say that a mute of every project does not mute this notification.
- [Edge: flapping across two accounts] Chat turns also write the usage file (server.mjs:5433, `rate_limit_event`). A chat that still runs on the old login after `claude /login` can write 94 % again after the API wrote 12 %. Each turn then gives a new hold, a notification and an open. Not verified: whether a running claude keeps the old token. — Write the case down. A possible fix: the hold reads only the API reading when one exists, or a crossing back within N minutes sends no notification.
- [Browser test] The "before" side is "the old app on http://127.0.0.1:4899". That is the owner's live dashboard with real data, it has no `q-quota` project, and the run must not drive it. — Use the expected results of today's handlers as the before side (as the routes-launch plan does). Write the start command as `DASH_PORT=<n> HOME=<folder> DASH_NO_OPEN=1 … node apps/dashboard/server.mjs` (HOME after `DASH_PORT`, so the `RUN_EXTRA_ALLOW` rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` matches). The repo rules have no `kill` allow rule: add the fallback "write the PID and port on the Open line". The header chip changes on the next 60 s poll (app.js:8922), not "within one tick".
- [Estimate] The plan says "Within 50 s (`USAGE_API_MS`)" and "within about 1 minute". That is right for the API throttle (server.mjs:4776), but a queue check runs only every `DASH_QUEUE_MS` and only while the line is not empty. Fine as written; no change needed.

### Edge cases the plan should address

- A stale reading (older than 2 h) while the hold is on: no `quota-open` event, and the saved key stays (dashboard AGENTS.md rule).
- A chat on the old login writes a high reading after the switch: repeated hold/open events and notifications.
- The window changes from `seven_day` to `five_hour` while the hold stays on: the plan sends a new `quota-hold`, and the notification replaces the first one (same group key). Test it or state it.
- `POST /api/launch-gate` with one valid and one invalid key: nothing is saved.
- No group project is registered: `quotaWatch` still writes `quota-guard.json` and sends the notification, but no event. State this in the docs.
- The first project of a group is muted: the event still goes to the conductor (addEvents has no mute check). This is intended, but say so.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; "USAGE label" does not exist on the server; "existing conductor-queue tests" are not in watcher.test.mjs)
- [x] Reference implementation mirrored, deviations justified (D6 deviation justified; name the AGENTS rule)
- [ ] Breaking changes for changed symbols listed (consumer search done): watcher.test.mjs:247 and :4112 are missing
- [x] Wiring & registration matches the code (CTX key + FLEET_NEEDS + fakeCtx; the completeness test at routes-fleet.test.mjs:53 covers it)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap: "None at the repo level"; automatic switch left out)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (cross-site 403 covered; mixed-invalid POST and fleet tick hold missing)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (add the fallback for a refused kill)
- [ ] Tests for logic changes respected (fleet tick hold untested)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test*`, `node .claude/scripts/changelog-validate.mjs*`, `node .claude/scripts/check-slot.mjs *` in .claude/settings.json; no deny rule matches)

```
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. List the two existing assertions that break under Breaking changes and Affected files, and add a step that fixes them: setCap in apps/dashboard/test/watcher.test.mjs:247 deep-equals { ok: true, maxRuns: n } (the new answer has quotaPct), and the test at watcher.test.mjs:4112 deep-equals the gate keys ['cores','load','memFree','open','reason','running'] (the new gate has quota). (evidence: apps/dashboard/test/watcher.test.mjs:247, :4112)
2. Rewrite the watcher test "one event and one notification per crossing" so that it does not count lines in the conductor queue: watchTick() runs conductorDeliver() for each group every tick and moves the queue into the sending file and a chat. Assert exactly one quota-hold (later one quota-open) in events.jsonl of the first group project with the existing events() helper, and none in a second project of the same group. Check the conductor path in conductor.test.mjs with world() and a paused chat, or name the existing addEvents queue tests. (evidence: apps/dashboard/server.mjs:4175-4180, 6104-6112; apps/dashboard/test/watcher.test.mjs:235; apps/dashboard/test/conductor.test.mjs:906)
3. Make a stale reading (older than QUOTA_MAX_AGE_MS) count as "not known" in quotaWatch: keep quota-guard.json and send no quota-open event, while the gate still opens (D2). quotaHold (or a helper) must tell "stale" apart from "below the limit". Add a unit case and a watcher-test assertion. (evidence: apps/dashboard/AGENTS.md "A watcher event never comes from a cached value that can be old"; apps/dashboard/server.mjs:4792-4802)

SHOULD FIX:
1. State that quotaHold finds each window by name in the array of usageClaude().windows ({ name, pct, resetsAt, at, reset? }), and that the unit tests use that shape. (evidence: apps/dashboard/server.mjs:4727-4733)
2. Replace "USAGE label" in step 11 with a real server-side map or literal texts ('weekly' / '5-hour'); USAGE_LONG exists only in the page. (evidence: apps/dashboard/page/app.js:8893)
3. In step 13 use a local time helper in conductor.mjs, not an import, or update its "No imports" header comment. (evidence: apps/dashboard/conductor.mjs:2)
4. Add a test of the fleet tick hold: an active wave with quotaHold returning a hold starts no member. (evidence: apps/dashboard/routes/fleet.mjs:147-148)
5. In each quota watcher test, reset usage-claude.json and quota-guard.json in finally (settle until { window: null }), and count only the notifier lines of the quota message, since the HOME and notify.log are shared. (evidence: apps/dashboard/test/watcher.test.mjs:239, 255)
6. Make the 5-hour test's resetsAt about 8 s ahead, sleep until it passes, then ask for the tick. (evidence: apps/dashboard/AGENTS.md "Watcher tests ask for ticks")
7. Cover the go plan in test 3, or rename the test to the Waits for plan only. (evidence: apps/dashboard/test/watcher.test.mjs:4270)
8. Validate both POST keys before saveGate; define "given" as !== undefined; add the case { maxRuns: 3, quotaPct: 49 } → 400 and nothing saved. (evidence: apps/dashboard/server.mjs:7431-7439)
9. Add a Context line about the open plans .plans/20261207-154301-dashboard-routes-launch.md (moves gateNow, saveGate, GATE_FILE and /api/launch-gate into routes/launch.mjs) and .plans/20261207-123013-run-slot-wait-and-hold.md (changes lastGate and goWhy): if either merges first, steps 7-10 and 17 follow the moved code, and usageClaudeRefresh and quotaHoldNow become CTX keys.
10. Name the apps/dashboard/AGENTS.md rule "A server notification names its project" in the Deviations line of D6, and say that a mute of every project does not mute the quota notification.
11. Browser test: use the expected results of today's handlers as the before side (not the live dashboard on 4899); start with DASH_PORT=<n> HOME=<folder> DASH_NO_OPEN=1 … node apps/dashboard/server.mjs so that the RUN_EXTRA_ALLOW rule matches; add "write the PID and port on the Open line" when the stop by PID is refused; the header chip changes at the next 60 s poll. (evidence: .claude/scripts/auto-pipeline.sh:68; apps/dashboard/page/app.js:8922)

ADD THESE EDGE CASES:
- A stale reading while the hold is on: no quota-open event, the saved key stays.
- A chat on the old login writes a high reading after the switch (server.mjs:5433): repeated hold/open events and notifications.
- The window changes from seven_day to five_hour while the hold stays on: a new quota-hold event, and the notification replaces the first one.
- POST /api/launch-gate with one valid and one invalid key saves nothing.
- No group project is registered: quota-guard.json and the notification, no event.
- The first project of a group is muted: the conductor event still goes out.

Do not change anything the validation did not flag.
```

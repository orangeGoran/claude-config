**Validation round:** 4

## Plan validation: 20261207-212429-quota-guard.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-3 edits hold up against today's main. I found no blocking issue. The `quotaWatch()` rule matches every end-to-end test. `DASH_USAGE_URL` and `DASH_USAGE_API_MS` are read inside `usageRoutes()`. Step 12a covers every exact assertion of `routes-launch.test.mjs`. Five small gaps remain, and two of them can break a test: `budget-card.test.mjs` checks the end of the `settingsDirty` line, and step 12 uses `wc -l`, which has no allow rule.

The plan file is the same as `-pre-round-4.md` (no diff), so this round checks the round-3 text as written.

### Blocking issues

None.

### Non-blocking concerns

- [Breaking changes / tests] `test/budget-card.test.mjs` also checks `settingsDirty` and the Save order, and the plan does not name it. Line 97 asserts `/\(!!line && budgetVal !== budgetSaved\) \|\| budgetBadInput\(\);/`, which means the expression must still end with that text. Line 92 asserts that `post('/api/launch-gate'` comes after the budget save. Step 19 adds `gateQuota !== gateQuotaSaved` to `settingsDirty()` but does not say where. If the new term goes at the end, line 97 fails — evidence: `apps/dashboard/test/budget-card.test.mjs:92,97`, `apps/dashboard/features/settings/panel.js:219-220` — suggestion: in step 19, put `|| gateQuota !== gateQuotaSaved` right after `gateMax !== gateSaved`. Keep the single `post('/api/launch-gate', …)` call after the budget save. List `budget-card.test.mjs` in Breaking changes as "passes unchanged", and add it to How to verify.
- [Commands] Step 12 says "Check the file stays under about 800 lines (`wc -l`)". No allow rule matches `wc`: `.claude/settings.json` allows `Bash(grep *)` and `Bash(ls *)` but no `Bash(wc*)`, and `RUN_EXTRA_ALLOW` and `write_run_settings()` add none. A headless run stops or asks at that point — evidence: `.claude/settings.json:25`, `.claude/scripts/auto-pipeline.sh:81,450-461` — suggestion: use `grep -c "" apps/dashboard/features/launch/routes.mjs`, or read the line count with the Read tool.
- [Step precision] Step 12a says "the exact `/api/launch-gate` bodies gain `quotaPct`". It does not name the key-list assertion at line 220 (`['gapMs', 'items', 'maxRuns', 'minFreePct', 'on']`), which also needs `'quotaPct'`. Breaking changes names line 220, but the step is the to-do list — evidence: `apps/dashboard/features/launch/routes-launch.test.mjs:220` — suggestion: name line 220 in step 12a.
- [Feature removal] Step 16 calls `ctx.launchNow().quotaHoldNow()` in `fleetTick()` and `fleetView()` with no fallback. `routes/usage.mjs` uses `launchNow()?.quotaHoldNow?.() ?? null` (step 6). `apps/dashboard/AGENTS.md` says that to remove a feature you delete its folder and its entry. With the `launch` entry removed, `GET /api/fleet` and the fleet tick would throw — evidence: `apps/dashboard/features/fleet/routes.mjs:137,245-259` — suggestion: use the same `?.` fallback as step 6.
- [Feature imports] `features/watcher/watcher-quota.test.mjs` (D11) is inside the watcher folder. If it imports anything from `features/launch/` (for example `QUOTA_EVENT_AGE_MS`), the "feature imports outside their folders are listed" test fails unless `KNOWN_USES` gets an entry — evidence: `apps/dashboard/test/features.test.mjs:213-237` — suggestion: in step 21, say that the test writes its own constants and imports only `./watcher-helpers.mjs`.
- [File size] `features/watcher/watcher-helpers.mjs` is 790 lines (measured with `grep -c ""`). Step 22 changes `setCap()` in place, which is fine. A new helper for the quota tests (a usage-file writer, a guard-file reader) would push this file over the cap — evidence: `apps/dashboard/features/watcher/watcher-helpers.mjs` (790 lines) — suggestion: in step 21, say that such helpers live in `watcher-quota.test.mjs`.
- [Page test] The `⏸ no new runs` chip in `usagePeek()` (step 18) has no page unit test. No existing test reads `hdusage`. Only the Browser test covers it — evidence: `grep -rn "hdusage\|usagePeek" apps/dashboard --include=*.test.mjs` finds nothing — suggestion (optional): add one `page-modules-*` case: a fetch mock with `hold` set gives the chip with the escaped reason in `title`, and `hold: null` gives no chip.

### Checked and confirmed (round-3 edits)

- **Fake usage API, step 7:** `USAGE_API` and `USAGE_API_MS` are read inside `usageRoutes()` (`routes/usage.mjs:76-77`). So setting `DASH_USAGE_URL` and `DASH_USAGE_API_MS=0` before the call works. `claudeLoginToken()` reads `<ctx.HOME>/.claude/.credentials.json` first, and uses the Keychain only when `HOME === os.userInfo().homedir` (`:83-84`). So the test token `sk-test-0000` reaches the fake server, and the real Keychain is never read. With `USAGE_API_MS = 0`, the check `Date.now() - usageApiAt < 0` is false, so each call fetches. The existing tests stay correct: "missing usage files" (`:62-69`) has no credentials, so it makes no call, and its new exact value `{ claude: { windows: [], apiAt: null }, codex: { windows: [] }, hold: null }` is right. The `USAGE_NEEDS` test (`:20-22`) compares the needs with the first `const { … } = ctx;` line, which step 6 updates.
- **`apiAt`, D2b and step 6:** today `usageClaudeSave()` merges windows and writes only `{ windows }` (`routes/usage.mjs:18-27`). The new `replace` option is backward compatible: the chat caller passes one argument (`features/chat/chat-session.mjs:184`). The existing API tests in `features/chat/dashboard-chat.test.mjs:427-463` still pass. The OK answer with both windows replaces both. The 500 answer keeps the file. The default `usageApi.body = {}` is an OK answer with neither window, which changes nothing. Dashboard test servers run with the watcher off (`test/dashboard-helpers.mjs:224`), so the queue is off. `gateNow()` then runs only for `?check=1` with the queue on, so the exact `usageApi.calls` counts at `dashboard-chat.test.mjs:442,451,457` get no extra API reads from the new refresh call in `gateNow()`.
- **Step 12a against `routes-launch.test.mjs`:** each exact assertion is covered.
  - Import test (`:88-92`, only `node:` and `../`): step 12a allows `./`.
  - `LAUNCH_NEEDS`, both directions (`:94-104`): step 12a reads `routes.mjs` and `quota-guard.mjs` together. Every `ctx.X` that step 8 uses (`CENTRAL`, `loadJson`, `usageNow`, `fence`, `writeJsonFile`, `addEvents`, `notifyMac`) is in `LAUNCH_NEEDS` after step 10. `fakeCtx()` must carry `usageNow`, `addEvents` and `notifyMac`, or `contextProblems(ctx, …)` is no longer `[]`; step 12a adds all three.
  - POST and GET bodies (`:128-133`): covered.
  - `GATE_KEYS` (`:163`): covered.
  - Key list (`:220`): covered only through Breaking changes (see above).
  - The `gateNow` cases at `:137-158` and `:237-259`: they still pass with a fake `usageNow` that gives `windows: []`. The gate file writes in the "older check" case happen before the `listPlans` waiters resolve, so the extra `await` of the refresh does not change the result.
  - The slow-line regex (`:284`): unchanged (D12 adds no field).
- **Other exact assertions found by the consumer search:** `features/watcher/watcher-launch-queue.test.mjs:445,449` (step 22), `features/watcher/watcher-helpers.mjs:244` `setCap()` (step 22), `test/dashboard-sessions-page.test.mjs:52` (step 19), `test/page-modules-b.test.mjs:73,83-84` (step 19; the new hint text does not match the `doesNotMatch` regex at `:84`), `test/dashboard-router.test.mjs:69-70` (maxRuns 0 → same 400 text; passes), `test/router.test.mjs:35-52` (routes only; passes), and `test/budget-card.test.mjs:92,97` (see above). Nothing asserts the exact keys of `/api/fleet` or `gateText()` without a quota.
- **Wiring:** `CTX` carries `usageNow`, `addEvents`, `notifyMac` (which forwards `...args`, so `opts` passes through), `launchNow`, `fence`, `writeJsonFile`, `loadJson` and `CENTRAL` (`server.mjs:504`). `dashboard-route-modules.test.mjs:55` checks that `LAUNCH_NEEDS` and `FLEET_NEEDS` are in `CTX`, and they are. `USAGE_NEEDS` is checked at startup (`server.mjs:524`), and `launchNow` is in `CTX`. `WATCHER_NEEDS` already has `launchNow`. `routes-watcher.test.mjs:15-19` reads the destructure lines, and step 13 adds `launchNow` to the `watchTick()` destructure. The `FLEET_NEEDS` completeness test (`routes-fleet.test.mjs:53-57`) checks one direction only. The fleet fake ctx fills missing keys with `never()`, so step 17 must add `launchNow`, or the existing `view()` test at `:98-106` throws. Step 17 adds it.
- **Notify, step 9:** `notifySend()` already takes `{ extra, group } = {}` (`watcher-notify.mjs:142`), so an `undefined` `opts` keeps `plans-<query>`. The existing setup uses `mutedNow: () => true` (`routes-watcher-notify.test.mjs:31`), and step 9 tells the new case to override it. `notifyFirst()` runs a custom `DASH_NOTIFIER` that exists (`apps/scout/scout.mjs:342-349`). The caller regex (`dashboard-scope-mute.test.mjs:200`) passes with `notifyMac = (proj, parts, query, opts)` and `ctx.notifyMac(proj, …)`. `mutedNow('(quota)')` is false (`routes/registry.mjs:203`).
- **D2 event rules against each end-to-end test (step 8):**
  - Hold, then low: a fresh 94 % gives `quota-hold`; a fresh 12 % gives `quota-open`.
  - One per crossing: the second tick gives `next === saved`, so the guard returns with no second event.
  - Old reading, 30 minutes old: the gate holds (2 h), but the reading is not fresh, so the guard keeps `seven_day`.
  - Old reading, 3 hours old: the gate opens. The reading is not reset and not fresh, so the guard keeps `seven_day` and sends no `quota-open`.
  - 5-hour reset: `usageWindows()` sets `reset: true` (`routes/usage.mjs:28-30`), `quotaHold` skips that window, and the saved window's reading is `reset: true`, so `quota-open` goes out.
  - Removed window: the window is missing and `apiAt` is fresh, so `quota-open` goes out. A new fresh `five_hour` 96 % then gives `quota-hold`. With all readings old and no fresh `apiAt`, the guard keeps its window.
  - Chat reading after an API failure: `apiAt` is 30 minutes old, so the guard keeps its window.
  - Mixed ages: the gate holds on weekly (checked first, 30 minutes old), which is not fresh, so `next = saved` for both saved values (`seven_day` and `null`).
  - Every case gives the result the test expects.
- **Watcher:** `quotaWatch()` runs after `refreshOrder()` and before the project loop, so the step-6 gate checks of the same tick read the same usage file (`watcher.mjs:379-385`). `addEvents()` fences and needs `proj.stateDir`; the `projects` of `watchTick()` are the same objects that `watchProject()` passes to it.
- **Commands:** every `check-slot.mjs` line matches `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38` and `RUN_EXTRA_ALLOW`). `changelog-validate.mjs` matches `.claude/settings.json:49`. The Browser test server command matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`auto-pipeline.sh:81`). No deny rule matches. No test runner runs outside the test line.
- **Counts:** `features/launch/routes.mjs` has 671 lines, `watcher-launch-queue.test.mjs` 560 and `dashboard-chat.test.mjs` 778, as the plan states (measured with `grep -c ""`).

### Edge cases the plan should address

- The owner raises `quotaPct` (for example from 90 to 95) while weekly 94 % is held — the next fresh reading gives `quota-open` through the "fresh and pct < limit" branch. This is correct, but no test covers it. One line in the Settings or reopen test would pin it down.
- The launch feature is removed — fleet would throw without the `?.` fallback (see above).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — `test/budget-card.test.mjs:92,97` not named
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local API, no auth; the existing cross-site 403 test stays; no tenants)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run — How to verify passes; the `wc -l` in step 12 has no allow rule

```
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 19, say that `|| gateQuota !== gateQuotaSaved` goes right after `gateMax !== gateSaved` in settingsDirty(), so the expression still ends with `(!!line && budgetVal !== budgetSaved) || budgetBadInput();`. Keep the single post('/api/launch-gate', …) after the budget save. Name test/budget-card.test.mjs in Breaking changes as "passes unchanged" and add `node .claude/scripts/check-slot.mjs one apps/dashboard/test/budget-card.test.mjs` to How to verify. (evidence: apps/dashboard/test/budget-card.test.mjs:92,97)
2. In step 12, replace `wc -l` with `grep -c "" apps/dashboard/features/launch/routes.mjs` (or a Read of the file). No allow rule matches wc in a headless run. (evidence: .claude/settings.json:25; .claude/scripts/auto-pipeline.sh:81,450-461)
3. In step 12a, name the key list at line 220 (`['gapMs', 'items', 'maxRuns', 'minFreePct', 'on']` gains 'quotaPct'). (evidence: apps/dashboard/features/launch/routes-launch.test.mjs:220)
4. In step 16, use `ctx.launchNow()?.quotaHoldNow?.() ?? null` in fleetTick() and fleetView(), as step 6 does in usage.mjs, so a removed launch feature does not break the fleet. (evidence: apps/dashboard/features/fleet/routes.mjs:137,245-259)
5. In step 21, say that watcher-quota.test.mjs imports only ./watcher-helpers.mjs and Node built-ins, with no import from features/launch/ (else KNOWN_USES of test/features.test.mjs fails), and that its own helpers stay in the test file (watcher-helpers.mjs is at 790 lines). (evidence: apps/dashboard/test/features.test.mjs:213-237)

ADD THESE EDGE CASES:
- The owner raises quotaPct (90 → 95) during a weekly 94 % hold: the next fresh reading gives one quota-open event and the plan starts.
- Optional: a page unit test for the `⏸ no new runs` chip of usagePeek() (hold set → chip with the escaped reason; hold null → no chip).

Do not change anything the validation did not flag.
```

.plans/.validations/20261207-212429-quota-guard-validation-claude-4.md

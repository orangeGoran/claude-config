**Validation round:** 2

## Plan validation: 20261216-085616-limit-stop-auto-resume.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 fixes are in and mostly consistent. Two new problems block. First, the new import of `QUOTA_EVENT_AGE_MS` from the launch feature fails `test/features.test.mjs`, because the import is not in `KNOWN_USES`. Second, the "known low" proof counts a `reset: true` window the moment its reset passes. That skips the 60 s slack of D2 in the common 5-hour case, and a resume that then fails with the same `resetsAt` never runs again. The other findings below are small.

Round-1 fixes checked (all present): the stop key stays for the life of the run report (D4, step 6); a refused launcher is retried (D4b, step 6, a test with a launcher that exits 1); `loadLast()` is checked first in `before()` (D6, step 8, race test); the freshness rules of `knownLow()` match `quotaWatch()` (quota-guard.mjs:84); the last `rate_limit_event` rule matches `runLimit()` (core/watch.mjs:155-157); `startBusy()` is extracted (step 7); the `session:<id>` key comes before `at:<ms>`; the proof also opens a weekly stop early; the chat check matches `conductorResume()` (ask-po.mjs:375, 397-400).

Symbols verified: `launch.testGateDelay` (routes.mjs:461, exported at :731), `launch.loadLast` (:350, :731), `launch.launches` (:62, :731), `RESUME_BUSY` (:173), `quotaHoldNow` / `loadQuotaPct` (:733), `withStartLock` / `gateNow` (:468, :427, `gate.lastStartAt` at :442), `resumeRun(proj, slug, mode, before)` (:153, `before()` runs after the live check with no await before `runLauncher`, :159-168), `QUOTA_EVENT_AGE_MS` exported (quota-guard.mjs:14), `makeRepo(name, { plans, pipeline, script })` (watcher-helpers.mjs:165), `DASH_TEST_GATE_DELAY_MS` (routes.mjs:462, watcher-hold.test.mjs:242), `usageNow` is a CTX key (server.mjs:525, LAUNCH_NEEDS routes.mjs:23), `p.live`, `p.run`, `p.launch` in the plan rows (routes/project-runs.mjs:218-221), `chat.parkedWorking`, `c.bg.size` (watcher.mjs:466), `conductor.sprintBaseHold` (watcher.mjs:342), `sprints.mergeWait` (ask-po.mjs:399), `eventLine()` and `val()` (conductor.mjs:136, :95), conductor.mjs has 799 lines (wc -l).

### Blocking issues

- [Wiring / tests] The new import `../launch/quota-guard.mjs` in `features/watcher/watcher.mjs` fails the feature import test. Evidence: apps/dashboard/test/features.test.mjs:228-252 fails on any import into another feature folder that is not in `KNOWN_USES`. The list has `'features/watcher/watcher-notify.mjs': ['conductor']` (:169), which is the precedent the plan names, but it has no entry for `features/watcher/watcher.mjs` (:133-226). The Wiring row (plan line 95) and step 6 add the import but do not name this list, and `test/features.test.mjs` is not in Affected files. Result: `check-slot.mjs full` fails. Fix (pick one): (a) add `'features/watcher/watcher.mjs': ['launch']` to `KNOWN_USES` with a one-line reason, and add apps/dashboard/test/features.test.mjs to Affected files and Wiring; or (b) skip the import and pass the value through the launch object: add `QUOTA_EVENT_AGE_MS` to the returned object of `launchRoutes` (routes.mjs:731-733) and read `launch.QUOTA_EVENT_AGE_MS`. That keeps the cross-feature list unchanged and matches how the watcher already reads `launch.loadQuotaPct()`.
- [Logic / D2 vs D3] `knownLow()` takes a window with `reset: true` as low with no slack, so the 60 s `LIMIT_RESUME_SLACK_MS` of D2 does not apply in the common case. Evidence: `usageWindows()` sets `reset: true` as soon as `w.resetsAt < Date.now()` (routes/usage.mjs:35-37). `quotaWatch()` refreshes the reading at each tick (quota-guard.mjs:80), so the `seven_day` window is fresh, low and read after the stop. The saved `five_hour` window has the reset time of the same window as the event's `resetsAt`. So at `resetsAt + 0 s`, both windows pass `knownLow()` (plan step 4: "each one is `reset: true`, or …"), and `limitResumeDue()` is true before `resetsAt + 60 s`. D2 says "a resume before the reset fails again at once". If the server clock is still before the reset, the new Claude session gets a rejected event with the same `resetsAt`. D4 then gives the same key `reset:<ms>`, the record is `started`, and the run is never resumed again: the outcome this plan exists to prevent. Fix: in `knownLow()`, a `reset: true` window counts only when `now >= w.resetsAt + LIMIT_RESUME_SLACK_MS`. Add a unit test: a window with `reset: true` and `resetsAt` 10 s ago → not low; 61 s ago → low. Adjust the existing bullet "a window with `reset: true` and an old `at` counts as low" (plan line 138) to match.

### Non-blocking concerns

- [State machine: pending after a restart] The `launches` map lives only in memory (routes.mjs:59-62). Here is the case: a resume launcher exits 1 (record `pending`, launch record `failed`), then `npm run restart` runs before the next tick. After that, step 6 sees `pending`, the run still failed with the same key, and no launch record. No rule moves it, and `limitResumeDue()` is false for `pending`. The run stays failed with no event and no notification, which breaks the D4b goal "a refused resume must never vanish without a word". Step 4 has the same gap and covers it with `PENDING_MS` (watcher.mjs:197-199). Suggestion: save `at` (ISO) in the record. A `pending` record with no launch record, the same key, `stop.stoppedAt` not newer than `at` (the log did not grow, so no session ran) and older than `PENDING_MS` goes to `retry` (tries + 1), or to `failed` at LIMIT_RESUME_TRIES. A resumed run that wrote to its log and failed again has `stoppedAt > at` and stays as it is, so D4 still holds.
- [D4b reason is not true] D4b says "a project with one run at a time gets its second stopped run resumed after the first one ends". The 3 tries run at about one tick plus one gate gap apart (a few minutes). A pipeline run lasts much longer, so the second run reaches `failed` and a notification long before the first run ends. Evidence: `refuse_if_run_live` exits 1 on `--resume` (auto-pipeline.sh:1461, :626-634). Suggestion: drop that sentence, or say the owner resumes it by hand after the notification.
- [Retry in the same tick] Step 6 runs before step 8 in the same tick, so a record set to `retry` (launch record deleted) is resumed in that tick. D4b says "it is due again at a later tick". Make the two agree. The behavior is fine, but the server test counts calls per tick.
- [`tries` source] Step 8 says `tries: <same key ? old tries : 0>`. State that "old" is `next.limitResumes[p.slug]` (already raised by step 6), not `saved.limitResumes`. With the saved value, the count never reaches 3.
- [fence() inside before()] `fence()` throws `LOST_LOCK` (watcher-notify.mjs:32). Inside `before()`, `resumeRun()` catches every throw and returns `{ busy: 'write', output: 'the plan in the worktree could not be written' }` (routes.mjs:163). The lost lock is swallowed, the log line is wrong, and the loop goes on with the next plan. Suggestion: in `before()`, `try { fence(); } catch { return 'the watcher lock is lost'; }`, and end the step on that text (or call `fence()` again after the call so the tick aborts as it does today).
- [pr-update refusal text] `resumeRun()` can return `{ busy: 'pr-update' }` with no `output`, and `RESUME_BUSY` has no `pr-update` key (routes.mjs:160, :173). "Log the RESUME_BUSY text or the before() text" then logs `undefined`. Use `PR_UPDATE_BUSY` or a fixed text for it. `startBusy()` already skips most of these cases through `prUpdateHeld`.
- [Paused sprint] `notNow()` holds Waits-for plans of a paused sprint (watcher.mjs:340). D6 does not check `conductor.sprintPaused(proj.group, planText)`, so a stopped run of a paused sprint resumes by itself. `conductorResume()` does not check it either, so this is a choice, but the owner paused that work. Suggestion: add it to D6, or say in D6 why not.
- [A failed hand resume blocks auto-resume] When the owner's ⟳ Resume launcher exits 1, a `failed` launch record stays (routes.mjs:89). `startBusy()` then skips the plan until a restart, and no `limitResumes` record exists to retry it. Say so in D8, or let step 8 ignore a `failed` launch record when no `pending` record of this watcher owns it.
- [Key after an early (known-low) resume] After a resume through the D3 proof, a stop in the same window gives the same `reset:<ms>` key. The run is then not resumed at that reset. This is rare after the slack fix above. Mention it in D4.
- [windows shape] `usageClaude().windows` is an array of `{ name, pct, resetsAt, at, reset? }` (routes/usage.mjs:35-42). Step 4 should say "find by `name`", as `quotaHold()` does (core/launch-gate.mjs:43-45).
- [Docs] The conductor line section of docs/plans-dashboard.md (line 1126, "Quota lines") gives examples of quota and limit lines. Step 12 adds the two event rows but no conductor line example for `run-auto-resume`. Add one, for example `acme-web plan lang resumed by itself after the usage limit (stopped by the Claude 5-hour limit)`.
- [Test: the hold case] Test bullet "a usage reading at 95% with quotaPct 90 … and a reset in the past". A `five_hour` reading whose `resetsAt` is in the past reads as `reset: true` and holds nothing (quotaHold skips it, core/launch-gate.mjs:46; watcher-quota.test.mjs:17 says the same). The hold must come from a `seven_day` window or a `five_hour` window with a future `resetsAt` (`win()` of watcher-quota.test.mjs:18).
- [Test: resume by hand] No test covers the owner's ⟳ Resume while a stop is due. Add one: `POST /api/resume` first, then ticks → exactly one `--resume` call in `argsOf()`, no `run-auto-resume` event, and no `limitResumes` record left after the run shows running.
- [Old runs after the deploy] "Old data" accepts that every still-failed limit stop is resumed once after the deploy. In this repo no plan in `.plans/` has a failed run with a rejected event today (checked: the two plans whose logs hold one have `Outcome: running`). Other registered projects were not checked. Consider an age cap (for example `stoppedAt` within 8 days) so that an old run that the owner left on purpose does not start again.

### Edge cases the plan should address

- A restart between a refused resume and the next tick (pending, no launch record): see above. Without a rule, the run is lost with no word.
- A reset reading at `resetsAt + 0..59 s` (clock skew to the API): see blocking issue 2.
- A resume by hand that races the watcher's resume. The shared lock covers it (routes.mjs:155-158), but add a test.
- A lost watcher lock inside `before()`.
- A paused sprint plan whose run stopped on a limit.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `runLimit` used only by project-plans.mjs and test/watch.test.mjs; the only server test with a rejected event, watcher-quota.test.mjs:348-369, has no usage reading, so no auto-resume fires there)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): `KNOWN_USES` entry missing
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, .claude/settings.json:38; no deny rule matches)

```
Update the plan at .plans/20261216-085616-limit-stop-auto-resume.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the QUOTA_EVENT_AGE_MS read pass the feature import test: either add `'features/watcher/watcher.mjs': ['launch']` (with a reason line) to KNOWN_USES in apps/dashboard/test/features.test.mjs and list that file in Affected files and Wiring, or do not import quota-guard.mjs and expose QUOTA_EVENT_AGE_MS on the object that launchRoutes returns, then read launch.QUOTA_EVENT_AGE_MS. Update the Wiring row and step 6 to match. (evidence: apps/dashboard/test/features.test.mjs:169, :228-252; plan line 95)
2. In knownLow() (step 4, D3), count a window with `reset: true` as low only when now >= w.resetsAt + LIMIT_RESUME_SLACK_MS. Otherwise the 60 s slack of D2 is skipped, and a resume that fails again with the same resetsAt keeps the same key and never runs again. Add unit tests (reset 10 s ago → not low, 61 s ago → low) and change the bullet "a window with reset: true and an old at counts as low" to match. (evidence: apps/dashboard/routes/usage.mjs:35-37; features/launch/quota-guard.mjs:80; plan lines 111, 138)

SHOULD FIX:
1. Save `at` in each limitResumes record, and in step 6 move a `pending` record to `retry` (or `failed` at LIMIT_RESUME_TRIES) when it has no launch record, the same key, stop.stoppedAt not newer than `at`, and `at` older than PENDING_MS. This covers a restart that lost the failed launch record. Add the rule to D4b and a unit or server test. (evidence: features/launch/routes.mjs:59-62; features/watcher/watcher.mjs:197-199)
2. Remove or correct the D4b sentence that a one-run-at-a-time project gets its second stopped run resumed after the first one ends: the 3 tries end within minutes. (evidence: .claude/scripts/auto-pipeline.sh:1461, :626-634)
3. Make D4b and step 6/8 agree on when a `retry` record resumes: the same tick (step 6 runs before step 8) or a later tick. (evidence: plan lines 37, 113, 115)
4. In step 8, say that the old `tries` comes from next.limitResumes[p.slug]. (evidence: plan line 115)
5. In before(), catch the fence() throw and return a fixed text such as 'the watcher lock is lost', then end the step. resumeRun() otherwise turns it into busy 'write' with a wrong text. (evidence: features/launch/routes.mjs:163; features/watcher/watcher-notify.mjs:32)
6. Log a fixed text (PR_UPDATE_BUSY or similar) for `{ busy: 'pr-update' }`: RESUME_BUSY has no such key. (evidence: features/launch/routes.mjs:160, :173)
7. Add conductor.sprintPaused(proj.group, planText) to the D6 checks, or say in D6 why a paused sprint does not hold a resume. (evidence: features/watcher/watcher.mjs:340)
8. In step 4, say that knownLow() finds the five_hour and seven_day windows by `name` in the windows array. (evidence: apps/dashboard/routes/usage.mjs:35-42; core/launch-gate.mjs:43-45)
9. In step 12, add a conductor line example for run-auto-resume to the "Quota lines" bullet of docs/plans-dashboard.md. (evidence: docs/plans-dashboard.md:1126)
10. In the hold test, make the 95% reading a seven_day window or a five_hour window with a future resetsAt: a past resetsAt reads as reset and holds nothing. (evidence: core/launch-gate.mjs:46; features/watcher/watcher-quota.test.mjs:17-18)

ADD THESE EDGE CASES:
- A server test: the owner's POST /api/resume while a stop is due → exactly one --resume call, no run-auto-resume event, no record after the run shows running.
- A failed hand-resume launch record keeps startBusy() true until a restart: say so in D8 or handle it.
- After an early (known-low) resume, a new stop in the same window has the same reset key and is not resumed: say so in D4.
- Consider an age cap on stoppedAt (for example 8 days), so that old failed runs of other projects do not all resume after the deploy.

Do not change anything the validation did not flag.
```

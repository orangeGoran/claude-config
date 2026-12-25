**Validation round:** 2

## Plan validation: 20261225-203043-page-gets-last-state.md

**Verdict:** APPROVE WITH CHANGES

Method: review by reading only. No test ran and no server started. The checkout has a merge in progress; the working tree was read as it is. No blocking finding is left. The round 1 fixes (F1 to F15) are in the plan and agree with the code.

### Blocking issues

None.

### Non-blocking concerns

- [Race, step 13] The plan keeps the launch entry of the live check "and use that value in the row", but `markBlocked()` reads the launch map again by itself — `apps/dashboard/routes/project-runs.mjs:223` (`launch.launches.get(key)?.state !== 'starting'`), called at line 311 — with the turns, a launcher that exits while the row waits removes its entry (`apps/dashboard/features/launch/routes.mjs:98`), so a resumed run with an old report text can pass the `starting` check. Only the 60 s report-age check (`LOST_GRACE_MS`) then stops a false `BLOCKED: lost session`, and that works only when `reportAt` is read after the report text — Give `markBlocked()` the kept launch entry too, and say that `reportAt` is read in the last loop (after `pipelineRunInfo()`), not together with it.
- [Goal, step 11] The first open of the Groups page after each restart still waits for a full build, also hours later: `listed` is filled only inside `allGroupsBody()`, so the first request finds all projects "new" and calls the reset — `apps/dashboard/features/epics/routes.mjs:96-105,120-123`. With `needFreshState()` this also makes the next state tick of the page wait. It is as today and happens once per project per server run, but the Goal says that the page does not wait when a recent build exists — State it as accepted in Context, next to the 2-minute rule. A change of the rule is not necessary (the test at `routes-all-groups.test.mjs:73-84` expects one reset also when the list was there before the request).
- [Test setup] "for a project with no pipeline a slow `parseReport()`": `genericRunInfo()` calls `parseReport()` only when `runs.json` has an entry for the plan and its report file exists (`apps/dashboard/routes/project-runs.mjs:96-113`; the `readFileSync` argument throws first when the file is missing) — Say that the test writes a `runs.json` entry and a `<slug>.report.md` for each of the 20 plans, else the slow function never runs.
- [Browser test, headless run] The test needs an executable fake `ps`, and a file from the Write tool is not executable. No allow rule for `chmod` exists in `.claude/settings.json` or `.claude/scripts/auto-pipeline.sh` (only `Bash(mkdir*)` at line 582). The server start has a rule only in the form `DASH_PORT=* node apps/dashboard/server.mjs*` (line 83) — Say that the fake tool is written with `writeFileSync(…, { mode: 0o755 })` in a script that the browser-test runner starts, and that `DASH_PORT` is the first variable of the start command (`PATH` and `DASH_CLAUDE_DIR` come after it).

### Edge cases the plan should address

- A launcher exits between the live check and the row of a resumed run: `markBlocked()` must not report a lost session (see the first concern).
- The first Groups page request after a restart, when all PR lists are loaded already: it waits for one fresh build.

### Checked and correct

- Old answer logic (steps 4 to 7): `gen` and `freshFrom` give no build that started before a click; a build with a lower `n` never replaces a newer one; the timer checks again; a failed build leaves `lastState`. `stateBuild` is the newest build, so "a build runs" can be read from it.
- Step 9: the request handler clears the build before and after the route (`apps/dashboard/server.mjs:703-722`), after `crossSiteReason()`, so only an own `Origin` can reach `needFreshState()`. `check-slot-remote.mjs` sets no `Origin` (its `origin` is a git URL).
- The page has no automatic POST in a timer among the `post()` and `fetch()` calls that were listed; each one follows a click or an input of the owner, so ticks do not lose the old answer by themselves.
- `invalidateState` has one use in the epics module (`features/epics/routes.mjs:104`). `epic-link.test.mjs:259` makes its context from `EPICS_NEEDS`, so it needs no change.
- `watcher-context-cleanup.test.mjs` compares `PROJECT_STATE_NEEDS` with the keys that `project-state.mjs` reads; step 4 adds `STATE_STALE_MS`, so it stays correct.
- `listPlans()` consumers (gate, watcher, Telegram, conductor, ask-po) all await it. `indexPass` has a getter and a setter, so `const pass = ++projectPlans.indexPass` works. A changed pass number in the middle of a loop only reads a validation folder again.
- Steps 13 and 14 now have one caller for each `turn()`, and `branches` is complete before the first `prOf()`.
- Step 15 has no deadlock: no task holds a place while it waits for another one. The two tests that wait one `setImmediate` (`routes-worktrees.test.mjs:26,34`) still pass when the limiter adds only microtasks.
- No page test pins the text `fetch('/api/state')` of `state-poll.js`; the only pinned request URL is `groups-page.test.mjs:157`, and step 12 changes it.
- `GET /api/state` with `DASH_STATE_CACHE_MS=0` stays exact in the shared test servers.
- The scope agrees with item 1 of the parent plan. The parent plan and the roadmap have no open decision that this plan takes.
- Each check-slot command has an allow rule (`.claude/settings.json:38`, `auto-pipeline.sh:83`) and an existing or planned test file.

### Not verified

- The measured times of the parent plan. A run of `state-load.mjs` would show them.
- The statement about the open `from-pipeline` tickets. `gh issue list` would show it.
- If the tests pass. No test ran in this review.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint; success and 403 are covered, `stale` has no invalid value)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the browser test needs the note on the fake `ps`)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261225-203043-page-gets-last-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 13, give the kept launch entry also to markBlocked(), which reads launch.launches by itself, and say that reportAt is read in the last loop, after the report text. (evidence: apps/dashboard/routes/project-runs.mjs:223,311; apps/dashboard/features/launch/routes.mjs:98)
2. In Context, state that the first Groups page request after a restart waits for one fresh build, because freshLists() marks each project there one time. (evidence: apps/dashboard/features/epics/routes.mjs:96-105)
3. In Tests, say that the no-pipeline case writes a runs.json entry and a report file for each plan, else the slow parseReport() never runs. (evidence: apps/dashboard/routes/project-runs.mjs:96-113)
4. In Browser test, say that the fake ps is written with mode 0o755 by a script of the browser-test runner (no chmod rule exists), and that DASH_PORT is the first variable of the start command. (evidence: .claude/scripts/auto-pipeline.sh:83,582)

ADD THESE EDGE CASES:
- A launcher exits between the live check and the row of a resumed run: no false lost session.
- The first Groups page request after a restart with all PR lists loaded: one fresh build.

Do not change anything the validation did not flag.
```

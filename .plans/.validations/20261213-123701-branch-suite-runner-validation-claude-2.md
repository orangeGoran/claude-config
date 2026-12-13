**Validation round:** 2

## Plan validation: 20261213-123701-branch-suite-runner.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are correct and agree across Goal, Context, Contracts, Steps, Tests and How to verify. Every named file, function, ctx key and signature exists as the plan says. Nothing found would block the run. The findings below are gaps that can give wrong results in edge cases, or loose test descriptions.

### Blocking issues

None.

### Checked and correct (round 1 fixes and references)

- `normalizeFailed(root, name, testFiles, files = testFiles)` and `TEST_FILE_RE` are named exports — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:532`, `:76`. The import has no side effect: `main()` runs only when the file is the entry script (`:740`).
- `core/test-line.mjs:7-9` already imports the template `check-slot.mjs`, so the relative import pattern exists. `lineNow()` gives tickets with `suite` (`check-slot.mjs:615`); the ticket states are `run` and `wait`, so "running or waiting" of 2A is covered.
- CTX has every key the plan adds to `TEST_LINE_NEEDS`: `holdsLock`, `fence` (`server.mjs:344-345`), `pipelineBase` (`:419`), `worktreeOf` (`:262`), `gitIn` (`:297`), `gitRaw` (`:409`, resolves `{ ok, code, out, err }`, never rejects), `dashPushNow`, `longSprints`, `loadJson`, `notifyMac`, `CENTRAL`, `pidAlive` (`:508-517`). `features` is set at `:530` after CTX, so `suiteNow: () => features['test-line'].suite` is a lazy read, as the Wiring note says.
- `longSprints(group, cache)` exists — `features/sprints/routes.mjs:132-134`.
- `watchTick()` — `fleet.tick(projects)` is at `features/watcher/watcher.mjs:449`; `cache` (`:432`), `LOST_LOCK` and `redact` (`:401`) are in scope there.
- `routes-watcher.test.mjs:16-19` collects `ctx.<key>` reads and the `const { … } = ctx;` keys and compares them with `WATCHER_NEEDS`. `ctx.suiteNow()` plus `suiteNow` in `WATCHER_NEEDS` passes; a missing need fails. Its fake ctx fills `suiteNow` with a throwing function (`:13-14`), and the plan's try/catch logs it, so the existing tests keep passing.
- `envFor()` exists in both helpers with `...extra` last — `features/watcher/watcher-helpers.mjs:75-88`, `features/conductor/conductor-helpers.mjs:201-210`. `tickServer(prefix, entries, extra)` (`watcher-helpers.mjs:728-736`), `until()` (`:109`), `quiet()` (`:142`), `extraServers` (`:73`) and `unregister()` (`:147`) exist as named.
- `crossSiteReason()` gives 403 for `Sec-Fetch-Site: cross-site` — `server.mjs:208-213`, `:677`.
- `childRunner()`, `ensureWorktree()` (root lock `held.push || held.pulls > 0`, common-dir check), the `index.lock` check of `runScript()` and `updateState()` exist as mirrored — `features/sprints/sprint-merge.mjs:31-48`, `:180-216`, `:229-232`, `:107-122`.
- `notifyMac(proj, parts, query)` checks the mute and `canNotify()` — `features/watcher/watcher-notify.mjs:162-167`.
- `KNOWN_USES` is in `apps/dashboard/test/features.test.mjs:133`, and the scan covers test files in feature folders (`:221-237`), so the new pair for `features/test-line/watcher-branch-suite.test.mjs` is needed.
- `stack.manifest`, `stack.lockfiles`, `stack.installCmd`, `stack.commands.test`, `stack.commands.testScoped` exist in `bootstrap.json` — `.claude/bootstrap.json:95-100`, `skills/bootstrap-project/references/bootstrap.example.json:17-21`.
- How to verify: `Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` are in `.claude/settings.json:25,38`; no deny rule matches. The test commands go through the "Test (one file)" row. Each command can fail.

### Non-blocking concerns

- [Edge case / wrong data] `failedFiles()` reads only spec reporter `test at …` lines and Vitest/Jest lines. With Node 20 or 22, `node --test` uses the TAP reporter when stdout is not a TTY. The runner writes to a file, so a project on those Node versions prints `location: '<abs path>:<line>:<col>'` in the TAP YAML and no `test at` line. Every red run of such a project then gives `no failed test file found in the output` and no flaky check. This machine has Node 24 (spec reporter by default), so the end-to-end test does not show it. — `suite-mark.mjs:532` takes absolute paths, so it can check these locations. — Suggestion: also parse `^\s*location: '(.+):(\d+):\d+'$` in `failedFiles()`, and add one TAP case to the `failedFiles` unit test.
- [Edge case] The env of the suite child is `{ ...ctx.ENV }` (Step 2). When the dashboard itself runs under `node --test` (any server test), `NODE_TEST_CONTEXT` is in its env. A child `node --test` then reports to the parent and does not run as its own suite. The repo already removes this key in such cases — `skills/bootstrap-project/scripts/collect-run.mjs:357-359`, `test/bootstrap-project-check-slots.test.mjs:24`. — Suggestion: `suiteRunner()` deletes `NODE_TEST_CONTEXT` from its env, with a unit test.
- [Race] `runNow` does not check a saved `running` with a live PID (a suite child that outlived a dashboard restart). After a restart, the owner clicks ▶ Run now on that branch before the orphan ends, and the new job runs `checkout -q -f --detach` and maybe the install in the same worktree while the orphan's tests run there. Step 7 has the restart guard only in `suiteTick`. — Suggestion: `runNow` applies the same guard (answer 200 `{ running: true }`, or 409 with a fixed text), and the restart-recovery test covers it.
- [Edge case] The 2 h timeout (Step 6) starts at the spawn of `check-slot.mjs full`, so the time the run waits in the test line counts toward it. `runNow` and a queued request start without the "no full or e2e in the line" check (Step 7). Behind a pipeline Final run, or with several projects, the batch can be killed as `stopped` before its tests start. — Suggestion: say this in Context as a known limit, or start the timeout only for the run time (for example, a longer limit for the whole call).
- [Edge case] When `tell()` runs inside the `try` of `runJob`, a throw from `notifyMac` (it calls `fence()`, `watcher-notify.mjs:165`) reaches the catch that saves `stopped`, after the real result was written. — Suggestion: give `tell()` its own try/catch, as the other watcher steps do.
- [Scope vs parent] The parent says the sprint branches are those of "each active or paused long sprint" (parent plan, Owner decisions 1A). `longSprints()` also gives `proposed` long sprints (`features/sprints/sprints.mjs:19`, `features/sprints/routes.mjs:133`). The plan says a proposed sprint has no branch on origin, but `dash sprint-branch` can make one before the sprint is active. — Suggestion: skip sprints whose status is `proposed`, or write in Context why a proposed sprint with a branch runs too.
- [UI] The 🧪 Test line button is inside the ⋯ header menu (`page/page.html:22`; `dashboard-test-line.test.mjs:109` checks it is in `#hdmenu`). A `tl-red` mark on it does not show while the menu is closed, so Goal step 5 ("the 🧪 Test line button gets a red mark") is not seen at a glance. — Suggestion: also mark the ⋯ menu button, or say that the Mac notification is the only alert you see at once.
- [Page rule] The red mark reads every project. `apps/dashboard/AGENTS.md` ("Every view follows the project picker") says that alerts skip a muted project (`scopeMuted`). The plan does not say whether a muted project's red branch sets the mark. — Suggestion: skip muted projects for the mark, as alerts do.
- [Git rule] Step 4: "Then the fetch and `gitIn(wt, ['checkout', …])`" does not say where the fetch runs for an existing worktree. A fetch in `proj.root` outside the root lock breaks the rule "Git work in a main checkout takes the root lock" (`apps/dashboard/AGENTS.md`). — Suggestion: write `gitIn(wt, ['fetch', …])` for the existing-folder path.
- [Edge case] A busy root lock after a ▶ Run now gives 202 `started`. Then the job ends with no write (Step 7, test "start write: a busy root lock → no running write"), and nothing shows the click had no effect. — Suggestion: keep the request queued for the next tick, or save a short reason the drawer shows.
- [Test harness] The page test harness of `dashboard-test-line.test.mjs:52-66` cuts the drawer code from `const LINE_TITLE` onward and gives a body that is only `{ innerHTML }`. The plan's button binding (`addEventListener` after the draw) and the `tl-red` code in `initTestLine()` (above `LINE_TITLE`) need a larger fake: `querySelectorAll` on the body, and a `#testLineBtn` with `classList`. — Suggestion: say in the Tests section that the harness gets these fakes, or put the mark code in a function after `LINE_TITLE`.
- [Test clarity] End-to-end red case: the plan expects `red`, which needs the `testScoped` command of the made-up project to fail again for that file. The plan says only "a node command for one file". When it passes, the result is `flaky` and the test fails for a harness reason. The failing file must also be committed in the bare repo and match `TEST_FILE_RE`. The same holds for `.claude/bootstrap.json` and `.claude/scripts/check-slot.mjs`: the suite worktree has only what is committed. — Suggestion: name these three facts in the End-to-end tests.
- [Test clarity] Off-server case: use a different made-up project (own root) from the first server's. The suite worktree path comes from the project root (`routes/project-runs.mjs:41-44`), not from HOME. With one shared project, the check "no suite worktree exists" sees the first server's worktree.
- [Unit test isolation] Step 7 does not say where `DASH_BRANCH_SUITE` and `DASH_TEST_TICK` are read. The unit test "tick, off" can change them only through the fake context. — Suggestion: read them from `ctx.ENV`, as `lineNow(ctx.ENV, …)` does.
- [Docs] `server.mjs:94-160` (`--help`) lists the `DASH_*` env values. The plan adds the three new rows only to `docs/plans-dashboard.md`. — Suggestion: add `DASH_BRANCH_SUITE`, `DASH_SUITE_MS` and `DASH_SUITE_LOOK_MS` to the help text too (a small fix inside an existing section).
- [Verify scope] How to verify does not run a watcher server test other than the new one, but `envFor()` of both helpers and `watchTick()` change. The full suite of `/skill-3-test` and `/skill-4-verify` covers them. — Suggestion (optional): add `apps/dashboard/test/watcher-tick.test.mjs` to the second command.
- [Small] `normalizeFailed(root, name, testFiles)` with no 4th argument uses `testFiles` as `files`. `flakyFiles()` passes all repo files (`suite-mark.mjs:557-559`), so a non-test repo file is dropped before the suffix match. — Suggestion: pass the `git ls-files` list as the 4th argument. Also consider `isUnitTestPath()` (`:356`) in place of a bare `TEST_FILE_RE`, so e2e files are not taken as unit test files.

### Edge cases the plan should address

- A Node 20/22 project with the TAP reporter: failed files come only from `location:` lines.
- A dashboard started under `node --test` (`NODE_TEST_CONTEXT` in its env) runs a project suite of `node --test`.
- ▶ Run now on a branch whose suite child outlived a dashboard restart (saved `running`, live PID).
- A batch run that waits in the test line for most of its 2 h timeout.
- A notification error after the final state write.
- A proposed long sprint that already has its branch on origin.
- ▶ Run now when the root lock of dash push is busy.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (proposed sprints vs "active or paused" of the parent)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint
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
Update the plan at .plans/20261213-123701-branch-suite-runner.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Step 1 failedFiles(), also read the TAP lines `location: '<path>:<line>:<col>'` (node --test on Node 20/22 uses TAP when stdout is a file), and add a TAP case to the failedFiles unit test (evidence: suite-mark.mjs:532 takes absolute paths; the runner writes the output to a file).
2. In Step 2 suiteRunner(), delete NODE_TEST_CONTEXT from the child env, with a unit test (evidence: skills/bootstrap-project/scripts/collect-run.mjs:357-359).
3. In Step 7 runNow(), apply the restart guard: a saved `running` with a live PID gives 200 { running: true } (or 409 with a fixed text) and starts no job; add it to the restart recovery and runNow tests (evidence: Step 7 has the guard only in suiteTick).
4. Give tell() its own try/catch, so that a notification error after the final write does not save `stopped` (evidence: watcher-notify.mjs:165 notifyMac calls fence()).
5. Skip long sprints with status `proposed`, or write in Context why they run (evidence: parent plan 1A "active or paused"; features/sprints/sprints.mjs:19 LIVE_STATUSES includes proposed).
6. In Step 4, say that the fetch for an existing suite worktree runs in `wt` (gitIn(wt, …)), not in the main checkout (evidence: apps/dashboard/AGENTS.md "Git work in a main checkout takes the root lock").
7. Say in Context that the 2 h timeout includes the wait in the test line, or start it after the wait (evidence: Step 6 timeout, Step 7 runNow and queued start skip the line check).
8. Mark the ⋯ menu button too while a branch is red, or write that the Mac notification is the only alert you see at once, and skip muted projects for the mark (evidence: page/page.html:22 the button is in #hdmenu; apps/dashboard/AGENTS.md "only alerts skip a muted project").
9. In the end-to-end test, say that `.claude/bootstrap.json`, `.claude/scripts/check-slot.mjs` and the failing test file are committed in the bare repo, that the failing file matches TEST_FILE_RE, and that `testScoped` fails again for that file (else the result is flaky); use another project root for the off-server case (evidence: routes/project-runs.mjs:41-44 the worktree path comes from the root).
10. In the page test, name the extra fakes (querySelectorAll on the body, #testLineBtn with classList) or put the mark code after LINE_TITLE (evidence: dashboard-test-line.test.mjs:52-66).
11. Read DASH_BRANCH_SUITE and DASH_TEST_TICK from ctx.ENV (evidence: the unit test "tick, off" uses a fake context).
12. Add the three env values to the --help text of server.mjs (evidence: server.mjs:94-160).
13. Pass the git ls-files list as the 4th argument of normalizeFailed() (evidence: suite-mark.mjs:557-559 flakyFiles does so).

ADD THESE EDGE CASES:
- ▶ Run now when the root lock of dash push is busy: keep the request, or show a reason (today 202 started and then nothing).
- A batch run that waits in the test line for most of its timeout.
- A Node 20/22 project with TAP output.

Do not change anything the validation did not flag.
```

**Validation round:** 1

## Plan validation: 20261213-224917-merge-back-suite-hold.md

**Verdict:** APPROVE WITH CHANGES

TLDR: Most of the plan matches the code. The symbols, the line counts, the CTX keys, the root-lock hand-off and the KNOWN_USES claim are correct. Two existing test files break, and the plan does not list them. The "Breaking changes" text says such fakes "still work", and that is wrong. A merge-back suite run can also end with no event at all (a busy root lock, a dashboard restart, a lost queued request, a `stopped` result). Then the walk stops with no message to anybody. Fix these three points and the plan can run.

### Blocking issues

1. [Breaking changes / tests] `routes-sprints.test.mjs` breaks, and the plan does not list it — `apps/dashboard/features/sprints/routes-sprints.test.mjs:80` (`for (const k of SPRINTS_NEEDS) if (ctx[k] === undefined) ctx[k] = never(k);`), `:233-246` (`branchCtx()`), `:424-439` (`backCtx()`, which has no `suiteNow`), and the "opened" cases at `:480`, `:495`, `:559`, `:672`, `:686` — Step 8 adds `'suiteNow'` to SPRINTS_NEEDS, so the fake context gets `suiteNow = never('suiteNow')`. Step 10 calls `ctx.suiteNow().mergeBackRun(...)` in `oneRepo()` for each repo that reaches `openPr()`. So each merge-back unit test that opens a PR throws "the test must not call suiteNow". The plan's Breaking changes section says that "a fake context of a test that builds these modules with only the old keys still works", and that is false here. Also, none of the "How to verify" commands runs this file, so the plan's own verify list does not catch the break. — Fix: add `routes-sprints.test.mjs` to Affected files and Breaking changes. Give `backCtx()` a fake `suiteNow: () => ({ mergeBackRun: () => ({ off: true }), holdText: suiteHoldText })`. Add `node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/routes-sprints.test.mjs` to How to verify. Also consider adding fast unit cases there with a fake `suiteNow` for: a red hold (no PR POST), a `run` hold, force (the PR body has the `Forced by the owner:` line, the answer has `forced`, there is one `merge-back-forced` event in `calls.events`), `bad force` 400 with no git or gh call, and a `peek: true` call on force.

2. [Breaking changes / tests] `routes-test-line.test.mjs` breaks: its "full context" no longer passes the needs check — `apps/dashboard/features/test-line/routes-test-line.test.mjs:21-32` (the fake ctx has no `addEvents` and no `groupChatProj`), `:61` (`assert.deepEqual(contextProblems(f.ctx, TEST_LINE_NEEDS, 'test-line'), [])`), `apps/dashboard/core/router.mjs:52` (`contextProblems()` names each key that is `undefined`) — Step 7 adds `addEvents` and `groupChatProj` to TEST_LINE_NEEDS. The plan's Breaking changes section names this file only for the fake suite (`mergeBackRun`), and says the NEEDS growth is safe "because the server check is only in server.mjs". But this test runs `contextProblems()` itself, so it fails with `['test-line needs addEvents', 'test-line needs groupChatProj']`. — Fix: add `routes-test-line.test.mjs` to Affected files and Breaking changes. Add `addEvents` and `groupChatProj` fakes to its ctx, and add the two keys to the list at `:70-71`. Add `node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/routes-test-line.test.mjs` to How to verify.

3. [Edge cases / goal] A merge-back suite run can end with no event, and then the walk stops with no message — `apps/dashboard/features/test-line/branch-suite.mjs:411` (`if (tree.busy) { await updateState(project, (s) => { s.running = null; }); return; }`: a busy root lock gives no result), `:250` (`underRoot()` gives busy while a merge-back walk, `dash push` or a pull holds the root), `:263-272` (a new suite worktree, which is the case for each ended sprint branch, always takes the root lock), `:470-486` (a restart saves `stopped`), `:96`/`:447-449` (the queued request lives only in memory); plan Decisions "A `stopped` run sends nothing" and "The Test line drawer shows the branch of an ended sprint only while its merge-back run runs or waits" — The plan's own reason for the `sprint-suite` event is "without it, the walk waits until somebody runs merge-back by hand". But in each of these cases, no event goes out, the hold text still says `it runs now` or `it starts after the running suite`, and the drawer row is gone:
   - a second merge-back call or a `dash push` holds the root lock while the new job runs `ensureSuiteTree()`;
   - a dashboard restart during the run;
   - a restart while the merge-back request waits in `queued`;
   - any `stopped` result (fetch failed, worktree not ours, install failed, timeout).

   The conductor waits for an event that never comes, and the owner sees nothing. A real case: the owner presses Force merge-back… on another repo of the group, or the conductor runs merge-back at a `PR merged` event, while the first-time worktree setup of the suite job runs.
   — Fix: for a job with `why: 'merge-back'`, send one `sprint-suite` event also on `stopped` and on the busy-root end, with `result: 'stopped'` and the fixed reason. Give it an `eventLine()` text that does not ask for a new run (for example `… the full suite of sprint/<s> stopped: <reason> (tell the owner)`), so no loop can start. Add the matching sentence to the conductor's intro Sprints rule. Add unit tests for both ends in `branch-suite-merge-back.test.mjs` (with a busy `dashPushNow` fake and a `stopped` runner answer). As an alternative, keep the drawer row of an ended-sprint branch while its last result is `stopped`. State the restart case (the queued request is lost) in the docs and the hold text.

### Non-blocking concerns

1. [Template / harness] The page test needs a harness change that the plan does not name — `apps/dashboard/test/dashboard-page-helpers.mjs:56-67` (`sprintPage()` cuts functions out of `sprints.js` by regex and returns a fixed object; `mergeBackText` is not in that object) — Name the change (add `mergeBackText` to the returned object, or import it from `features/sprints/sprints.js` directly, because it is pure). Also say that `sprint-share.js` imports `mergeBackText` from `./sprints.js`. Today `sprint-share.js:1` imports only `icons.js`.

2. [Steps] Step 1 leaves out `readOrEmpty` — `apps/dashboard/features/test-line/branch-suite.test.mjs:99,110` (`setup()`'s fake runner calls `readOrEmpty()`) — The helper file fails with a ReferenceError unless `readOrEmpty` moves too. Also move `red()` and `by()` (`:111-113`): the new "ends red" case needs them.

3. [Coordination] Plan 4 (`.plans/20261213-224917-suite-culprit-ticket.md`, Affected files line 90, step 11) creates the same new file, `branch-suite-helpers.mjs`, with another export list, and another `addEvents` fake shape (`calls.events` as a list record). It also adds `addEvents` to TEST_LINE_NEEDS and changes `runJob()`. The parent says both plans can run at the same time, so an add/add conflict is certain. Use one export list and one `calls.events` shape in both plans. Also note that plan 4's culprit search and its `suite-red` ticket will also run for a red merge-back run of an ended sprint branch.

4. [Edge cases] The `busy`, `lock` and `leftover` holds have no event that ends them — plan step 3, and the conductor intro at `apps/dashboard/features/conductor/conductor.mjs:399` ("After a held line, run it again when the owner says the cause is fixed") — Two ended sprints (or a merge-back request and an owner ▶ Run now) compete for the one waiting slot. The second one gets `busy` and waits for the owner. Either give the conductor a rule (run merge-back again at the next `sprint-suite` event of the group), or let a merge-back request take the slot behind a waiting one. Also: a queued request of the same branch with an older sha gives `busy`. It should replace the sha.

5. [Correctness of text] A forced walk with `peek: true` and no result gives `runs`. Then the PR body says `Forced by the owner: the full suite has not run on the tip of sprint/<name>: it runs now.`, but a forced walk starts no run (plan decision "A forced walk starts no suite run"). Give `peek` its own text (for example `the full suite has not run on the tip of sprint/<name>`).

6. [Tests that pass without the feature] E2E "Force: … no suite run started (the suite state has no `running`)". A started run ends `skipped` within milliseconds in that harness, so `running: null` is also true after a wrong start. Assert instead that the `sprint/demo` entry is unchanged (the same `result: 'red'` and the same `startedAt`), that no suite worktree exists, and that there is no `sprint-suite` event.

7. [Owner question holds the plan] A bullet under `## Questions for the owner` makes `dash push` refuse the plan (`apps/dashboard/features/conductor/dash-push.mjs:118`), and also the conductor launch (`features/conductor/routes.mjs:633`) and the watcher's go check (`features/watcher/watcher.mjs:288`). This is intended, but it is a pending step for the owner: the plan implements A already. If the owner accepts A, move it to "Decisions taken" and put B into the parent's Open decisions.

8. [Wording] The example event line (Goal, step 2) has no failed count, but step 13 adds ` (<n> failed files)` for `red`, and it does not say where (before or after `(run merge-back)`). Make the example and step 13 agree. The Contracts heading says "four suite texts", but the list has six variants (step 2 tests "six"). Step 3's signature has no `peek`, and step 10 adds it. Put `peek` into step 3.

9. [Drawer] The new merge-back row in the 🧪 Test line drawer gets the ▶ Run now button of `drawer.js`, and `runNow()` answers 404 `not a suite branch` for that branch (`branch-suite.mjs:529`). Hide the button on such a row, or say that the 404 is accepted.

10. [Harness] `restartMain(extra)` restarts the shared main server of every watcher test file that imports `watcher-helpers.mjs`. A test that fails before its `finally` still restores it, so this is acceptable. But `tickServer()` (used by `features/test-line/watcher-branch-suite.test.mjs:50`) gives an isolated server and needs no helper change. Say why the plan does not use it (the merge-back needs the conductor owner and the fake gh of the main HOME).

11. [Browser test allow rule] The run rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:81`) matches only when the command starts with `DASH_PORT=`. Write the throwaway HOME after it (`DASH_PORT=<port> HOME=<dir> DASH_NO_OPEN=1 node apps/dashboard/server.mjs`), not before it.

12. [Not verified] The intro length of 15275 today (step 13) needs a `node` run, which this review does not do. The budget assert is at `conductor-pure-conductor.test.mjs:172` (`< 15750`), and plans 4 and 1b may also add intro text. I also could not prove that the dashboard that owns the conductors (`ownsConductors()`) always holds the watcher lock (`holdsLock()`). If it does not, each merge-back gives the `lock` hold for ever.

13. [Roadmap] `docs/roadmap.md:42` still says "plans 2 to 4 are not written yet", and it names plan 1 under `.plans/` (the file is in `.plans/done/`). This is outside the plan's scope, but the run could update the line.

### Edge cases the plan should address

- A busy root lock when the merge-back job sets up its new suite worktree: no result and no event (blocking 3).
- A dashboard restart during a merge-back run, or while its request waits in `queued`: the request and the event are lost.
- A `stopped` merge-back run: nobody is told, and the drawer row is gone.
- Two ended sprints, or a merge-back request and an owner ▶ Run now, compete for the one waiting slot.
- A queued merge-back request of the same branch whose sha is now old (the tip moved).
- `force` with `peek` and no result: the PR body text claims that a run is going.
- A group whose chat project is gone when the job ends: `groupChatProj()` gives null and `addEvents(null, …)` throws. The plan's try/catch covers it; a test would prove it.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; the Breaking changes text about fake contexts is wrong)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done: `routes-sprints.test.mjs` and `routes-test-line.test.mjs` are missing)
- [x] Wiring & registration matches the code (`suiteNow` is in CTX at `server.mjs:525`; `addEvents` and `groupChatProj` are in CTX; no new import across features, so KNOWN_USES stays)
- [x] Scope stays inside the goal; no open decision is taken silently (the force access question is written down; A is implemented)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local API with no auth; 400 is covered; the no-event paths and a strong force-start check are missing)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all match `Bash(node .claude/scripts/check-slot.mjs *)` or `Bash(grep *)` with no deny match; but the list misses the two test files that break)

```
Update the plan at .plans/20261213-224917-merge-back-suite-hold.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add apps/dashboard/features/sprints/routes-sprints.test.mjs to Affected files and Breaking changes. Its fakeCtx() turns each missing SPRINTS_NEEDS key into a throwing never(k), so after 'suiteNow' joins SPRINTS_NEEDS every merge-back unit test that reaches openPr() throws. Give backCtx() a fake suiteNow ({ mergeBackRun: () => ({ off: true }), holdText }). Add unit cases there with a fake suiteNow: red hold with no PR POST, run hold, force (PR body line, forced field, one merge-back-forced event), bad force 400 with no git or gh call, and peek: true on force. Add its check-slot "one" line to How to verify. Remove the false sentence "a fake context ... still works" from Breaking changes. (evidence: apps/dashboard/features/sprints/routes-sprints.test.mjs:80, :424-439, :480)
2. Add apps/dashboard/features/test-line/routes-test-line.test.mjs to Affected files and Breaking changes. Its "full context" check asserts contextProblems(f.ctx, TEST_LINE_NEEDS) is [], and the fake ctx has no addEvents or groupChatProj. Add both fakes, add the two keys to the list at :70-71, and add its check-slot "one" line to How to verify. (evidence: apps/dashboard/features/test-line/routes-test-line.test.mjs:21-32, :61; apps/dashboard/core/router.mjs:52)
3. Make each end of a merge-back suite run visible. For a job with why 'merge-back', also send one sprint-suite event when the run ends stopped, and when ensureSuiteTree() gives busy (a busy root lock), with result 'stopped' and the fixed reason. Give it an eventLine() text that tells the owner and does not ask for a new merge-back run, and add that rule to the conductor intro. In the docs and the hold text, say that a restart drops a running or queued merge-back request. Add unit tests for the busy-root end and the stopped end. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:411, :250, :263-272, :470-486, :96)

SHOULD FIX:
1. Name the page harness change for mergeBackText(): add it to the object of sprintPage() in apps/dashboard/test/dashboard-page-helpers.mjs, or import it directly. Say that sprint-share.js imports mergeBackText from ./sprints.js. (evidence: apps/dashboard/test/dashboard-page-helpers.mjs:56-67; apps/dashboard/features/sprints/sprint-share.js:1)
2. In step 1, also move readOrEmpty() (setup's runner calls it), red() and by() to branch-suite-helpers.mjs. (evidence: apps/dashboard/features/test-line/branch-suite.test.mjs:99,110-113)
3. Align branch-suite-helpers.mjs (its exports and the calls.events shape) and the TEST_LINE_NEEDS change with plan 4, which creates the same file. (evidence: .plans/20261213-224917-suite-culprit-ticket.md lines 90, 118, step 11)
4. Give a forced walk whose peek finds no result a hold text that does not say "it runs now", because a forced walk starts no run. (evidence: plan step 10 and the Decision "A forced walk starts no suite run")
5. Make the E2E force check fail when a run starts: assert that the sprint/demo entry is unchanged (result red, same startedAt), that no suite worktree exists, and that there is no sprint-suite event. Do not only check that running is null.
6. Give the busy, lock and leftover holds an end: a conductor rule (run merge-back again at the next sprint-suite event of the group) or a second waiting slot for merge-back. Replace the sha of a queued request of the same branch when its tip moved. (evidence: apps/dashboard/features/conductor/conductor.mjs:399)
7. Make the example event line agree with step 13 (where the failed count goes). Fix "four suite texts" (the list has six). Put peek into the step 3 signature.
8. Say what the ▶ Run now button does on a merge-back row of the drawer: runNow() answers 404 for that branch. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:529)
9. In the Browser test, put the throwaway HOME after DASH_PORT= so that the run rule Bash(DASH_PORT=* node apps/dashboard/server.mjs*) matches. (evidence: .claude/scripts/auto-pipeline.sh:81)

ADD THESE EDGE CASES:
- A busy root lock during the first-time suite worktree setup of a merge-back job.
- A dashboard restart during a merge-back run, or while its request waits in queued.
- A stopped merge-back run.
- Two ended sprints, or a merge-back request and an owner Run now, competing for the one waiting slot.
- A queued merge-back request whose sha is now old.
- Force with peek and no result.
- A group chat project that is gone when the job ends (groupChatProj gives null).

Do not change anything the validation did not flag.
```

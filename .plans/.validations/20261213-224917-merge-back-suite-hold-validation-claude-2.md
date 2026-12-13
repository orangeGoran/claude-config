**Validation round:** 2

## Plan validation: 20261213-224917-merge-back-suite-hold.md

**Verdict:** APPROVE WITH CHANGES

Most of the round 1 fixes are correct when checked against the code: the `job.mergeBack` mark read at the end of `runJob()`, the queued `sha` in `startQueued()`, `peek` / `wait: 'none'`, the view fallback filter by `branchesOf()`, the `mergeBack` row field with the drawer change, the `TEST_LINE_NEEDS` / routes-test-line change, the `SPRINTS_NEEDS` / fake `suiteNow` change, and `addEvents(proj, list)` with `proj.stateDir`. One stated decision has no mechanism behind it. Two step texts would not run if taken literally.

### Blocking issues

1. [Edge cases / decision without a mechanism] Decision line 41 says: "The busy, lock and leftover holds end at the next `sprint-suite` event of the group, by the same conductor rule." No such event comes. Step 3 sends `sprint-suite` only for a job that has `mergeBack` set. In the `busy` case, the running job and the waiting request belong to other branches, and `mergeBackRun()` marks neither of them. In the `leftover` case, the job runs in an earlier dashboard. Inside the group, no other merge-back run can be waiting: one walk per group (`mergeBackBusy`, merge-back.mjs:54,74), and the walk stops at the first held repo (merge-back.mjs:139). The step 13 intro sentence also covers only `run merge-back` / `tell the owner` lines. The `busy` text ("run merge-back again later") does not match the existing "After a try again line" rule (conductor.mjs:399). So a `busy` or `leftover` hold stays until the owner acts, and the docs of step 16 would describe behaviour that does not exist. Evidence: branch-suite.mjs:441-452 (`startJob` frees `queued` with no event), :535-547 (busy and leftover paths), plan lines 41, 141, 151. Fix: pick one option and write it into the decision, step 3, step 13, step 16 and Tests:
   - (a) Keep a small `waiters` list in `branchSuite()`. A `busy` or `leftover` answer adds `{ project, sprint }`. At the next job end (the `finally` of `startJob()`), send one `sprint-suite` event to each waiter with a new value, for example `result: 'free'`, and a line that ends `(run merge-back)`. Add a unit test for it.
   - (b) Make the `busy` and `leftover` texts end with `try again`, so the existing "After a try again line, run merge-back once more; if it still says so, run it at the next event" rule covers them. Correct decision line 41 to match.
   (`lock` cannot happen in practice: merge-back first needs `ownsConductors()`, which is the watcher lock, as the round 1 log says for C-N12. It can stay as it is.)

### Non-blocking concerns

1. [Step 8 would throw if typed as written] The step says the fake `suiteNow` does `calls.suite.push(a)`. But the `calls` that `backCtx()` gives is the git call array of `branchCtx()` (routes-sprints.test.mjs:225, :246, :438). `calls.suite` is `undefined`, so the push throws a TypeError. `ctx.calls` (the fakeCtx object, :54) also has no `suite` key. `backCtx()` also passes `...rest` to `branchCtx()` (:424-425), so a new `answer` option must be destructured in `backCtx()`. Fix: "backCtx() destructures `suite = { off: true }` and gives back a new `suiteCalls` array". Name `ctx.calls.events` for the `merge-back-forced` check.
2. [Step 11 cross-reference] "the walk keeps the project object on each item, `it.p`" is true inside `walk()` (merge-back.mjs:110). But the walk gives `mergeBack()` the `res()` objects, which have no `p` (merge-back.mjs:186, :137-138). Fix: in `mergeBack()`, find the project with `projects.find((p) => p.name === r.project)` (`projects` is in scope, merge-back.mjs:70).
3. [Affected files vs step 10] The Affected files line for merge-back.mjs says "the suite check in `checks()`". Step 10 puts the check in `oneRepo()`, after `underLock()`; `checks()` only gives back `tip`. Make the line match step 10.
4. [Step 10 `forced` on a failed open] `openPr()` can give `failed('cannot open the PR')` (merge-back.mjs:231). As step 10 is written ("the result gets `forced: text`"), a failed repo could carry `forced`, and step 11 would then set `forced: true` on the body for a force that opened nothing. Set `forced` only when `openPr()` gives `result: 'opened'`.
5. [Step 3 sync vs async] Step 3 says "no await from here on", but it does not say whether `mergeBackRun()` is sync. Its model `runNow()` is async (branch-suite.mjs:527). Say "a sync function" (every read it needs, `loadState()`, is sync), or make step 10 `await` it.
6. [Step 4 sha timing] `startQueued()` today makes `j` with `sha: null` and sets it after an await (branch-suite.mjs:455-460). Say that `j.sha` is `q.sha` when `j` is made. Otherwise a `mergeBackRun()` that comes during the job's first await sees `job.sha !== tip` and queues a second run of the same tip.
7. [Step 5 "every end"] `runJob()` has two more early returns with no result and, under step 5, no event: no project (`if (!proj) return;`, branch-suite.mjs:389) and a failed claim (`updateState` false when the watcher lock is lost, :393). Name them as known gaps next to the restart drop, or send the `stopped` event there too.
8. [Step 6 `mergeBack: true` on any unlisted job row] Step 6 adds a row with `mergeBack: true` for every job or queued branch that the list does not have. That can be a `due` or owner job of a sprint that ended while it ran, with no merge-back mark. Use `mergeBack: !!(job.mergeBack || queued.mergeBack)` for such a row, or say why every unlisted row hides ▶ Run now (in fact `runNow()` gives 404 for any unlisted branch, so hiding the button is right; only the field name would be wrong).
9. [Tests for the drawer] Step 6 changes `drawer.js` `suiteHtml()` (drawer.js:85-98: no Run now on a `mergeBack` row). No unit test covers it, and the Browser test "What to compare" does not check the drawer row. Add one `suiteHtml()` case (dashboard-test-line.test.mjs already builds rows, :99), or one Browser test line.
10. [Intro budget shared with plan 4] Step 13 adds about 165 characters to the intro (15275 today, limit 15750, conductor-pure-conductor.test.mjs:172). Plan 4 also adds an intro sentence. Together they can come close to the limit. The plan that merges second must measure again; say so in step 13.
11. [Helper shape with plan 4] This plan's fake `addEvents` takes an option that replaces it and records `{ proj: proj.name, list }`. Plan 4 step 13 says only "records in `calls.events`; an option makes it throw" and does not give the record shape. The decision at line 46 says both plans use the same shape, but only this plan writes it down. This is a note for the plan-4 side; no change is needed here.
12. [Test constant] The tests use the sha `D`, but the helper move list has only `A`, `B` and `C` (branch-suite.test.mjs:20). Define `D` in the new test file, or add it to the helper.
13. [E2E wait] The "Not run" case needs to wait for the suite run to end before the second POST. Say how (`until()` on the `sprint-suite` event in the repo's events, or on the suite state file), so the test does not sleep.

### Edge cases the plan should address

- A `busy` or `leftover` hold with no later event (blocking 1): today it waits for the owner without saying so.
- A forced walk whose PR POST fails: no `forced` field, no `forced: true` body, no event (non-blocking 4).
- A merge-back call during the first await of a queued job (non-blocking 6): two runs of the same tip.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the `it.p` and `calls.suite` cross-references, non-blocking 1–2)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: routes-sprints fakeCtx/backCtx, routes-test-line needs test, dashboard-test-line rows, watcher-branch-suite)
- [x] Wiring & registration matches the code (`suiteNow` is in CTX, server.mjs:525; `addEvents` is in CTX, server.mjs:357; test-line entry in features/index.mjs:41)
- [ ] Scope stays inside the goal; no open decision is taken silently (decision 41 claims a mechanism that does not exist)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local API with no auth; 400 `bad force` covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (drawer.js change has no test, non-blocking 9)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38 and RUN_EXTRA_ALLOW, auto-pipeline.sh:81; Browser test server command matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`)

```
Update the plan at .plans/20261213-224917-merge-back-suite-hold.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the busy and leftover holds end. Decision line 41 says they end at the next sprint-suite event of the group, but only a job marked with mergeBack sends that event, and no marked job exists in those cases (one walk per group, merge-back.mjs:54,74; the walk stops at the first held repo, :139; startJob frees queued with no event, branch-suite.mjs:441-452). Pick one: (a) a waiters list in branchSuite(): busy/leftover adds { project, sprint }, and the next job end sends each waiter one sprint-suite event (new result value, line ends "(run merge-back)"), with a unit test; or (b) end the busy and leftover texts with "try again" so the existing "After a try again line" rule (conductor.mjs:399) covers them. Update decision 41, step 3, step 13, step 16 and the Tests to match.

SHOULD FIX:
1. Step 8: the calls of backCtx() is the git call array (routes-sprints.test.mjs:225,246), so calls.suite.push throws. Let backCtx() destructure a suite answer option and give back a new suiteCalls array; name ctx.calls.events for the merge-back-forced check.
2. Step 11: the walk results have no it.p (merge-back.mjs:137,186). Find the project with projects.find((p) => p.name === r.project) in mergeBack().
3. Affected files: change "the suite check in checks()" to match step 10 (the check is in oneRepo(); checks() only gives back tip).
4. Step 10: set forced only when openPr() gives result 'opened' (openPr can fail, merge-back.mjs:231).
5. Step 3: say that mergeBackRun() is sync, or make step 10 await it.
6. Step 4: set j.sha = q.sha when j is made in startQueued() (branch-suite.mjs:455), so a mergeBackRun() during the first await does not queue a second run of the same tip.
7. Step 5: name the early returns of runJob() with no event (no project, branch-suite.mjs:389; failed claim, :393) as known gaps, or send the stopped event there too.
8. Step 6: give mergeBack: !!(job.mergeBack || queued.mergeBack) on an added row, or say why every unlisted row is a merge-back row.
9. Add a suiteHtml() unit case for a mergeBack row with no Run now button, or a Browser test line for the drawer row.
10. Step 13: say that the plan that merges second (this plan or plan 4) measures the intro again against 15750.
11. Tests: define the sha D in branch-suite-merge-back.test.mjs or add it to the helper.
12. E2E "Not run": say how the test waits for the run to end (until() on the sprint-suite event or the suite state file).

ADD THESE EDGE CASES:
- A busy or leftover hold with no later event.
- A forced walk whose PR POST fails: no forced field, no forced: true, no event.
- A merge-back call during the first await of a queued job.

Do not change anything the validation did not flag.
```

.plans/.validations/20261213-224917-merge-back-suite-hold-validation-claude-2.md

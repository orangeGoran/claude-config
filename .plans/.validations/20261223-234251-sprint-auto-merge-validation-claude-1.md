**Validation round:** 1

## Plan validation: 20261223-234251-sprint-auto-merge.md

**Verdict:** NEEDS REWORK

The design is sound and stays inside the owner's rules (c), (h) and Q4. Four gaps must be closed first: one breaks the button in a dashboard with no watcher lock, two let a PR merge that the plan's own rules hold, and one makes a listed test fail.

### Blocking issues

- [Edge cases / wiring] The route `set()` of step 8 always calls `ctx.addEvents()` and `ctx.notifyMac()` for a real change. Both call `fence()`, which throws `LOST_LOCK` when this server does not hold the watcher lock — `apps/dashboard/features/watcher/watcher-notify.mjs:32`, `:90-92`, `:164-167`. The plan itself says that the route can run in a dashboard with no watcher lock (Reference implementation, first deviation). — There the setting file is written, then the call throws, and the server answers 500 (`apps/dashboard/server.mjs:714-715`): the setting is on, the page shows an error, and there is no event and no notification, against "Each change gives a Mac notification and an event, so no change is silent". The Browser test runs with the watcher off, so each click fails there too. — Fix: do not call them in the route without the lock. Either the watcher step reports a changed setting (it compares the setting files with its own record), or the route guards the calls with `ctx.holdsLock()` and a `try`, as `sprintDeadline` does (`features/sprints/routes.mjs:450-455`), and the plan states what happens with no lock. Add a unit test with a throwing `fence`.
- [Safety: "green checks"] `prHold()` reads `checks.passed` of `prDetail()`, but `prDetail()` counts `NEUTRAL` and `SKIPPED` as passed — `apps/dashboard/features/pr/routes.mjs:247` — and removes `statusCheckRollup` from its answer (`:251`). — A PR whose checks were all skipped (for example a workflow that skips drafts and does not run on `ready_for_review`) has `passed >= 1`, so it merges with no check that really ran. This breaks the plan's own decision "No checks is not green" and rule (c). The plan also says that `prDetail()` does not change, so the merge step cannot see the difference. — Fix: get the number of checks with the conclusion `SUCCESS` (a new additive field of `prDetail().checks`, for example `succeeded`, or an own read) and hold when it is 0. Add a test with only skipped checks.
- [Safety: "Not known means no merge"] When `gh pr view` fails, `prDetail()` falls back to `prViewRest()` (`features/pr/routes.mjs:239`), and there a failed read of the check runs, the statuses or the reviews becomes an empty list — `features/pr/routes.mjs:219`, used at `:221` and `:231`. — An unread review list gives no `CHANGES_REQUESTED`, and `mergeStateStatus: CLEAN` does not cover it in a repo that requires no review. An unread check list next to one good status looks green. The merge then goes on a read that failed. — Fix: the merge step must know that a part was not read. For example `prDetail()` gives an additive `partial: true` when one of these reads failed, and `prHold()` holds with "cannot read the checks or the reviews". Add a test. List the changed `prDetail()` in Affected files, Wiring and Breaking changes (consumers: the `/api/pr` row and the PR tab; an extra field does not break them).
- [Wiring] `KNOWN_USES` needs a second pair. Step 22 writes `features/sprints/watcher-auto-merge.test.mjs` with the watcher harness, so it imports the `watcher` feature. The scan covers test files too, and each sibling has its own pair — `apps/dashboard/test/features.test.mjs:200-202`, assert at `:271`. — The plan lists only the pair of `auto-merge-sync.mjs` (Wiring row 6, step 17), so `features.test.mjs` and the full suite fail with `features/sprints/watcher-auto-merge.test.mjs imports watcher`. Step 17 runs that file before step 22 writes the test, so the run sees it late. — Fix: add `'features/sprints/watcher-auto-merge.test.mjs': ['watcher']` in step 22 (the test also fails on a pair that is not used yet) and run `features.test.mjs` again there.

### Non-blocking concerns

- [Race] Step 13 lists `isOn()`, the sprint status, Pause all and `ctx.fence()` before the second `prDetail()` read. That read is async and takes seconds, so an owner who switches the setting off during it still gets the merge. — Do the read first, then the synchronous checks, then `prAction()` with no `await` between.
- [Race] "With nothing between" is not fully true: `runPrAction()` runs `stackHold()` (one or more `gh` calls) before `gh pr merge` — `features/pr/routes.mjs:404-410`. `--match-head-commit` protects the head, not the base, so a PR that somebody moves to `main` in these seconds would merge into `main`. — Say this limit in the plan, or check the base again as near to the merge as possible.
- [Discrepancy] "A PR that is behind … waits" is true only for a repo with a strict branch rule: step 4 reads only `mergeStateStatus`, and GitHub gives `BEHIND` only there. After the first merge, the next PR can merge with checks that ran on the old sprint branch. `prDetail()` has `behindBy` (`features/pr/routes.mjs:253-256`). — Hold when `behindBy` is over 0 or null, or correct the sentence. With the hold, say what updates a PR after the daily merge of the base (the PR update runs only after a PR merge).
- [Open question] Step 2 holds a `q<n>` line with no issue URL, and step 3 looks only at items that `questionsState()` gives. A `q<n>` line with a URL and no matching item passes both. A ticket whose sub-issue list gave HTTP 404 with no earlier rows counts as a good empty read — `apps/dashboard/routes/gh-lists.mjs:223-226`. — Hold when a question URL of the report has no item.
- [Stuck hold] `hasOwnerQuestions(report)` reads `## Questions` of the run report. In "to PR" mode a Needs you question stays there (`.claude/skills/skill-auto-pipeline/needs-decision.md:9`), and the owner answers with a tick in the PR body, so the report never changes. Such a PR never merges by itself, also after the answer. It is the safe side, but the card text must say "merge it yourself", or the PR body must decide.
- [Same case] A `q<n>` line with the result `in the PR body (no ticket)` never gets a URL (`.claude/skills/skill-6-finish/SKILL.md`, Part 2 item 1), so its PR waits for the owner for ever. Give this reason its own clear text.
- [Contradiction] Contracts say that `auto-merge/<name>.json` is "written only by the route", and a deviation says that the route and the watcher never write the same file. But step 10 (the watcher) and step 16 (propose) delete it. Correct both sentences.
- [Decision not listed] The merge uses `deleteBranch: true` (step 13). Add it to "Decisions taken for the owner".
- [Signature] `prUpdateBusy(proj, slug, plan, now)` is async and takes four arguments — `features/watcher/watcher-pr-update.mjs:70`. Step 11 writes `prUpdateBusy()` false; without the `await` the promise is always true and no PR is ever read. Name the call in full.
- [Name check] Steps 7 and 8: `ctx.safeName()` accepts `..` (`server.mjs:503`). The sibling routes use `safeSprintName()` of `./sprints.mjs`. Use it, and the `safeName` key is not needed.
- [Size budget] The intro test allows less than 17,850 characters (`features/conductor/conductor-pure-conductor.test.mjs:217`), with `MESSAGE_MAX` 18,000 (`conductor.mjs:19`). The plan does not say how much is free, and I did not measure it. Give the measured size, or a rule for the case that the sentence does not fit.
- [Test placement] The test that no file in `bin/` and no intro text names the route has no file. Put it in `conductor-pure-conductor.test.mjs`: in a sprints test it needs one more `KNOWN_USES` pair.
- [Browser test command] The run's allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:83`). A start command that begins with `DASH_CLAUDE_DIR=` does not match. Write the full command with `DASH_PORT=` first.
- [Docs] `DASH_AUTO_MERGE_RECHECK_MS` is a new env value: add it to the "Environment" section of `docs/plans-dashboard.md`, or say that it is only for tests. The comments "thirteen" and "fourteen rows" in `features/sprints/routes.mjs:1` and `:46` change too.

### Edge cases the plan should address

- Only skipped or neutral checks — the PR looks green with no real check.
- A partly failed GitHub read (GraphQL refused, REST used) — a requested change or a red check is not seen.
- The setting goes off, the sprint is paused or the lock is lost during the second PR read — the merge must not start.
- A click in a dashboard with no watcher lock — the page must get a clear answer.
- A sprint with a branch and errors in its file — `able` is false, but it is not a sprint on the base branch; the card needs its own text, and a setting that is on must still be possible to switch off.
- A question issue that is in the run report but not in the ticket read — it counts as open.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (one deviation contradicts steps 10 and 16)
- [ ] Breaking changes for changed symbols listed (`prDetail()` must change or get a sibling read)
- [ ] Wiring & registration matches the code (one `KNOWN_USES` pair is missing)
- [x] Scope stays inside the goal; no open decision is taken silently (`deleteBranch` should be listed)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the browser test start command must begin with `DASH_PORT=`)
- [x] Release note step present

Not verified: the free space in the conductor intro (needs a run of `introText()`), and how GitHub reports checks right after `gh pr ready` (needs a live PR).

```
Update the plan at .plans/20261223-234251-sprint-auto-merge.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 8, do not call ctx.addEvents() and ctx.notifyMac() without the watcher lock: both throw LOST_LOCK there, so the route answers 500 after it saved the setting. Let the watcher step report the change, or guard with ctx.holdsLock() and a try, and state what happens with no lock. Add a unit test. (evidence: apps/dashboard/features/watcher/watcher-notify.mjs:32, :92, :167; apps/dashboard/features/sprints/routes.mjs:450)
2. Hold a PR that has no check with the conclusion SUCCESS: prDetail() counts SKIPPED and NEUTRAL as passed and drops statusCheckRollup. Add an additive field or an own read, and a test with only skipped checks. (evidence: apps/dashboard/features/pr/routes.mjs:247, :251)
3. Hold a PR when a part of its read failed: the REST fallback of prDetail() turns a failed read of checks, statuses or reviews into an empty list. Add an additive "partial" mark, a hold reason and a test, and list the prDetail() change in Affected files, Wiring and Breaking changes. (evidence: apps/dashboard/features/pr/routes.mjs:219-231, :239)
4. Add 'features/sprints/watcher-auto-merge.test.mjs': ['watcher'] to KNOWN_USES in step 22 and run features.test.mjs again there. (evidence: apps/dashboard/test/features.test.mjs:200-202, :271)

SHOULD FIX:
1. In step 13, do the second prDetail() read first, then the synchronous checks (isOn, sprint status, Pause all, fence), then prAction() with no await between. State that stackHold() still runs before gh pr merge and that the base is not protected in that time. (evidence: apps/dashboard/features/pr/routes.mjs:404-410)
2. Make "a PR that is behind waits" true with behindBy, or correct the sentence. (evidence: apps/dashboard/features/pr/routes.mjs:253-256)
3. Hold when a question URL of the run report has no item in questionsState(). (evidence: apps/dashboard/routes/gh-lists.mjs:223-226)
4. Give the holds that never clear by themselves (## Questions in the report, a q<n> line with no ticket) a text that tells the owner to merge by hand. (evidence: .claude/skills/skill-auto-pipeline/needs-decision.md:9)
5. Correct "written only by the route" and the first deviation: the watcher step and propose delete the setting file.
6. Add deleteBranch: true to "Decisions taken for the owner".
7. Write the call as await prUpdateBusy(proj, slug, plan, now). (evidence: apps/dashboard/features/watcher/watcher-pr-update.mjs:70)
8. Check the sprint name with safeSprintName(), not ctx.safeName(). (evidence: apps/dashboard/server.mjs:503)
9. Give the measured size of the conductor intro against its limit of 17,850. (evidence: apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:217)
10. Name the file of the "no dash command" test, write the browser test start command with DASH_PORT= first, and cover DASH_AUTO_MERGE_RECHECK_MS and the row counts in the comments of routes.mjs. (evidence: .claude/scripts/auto-pipeline.sh:83; apps/dashboard/features/sprints/routes.mjs:1, :46)

ADD THESE EDGE CASES:
- Only skipped or neutral checks.
- A partly failed GitHub read.
- The setting goes off, the sprint is paused or the lock is lost during the second PR read.
- A click in a dashboard with no watcher lock.
- A sprint with a branch and file errors: its own card text, and switching off still works.
- A question issue that is in the run report but not in the ticket read.

Do not change anything the validation did not flag.
```

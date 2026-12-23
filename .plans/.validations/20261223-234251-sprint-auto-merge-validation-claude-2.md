**Validation round:** 2

## Plan validation: 20261223-234251-sprint-auto-merge.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan and agree with the code. One new blocking gap: the check rule of step 4 counts superseded check runs. It fails safe (no wrong merge), but it can stop the merge of almost every pipeline PR.

### Blocking issues
- [Edge case: superseded check runs] Step 4 holds on "a failed check" and says that an unknown state counts as failed, over every entry of `statusCheckRollup`. It has no rule for two runs of the same check on one head commit. — `.github/workflows/decision-sheet.yml:26` runs on `edited`, `synchronize` and `ready_for_review`, `:27` includes `sprint/**`, and `:31-33` cancels the older run; `:63` fails while a box is open. `.claude/skills/skill-6-finish/SKILL.md` Part 4 items 6 and 7 push the branch and then edit the PR body, so the second event can cancel the run of the first one on the same commit. — After that, the head commit has an old `CANCELLED` (or, after the owner ticks a box, an old `FAILURE`) run next to the new `SUCCESS` run. An old run on the same commit never changes, so the PR would show "failed check: Decision Sheet" until a new push, and step 5 ("all boxes ticked passes") could not lead to a merge. Not verified within the review limits: that the raw `gh pr view --json statusCheckRollup` answer keeps both runs. I expect it from general knowledge of `gh` (`gh pr checks` has its own step that removes repeated runs); reading the JSON of one real PR whose box was ticked later would prove it. — Fix: before the check reasons, keep only the newest entry per check: CheckRun by `workflowName` + `name` with the latest `startedAt`, StatusContext by `context`. A newest run that is queued or running still holds. When the order cannot be known (no good time), keep the worse result. Add unit cases for old `FAILURE` + new `SUCCESS`, old `CANCELLED` + new `SUCCESS`, old `SUCCESS` + new `FAILURE`, and old `SUCCESS` + new running. `prDetail()` (`apps/dashboard/features/pr/routes.mjs:243-250`) counts in the same way: name it in the report as a sibling, and do not change it in this plan.

### Non-blocking concerns
- [Hold that does not clear] Step 3 holds when `state.full` is true. — `questionsState()` sets `full` for the whole group when any one project has more than 20 tickets (`apps/dashboard/routes/gh-lists.mjs:281-284`, `apps/dashboard/server.mjs:349`). The count holds the tickets of every active plan and of each plan merged in the last 14 days (`features/checklist/questions.mjs:244-250`, `server.mjs:348`). — One busy project would turn off the automatic merge for every project of the group. Hold only when a ticket of this plan is not in the first `QUESTION_TICKETS_MAX` entries of `ticketsToRead()` for its own project, or has no good read. The items of a ticket inside that list are complete.
- [q line parse] Step 2 holds on a `- q<n>:` line "with no GitHub URL". — The line is `- q<n>: <item text> | <result>`, and the item text is free text (`skill-6-finish/SKILL.md:29`, `:85`). — A URL inside the item text would hide a result such as `failed (...)` or `in the PR body (no ticket)`. Read only the part after the last ` | `, in `localHold()` and in `questionUrls()`, and add a test with a URL in the item text.
- [Order of the reset] Step 19 calls `drop()` "when `sprintPropose()` saves a proposal". — `features/sprints/routes.mjs:407-415` writes the file and then answers. — When the unlink fails or the server stops after the write, the new sprint keeps the old setting, and Confirm makes it active with the setting on. Call `drop()` after all checks and before the write, and refuse the proposal when it fails with an error other than ENOENT.
- [Cleanup only with a state] Step 11 removes the setting of a sprint that is over, but `tick()` runs only inside `if (st)`. — `features/watcher/watcher.mjs:756-757` builds `st` only while some group needs it (`needsState()`, `features/sprints/routes.mjs:682-685`). — After the last active sprint ends, the file can stay. When the owner sets that sprint back to active with ✎ Edit, the setting is on again. Do the cleanup and the report of a changed setting outside `if (st)`, or say in the plan that the file can stay until the next state build.
- [Source of the report and plan text] Steps 2 and 5 use `report` and `planText`, but no step says where `step()` reads them. — `run.content` is not enumerable (`features/plans/project-plans.mjs:229-231`), and the state is older than the tick's other awaited work. The state projects also have no `autoRunsDir` (`routes/project-state.mjs:31-65`). — Say that the step reads `<autoRunsDir>/<plan>.md` and the plan file fresh, through the registry project of `ctx.allProjects()` (as `projectFor()` in `po-review-sync.mjs:143`), and that a failed read holds.
- [Contract] "each sprint of `GET /api/ledger` gets `autoMerge`" does not cover the `missing` entries, which are a separate literal (`features/sprints/routes.mjs:349-351`). — Give them `autoMerge: null`, or say that they have no such field and that `autoMergeHtml()` gives nothing for them.
- [Not verified] GitHub's `merge_commit_sha` for a PR that it closes as merged after `POST /merges`. — `stackHold()` compares that value for each stacked child (`features/pr/routes.mjs:374-380`). — When GitHub gives null, the children of an automatically merged parent stay held. Add this to the Open item about the first real merge.

### Edge cases the plan should address
- Two runs of one check on the same head commit (see the blocking issue).
- An earlier PR of the saved merge order that is not in the PR list (older than the newest 200, or another repo of the group) — the plan says "not known means no merge", but step 12 speaks only of a PR that is open.
- `statusCheckRollup` is null for a commit with no checks — step 4 would say "cannot read the PR" in place of "no check".
- `holdPrLock()` gives null when the lock is taken — step 13 should name it, so that the `finally` does not call null.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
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
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261223-234251-sprint-auto-merge.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 4, keep only the newest entry per check before the check reasons: CheckRun by workflowName + name with the latest startedAt, StatusContext by context. A newest run that is queued or running holds. When the order is not known, keep the worse result. Add unit cases: old FAILURE + new SUCCESS passes, old CANCELLED + new SUCCESS passes, old SUCCESS + new FAILURE holds, old SUCCESS + new running holds. Name prDetail() in the report as a sibling with the same count; do not change it. (evidence: .github/workflows/decision-sheet.yml:26-33 and :63, apps/dashboard/features/pr/routes.mjs:243-250)

SHOULD FIX:
1. In step 3, replace the group-wide state.full hold: hold only when a ticket of this plan is outside the first QUESTION_TICKETS_MAX entries of ticketsToRead() for its project, or has no good read. (evidence: apps/dashboard/routes/gh-lists.mjs:281-284, apps/dashboard/server.mjs:348-349)
2. In step 2, read the result and the URL of a q<n> line only from the part after the last " | ", and test an item text that holds a URL. (evidence: .claude/skills/skill-6-finish/SKILL.md:29)
3. In step 19, call drop() after the checks and before the write of the proposal, and refuse the proposal when drop() fails. (evidence: apps/dashboard/features/sprints/routes.mjs:407-415)
4. Do the cleanup and the report of a changed setting outside "if (st)", or state that the file can stay until the next state build. (evidence: apps/dashboard/features/watcher/watcher.mjs:756-757)
5. Say where step() reads the run report and the plan text: fresh from disk through the registry project; a failed read holds. (evidence: apps/dashboard/features/plans/project-plans.mjs:229-231, apps/dashboard/routes/project-state.mjs:31-65)
6. Say what autoMerge is for a "missing" sprint entry. (evidence: apps/dashboard/features/sprints/routes.mjs:349-351)
7. Add to the Open item about the first real merge: check merge_commit_sha of the merged PR, because stackHold() needs it for stacked PRs. (evidence: apps/dashboard/features/pr/routes.mjs:374-380)

ADD THESE EDGE CASES:
- An earlier PR of the merge order that is not in the PR list: the later PR waits with that reason.
- statusCheckRollup is null: the reason is "no check", not "cannot read the PR".
- holdPrLock() gives null: the PR waits for the next tick, and nothing is released.

Do not change anything the validation did not flag.
```

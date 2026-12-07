## Plan validation (codex): 20261207-205558-plan-base-drives-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Validation] The proposed parser treats an invalid `Base:` value such as `-x` as missing and defaults to the repo base. It can therefore run a plan on the wrong branch, contrary to D2. The reference `planBase()` also returns no match for that value. — `.plans/20261207-205558-plan-base-drives-run.md:73`, `:90`; `apps/dashboard/server.mjs:382` — Distinguish an absent header from a present but malformed value, and refuse the latter. Test malformed values and trailing text.
- [Run state] `plan-lanes.mjs` obtains a run’s base from the current plan text, while the plan says the report records the base actually used because the plan can change. Step 6 changes ref resolution but does not make lanes use the recorded base. A changed plan can make normal `--status` and lane checks assess a run against the wrong branch. — `skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:316`; `.plans/20261207-205558-plan-base-drives-run.md:27`, `:78` — Use the report base for an existing run, with the documented fallback for old reports, and test a plan whose header changes after launch.
- [Cleanup] Step 5 changes only the landed lookup. Cleanup still uses `git branch -d`, which checks whether the branch is merged into its upstream or current branch, rather than the report’s sprint base; it also runs after removing the worktree. A sprint run can therefore lose its worktree and then fail cleanup even when its branch is merged into the sprint base. — `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:771`, `:798`; `.plans/20261207-205558-plan-base-drives-run.md:77` — Define and test a safe cleanup check against the recorded base before removing the worktree, including the project’s squash-merge workflow.
- [Integration] The launcher commit adds a commit before the pipeline starts, including in verify mode, which promises that nothing is committed. It also conflicts with the pipeline’s one-commit contract; the plan does not update that contract or account for resume and decision-sheet behavior. — `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:23`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:24`, `:266`; `.plans/20261207-205558-plan-base-drives-run.md:76` — Specify how each mode and resume distinguish the launcher commit from the plan commit, update the affected contracts and consumers, and test those paths.
- [Data safety] The launcher checks out the active plan from the repo base without handling an existing `.plans/done/<slug>.md` on the sprint base. A retry or stale active plan can then run and later move over a completed plan. — `.plans/20261207-205558-plan-base-drives-run.md:76`; `skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:384` — Refuse a launch when that plan is already done on the selected base, and test it.
- [Rules] The plan schedules only individual test files, although the repository requires logic-change tests to run with `npm test`. — `AGENTS.md:14`; `.plans/20261207-205558-plan-base-drives-run.md:119` — Add the prescribed full-test command, `node .claude/scripts/check-slot.mjs full`, to verification.
- [Docs] The proposed documentation addition leaves “Sprints run on the base branch only” in place, contradicting the new supported behavior. — `docs/plans-dashboard.md:847`; `.plans/20261207-205558-plan-base-drives-run.md:80` — Update that existing statement as well.

### Non-blocking concerns

- [Reference behavior] `refOf()` prefers a local sprint branch even when its remote-tracking ref is newer. Lane and shipped-state results can consequently be stale after a fetch. — `.plans/20261207-205558-plan-base-drives-run.md:78` — Define which ref is authoritative and test a stale local branch.
- [Dashboard] Reading the worktree’s plan header for the no-PR view can disagree with the run’s recorded base if the header is edited. — `.plans/20261207-205558-plan-base-drives-run.md:79` — Prefer the report’s base for an existing run and test an edited or moved plan.
- [Failure handling] A failed fetch is reported as a missing sprint branch even when the cause is network or authentication failure. — `.plans/20261207-205558-plan-base-drives-run.md:26` — Give an accurate failure message and preserve enough diagnostic context without exposing secrets.

### Edge cases the plan should address

- A present but empty, malformed or duplicate `Base:` header — distinguish invalid input from an absent header.
- A sprint branch without a configured remote-tracking ref — ensure the fetch creates the ref used by the worktree and later readers.
- Failure to create the launcher commit, including missing Git identity — avoid leaving an unexplained worktree or branch that blocks a retry.
- A sprint run resumed after the plan header changes or moves — continue to use its recorded base.
- A sprint branch that advances after launch, and a squash-merged run — check status and cleanup against the correct current base.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [ ] Docs: current state only respected
- [ ] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-205558-plan-base-drives-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Distinguish an absent Base header from a present malformed value; refuse malformed values instead of defaulting to the repo base. Add malformed-value and trailing-text tests. (evidence: .plans/20261207-205558-plan-base-drives-run.md:73, :90; apps/dashboard/server.mjs:382)
2. Make plan-lanes use the run report’s recorded base for an existing run, with a fallback for old reports, and test a plan header changed after launch. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:316; .plans/20261207-205558-plan-base-drives-run.md:27, :78)
3. Define and test safe cleanup against the recorded base before worktree removal, including a squash-merged sprint run; changing the landed lookup alone does not change git branch -d behavior. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:771, :798; .plans/20261207-205558-plan-base-drives-run.md:77)
4. Reconcile the launcher commit with verify mode, the one-commit contract, resume and decision-sheet behavior. Update affected contracts and consumers, and add tests for those paths. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:23; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:24, :266; .plans/20261207-205558-plan-base-drives-run.md:76)
5. Refuse a launch when the selected base already has the plan in .plans/done/, and test that case. (evidence: .plans/20261207-205558-plan-base-drives-run.md:76; skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:384)
6. Add the prescribed full-test command, node .claude/scripts/check-slot.mjs full, to verification. (evidence: AGENTS.md:14; .plans/20261207-205558-plan-base-drives-run.md:119)
7. Update the existing statement that sprints run only on the base branch. (evidence: docs/plans-dashboard.md:847; .plans/20261207-205558-plan-base-drives-run.md:80)

SHOULD FIX:
1. Define the authoritative ref when a local sprint branch is stale relative to its remote-tracking ref, and test it. (evidence: .plans/20261207-205558-plan-base-drives-run.md:78)
2. Use the recorded run base for the dashboard no-PR view, and test an edited or moved plan. (evidence: .plans/20261207-205558-plan-base-drives-run.md:79)
3. Report fetch failures accurately without exposing secrets. (evidence: .plans/20261207-205558-plan-base-drives-run.md:26)

ADD THESE EDGE CASES:
- Present but empty, malformed or duplicate Base headers.
- A sprint branch without a configured remote-tracking ref.
- Launcher commit failure, including missing Git identity, and safe retry.
- Resume after the plan header changes or moves.
- A sprint branch that advances after launch and a squash-merged run.

Do not change anything the validation did not flag.
```
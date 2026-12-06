**Validation round:** 3

## Plan validation: 20261206-151536-handoff-default.md

**Verdict:** APPROVE WITH CHANGES

Checked against `origin/auto/20261205-220702-smart-re-runs` (plan 2, PR #66), because the plan is written against main after that merge. This round's alignment with the skill-5-ship text is correct: every quote and step about Step 2, the two `(a pilot run: …)` clauses in Step 3, Step 3.6 and plan 2's ship test matches the branch exactly. One new blocking item: the plan tells the run to delete two files with a command that headless runs in this repo have been refused.

### Blocking issues

- [Commands / allow rules] Step 10 tells the run to delete `scripts/handoff-pilot.mjs` and `test/handoff-pilot.test.mjs` with `git rm`. No allow rule matches `git rm`. — `.claude/settings.json:4-49` has no `git rm` rule. `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh:71` has none. The fixed rules of `write_run_settings()` (branch template lines 323-333: `git add`, `git commit`, `git restore`, `git mv`, `git rev-parse`, `git hash-object`, `mkdir`) have none. A past run in this repo shows the result: `.plans/auto-runs/20261203-150721-remove-pr-feedback-module.log` has `git rm -q -r skills/bootstrap-project/templates/modules/pr-feedback` → `"This command requires approval","is_error":true`. In that same run, a plain `rm -r <path>` then succeeded. — Why it breaks: headless runs refuse commands that need approval. The run can stop as BLOCKED, or lose a turn on a workaround. The "pilot parts gone" test then fails while `scripts/handoff-pilot.mjs` still exists. `.claude/settings.local.json` was not read and could hold a rule. — Fix: in step 10, delete the files with a bare `rm scripts/handoff-pilot.mjs` and `rm test/handoff-pilot.test.mjs` (this worked in the 20261203 run). The Commit phase then stages each deletion by path with `git add <path>`. Drop the word `git rm`.

### Non-blocking concerns

- [Breaking changes / docs] `.claude/bootstrap.json` `stack.extraCommands` still has the row `"Handoff pilot (snapshot, arms, guard, measure, compare, cleanup, night)"` / `node scripts/handoff-pilot.mjs <command>` (branch `.claude/bootstrap.json:139-143`). `render.mjs:590` builds the AGENTS.md Commands rows from that list. So the owner's bootstrap upgrade (step 15) adds the AGENTS.md row back, and that row names a deleted script. A headless run cannot write under `.claude/` (see the 20261203 run report, line 126). — Suggestion: add an owner item to step 15's Open points: remove that `extraCommands` entry from `.claude/bootstrap.json` before or during the bootstrap upgrade. Name `.claude/bootstrap.json` under Affected files as an owner step.
- [Wiring] Step 3 adds three functions (`handoff_cuts`, `next_fresh_phase`, `fresh_args`). The Wiring & registration table (plan lines 104-105) and the Affected files line for `auto-pipeline.sh` (plan line 84) name only two. — Suggestion: add `handoff_cuts()` (declared in `auto-pipeline.sh`, used by `start_session()` and `next_fresh_phase()`).
- [Estimates] The goal example says "Session 2 starts at about 30k context, not 320k" (plan line 20). No command or pilot number gives this value. — Suggestion: label it as an illustration, or cite a pilot measurement.
- [Edge / dashboard chat] The plan chat continues "the run's latest session" (`apps/dashboard/server.mjs:6457-6458`). With three sessions per run, check that the latest session is the compacted session 3, not one of the copies. Not verified here: I read only the comment, not the session pick code.

### Edge cases the plan should address

- A run in which `git rm` (or any delete) is refused partway, so only one of the two files is gone. — The test "pilot parts gone" and `npm test` must still give a clear failure, not a pass. Step 10 with bare `rm` per file avoids this case.
- Resume with `AUTO_PIPELINE_FRESH_SESSIONS=0` of a run that stopped at a cut (`TESTED` with a handoff file). — `fresh_args` prints nothing, so no `--handoff` is passed. The single session continues from the report. Say this in the contracts.md bullet, so an owner knows that the opt-out also ignores the handoff file on a resume.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked on the plan 2 branch: the skill-5-ship Step 2 "Pinned base (handoff pilot)" paragraph (line 74); both `(a pilot run: …)` clauses and the `--is-ancestor` search (line 141); Step 3.6 (lines 176-178). Also the `QA_RUN_SLUG` sentence of skill-3-test (line 129), the skill-auto-pipeline argument-hint, Step 0, the hard rule, `## Handoff pilot` and the Report protocol sentence. Also every launcher block of step 1. In plan 2's test at line 2214, `'`<sha>..HEAD`'` is in the wanted list. The pilot test block runs from line 4069 to the end of the file, and `sleepMs` is at line 4071. Lesson 28, the contracts.md compaction bullet (line 61), the roadmap line 37 and the parent item 4 are all as quoted.
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the `.claude/bootstrap.json` `extraCommands` row is missing (non-blocking above)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): `handoff_cuts()` is missing from the table
- [x] Scope stays inside the goal; no open decision is taken silently (the parent's only open decision stays open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: N/A, no endpoint
- [x] Restart after dashboard changes respected (no file under `apps/dashboard/`)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: the How to verify commands themselves pass this check (`node --test*`, `grep *`, `node .claude/scripts/changelog-validate.mjs*`, `npm test*` in `.claude/settings.json:25-44`, and no deny rule matches them). But step 10's `git rm` has no allow rule (blocking above).

```
Update the plan at .plans/20261206-151536-handoff-default.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 10, delete scripts/handoff-pilot.mjs and test/handoff-pilot.test.mjs with bare `rm <path>` commands (one per file), not with `git rm`: no allow rule matches `git rm` (.claude/settings.json allow list, RUN_EXTRA_ALLOW in .claude/scripts/auto-pipeline.sh:71, the fixed rules of write_run_settings()), and run 20261203-150721-remove-pr-feedback-module was refused on `git rm` ("This command requires approval") but succeeded with `rm -r`. Say that the Commit phase stages each deletion by path with `git add <path>`. (evidence: .plans/auto-runs/20261203-150721-remove-pr-feedback-module.log; plan line 132)

SHOULD FIX:
1. Add an owner item to step 15 (Open points) and to Affected files: remove the "Handoff pilot (snapshot, arms, guard, measure, compare, cleanup, night)" entry from `.claude/bootstrap.json` stack.extraCommands before or during the bootstrap upgrade. render.mjs:590 builds the AGENTS.md Commands rows from it, so the upgrade would add the deleted row back. A headless run cannot write .claude/. (evidence: origin/auto/20261205-220702-smart-re-runs:.claude/bootstrap.json:139-143)
2. Add handoff_cuts() to the Wiring & registration table and to the auto-pipeline.sh line of Affected files (declared in auto-pipeline.sh, used by start_session() and next_fresh_phase()). (evidence: plan lines 84, 104-105, 123)
3. Mark the "about 30k context" value in the goal example as an illustration, or cite a measured pilot value. (evidence: plan line 20)

ADD THESE EDGE CASES:
- A resume with AUTO_PIPELINE_FRESH_SESSIONS=0 of a run at a cut status: no --handoff is passed and the single session reads the report only. Say this in the contracts.md bullet of step 12.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

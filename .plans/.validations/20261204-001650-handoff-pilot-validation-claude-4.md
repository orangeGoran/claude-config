**Validation round:** 4

## Plan validation: 20261204-001650-handoff-pilot.md

**Verdict:** APPROVE WITH CHANGES

The round 3 fixes hold against the code. Every `BLOCKED: pilot …` status is final in every mode (`auto-pipeline.sh:147-155`). `mark_ended_if_unfinished` reads the report Mode (`:186-194`), and the Mode stays `pr`, so no new mode is needed. The checkpoint after the Step 3.5 block (`skill-5-ship/SKILL.md:162-164`) is outside every `@@IF@@` block. The exact-path denies do not cover the attempt folders, which `write_run_settings` allows under `Edit(//<repo>/.plans/auto-runs/**)` (`:320-321`). The cited lines `server.mjs:547` and `:1605` are correct. Two new defects remain. Both come from the round 3 rewrite: the retry from the snapshot, and the offline arm 0.

### Blocking issues

- [Discrepancy / retry] Step 7 builds each attempt with `git -C <run worktree> worktree add -b auto/<slug>-pilot-<a|b> … HEAD`. That is the live HEAD of the original run worktree, not the head that the snapshot recorded. Evidence: plan line 95, and the manifest `head` per repo in Contracts, plan line 46. Step 12 (plan line 100) promises a retry `A2` "from `snapshot/` … also after arm 0 ran". Arm 0 always moves the original HEAD: it makes the plan commit, the pinned-base merge and maybe a checks commit. After `--cleanup <slug>`, the run worktree is also gone (`auto-pipeline.sh:705-731`). So a retry after arm 0 builds from the wrong commit, and the staged and unstaged patches then do not apply or the faithfulness check fails. After a cleanup, `git -C` fails. Either way the promised retry cannot work. Fix: in step 7, run `git -C <repo> worktree add -b … <path> <manifest head>` (the recorded sha), and check out each submodule at its recorded commit from the snapshot, as already planned. In the `retry` test (plan line 122), make "the original changed" include a new commit on the run branch.
- [Wiring / dry run] `run-arm 0 --offline` (plan line 99) promises "the arm A/B isolation". But step 6 (plan line 90) turns the isolation on only when "the attempt report names arm A or B". Arm 0 uses the original report (plan line 99), and that report has no `Pilot attempt` line. So the offline arm 0 gets no read-only token, no empty `GH_CONFIG_DIR` and no push URL. There is also the opposite risk: read literally, "the arm A/B isolation" includes the `Edit`/`Write` denies on `<run worktree>/**` and on the original report and marks (plan line 94). Arm 0 offline runs in that worktree and must write that report, so its session would block at once. The dry run (plan line 146) depends on this arm. Fix: give `--pilot-arm` an explicit `--offline` option. It applies only the GitHub part: `GH_TOKEN`, an empty `GH_CONFIG_DIR`, the write denies, and the push URL with its removal after the arm. It never applies the original-path denies. A `--pilot-arm` call for arm 0 without `--offline` gets no isolation. Add a bootstrap test for both cases.

### Non-blocking concerns

- [Tests] Some behaviours have no test: the `- **Session**: <id>` line after a pilot pause (step 1), the pilot `--resume` that keeps `pr` and passes `--pilot-stop=before-verify` (step 1), `preflight-codex` stopping on a refusal (step 13), `status`, and `cleanup --all` unsetting `extensions.worktreeConfig` (step 17). Add one test each.
- [Tests] The refusal of arms A and B without `PILOT_GH_READONLY_TOKEN` belongs to `--pilot-arm` in `auto-pipeline.sh` (step 6). It is tested only through the driver (plan line 124). Add it to the `test/bootstrap-project.test.mjs` bullet.
- [Wiring] Step 9's `--fork` must map to `claude --fork-session`, the flag the dashboard uses (`apps/dashboard/server.mjs:5503`). Say so in step 6.
- [Breaking changes] `test/bootstrap-project.test.mjs:189-191` expects exactly 2 `start_session "$wt" "/skill-auto-pipeline $plan_base` lines, each with `--base=$BASE_BRANCH$related_arg`. Keep the pilot prompt change inside those two lines, or name the test update.
- [Scope / browser page] The global `skills/browser-usability-test/SKILL.md:144` also tells a pipeline run to set `QA_RUN_SLUG=<plan slug>`. Step 4 changes only `skill-3-test`. Do not edit the global skill. Instead, state that the skill-3-test rule is the only place that sets `QA_RUN_SLUG`, or pass the attempt slug in the `--start-at` prompt.
- [Edge] Step 7 sets `remote.<name>.pushurl` as worktree config through `extensions.worktreeConfig`. Confirm that the git version on the Mac honors it with `core.repositoryFormatVersion` 0. Add `git remote get-url --push origin` in the arm worktree to the dry-run checks. Not verified here.
- [Edge] The handoff file `<slug>-handoff.md` is not dropped by `--cleanup` (`auto-pipeline.sh:738-741`). It also shows as a run in the `--status` fallback list (`:679`), which skips only pr-body, test-review and ticket files. State that the file stays, or add it to the cleanup list in a later plan.

### Edge cases the plan should address

- `origin/<base>` moves between arms, because other runs fetch in the same repo. The pinned merge covers Step 2, but the pre-ship comparisons that use `origin/<base>` two-dot (for example `git log --oneline origin/<base>..HEAD` in `skill-5-ship/SKILL.md:70`) can differ between arms. Record this as a limit, or check it in `measure`.
- The owner (or a dashboard Resume) resumes the paused run by mistake: `--resume` passes `--pilot-stop=before-verify` again. State what that session does: stop at once without changing the tree, so `check-original` still passes.
- A pilot worktree or branch named `<slug>-pilot-a` can show in plan-lanes or the dashboard as an orphan run. This is not verified. Check it in the dry run.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the test at `bootstrap-project.test.mjs:189` is not named
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): the offline arm 0 isolation has no trigger
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: no HTTP endpoints (n/a)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (opt-in flags)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: Session line, pilot resume, preflight-codex, status and cleanup --all have no test
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261204-001650-handoff-pilot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 7, build each attempt from the recorded snapshot head, not the live HEAD: `git -C <repo> worktree add -b auto/<slug>-pilot-<a|b> <path> <manifest head>`. A retry after arm 0 (step 12) must work also when arm 0 committed or the run worktree was cleaned up. In the retry test, make "the original changed" include a new commit. (evidence: plan line 95, plan line 100, auto-pipeline.sh:705-731)
2. Give `--pilot-arm` an explicit `--offline` option for `run-arm 0 --offline`. It applies only the GitHub isolation: the read-only token, an empty GH_CONFIG_DIR, the write denies, and the push URL (removed after the arm). It never applies the original-worktree or report Edit/Write denies. The step 6 trigger "the attempt report names arm A or B" cannot fire for arm 0, which uses the original report. Add a bootstrap test for arm 0 with and without `--offline`. (evidence: plan line 90, plan line 94, plan line 99)

SHOULD FIX:
1. Add tests for the Session line, the pilot --resume, the preflight-codex refusal, status, and cleanup --all unsetting extensions.worktreeConfig. (evidence: plan lines 85, 101, 108, 117-130)
2. Test the missing-PILOT_GH_READONLY_TOKEN refusal in test/bootstrap-project.test.mjs against --pilot-arm itself. (evidence: plan line 91, plan line 135)
3. State that --pilot-arm's --fork maps to `claude --fork-session`. (evidence: apps/dashboard/server.mjs:5503)
4. Keep the pilot prompt inside the two existing start_session launch and resume lines, or list the update of the test at test/bootstrap-project.test.mjs:189-191.
5. Say that skill-3-test sets QA_RUN_SLUG for the attempt, without an edit to the global skills/browser-usability-test/SKILL.md:144.
6. Add a dry-run check that `git remote get-url --push origin` in an arm worktree prints no-push://pilot. (evidence: plan line 92)
7. Say that <slug>-handoff.md stays after --cleanup and appears in the --status fallback list. (evidence: auto-pipeline.sh:679, :738-741)

ADD THESE EDGE CASES:
- origin/<base> moves between arms because other runs fetch; the pre-ship two-dot comparisons (skill-5-ship/SKILL.md:70) can differ. Record it as a limit or check it.
- A mistaken resume of the paused run: state that it stops at once and changes nothing.
- Pilot worktrees and branches shown as orphan runs in plan-lanes or the dashboard: check it in the dry run.

Do not change anything the validation did not flag.
```

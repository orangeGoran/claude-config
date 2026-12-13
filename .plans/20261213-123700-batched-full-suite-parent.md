> **Master plan.** This file holds no implementation steps.

# Parent plan: the full unit suite runs per branch, not per pipeline run

## Goal

The full unit suite ("Test (full)") stops running at the end of each pipeline run. It runs as a batch on the tip of each branch that plans merge into: the base branch of each pipeline project (`main`) and the branch `sprint/<name>` of each active or paused long sprint. So the fans spin about once per hour per changed branch, not once per plan.

Example: three plans of `claude-config` merge into `main` between 10:00 and 10:50. Today each plan ran the full suite (3 runs of about 14 minutes, 8 of 10 test cores each). After this work, each plan runs only its scoped tests, and at 11:00 the dashboard runs the full suite once on the tip of `main`. When that run is red, the dashboard shows which test failed and which PR most likely broke it.

The evidence (owner question of 2026-12-13): the run reports in `.plans/auto-runs/` since 2026-12-07 (the first report with a Final run line is `20261207-093511-unit-suite-reruns.md`) have 48 runs with a Final run. Its 13 failures caught 0 defects of the change: 3 were stale tests from `main`, 2 were unstable tests that the run fixed, 7 were load or environment failures that passed again with no change, and 1 run failed twice on an old hook defect that `main` fixed later. The scoped gates caught the defects of the changes.

## Owner decisions (2026-12-13, chat)

- **1A — the full suite runs as a batch on the branch tip, not in each pipeline run.** For the base branch of each pipeline project, and for `sprint/<name>` of each active or paused long sprint (a short sprint works on the base branch, so the base branch run covers it). The scoped gates of each pipeline run stay.
- **2A — the trigger, per branch:** the branch tip changed since its last run, 1 hour or more since that run, and the test line has no full or end-to-end suite running or waiting. The owner accepts waiting in the test line with 1–5 sprints; later, other PCs add cores.
- **3A — a red branch is reported, never fixed by itself:** the failed test files run alone once (the flaky check); a file that fails again is searched at each merge since the last green run (the culprit search); the dashboard shows the failed test and the likely PR, and writes a follow-up ticket. Nothing is planned or launched without the owner.
- **5A — merge-back waits for a green suite on the sprint tip.** `dash merge-back` holds a repo while the suite of `sprint/<name>` is red or has not run on its tip; a tip with no run starts its run at once (no 1-hour wait). The owner can force the merge-back anyway (owner, 2026-12-13: "there must be an option for me to push force it"); the force is written in the answer and the event.
- **Plan 1, question 1 — B: every pipeline project gets the batch run from the first day.** No switch per project. Until plan 2 ships, each project runs both the batch suite and the Final run of each plan.
- **The job shape is ready for other PCs.** A batch run is one job "run the suite of repo X at commit Y". This Mac takes the jobs today; a later worker can pull them over HTTP (the plan to move Shipyard to the cloud).

## Plans

1. **The branch suite runner in the dashboard** (orangegoran/claude-config#273) — `.plans/20261213-123701-branch-suite-runner.md`. A watcher step finds the due branches of each pipeline project, runs the full suite through the test line in a suite worktree per branch (with the install step and the submodules), runs the failed files alone once, saves one result per branch, sends one notification when a branch turns red or green again, and shows the branches in the 🧪 Test line drawer with a ▶ Run now button. The pipeline does not change. The owner can try it first: one red or green row per branch.
2. **The pipeline drops its Final run** (orangegoran/claude-config#274) — `.plans/20261213-134144-pipeline-drops-final-run.md`. The Final run of `unit-suite.md` (and the finish final run of `/skill-6-finish`) runs no full suite, and a Scoped gate that falls back runs none either; the Verification row says `Test (full): batched — <base>` and the `Checks:` line does not count it; the skills write no suite cut line and take no `--suite-result`. Templates only (`skills/bootstrap-project/templates/`), so every project gets it at its next upgrade. Depends on plan 1 (the batch run must exist first). Open: how the PR body shows the last batch result of the base branch.
2b. **The launcher drops its suite cut** (orangegoran/claude-config#274) — not written yet. `run_suite_between()`, the `suite:*` case of `next_fresh_phase()` and the chain loop, `suite_cut_unfollowed()`, the suite-result cleanup lines and the resume guard of the suite in the template `auto-pipeline.sh` go away, with their tests (`test/bootstrap-project-suite-cut.test.mjs`, the launcher parts of `test/bootstrap-project-fresh-sessions.test.mjs`, the fake claude of `test/bootstrap-project-helpers.mjs`) and the chain bullet of `references/contracts.md`. Depends on plan 2 (after it no skill writes a suite cut line, so the code is dead).
3. **The merge-back hold, with a force option** (orangegoran/claude-config#275) — not written yet. `mergeBack()` of `apps/dashboard/features/sprints/merge-back.mjs` holds a repo with `held: the full suite is red on sprint/<name> (…)` or `held: the full suite has not run on the tip of sprint/<name>: it runs now`, and starts that run at once; `dash merge-back --force` and a button on the sprint card skip the hold, and the event and the answer say `forced`. Depends on plan 1 (the result per branch).
4. **The culprit search and the follow-up ticket** (orangegoran/claude-config#276) — not written yet. For a file that fails again, the runner runs only that file at each merge commit since the last green run, names the first merge where it fails and its PR, and writes one follow-up ticket per red tip (with the `from-pipeline` label, in the repo of the project). Depends on plan 1.

## Open decisions

- Plan 2: the PR body line of a batched suite (the last result of the base branch tip, or only `batched`).
- Plan 4: the ticket text and whether the group's conductor gets an event for a red branch.

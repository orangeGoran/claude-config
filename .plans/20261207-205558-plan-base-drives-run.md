# Plan: The plan's Base line drives its run (conductor 3d-1)

- **Base**: main
- **Parent**: `.plans/20261129-172836-conductor-parent.md`
- **Tickets**: [#89](https://github.com/orangeGoran/claude-config/issues/89)
- **Sprint**: conductor-next

## Goal

Today every pipeline run starts from the repo's one `BASE_BRANCH` (the CONFIG block of `auto-pipeline.sh`), and the `- **Base**:` line of a plan has no effect on the run. This plan makes the `- **Base**:` line of each plan the base of its run: the worktree, the run's `--base`, the review and test diffs of the run, the PR rules, the report, the resume, `--chat-rules` and `--status` use it. It is the first plan of 3d (long sprints on a sprint branch, item 4 of the conductor parent plan): later plans make `sprint/<name>` branches, push the sprint plans to them and give them `- **Base**: sprint/<name>`. A plan with no `Base:` line, or with the repo's base branch, runs exactly as today.

Example: the owner makes `sprint/conductor-next` from `main` by hand and pushes it. Ana (owner) writes a plan with `- **Base**: sprint/conductor-next`, pushes it to `main` as usual, and pushes the same plan file to `sprint/conductor-next`. ▶ Launch makes the worktree `auto/<slug>` from `origin/sprint/conductor-next`; the review, the test review and the decision sheet compare with `origin/sprint/conductor-next`; the run's draft PR goes to `sprint/conductor-next`. A plan with `- **Base**: staging` is refused: `SKIP: <slug> — Base "staging" is not main or sprint/<name>`.

## Context

- Parent plan sections: `## Plans, in order` item 4 (3d) and its sub-item 3d-1; `## Decisions` ("Sprint branches: chosen per sprint, default on the base branch", "A plan with no sprint works exactly as today").
- Decisions taken for this plan: D1 to D5 under `## Decisions taken for the owner`.
- Open decisions this plan does not take: how a sprint plan reaches the sprint branch without a hand push (`dash push`, 3d-2); the daily merge and the contracts sync (3d-3); the merge-back (3d-4).
- Old data: none. No stored data changes. Old run reports have no `- **Base**:` line; the resume, `--chat-rules`, `--status`, `plan-lanes.mjs` and the dashboard read a missing line as `BASE_BRANCH` (today's behavior), so old runs keep working.
- Existing plans: every plan template writes `- **Base**: @@BASE_BRANCH@@` (`templates/core/dot-claude/skills/skill-1-plan/SKILL.md`, `templates/core/dot-plans/first-plan.md`) and the jump plan writes `- **Base**: <launcherBase>` (`apps/dashboard/contracts-jump.mjs` `jumpPlanText()`), so their runs do not change. A hand-written plan that names another branch, or a `Base:` line that is empty or not good, is refused with a reason (D2), never run on the wrong base.
- Cleanup: `--cleanup` deletes `auto/<slug>` with `git branch -d`, as today. A squash-merged branch is refused by `-d` on every base (also `main` today; `docs/plans-dashboard.md` says to run `git branch -D` by hand). This plan does not change that.

## Decisions taken for the owner

- **D1 — A sprint plan must be on `origin/<plan base>` too, the same file.** The launcher, `dash push` and the go checks read plans from `origin/<BASE_BRANCH>` (`auto-pipeline.sh` "plan not on $BASE_REF", `server.mjs` `goBlob()`), so a plan with another base is still pushed there. The launcher also needs `.plans/<plan>` on `origin/<plan base>` with the same blob, else `SKIP: <slug> — the plan on origin/<plan base> is missing or differs from origin/<BASE_BRANCH>: push the same plan to both`. In 3d-1 the owner pushes it by hand; 3d-2 decides how `dash push` does it. Reason: the run's worktree then has the plan as a tracked file, so the clean-tree preflight, the Document phase (`git mv`), the one commit per plan and verify mode (nothing committed) all work unchanged. Rejected after validation round 1: a launcher commit that brings the plan into the worktree (it breaks verify mode, the one-commit contract and the `<base>..HEAD` checks of the run skill).
- **D2 — Only the repo's base branch or `sprint/<name>` is a run base.** `<name>` matches `SPRINT_NAME_RE` of `apps/dashboard/sprints.mjs` (`^[a-z0-9][a-z0-9-]{0,39}$`). Any other value (for example `staging`, or `main` in a `develop` repo), an empty value, a value with more text after it, and two `Base:` lines with different values give `SKIP: <slug> — Base "<x>" is not <BASE_BRANCH> or sprint/<name>` and no worktree. Only a plan with no `Base:` line gets `BASE_BRANCH`. Reason: a deploy branch (`git.prod`, `git.staging` of `.claude/bootstrap.json`) must never be a run base, and a typo must not run against the wrong branch.
- **D3 — A failed fetch of `origin/<plan base>` stops that plan only.** `SKIP: <slug> — git fetch origin <plan base> failed: the branch is not on origin, or no connection`. The fetch output is not printed (it can hold a remote URL with a token). Reason: making the branch is 3d-2; the other plans of the same launch still run.
- **D4 — The run report records the base, and every reader checks it.** The launcher writes `- **Base**: \`<plan base>\`` after the `- **Branch**:` line. The resume, `--chat-rules`, `--status`, `plan-lanes.mjs` and the dashboard read it; a report without it means `BASE_BRANCH`. The resume and `--chat-rules` pass the value through the D2 check and stop when it fails (`The report's Base "<x>" is not <BASE_BRANCH> or sprint/<name>`), because the run session can edit its own report and the value goes into allow rules. Reason: the plan file can change or move to `.plans/done/` after the launch; the report keeps the base that the worktree really has.
- **D5 — The skills of a run get the base as the ref `origin/<base>`.** `/skill-4-verify` gets a new `--base <ref>` option (default `@@BASE_BRANCH@@`, today's value); `/skill-auto-pipeline` passes `--base origin/<base>` to `/skill-4-verify` and `/decision-sheet`, and uses `origin/<base>..HEAD` in its commit checks. `/test-review` and `/decision-sheet` already take `--base <ref>`. `/decision-sheet` also turns a bare branch name that does not resolve into `origin/<name>`, so its other callers (`/skill-5-ship` rebuild, `/skill-6-finish` Part 4), which pass `--base <base>`, work on a sprint run with no change. `/changelog-entry` compares with `origin/<base>` of the run in place of `origin/@@BASE_BRANCH@@`. Reason: the main checkout and the worktree have no local `sprint/<name>` branch, so a bare branch name does not resolve; `origin/<base>` resolves for every base.

## Hard rules

- Restart after dashboard changes: `apps/dashboard/server.mjs` changes (`localTarget()`). The run is in a worktree, so its report lists `npm run restart` under Open items.
- No npm dependencies: Bash and Node built-ins only; nothing is added to `package.json`.
- Public repo: no private data: the tests use made-up branch names (`sprint/demo`) and `Ana Example` / `ana@example.test`; the templates stay generic (`@@BASE_BRANCH@@`).
- Global rules affect every project: the change is in `skills/bootstrap-project/templates/` (every bootstrapped project gets it at its next upgrade). It keeps today's behavior for every plan whose Base is the repo's base branch or missing, and for every skill called without `--base`. No root `CLAUDE.md` change.
- Never stop processes by name: the tests start no server by name; the fake `claude` exits by itself; the dashboard test uses its existing server helpers.
- Tests for logic changes: new cases in `test/bootstrap-project.test.mjs` (launcher functions, a full launch against a local bare origin, plan-lanes) and `apps/dashboard/test/dashboard-worktrees.test.mjs` (no-PR base); the full suite runs with `node .claude/scripts/check-slot.mjs full` (`npm test`).
- Docs: current state only: `docs/plans-dashboard.md` and `skills/bootstrap-project/references/contracts.md` get current-state lines in ASD-STE100, no history.

## Contracts

- The plan header line `- **Base**: <branch>` becomes a contract of `auto-pipeline.sh` (it already is one of `plan-lanes.mjs` `noteHeader()` and `server.mjs` `planBase()`).
- The run report gets a new header line `- **Base**: \`<branch>\``; its readers are `auto-pipeline.sh` (resume, `--chat-rules`, `--status`), `plan-lanes.mjs` and `server.mjs` `localTarget()`.
- The option `--base=<branch>` of `/skill-auto-pipeline` exists already (its `argument-hint`); it now gets the plan base. `/skill-4-verify` gets the new option `--base <ref>`.

## Reference implementation

- Closest existing pattern: the per-plan base of `plan-lanes.mjs` (`noteHeader()` reads `field(text, 'Base') || BASE`, `baseOf(slug)`), the `planBase()` regex of `server.mjs`, and `report_mode()` of `auto-pipeline.sh` (reads one report header line).
- Files read end to end: `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` (CONFIG block, `report_mode()`, `mode_label()`, `write_run_settings()`, `worktree_problem()`, the `--chat-rules`, `--status`, `--cleanup` and `--resume` subcommands, the launch loop), `plan-lanes.mjs` (`noteHeader()`, the "did a run actually ship?" block, `runState()`), `server.mjs` `planBase()`, `localTarget()`, `pipelineBase()`; `skill-auto-pipeline/SKILL.md` (items 3, 5.2, 5.3), `skill-4-verify/SKILL.md` (changed files, Codex line, test-review line), `skill-3-test/SKILL.md` (scope line), `decision-sheet/SKILL.md` and `test-review/SKILL.md` (their `--base <ref>`); `test/bootstrap-project.test.mjs` `pipelineBash()`, `bootstrapRepo()` and the test `auto-pipeline.sh: --trust-worktree skips the trust question, and --status without plan-lanes reads landed runs from origin/<base>`; `apps/dashboard/test/dashboard-worktrees.test.mjs` test `Files of a run with no PR yet: the worktree against the base of auto-pipeline.sh, read only`.
- Mirror: `planBase()` of `server.mjs` → Bash `plan_base_line()`; `report_mode()` → `report_base()`; `test-review` `--base <ref>` (default `@@BASE_BRANCH@@`) → `skill-4-verify` `--base <ref>`.
- Deviations: `plan_base_line()` prints the raw value of a `Base:` line (also a bad one), and `base_problem()` judges it — reason: D2 must refuse a bad value, while `planBase()` gives null for it and the caller cannot tell "no line" from "bad line". `plan-lanes.mjs` resolves a base other than `BASE` to `origin/<base>` — reason: the main checkout never checks out a sprint branch, and `origin/<base>` is what the launcher fetched.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` — modified: `plan_base_line()`, `base_problem()`, `report_base()`; `RUN_BASE` in `write_run_settings()`; `mode_label()` text; launch loop, resume, `--chat-rules`, `--status`, `--cleanup` landed lookup.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs` — modified: the report base wins over the plan header; a base other than `BASE` resolves to `origin/<base>`.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` — modified: item 3 passes `--base origin/<base>` to `/skill-4-verify`; items 5.2 and 5.3 use `origin/<base>`.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md` — modified: `--base <ref>` option; the changed-files line, the Codex line and the test-review line use it.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md` — modified: the scope line and the "not from this change" line use `origin/<base>` when `--base` is given.
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md` — modified: a bare `--base` that does not resolve becomes `origin/<base>`.
- `skills/bootstrap-project/templates/modules/changelog/dot-claude/skills/changelog-entry/SKILL.md` — modified: its four `origin/@@BASE_BRANCH@@` uses become `<base ref>` (`origin/<base>` of a pipeline run, else `origin/@@BASE_BRANCH@@`).
- `apps/dashboard/server.mjs` — modified: `localTarget()` gives the run's base for a run with no PR.
- `test/bootstrap-project.test.mjs` — modified: new tests (below), and the assertions that read the changed skill lines.
- `apps/dashboard/test/dashboard-worktrees.test.mjs` — modified: one new no-PR case with a sprint base.
- `docs/plans-dashboard.md` — modified: one line in `## How a plan gets launched`; the line "Sprints run on the base branch only." in `## Sprints`.
- `skills/bootstrap-project/references/contracts.md` — modified: the `- **Base**:` row names its new consumers; one new row for the report's `- **Base**:` line.
- `changelog.d/20261207-plan-base-drives-run.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new Bash functions live in `auto-pipeline.sh` next to `report_mode()` and are called only inside that file. `pipelineBash()` of `test/bootstrap-project.test.mjs` cuts functions out by name, so each new function is a top-level `name() {` … `}` block.

## Breaking changes

- `auto-pipeline.sh` launch: a plan whose `Base:` line is not `BASE_BRANCH` and not `sprint/<name>`, or is not good, is now refused (before: it ran on `BASE_BRANCH`). Consumers: the dashboard ▶ Launch and the watcher (`Waits for`, go) show the SKIP line as they do for other skips. Search: `grep -rn "\*\*Base\*\*" skills/bootstrap-project/templates` gives only the `@@BASE_BRANCH@@` templates.
- `write_run_settings()`: the PR rules name `${RUN_BASE:-$BASE_BRANCH}`. Consumers: the launch, the resume and `--chat-rules`; the existing tests in `test/bootstrap-project.test.mjs` keep passing because `RUN_BASE` is empty there.
- `/decision-sheet`: a `--base` that does not resolve becomes `origin/<base>`; a base that resolves (every caller today) behaves as today. `/changelog-entry`: without a run base it compares with `origin/@@BASE_BRANCH@@`, as today.
- `/skill-4-verify`: new optional `--base`; without it the behavior is today's. Consumers: `/skill-auto-pipeline` item 3 (changed in this plan) and owners who call it by hand.

## Steps

1. `auto-pipeline.sh` template: after `report_mode()` add `report_base()` (# $1 = report: prints the value of the first `- **Base**:` line, backticks taken off, or nothing) and `plan_base_line()` (# reads a plan on stdin: prints the value of each `Base` header line with optional backticks taken off, one per line, also an empty or bad value; prints nothing and exits 0 when there is no such line, because it runs in a pipe under `set -o pipefail`). A header line has the same start as `field()` of `plan-lanes.mjs` and `planBase()` of `server.mjs`: optional spaces, then `-` or `*`, then `**Base**:`. It reads only the lines before the first `## ` heading (the plan header), so a quoted `- **Base**:` line in the body does not count. Doc comments in ASD-STE100.
2. Same file: add `base_problem()` (# $1 = base): prints nothing for `$BASE_BRANCH`, nothing for `sprint/<name>` with `<name>` matching `^[a-z0-9][a-z0-9-]{0,39}$` (the same pattern as `SPRINT_NAME_RE`), else `Base "<x>" is not $BASE_BRANCH or sprint/<name>` (D2). Add `run_base_of()` (# $1 = plan file on `$BASE_REF`): no `Base:` line → `$BASE_BRANCH`; two different values → the D2 reason for the second; else the value. It prints `ok <base>` or `bad <reason>`.
3. Same file, `write_run_settings()`: the `jq --arg b` of the PR rules takes `"${RUN_BASE:-$BASE_BRANCH}"`, with the comment `RUN_BASE = the base of the run that the settings are for`. `mode_label()` pr text: `to PR (ship: merge the run's base, push auto/*, draft PR)`.
4. Same file, launch loop, right after the "plan not on $BASE_REF" check and before `lanes_problem`: `run_base_of` → `bad` gives `SKIP: $slug — <reason>`. For a run base other than `BASE_BRANCH`: `git -C "$REPO" fetch --quiet origin "+refs/heads/$run_base:refs/remotes/origin/$run_base" >/dev/null 2>&1` (failure → the D3 SKIP); `origin/$run_base:.claude/skills/skill-auto-pipeline/SKILL.md` must exist (else `SKIP: $slug — the pipeline skill is not on origin/$run_base`); `git rev-parse` of `origin/$run_base:.plans/$plan_base` must equal that of `$BASE_REF:.plans/$plan_base` (else the D1 SKIP); `origin/$run_base:.plans/done/$plan_base` must not exist (else `SKIP: $slug — the plan is done on origin/$run_base already`). Each check is a bare `if` with `continue`, so `set -e` does not end the loop. Then make the worktree from `origin/$run_base` (the echo names it), set `RUN_BASE="$run_base"` on every pass of the loop (also for a plan on `BASE_BRANCH`, so a sprint base never leaks into the next plan's rules) before `write_run_settings "$run_settings" …`, write `- **Base**: \`$run_base\`` after `- **Branch**:` in the report header (D4), and pass `--base=$run_base` in both `start_session` command lines of the launch (the plain one and the fresh chain).
5. Same file, `--resume`: `run_base="$(report_base "$report")"`, empty → `$BASE_BRANCH`; `base_problem "$run_base"` not empty → print `The report's Base "<x>" is not $BASE_BRANCH or sprint/<name>` and exit 1 (D4); set `RUN_BASE`; both `--base=$BASE_BRANCH` of the resume (`start_session` line and its fresh chain) become `--base=$run_base`. `--chat-rules <slug>`: the same read and check (exit 1 on a bad value, as for a bad mode), `RUN_BASE` set before `write_run_settings`. `--status` without plan-lanes: per report, the landed check uses `origin/<report base or BASE_BRANCH>`. `--cleanup`: the `landed` lookup uses `origin/<report base>` when the report names a base other than `BASE_BRANCH`, else today's `$BASE_BRANCH`.
6. `plan-lanes.mjs` template: where it reads the run reports, a report sets the run's base (D4): its `- **Base**:` value when it passes the same check as step 2 (`BASE` or `sprint/<name>`), else `BASE` (an old report with no Base line, or a bad value) — this replaces `planBase[slug]`. A plan with no report keeps its header value (`noteHeader()`). Add `refOf(base)`: `base === BASE` → `base` (today's behavior); else `origin/<base>` when `git rev-parse --verify --quiet refs/remotes/origin/<base>` works, else `base`. Use `refOf()` in the "did a run actually ship?" loop (`log`, `ls-tree`), `mergedInto`, `cherry`, `baseTip` and the `diff` of the file lanes. In that loop, a done file on a base marks its slug shipped only when the base is `baseOf(slug)` (a slug with no known base: `BASE`, today's case), so a done file on `main` does not mark a sprint run shipped, and the other way round. Keep `base: baseOf(slug)` (the name) in the JSON output. Coordinate: `plan-lanes.mjs` has uncommitted edits of the `fleet-new-wave-wait` plan in the main checkout; the run starts from `origin/main`, and `/skill-5-ship` merges `main` before the push.
7. `skill-4-verify/SKILL.md` template: add `[--base <ref>]` to both `argument-hint` lines and one line under its arguments: "`--base <ref>` (default `@@BASE_BRANCH@@`): the ref the change is compared with." Lines that use `@@BASE_BRANCH@@` (changed files `git diff --name-only <base>...HEAD`, the Codex `Base:` text, the test-review `--base`) use `<base>`.
8. `skill-3-test/SKILL.md` template: the scope line "Nothing: use `git diff --name-only <base>...HEAD`" and the "same failure on …" line use `origin/<base>` when `--base` is given, else `@@BASE_BRANCH@@`.
9. `skill-auto-pipeline/SKILL.md` template: item 3 (the Verify item) invokes `/skill-4-verify <plan-file> --unattended --base origin/<base>`; items 5.2 use `git log --format=%s origin/<base>..HEAD`; item 5.3 passes `--base origin/<base>` to `/decision-sheet`. `decision-sheet/SKILL.md` (module template), its `--base` line: "A `<base>` that `git rev-parse --verify --quiet <base>` does not resolve becomes `origin/<base>`." `changelog-entry/SKILL.md` (module template): one line at the top, "`<base ref>` is `origin/<base>` when a pipeline run follows this skill (its `--base`), else `origin/@@BASE_BRANCH@@`", and its four `origin/@@BASE_BRANCH@@` uses become `<base ref>`.
10. `apps/dashboard/server.mjs` `localTarget()`: for a run with no PR, the base is the report's `- **Base**:` value (`<proj.autoRunsDir>/<slug>.md`) when it matches the `planBase()` value rules, else `pipelineBase(proj)`. The diff uses `origin/<base>` as today. Update its doc comment.
11. Tests (see **Tests**). Two existing assertions of `test/bootstrap-project.test.mjs` read changed text and get the new text: the one that matches `--base=$BASE_BRANCH$related_arg` (now `--base=$run_base$related_arg`) and the one that matches `Base: develop\.` (the Codex line of `skill-4-verify`, now `Base: <base>`).
12. `docs/plans-dashboard.md`: in `## How a plan gets launched`, one line "A plan's `- **Base**:` line is the base of its run: the worktree starts from `origin/<base>`, the review compares with it and the PR goes to it. Only the repo's base branch or `sprint/<name>` is accepted; no line means the repo's base branch. A plan with a sprint base must be on `origin/<base>` too, the same file." In `## Sprints`, replace "Sprints run on the base branch only." with "Sprints run on the base branch. A plan runs on a sprint branch when its `- **Base**:` line names `sprint/<name>` (see How a plan gets launched)." In `skills/bootstrap-project/references/contracts.md`: the `- **Base**:` row adds the consumers `auto-pipeline.sh` (run base), `plan-lanes.mjs` `baseOf()`; a new row for the run report line `- **Base**: \`<branch>\`` (written by `auto-pipeline.sh`; read by the resume, `--chat-rules`, `--status`, `plan-lanes.mjs`, `server.mjs` `localTarget()`; a missing line means `BASE_BRANCH`).
13. `/changelog-entry`: `changelog.d/20261207-plan-base-drives-run.yaml`.
14. The PR body lists under Open points (not steps of the run): this repo's own `.claude/` copies (scripts and skills) get the change with its bootstrap upgrade (owner, by hand: `/bootstrap-project --upgrade`); `npm run restart` after the merge.

## Tests

### Unit tests

In `test/bootstrap-project.test.mjs` (with `pipelineBash()`):

- `plan_base_line`: `- **Base**: sprint/demo` → `sprint/demo`; `* **Base**: sprint/demo` and `  - **Base**: sprint/demo` → `sprint/demo`; `` - **Base**: `develop` `` → `develop`; no line → empty output and exit 0; `- **Base**:` (empty) → one empty line; `- **Base**: develop later` → `develop later`; two header lines → both values; a `- **Base**: staging` line after the first `## ` heading → not printed.
- `run_base_of` with `BASE_BRANCH=develop`: no line → `ok develop`; `sprint/demo` → `ok sprint/demo`; empty value, `develop later`, `-x`, `staging`, `main`, `sprint/Demo`, `sprint/`, `sprint/a/b`, and two lines `develop` + `sprint/demo` → `bad …`.
- The Bash sprint-name pattern of `base_problem()` equals the source of `SPRINT_NAME_RE` (`apps/dashboard/sprints.mjs`), read from both files.
- `report_base`: a report with `` - **Base**: `sprint/demo` `` → `sprint/demo`; a report without the line → empty.
- `write_run_settings … pr`: with `RUN_BASE=sprint/demo` the rules hold `Bash(git fetch origin sprint/demo)` and `Bash(git merge --no-edit origin/sprint/demo)` and not the `develop` ones; with `RUN_BASE` empty they hold the `develop` ones (today).
- `--chat-rules <slug>` on a report with `` - **Base**: `sprint/demo` `` prints the `sprint/demo` rules; with `` - **Base**: `staging` `` it exits 1 and prints no rule; on an old report with no Base line it prints the `develop` rules.
- `decision-sheet` and `changelog-entry` rendered text: the bare-base line and `<base ref>` are there; no `origin/@@BASE_BRANCH@@` is left in the four changelog-entry lines.
- The rendered skills: `skill-4-verify` has `--base <ref>` and no `@@BASE_BRANCH@@...HEAD` left in its changed-files line; `skill-auto-pipeline` item 3 has `--base origin/<base>` and items 5.2 have `origin/<base>..HEAD`.

### End-to-end tests

A full launch of the rendered `auto-pipeline.sh` (new test). Setup: `bootstrapRepo(edit)` with the install command and the browser test turned off; the rendered files committed on a `develop` branch (`bootstrapRepo()` leaves an uncommitted repo on `main`), with `Ana Example` / `ana@example.test` as the git identity; a local bare origin (`git init --bare`, `git remote add origin`, push `develop`); `sprint/demo` pushed from `develop`; a fake `claude` on `PATH` (a script that writes its arguments to a file and exits 0); `--to-pr --trust-worktree`. Every script call sets `HOME` to the test's temp folder (the launcher writes `~/.claude.json` with `--trust-worktree`, and `vscode-session-copy.mjs` writes under `~/.claude/projects`), as the `--trust-worktree … --status` test does with `HOME: c.dir`. `start_session` runs in the background, so the test waits for the fake `claude`'s file with a bounded poll (max 20 s), and waits for the session to end before the `rmSync` of the temp folder.

- Plan with `- **Base**: sprint/demo`, the same file pushed to `develop` and `sprint/demo`: the worktree HEAD equals `origin/sprint/demo`; the report has `` - **Base**: `sprint/demo` ``; the fake `claude` got `--base=sprint/demo`; the run settings hold `git merge --no-edit origin/sprint/demo`.
- The plan on `develop` only: the D1 SKIP line, no worktree, no branch.
- The plan in `.plans/done/` on `sprint/demo` too: the "done on origin/sprint/demo already" SKIP line.
- Plan with `- **Base**: staging`: output `SKIP: … Base "staging" is not develop or sprint/<name>`, no worktree, no branch.
- Plan with `- **Base**: sprint/gone` (no such remote branch), and a second plan with no Base line in the same call: the D3 SKIP line for the first; the second launches from `origin/develop`.
- Two plans in one call, first `- **Base**: sprint/demo` (launches), then one with no Base line: the second run's settings hold `git merge --no-edit origin/develop` and no `sprint/demo` rule (`RUN_BASE` set on every pass).
- `--resume <slug>` of the sprint run after the plan's Base line changed to `develop` in the main checkout: the fake `claude` got `--base=sprint/demo` (the report wins). With the report line edited to `` - **Base**: `staging` ``: exit 1 with the D4 message, no session.
- `--status` without plan-lanes: a report with `` - **Base**: `sprint/demo` `` and `.plans/done/<slug>.md` on `origin/sprint/demo` only → `landed in <hash>`.

Plan-lanes (in `test/bootstrap-project.test.mjs`; plan-lanes has no self-test file; run the rendered `plan-lanes.mjs --json` in a `bootstrapRepo()`): a plan with `- **Base**: sprint/demo`, no local `sprint/demo`, `origin/sprint/demo` holding `.plans/done/<slug>.md` → the plan's state is `shipped`. The same with the plan header changed to `develop` and a report that says `` - **Base**: `sprint/demo` `` → still `shipped`. Without step 6 both are not `shipped`. Cross-base cases: a sprint run (report `sprint/demo`) whose done file is only on `origin/develop` → not `shipped`; a `develop` run whose done file is only on `origin/sprint/demo` → not `shipped`. An old report with no Base line and a plan header that now says `sprint/demo` → the run's base is `develop` (`base` in the JSON).

In `apps/dashboard/test/dashboard-worktrees.test.mjs`, next to `Files of a run with no PR yet…`: a worktree made from `origin/sprint/demo` (which has one commit more than `develop`), a report with `` - **Base**: `sprint/demo` `` → `/api/local` gives `base: 'sprint/demo'` and a `vsBase` diff with only the run's own files, not the file of the extra `sprint/demo` commit. Without step 10 the base is `develop` and the diff holds that file.

### Harness constraints

- The tests cannot start a real headless `claude`: the fake `claude` on `PATH` records its arguments, so the tests check what the launcher passes (`--base=`), not what the skills do with it. The skill text changes (D5) are checked by text assertions on the rendered skills.
- No GitHub: `gh pr create --base` is not run; the PR rules in the run settings are the check.
- `/code-review` is a built-in Claude Code skill, not in this repo, so the tests cannot check which base it reviews against. `/skill-4-verify` gives it the changed-file list of its `--base` (step 7); the implementer reads the installed `/code-review` once and, when it takes a base or target ref, passes `<base>` there too; else the run report notes it under Open items.

### AI output

None.

## Browser test

None — no screen changes. The dashboard change (`localTarget()`) changes only the `base` value and the diff of `/api/local`, checked by the dashboard test.

## How to verify

```bash
node --test test/bootstrap-project.test.mjs
node --test apps/dashboard/test/dashboard-worktrees.test.mjs
node .claude/scripts/check-slot.mjs full
```

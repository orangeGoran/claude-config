# Plan: The upgrade run checks the repo's lint and type check

- **Base**: main
- **Parent**: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md
- **Waits for**: claude-config plan 20261130-120200-bootstrap-e2e-template-updates merged

## Goal

An unattended upgrade run (`skills/bootstrap-project/scripts/upgrade-run.mjs`) runs the repo's own lint check and type check on the upgrade branch, before and after the apply. A check that the upgrade breaks shows at the top of the PR body, so the owner never merges an upgrade that breaks the base branch's lint without seeing it. On 2026-11-29 a run replaced scripts whose template text failed the repo's ESLint (16 `no-undef` errors), and the base branch got the upgrade with a broken lint.

## Context

- Parent plan: "Fixes after the first runs (2026-11-30)", item b. Item a (`.plans/done/20261130-120000-bootstrap-upgrade-impact-report.md`) gave the PR body its impact sections.
- The `Waits for` plan adds the `node:process` and `node:console` imports that caused the 2026-11-29 failure, so this gate is the safety net, not the fix.
- Owner decision (2026-11-30, in chat): "Next time it should not happen that I need a second hand."
- The run today (`upgradeInWorktree()` in `upgrade-run.mjs`): render `--upgrade --json` → Claude session for the `changed` files → `checkDecisions()` → `verifyFailed()` before → apply → `verifyFailed()` after (a new failure throws) → `git add` → `prBody()` → `installDeps()` (status step `install`) → commit → push → PR.
- Validation rounds 1 and 2 (`.plans/.validations/20261130-120100-bootstrap-upgrade-ends-clean-validation-claude-1.md`, `-2.md`). Round 2 showed that saving the kept CONFIG values into `bootstrap.json` cannot end `config-drift`: `configDiff()` compares every line of a CONFIG block (comments and code too), and many CONFIG lines are built from several fields, so no exact reverse map exists. That part is dropped (see Out of scope). Since item a, a CONFIG difference is never a question and needs no follow-up.

## Decisions taken for the owner

- **Only check commands run.** `stack.commands.lintCheck` and `stack.commands.typecheck`, never `stack.commands.lint` (it fixes files). An empty command, or one with a `<file>` placeholder, is skipped. The Verify section names the checks that ran and the ones that were skipped.
- **The commands come from the answers on `origin/<base>` (`ctx.params`)**, never from a file the Claude session wrote.
- **No shell.** Each command is split on spaces and run with `spawnSync(cmd, args, { shell: false })` in the worktree. `checkParams()` already refuses shell operators in commands.
- **Order in `upgradeInWorktree()`:** the session and `checkDecisions()` stay first (the install-failure tests expect a session), then `verifyFailed()` before, as today. Then `installDeps()`, then the checks before the apply, the apply, `verifyFailed()` after, and the checks after the apply. The install moves from after `prBody()` to before the first check; the status step stays `install`. A new status step `checks` covers both check runs.
- **No checks when the apply writes nothing.** When the staged list is empty (the "nothing to commit" exit), the run ends as today, with no install and no checks.
- **A new failure:** a check that passed before the apply and fails after it. A check that fails both times is "already failing", but the body still shows its output after the apply when that output differs from the output before (more errors after the upgrade must stay visible). A command that is not on PATH or cannot start is "could not start", not a failure of the upgrade.
- **A new failure does not stop the run.** It goes to the top of the PR body (`## ❌ Checks that fail after the upgrade`), with the last 40 lines of output. The tail replaces the worktree path, its `realpathSync()` form and the home folder by `<worktree>` and `<home>`, then goes through `redactText()`. The TLDR says so, and the questions get one checkbox ("Fix the failing checks before the merge"), so the TLDR count is right. The run still opens the PR, so the owner sees it.
- **Each check has a time limit of 10 minutes.** The check runs in its own process group (`detached: true`), and a timeout kills the whole group (`process.kill(-pid)`), so a child `eslint` or `tsc` stops too. A timeout counts as a failure, with the note "timed out". Four check runs add at most 40 minutes, inside the dashboard's 2-hour limit for a run.

## Hard rules

- **No npm dependencies.** Node built-ins only (`child_process.spawnSync`).
- **Public repo: no private data.** Tests use made-up data (`acme-api`, `Ana Example`). The output tail replaces the worktree path.
- **Global rules affect every project.** `skills/bootstrap-project/` changes reach a project only through its next upgrade run. The change is generic.
- **Tests for logic changes.** In `test/bootstrap-upgrade-run.test.mjs` (see Tests).
- **Docs: current state only.** `references/contracts.md` (the run steps) and `docs/plans-dashboard.md` (the run steps) are updated.

## Contracts

None. The project has no shared contract source; the check commands come from the answers file (`stack.commands.lintCheck`, `stack.commands.typecheck`).

## Reference implementation

- `verifyFailed()` before and after the apply in `upgradeInWorktree()` (`skills/bootstrap-project/scripts/upgrade-run.mjs`): the before/after compare and the "already failing" list. `repoChecks()` follows it.
- `installDeps()` in the same file: how a command from the answers runs in the worktree, and its time limit.

## Affected files

- `skills/bootstrap-project/scripts/upgrade-run.mjs`
- `test/bootstrap-upgrade-run.test.mjs`
- `skills/bootstrap-project/references/contracts.md`
- `docs/plans-dashboard.md`
- `changelog.d/<new entry>.yaml`

## Wiring & registration

None. `upgrade-run.mjs` is started by the dashboard (`bootstrapUpgrade()` in `apps/dashboard/server.mjs`) with the same arguments as today.

## Breaking changes

- `installDeps()` runs earlier (before the first check, not before the commit). The install-failure tests keep failing at step `install` before any file is written.
- The run steps in `references/contracts.md` and `docs/plans-dashboard.md` get the step `checks`.
- The two tests that count the `pnpm` calls (they expect one and zero calls today) change, because the checks run `pnpm` too.

## Steps

1. `upgrade-run.mjs`: `repoChecks(wt, params)` gives `[{ id: 'lintCheck' | 'typecheck', ran, ok, started, timedOut, tail }]`.
2. `upgradeInWorktree()`: move `installDeps()` before the first check; run `repoChecks()` before the apply and after `verifyFailed()`; skip both when the staged list is empty; status step `checks`; pass the check results to `prBody()`.
3. `prBody()`: the ❌ section right after the TLDR, its checkbox, the TLDR line, and the checks in Verify (ran, skipped, could not start, already failing).
4. A retry after a failed push or PR create reuses the saved body and does not run the checks again (as today for `verify.mjs`).
5. Docs: `references/contracts.md`, `docs/plans-dashboard.md`.
6. `changelog.d/` entry.

## Tests

- The fake `pnpm` of `test/bootstrap-upgrade-run.test.mjs` gets a `lint:check` that fails only after the apply (it checks for a file with status `new`, which exists only after the apply): the ❌ section and its checkbox are in the body, the worktree path is not, and the PR still opens.
- A `lint:check` that fails before and after with the same output: Verify names it as already failing, and there is no ❌ section. With more output after the apply: the body shows the output after the apply.
- A check command that is not on PATH: "could not start", no ❌ section.
- An upgrade whose apply writes nothing: no install and no check runs.
- Empty `lintCheck` and `typecheck`: no check runs, and Verify says so.
- A check that times out (a short limit through an env override for the test): it counts as a failure with "timed out".
- Update the two tests that count the `pnpm` calls (they expect one and zero calls today), and keep the install-failure tests failing at step `install` before any file is written.

## Harness constraints

- Run shell commands bare, one per call (headless runs deny compound commands).
- The tests use their own fake `claude`, `gh` and `pnpm` on `PATH` and a temp `HOME`; they never call the real tools or the network.

## Browser test

None: no page changes.

## How to verify

- `node --test test/bootstrap-upgrade-run.test.mjs`, then `npm test`.

## Out of scope

- Saving the kept CONFIG values into `bootstrap.json` (round 2: no exact reverse map). The repo keeps its CONFIG block; the difference stays a `verify.mjs` TIP and a folded block in the PR, and is never a question.
- A fix round that resumes the session on a new check failure.
- Template updates: the collector (`.plans/20261127-230103-template-updates-collector.md`).

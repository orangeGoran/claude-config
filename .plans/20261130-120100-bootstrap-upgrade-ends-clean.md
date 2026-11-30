# Plan: The upgrade run ends clean

- **Base**: main
- **Parent**: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md

## Goal

An unattended upgrade run (`skills/bootstrap-project/scripts/upgrade-run.mjs`) opens a PR that the owner can merge as it is. Two follow-ups that the owner needed on 2026-11-30 go away:

1. The repo's own lint and type check pass on the upgrade branch. On 2026-11-29 a run replaced scripts whose new template text failed the repo's ESLint (16 `no-undef` errors), and the base branch got the upgrade with a broken lint.
2. The kept CONFIG values are saved into `.claude/bootstrap.json` by the run. Today the run keeps the repo's CONFIG block, but `bootstrap.json` keeps the old answers, so `verify.mjs` shows "config-drift" and every next upgrade shows the same CONFIG lines again. In two projects the owner had to ask a second session to copy them.

## Context

- Parent plan: "Fixes after the first runs (2026-11-30)", item b. Item a (`.plans/done/20261130-120000-bootstrap-upgrade-impact-report.md`) adds `impact`, grouped questions and the continued-session rules; this plan builds on its `decisions.json` shape.
- Owner decisions (2026-11-30, in chat): "Next time it should not happen that I need a second hand"; the template decides the workflow; project commands are never a question.
- The run today: Claude session (no Bash) → `checkDecisions()` → `verifyFailed()` before → apply → `verifyFailed()` after (a new failure throws) → commit → `installDeps()` → push → PR. The answers file has `stack.commands.lint`, `stack.commands.lintCheck`, `stack.commands.typecheck` and `stack.installCmd`.
- Some CONFIG values have no `bootstrap.json` field yet (plan-lanes sections and patterns, the type check after each edit). The template updates PR from the same day adds `layout.lanes.*` and `stack.postEditLint.typecheck`; this plan uses whatever fields exist and lists a value with no field in `impact.leftOut`, never as a question.

## Decisions taken for the owner

- **The session proposes the answers; the script writes them.** `decisions.json` gets an optional `answers` object: a part of `bootstrap.json` (only the keys `stack`, `layout`, `pipeline` and `rules`) with the repo's kept values. The script deep-merges it into the worktree's `bootstrap.json` before the apply, and fails the run when `render.mjs` refuses the merged answers. A key outside the four is an error in `checkDecisions()`.
- **The checks run twice, like `verify.mjs`.** The script installs, then runs `lintCheck` (or `lint` when `lintCheck` is empty) and `typecheck` in the worktree before the apply and after it. Only a check that passed before and fails after counts. An empty command is skipped.
- **One fix round, then the PR says it.** A new failure resumes the same Claude session once (`claude -p --resume <id>`) with the failing output (redacted, last 200 lines). The session may write `merged/<n>` for a changed file and update `decisions.json`; the script applies it again and runs the checks again. A failure that is still there goes to the top of the PR body ("## ❌ Checks that fail after the upgrade"), and the TLDR says so. The run still opens the PR, so the owner sees it.
- **A failure in a file that the run did not change, or that was already failing, is not the upgrade's fault**: it goes to the Verify section as "already failing", as `verify.mjs` checks do today.

## Steps

1. `checkDecisions()`: accept and check `answers` (allowed keys, plain JSON object). Test: a good `answers`, a key outside the four, a non-object.
2. Before the apply: deep-merge `answers` into the worktree's `bootstrap.json` (arrays replace, objects merge), run `render.mjs <wt> --upgrade` once to check it, and keep the merged file for the commit. Test: after the run, `verify.mjs` shows no `config-drift` for a CONFIG value that the fake session saved.
3. Move `installDeps()` before the first check. Add `repoChecks(wt, params)`: runs the lint and type-check commands, gives `{ id, ok, tail }` per check. Run it before and after the apply. Test with a fake lint command that fails only after the apply.
4. The fix round: on a new failure, resume the session with the output, apply again, check again. Test: a fake session that fixes the file in round 2 (PR body has no ❌ section), and one that does not (the section is there, the run still opens the PR).
5. `prBody()`: the ❌ section and the TLDR line; the saved answers in the Reference list ("Saved in bootstrap.json: …").
6. `references/unattended.md`: write `answers` with the repo's kept CONFIG values (only fields that exist in `references/bootstrap.example.json`; a value with no field goes to `impact.leftOut`); the fix-round prompt.
7. `changelog.d/` entry.

## How to verify

- `node --test test/bootstrap-upgrade-run.test.mjs test/bootstrap-project.test.mjs`, then `npm test`.

## Out of scope

- Template updates: the collector (`.plans/20261127-230103-template-updates-collector.md`) brings them back to claude-config.

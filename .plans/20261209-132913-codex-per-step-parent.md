# Plan: Codex or Claude per pipeline step — parent plan

> **Master plan.** This file holds no implementation steps.

- **Base**: main
- **Parent**: .plans/20261208-161147-pipeline-diet-3-parent.md (item 8)
- **Tickets**: orangeGoran/claude-config#112
- **Sprint**: pipeline-diet-3

## Goal

Item 8 of the parent plan (owner decision 2026-12-09): Codex takes work from Claude, one engine switch per pipeline step (implement, test, verify › code-review, verify › test-review), with the values `claude` and `codex`. Every switch is `claude` by default, so the #101 measurement runs stay Claude-only. A step falls back to Claude when Codex is missing, not logged in or near its limit. The order of the steps to switch (ticket #112): test-review, test, code-review, then implement.

The work needs two PRs: the two review steps run inside the Claude verify session and need no new launcher session type; the test and implement steps need a new kind of session in the launcher (`codex exec` in place of `claude -p`), with the hook checks and the bookkeeping in `auto-pipeline.sh`.

## Plans

1. **8a — The engine switch and the two review steps on Codex** — `.plans/done/20261209-132913-codex-review-steps.md` (merged in PR #185). The dashboard setting (one switch per step, ⚙ Settings), the env values of a launch and a resume, the Codex limit fallback, the launcher flags, `/skill-4-verify` with `--code-review-engine` and `--test-review-engine`, and a Codex `test-review` skill in `.codex/skills/`. Same change in the templates. Validated, READY.
2. **8b — Codex sessions for the test and implement steps** — `.plans/20261211-204950-codex-test-implement-steps.md`. The launcher runs `codex exec` with `.codex/skills/pipeline-test` and `.codex/skills/pipeline-implement` (each follows the Claude skill text with a list of replacements) as a step of the session chain; after the step it runs the checks of the Claude hooks (no commit: `HEAD` unchanged; no file under `.claude/`, `.vscode/` or `.codex/`; the post-edit lint of each changed file) and writes the status, the Timeline and the handoff cut line itself. A test step whose plan has a Browser test section runs on Claude: the owner's sandbox answer (no network, also not `localhost`) leaves no local browser or dev server to Codex. Builds on the settings file, the env names and the fallback of 8a.

3. **8c — Protected paths and move checks in the reviews** — `.plans/20261212-004636-codex-step-protected-paths-move-review.md` (ticket #205). The check after a Codex step (`codex-step.mjs check`) also refuses a path of the project's `rules.protectedPaths` (PR #201 Decision Sheet item 1, F9). The code review (a move-check subagent in `/skill-4-verify` Step 1 and the Codex `validate-implementation` skill) and the test review (`test-reviewer` agent, which the Codex test-review skill follows) check the move risks of the last #112 comment by name: `export let` behind a copy (a live re-export is fine), an object spread that drops get/set, `ctx` read at module level, a fallback with the wrong kind of value, stale old paths. Templates only; the repo gets it with `/bootstrap-project --upgrade`.

## Decisions taken by the owner

- 2026-12-09 (parent plan): one engine switch per step; `claude` by default; Codex skills in `.codex/skills/` follow the Claude skill text with a list of replacements; the hook checks run in `auto-pipeline.sh` after a Codex step; fallback to Claude when Codex is missing or near its limit; the same change in the templates.

- 2026-12-09, 8a Question 1 = A: a Codex step that writes files runs with `--sandbox workspace-write` and no network (`-c sandbox_workspace_write.network_access=false`). 8b follows the same answer.
- 2026-12-09, 8a Question 2 = A: for a Codex review step inside the Claude verify session, that session runs the hook checks right after the Codex call; `auto-pipeline.sh` runs them after a Codex session of 8b.
- 2026-12-09, owner change 1A: the switch labels show what runs: code-review `Both (today)` / `Codex only`, test-review `Claude (today)` / `Codex`; the stored values stay `claude` / `codex` (lead decision: they are the contract of the file, the env values and the skill options). 8b uses the same idea for test and implement.

## Open decisions

- None.

## Later (not a plan yet)

- An `engines` field in the Insights run log, so Insights can compare Claude runs and Codex runs of the same plan size (the bar of #112). Until then the Timeline line `engines requested: …` of each run report (and the engine lines of the verify rows) says which engine ran.

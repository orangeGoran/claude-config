# Plan: Harness lessons (the pipeline learns from its own runs) — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

The runs of every registered project show the same problems again and again (refused commands, runs that stop, questions that the decision policy cannot answer, phases that cost much more than usual). Today a person sees a pattern by chance and writes it into `skills/bootstrap-project/references/lessons.md` and the templates by hand. After this work, the dashboard records these signals after each finished run, counts them across runs and projects, and the `shipyard` conductor brings a repeated signal to the owner as a go-list item. Only after the owner's `go` does a lead chat write the template-fix plan. After the fix merges, the signal list shows whether the signal stays away (fixed) or comes back.

The idea comes from Harness² (google-research/harness2): an "experience reflector" after each task keeps a lesson only with evidence. This work takes the evidence rule and the "after each run" timing. It does not take the automatic adoption: a template change reaches every project, and the owner merges.

## Findings (2026-12-09)

Data: the run logs of all 6 registered projects (`registryProjects()` in `apps/dashboard/insights.mjs`), read by a one-off `node -e` count in the planning chat.

- 382 run logs, 377 of them with at least one refused tool call, 5,366 refusals in all (`permission_denials` of the result lines in the stream-json log).
- The most frequent shapes (first word + sub-command or flag): compound commands 2,157 (347 runs, 6 projects), `git -C` 835 (298 runs), `curl -s` 171 (98 runs), `Write` 148 (75 runs), `git submodule` 137 (129 runs, 1 project), `git grep` 121 (37 runs), `sed -i` 106 (83 runs), `node --check` 57 (35 runs), `lsof -nP` 56 (50 runs).
- Some refusals are on purpose (compound commands, `git grep`, in-place `sed`: lesson 33 of `lessons.md`). So a lesson needs a state "known, on purpose" that the owner sets once.
- All logs together are 4,056 MB, the largest 64.4 MB (`statSync` sum over the same files).
- Median "to PR" run since 2026-12-01: $26.62, 80M tokens, 124 minutes (86 runs of `insights.jsonl`).

## Decisions taken by the owner (2026-12-09, planning chat)

- **Signals go to the conductor, not to the scout.** The scout's Proposed column is ignored in practice. The `shipyard` conductor (group of claude-config, `on: true`) tracks the lessons and asks the owner in its owner message with a go list. Nothing is planned before the owner's `go`. (Question 1: A.)
- **The lessons list is private.** It lives under `~/.claude/pipeline-dashboard/`. Nothing goes to a public GitHub issue before the owner picks a lesson. A plan in this public repo names the projects only as aliases (`P1`, `P2`).
- **No A/B trials.** LLM runs are not deterministic, so one pair of runs proves nothing, and enough runs for a statistical answer cost too much. A fix that needs a test gets its own session. The evidence after a fix is the signal count in the real runs after the merge.

## Plans

1. **Run signals in the insights run log, and the lessons command** — `.plans/20261209-104406-lessons-from-run-signals.md`. Each line of the insights run log gets the run's signals (refused command shapes, `needs you:` kinds of the Timeline). A new command `node apps/dashboard/lessons.mjs` counts the signals of all runs (plus stopped runs and cost spikes from the fields the line already has) and prints the lessons with their evidence. The watcher already writes a line after each finished run, so the signals are recorded after each run from the first day. The owner can try the command on the old runs at once (after `insights.mjs --migrate`). No conductor change.
2. **The conductor tracks the lessons and asks the owner** — not written yet. A lessons state file (`new`, `asked`, `planned`, `dismissed`, `on purpose`, `fixed`, `back`), a `lesson-repeated` event to the conductor of the claude-config group when a signal reaches the threshold, a `lesson-back` event when a `fixed` signal shows again, `dash lessons <group>` and `dash lesson <id> <state>`, the conductor intro text (batch the lessons into one owner message with a go list; on `go`, send `/skill-1-plan` for the template fix to a lead chat; the fix plan adds the lesson line to `lessons.md`). Privacy rule for plan 2 (from plan 1's validation): a lesson key can hold a private plain word (a script name, a word of a stopped reason), never a credential; anything that goes into a public file names projects only as aliases and holds no key text without the owner's go. Open decisions of plan 2 are below.

## Open decisions

- **Plan 2: the threshold.** A signal becomes a lesson at 3 runs (the scout's `keyRepeat` value), or at a count per project. Proposal: 3 runs in the last 30 days.
- **Plan 2: the old backlog.** After the migration, about 15 shapes have 20+ runs at once. Proposal: the first event lists only the top 5 by run count, and the rest wait until the owner answers those (no flood of the owner message).
- **Plan 2: when a lesson is fixed.** Proposal: `fixed` when the signal is not seen in the next 10 runs of the projects that had it, after the fix PR merged; `back` when it shows again.

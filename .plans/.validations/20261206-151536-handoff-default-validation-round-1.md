# Validation round 1 — 20261206-151536-handoff-default

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round of this run)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | The loop can start Verify again; the loop-cap test expects three prompts on repeated `TESTED`, against the forward-only rule | VALID | `next_fresh_phase()` takes the started phases; a phase starts once, never `verify` after `document`; the test now expects two prompts |
| X2 | Codex (blocking) | `[ -nt ]` compares whole seconds in bash 3.2; a same-second handoff is missed; the test hid it with `sleep 1` | VALID | The cut is now a grown count of `— handoff: written; ` Timeline lines plus the file; no `sleep`; the chain test writes in the same second |
| X3 | Codex (blocking) | `VERIFIED` maps to needs-you on the dashboard; the gap between processes hides the live run | PARTIALLY VALID | The outcome part is wrong: `pipelineRunInfo()` (`apps/dashboard/server.mjs`) prefers the report's Outcome line `running`, which the launcher set at launch; `outcomeOf(status)` is only the fallback. The gap part is real but short (only `next_fresh_phase` and one Timeline line run there) and smaller than today's compaction gap, which has the same exposure. Recorded as a known limit under Decisions and Breaking changes; the step says no other work runs between two sessions. No liveness lock (scope) |
| X4 | Codex (should) | Negative `grep` checks succeed on exit 1 | VALID | Removed from How to verify; the absence is now a test assertion ("pilot parts gone", also AGENTS.md and the deleted script) |
| X5 | Codex (should) | Recheck plan 2's merged Step 3 before removing its pilot clause | VALID | Step 9 starts by reading the merged Step 3 |
| C1 | Claude | `SKILL.md` says "the `before-ship` update rewrites the whole file"; `grep pilot` does not catch stop names | VALID | Step 8 rewords it; the test checks `before-verify`, `before-ship`, `ship-checked` |
| C2 | Claude | Lesson 28 says every session is compacted | VALID | Step 12 edits lesson 28; Affected files updated |
| C3 | Claude | The compaction test needs transcripts with usage, or `compact_session` skips | VALID | The test's fake writes transcripts with `entrypoint`, the prompt and a usage line |
| C4 | Claude | The only cleanup-deletes-handoff test is in the deleted pilot block | VALID | Step 11 keeps it as `cleanup removes the handoff file` |
| C5 | Claude | Read the sixth argument as `${6:-}` under `set -u` | VALID | Step 4; the no-chain test calls with five arguments |
| C6 | Claude | Doc comments of `start_session` (`$6`) and `write_run_settings` (`$5`) | VALID | Steps 1 and 4; Affected files |
| C7 | Claude | The prompt test only greps the source | PARTIALLY VALID | No test runs a full `--resume` (preflight, worktree); the flag logic moves into `fresh_args()`, which a `pipelineBash()` test runs; the source test checks that both prompts call it |
| C8 | Claude | Roadmap says "Three plans"; parent lists four | VALID | Step 13 and Affected files |
| E1 | Claude (edge) | A verify-mode run resumed "to PR" reads a handoff with no Verify findings | VALID | Verify mode rewrites the handoff after Verify (no cut); the report wins on a difference |
| E2 | Claude (edge) | Gap between sessions | Same as X3 | — |
| E3 | Claude (edge) | Old pilot reports no longer refused by `--resume` | VALID | Breaking changes names it; step 15 removes the pilot worktrees by hand |
| E4 | Claude (edge) | Keep the words "Verify starts" / "Document starts" (`reportPhase()`) | VALID | Step 8 and the skill-text test |

Found by one validator only: X1, X2, X3, X4, X5 (Codex); C1–C8, E1, E3, E4 (Claude).

## Validation response

Applied: X1, X2, X4, X5, C1–C6, C8, E1, E3, E4 in full; X3 and C7 in part (reasons above). Rejected: the X3 claim that `VERIFIED` shows the run as needs-you between sessions (the Outcome line wins). No owner decision needed: every change is a safe engineering fix inside the plan's scope.

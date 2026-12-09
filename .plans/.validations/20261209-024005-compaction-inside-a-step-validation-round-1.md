# Validation round 1: 20261209-024005-compaction-inside-a-step.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (4 blocking, 12 non-blocking) — `20261209-024005-compaction-inside-a-step-validation-claude-1.md`
- Codex: ON — NEEDS REWORK (4 blocking, 2 non-blocking) — `20261209-024005-compaction-inside-a-step-validation-codex-1.md`
- Regressions: none (round 1 of this run).

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | Step 1 needs WebFetch; no allow rule in a headless run | VALID | Step 1 now reads `run-report.mjs` only; Context says the hook facts are the owner's research; step 14 checks them on the first real run |
| C-B2 | Claude | The run-overlay test calls `write_run_settings` with a slug; `pipelineBash()` lacks `compact_window` and `RUNS_DIR` | VALID (verified `RUNS_DIR` at auto-pipeline.sh line 48, before CONFIG) | Step 10 adds `compact_window` to that test; step 5 uses `${RUNS_DIR:-$REPO/.plans/auto-runs}`; Breaking changes and Affected files list it |
| C-B3 | Claude | `references/checklist.md` missing (core table, standard rows) | VALID (verified checklist.md lines 23, 77) | Step 8 and Affected files; a test asserts it |
| C-B4 | Claude | SessionStart `compact` also fires on the end-of-run manual `/compact` | VALID | `AUTO_PIPELINE_RUN_ENDED=1` on the `/compact` call; `post` prints "run has ended"; tests |
| X-B1 | Codex | `addTimeline()` returns text and does not write | VALID (verified run-report.mjs `addTimeline`, `checkReport`, `writeAtomic`) | Step 2 uses `checkReport` + `addTimeline` + `writeAtomic` |
| X-B2 | Codex | Recovery not phase-aware; skipped steps | VALID | Hooks print status, last 5 Timeline lines, every Step line; `Step <n>: skipped` line; tests |
| X-B3 | Codex | No allow rule for `run-report.mjs timeline` in this checkout | INVALID | This plan's own run uses this checkout's current skills, which do not call the new line; the template `RUN_EXTRA_ALLOW` holds the run-report rule (Claude validator confirmed) |
| X-B4 | Codex | `grep` checks have no allow rule | INVALID | `.claude/settings.json` has `Bash(grep *)` |
| C-N1, X-N2 | both | Quote paths with jq `@sh`; apostrophe path | VALID | Step 5; test with `Ana's repo` |
| C-N2 | Claude | Prove hooks run from `--settings` in a worktree | VALID | `post` writes `context restored`; step 14 checks both lines |
| C-N3 | Claude | Keep the skill call line in the summary | VALID | Step 2 `pre` text |
| C-N4 | Claude | Step lines only from implement; name the phase | VALID | merged with X-B2 |
| C-N5 | Claude | No Step line when no scoped run | VALID | Step 6 |
| C-N6 | Claude | Step 0 parse of `--report` | VALID | Step 6 |
| C-N7 | Claude | contracts.md Run report lines callers | VALID | Step 9 |
| C-N8 | Claude | Reuse `checkReport` / `writeAtomic` | VALID | merged with X-B1 |
| C-N9 | Claude | Session-id tests pass today; need `compact: 1` | VALID | Tests say regression guards; `compact: 1` |
| C-N10 | Claude | `run-usage --top` overstates B + A | VALID (note only) | Step 14 measurement note; no code change (scope) |
| C-N11 | Claude | Parent plan change uncommitted | INVALID for the plan | The conductor pushes the plan files |
| C-N12 | Claude | Off reasons not defined | VALID | Decisions list the four exact reasons; test asserts them |
| X-N1 | Codex | External behavior not provable from the repo | VALID | Harness constraints and step 14 |

Findings only one validator found: C-B1–C-B4 and most non-blocking items (Claude); X-B1 and X-B2 (Codex; Claude raised X-B1 only as non-blocking).

## Validation response

Accepted: C-B1, C-B2, C-B3, C-B4, X-B1, X-B2, C-N1–C-N10, C-N12, X-N1, X-N2. Rejected: X-B3 (the run uses this checkout's old skills; the template overlay has the rule), X-B4 (`Bash(grep *)` exists), C-N11 (the conductor pushes). No owner question.

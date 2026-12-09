# Validation round 3: 20261209-132913-codex-review-steps

This run: `--max-rounds 1`, after the owner answers of 2026-12-09 (Question 1 = A, Question 2 = A, owner change 1A: the labels `Both (today)` / `Codex only` and `Claude (today)` / `Codex`, stored values kept as `claude` / `codex`).

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issue — `20261209-132913-codex-review-steps-validation-claude-3.md`
- Codex (validate-plan): ON — NEEDS REWORK — `20261209-132913-codex-review-steps-validation-codex-3.md`
- Regressions: none (first round of this run; the owner-answer edits were checked by the Claude validator: applied the same way everywhere).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F42 | Codex B1 | A resume can start while a Codex run of a crashed session still writes; the tree check after the new call does not stop it | PARTIALLY VALID (round 2 F40 named it a known limit; the new fact: it also races with the crash recovery) | Step 12 item 2: a start marker `-codex-started.txt` (written before the call, `ended` after it returns); a marker with no `ended` stops the step with `BLOCKED` before any recovery or edit; the owner checks the process by PID and deletes the marker. Only allowed commands (Write, Grep); no `date` (no allow rule). Context and render test updated |
| F43 | Codex B2 | New endpoints must live in a route module (apps/dashboard/AGENTS.md, "An area's endpoints live in a route module of `routes/`") | VALID | Step 3 rewritten: `routes/engines.mjs` (`ENGINES_NEEDS`, `enginesRoutes(ctx)` with `routes`, `load`, `env`), `CTX` keys, `contextProblems()`, `...engines.routes`, `...engines.env()` in `runLauncher()`; new `test/routes-engines.test.mjs`; Affected files, Wiring, Mirror, Context (both merge orders), Tests, How to verify |
| F44 | Codex S1 | A controlled behavioral check of the sandbox and an interrupted revert check | RAISED BEFORE (round 1 F10, round 2 F28) | No change |
| F45 | Codex edge | A crash after the report entry but before the edit | INVALID for this plan | The existing crash recovery of test-review Step 0 compares the file hash with the recorded hash: an edit that never happened gives an equal hash, and the section is deleted. Not changed by this plan |
| F46 | Claude 1 | "No network" depends on the Codex default; a `config.toml` can turn it on | VALID | `-c sandbox_workspace_write.network_access=false` in Step 12 item 3, the Goal example and the Q1 decision; render test |
| F47 | Claude 2 | The sub-parent still lists the answered questions as open | VALID | Sub-parent: answers under Decisions, Open decisions `None`, item 2 reworded |
| F48 | Claude 3 | Stale clause: the grandparent already links the sub-parent | VALID | Split decision bullet fixed |
| F49 | Claude 4 | The code-review labels are wrong in a repo without the Codex review in verify | VALID | Card foot text and docs step name it |
| F50 | Claude 5 | Missing full stop in the Goal hint | VALID | Fixed |
| F51 | Claude edge | After a Codex `--fix`, the Claude fallback reviews a tree with the Codex tests | VALID | Step 12 item 4: the Claude review treats them as tests of the branch |

Found by one validator only: F42–F45 (Codex); F46–F51 (Claude).

## Validation response

Accepted and applied: F42 (partly), F43, F46–F51. Raised before: F44. Rejected: F45.

## Final edits check

Diff `pre-round-3` → plan read hunk by hunk.

- The first version of the marker rule used `date +%s` and `ls -lT` for a 65-minute limit; `date` has no allow rule in a headless run. Fixed in this check: the marker holds `started` or `ended`, read with Grep, so no time math is needed. The Context bullet and the render test were changed to match.
- Propagation of the route module: Affected files (route module, its test, the server changes), Wiring (two new rows, the env row), Mirror, Context (launch-routes plan), Tests, How to verify. `contextProblems()` is in `apps/dashboard/router.mjs` and imported by `server.mjs` (checked).
- Step numbers: unchanged (Step 3 replaced in place); the references to Steps 4, 5, 10, 12 and 13 still point at the right steps.
- Unresolved problems: none.

# Validation round 4 — 20261204-001650-handoff-pilot

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES — `.plans/.validations/20261204-001650-handoff-pilot-validation-claude-4.md`
- Codex (`validate-plan`): ON — NEEDS REWORK — `.plans/.validations/20261204-001650-handoff-pilot-validation-codex-4.md`

## Regressions from round 3 edits

- R1: round 3 (F11, `run-arm 0 --offline`) promised arm 0 "the arm A/B isolation", but step 6 switched it on only for an attempt report of arm A or B, and the A/B original-worktree denies would block arm 0. Fixed: `--pilot-arm --offline` applies the GitHub part only.

## Findings

| ID | Source | Finding | Verdict | Fix |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | Retry builds from the live HEAD of the run worktree, not the recorded head | VALID | Step 7: `git -C <repo> worktree add … <manifest head>`; retry test with a new commit and a removed worktree |
| F2 | Claude B2 | `run-arm 0 --offline` has no isolation trigger | VALID (R1) | Step 6 `--offline`; step 11; tests |
| F3 | Codex B1 | `git apply` rejects an empty patch | VALID | Step 7 skips empty patches; test |
| F4 | Codex B2 | Absolute skip-list symlinks point into the original | VALID | Step 7 link check and rewrite; Contracts link classes; test |
| F5 | Claude S | Tests for Session line, pilot resume, preflight refusal, status, cleanup --all | VALID | Tests |
| F6 | Claude S | Missing-token refusal test on `--pilot-arm` | VALID | bootstrap test |
| F7 | Claude S | `--fork` → `claude --fork-session` | VALID | Step 6 |
| F8 | Claude S | Bootstrap test counts two prompt lines | VALID | Step 1; test |
| F9 | Claude S | Global browser skill also sets `QA_RUN_SLUG` | VALID | Step 4: no edit to the global skill |
| F10 | Claude S | Dry-run push URL check | VALID | How to verify |
| F11 | Claude S | Handoff file not cleaned and listed by `--status` | VALID | Step 1; Affected files |
| F12 | Claude edge | `origin/<base>` moves; Step 1.6 two-dot range | VALID | Step 5 uses the pinned sha |
| F13 | Claude edge | Mistaken resume of the paused run | VALID | Step 1: refuses, changes nothing |
| F14 | Claude edge | Pilot worktrees as orphan runs | VALID (unverified) | How to verify: dry-run check |
| F15 | Codex S1 | Keep dry-run stop conditions | VALID (already in step 19) | none |

Found by one validator only: F1, F2, F5-F14 (Claude); F3, F4 (Codex).

## Final edits check

Diff of round 4 edits read hunk by hunk. Two propagation gaps found and fixed:
- Contracts `<manifest>` did not list the symlink classes that step 7 records → added.
- Affected files row of `auto-pipeline.sh` lacked `--fork`/`--offline`, the resume refusal and the handoff cleanup → added.
Cross-references ("step 7" in Contracts) point at the snapshot step. No unresolved problem.

## Validation response

Accepted: F1-F14 (F15 already covered). Rejected: none. Owner decisions: none new. Round 4 is the last round: status READY (round 4 edits self-checked).

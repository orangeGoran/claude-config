# Validation round 1 — 20261207-205558-plan-base-drives-run

- Claude (plan-validator): ON — NEEDS REWORK — `.plans/.validations/20261207-205558-plan-base-drives-run-validation-claude-1.md`
- Codex (validate-plan): ON — NEEDS REWORK — `.plans/.validations/20261207-205558-plan-base-drives-run-validation-codex-1.md`
- Regressions from the previous round: none (first round of this run).

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Codex | A bad `Base:` value (`-x`) falls back to the repo base | VALID | `planBase()` (`server.mjs`) gives null for `-x`; the plan's `plan_base_line()` mirrored it | D2 widened; `plan_base_line()` prints raw values, new `run_base_of()`; tests for empty, trailing text, two lines |
| C2 | Codex | plan-lanes takes the base from the plan text, not from the run | VALID | `plan-lanes.mjs` `noteHeader()`; it already reads each report (`RUNS_DIR` loop) | Step 6: the report's Base wins; test with a changed header |
| C3 | Codex | `--cleanup` uses `git branch -d`, not the sprint base | INVALID | `auto-pipeline.sh` `--cleanup`: `git branch -d` refuses a squash-merged branch on every base, also `main` today; the docs say to run `git branch -D` by hand. The plan does not change it. | Context: one line that says so |
| C4 | Codex | The launcher commit breaks verify mode and the one-commit contract | VALID | `skill-auto-pipeline/SKILL.md` "One commit per plan", items 5.2; verify mode commits nothing | D1 changed: no launcher commit; the plan must be on `origin/<plan base>` too |
| C5 | Codex | A plan already done on the sprint base can run again | VALID | no check in the launch loop | Step 4: SKIP when `.plans/done/<plan>` is on `origin/<plan base>`; test |
| C6 | Codex | How to verify lacks the full suite | VALID | `AGENTS.md` "Tests for logic changes" (npm test) | `node .claude/scripts/check-slot.mjs full` added |
| C7 | Codex | "Sprints run on the base branch only." stays | VALID | `docs/plans-dashboard.md` `## Sprints` | Step 12 replaces that line |
| C8 | Codex (should fix) | A stale local sprint branch | PARTIALLY VALID | the main checkout has no local sprint branch | `refOf()` uses `origin/<base>` for every base other than `BASE` |
| C9 | Codex (should fix) | The no-PR view reads the plan header | VALID | — | Step 10 reads the report's Base |
| C10 | Codex (should fix) | A failed fetch is always "missing branch" | VALID | — | D3 message names both causes; no fetch output printed |
| L1 | Claude | Verify, test-review and Codex compare with `@@BASE_BRANCH@@` | VALID | `skill-4-verify/SKILL.md` changed-files line, Codex line, test-review line; `skill-3-test/SKILL.md` scope line; `skill-auto-pipeline` item 3 calls `/skill-4-verify` without `--base` | D5; steps 7–9 |
| L2 | Claude | Bare `<base>` in items 5.2 and decision-sheet `git merge-base <base> HEAD`; the launcher commit confuses 5.2 | VALID | `skill-auto-pipeline/SKILL.md` items 5.2; `decision-sheet/SKILL.md` | D5: `origin/<base>`; D1 has no launcher commit |
| L3 | Claude | The launcher commit has no failure handling under `set -e` | VALID (moot) | `set -euo pipefail` | No launcher commit; step 4 checks use `if … continue` |
| L4 | Claude | The report's Base goes into allow rules unchecked | VALID | the run can edit its report; `--chat-rules` comment | D4: resume and `--chat-rules` check the value, exit 1 on a bad one; tests |
| L5 | Claude (non-blocking) | Harness details: bare origin, install and browser test off, poll for fake claude | VALID | `bootstrap.example.json`; `start_session` runs in the background | End-to-end setup written out |
| L6 | Claude (non-blocking) | `plan_base_line` must exit 0 with no line; pattern equal to `SPRINT_NAME_RE`; `mode_label` names `BASE_BRANCH`; explicit fetch refspec | VALID | — | Steps 1–4; new unit test |

Only Codex found C2, C3, C5, C6, C7. Only Claude found L1, L2, L4.

## Validation response

Applied: C1, C2, C4, C5, C6, C7, C8 (in part), C9, C10, L1–L6. Rejected: C3 (unchanged behavior on every base, documented in Context). No owner question: D1 to D5 are engineering choices inside the parent plan's decisions.

## Final edits check

Not run: round 1 has accepted fixes and `k` < 2, so round 2 runs.

# Validation round 2: 20261211-204950-codex-test-implement-steps.md

- Claude (plan-validator): ON — NEEDS REWORK (2 blocking, 10 should-fix) — `-validation-claude-2.md`
- Codex (validate-plan): ON — NEEDS REWORK (3 blocking, 2 non-blocking) — `-validation-codex-2.md`
- Regressions from round 1 edits: 0 (Claude confirmed every round 1 fix landed and agrees across sections)
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F23 | Claude | `chainSetup()` with `git init` in wt: `checkReport()` refuses a report outside `repoRunDirs(cwd)` | VALID | `run-report.mjs` template `repoRunDirs()` line 787, check line 816 | Opt-in `chainSetup({ git: true })`: main repo + `git worktree add`; existing consumers unchanged |
| F24 | Claude | New engine env names leak into tests | VALID | `pipelineBash()` passes `process.env`; 8a `NO_ENGINE` | `''` in `NO_ENGINE` and in `run()` env |
| F25 | Codex | Fallback before the post-edit lint skips the hook check on kept changes | VALID | plan step 11 order; parent item 2 | Check + lint always run before any fallback; phase rules read the Timeline lint line |
| F26 | Codex | No fail-closed handling for mark / check exit 2 | VALID | step 11 | Mark failure → fallback (Codex not run); check exit ≠ 0,1 → FAILED with Diagnosis; finish other exit → fallback; tests |
| F27 | Codex + Claude | Browser test command vs the run rule; no `/api/state` read tool | PARTIALLY VALID | rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` matches a command that starts with `DASH_PORT=`; the plan put HOME elsewhere | Command starts with `DASH_PORT=`, HOME after it; `curl -s …/api/state` named |
| F28 | Codex | Lint can rewrite a protected path: check again | VALID | — | Second check after lint + test |
| F29 | Claude | Breaking changes miss `chainSetup()` consumers; suite-cut test not in How to verify | VALID | `test/bootstrap-project-suite-cut.test.mjs` | Breaking changes line; command added |
| F30 | Claude | `usage()` range is `2,46p` | VALID | template line 120 | Fixed |
| F31 | Claude | `AUTO_PIPELINE_FRESH_SESSIONS=3` reason | VALID | `fresh_flag()` | Reason `fresh sessions 3` |
| F32 | Claude | Plan base source in `start_session`; `--base` of finish | VALID | `run_suite_between()` | `basename "$3"`; `origin/$BASE_BRANCH` |
| F33 | Claude | `stays` exit 2 | VALID | step 5 | Reason `plan not read` |
| F34 | Claude | `codex_step()` module gating | VALID | — | Stated inside `@@IF MOD_CODEX@@` |
| F35 | Claude | Rendering test text does not match the Limits line | VALID | Codex test-review Limits line | Exact line quoted |
| F36 | Claude | `questions: <n>` output unused | VALID | — | Removed |
| F37 | Claude | `set -m` on macOS bash 3.2 not verified | VALID (non-blocking) | — | The timeout test with a child process proves it |
| F38 | Codex | Real CLI `-o` outside worktree | RAISED BEFORE (round 1, F22) | — | Open item of the first real run (no change) |

Only Claude found F23, F24, F29–F37. Only Codex found F25, F26, F28.

## Validation response

All blocking findings are fixed in the plan. F38 repeats round 1 with no new evidence.

## Final edits check

Diff of `-pre-round-2.md` against the plan, read hunk by hunk, with the citation, cross-reference and propagation checks. Fixes made in this check (no validator read them):

- Decisions: the fresh-sessions reasons list now has `fresh sessions 3` (propagation of F31).
- Decisions: the lint decision names the lint file, the Timeline line, and that the lint runs before a fallback (propagation of F25).
- Contracts: the Timeline lines list has the lint line with its file, `codex hook checks: failed`, `not run`, `codex lint fixed` and `codex test re-run` (propagation of F25, F26).
- Step 15: "the size test of step 18" pointed at the wrong step; it now names the test in `test/bootstrap-project.test.mjs`.
- Tests: every chain case uses `chainSetup({ git: true })`; the lint case expects the line with the lint file.

Unresolved problems: none.

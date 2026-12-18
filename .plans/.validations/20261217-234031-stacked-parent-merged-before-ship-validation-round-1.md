# Validation round 1: 20261217-234031-stacked-parent-merged-before-ship

- Claude: ON (NEEDS REWORK) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: none (first round of the run)
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C1 | Claude | Fresh-session chain (`--fresh-sessions=all`) or compaction gives Finish the old `--base=auto/<parent>`; item 7.6 check skipped after the switch | VALID | Ship Step 1 and item 7.6 always run `ship.mjs base` when a Final base line exists; `stack: none` gives the switched Base (Decisions, steps 7, 8) |
| C2 | Claude | A resume before Ship switches too early: pre-Ship diffs and `ship.mjs case` plan-commit search would hold the parent's commits | VALID | Switch needs a Timeline `commit:` line; resume keeps the stacked base while the local ref exists (Decisions, steps 2, 3, 6, tests) |
| C3 | Claude | `test/bootstrap-project-ship-rules.test.mjs` asserts the old Ship row | VALID | Added to Affected files, Breaking changes, step 10, tests |
| C4 | Claude, Codex | Resume switch runs before the live-run guards | VALID | Step 6: switch after the pgrep, chain and `refuse_if_run_live` checks; test with a live chain |
| C5 | Claude | Error text copies git stderr (token in URL) | VALID | Step 2: fixed error texts |
| C6 | Claude | Check parent `baseRefName` equals the Final base | VALID | Steps 2, 3, Decisions, tests |
| C7 | Claude | `set -u`: use `${RUN_FINAL_BASE:-}` | VALID | Step 5 |
| C8 | Claude | `verify.mjs` deny-overlay list should get ship base | VALID | Step 10, Affected files, test |
| C9 | Claude | `repoTest` `ship()` adds `--base main`; use `invoke('base')`; fake gh for no-call cases | VALID | Step 4 |
| C10 | Claude, Codex | Preflight reads an old local `origin/<final>` after the switch | VALID | Step 3: the switch fetches the final base first; selftest checks the ref moved |
| C11 | Claude | Lane count 14 vs listed files | VALID | Lane re-run: 16 files |
| C12 | Claude, Codex | Final base check too loose (`-x`), stacked-base check differs from `stack_problem` | VALID | Step 2 mirrors `stack_problem`/`base_problem` rules; test cases |
| X1 | Codex | Two writes (Base, then Timeline) can leave a half switch | VALID | Step 3: one in-memory build, one `writeAtomic()`; failure/retry test |
| X2 | Codex | Unknown or missing PR state | VALID | Step 2: exit 2 `gh gave no PR state`; test |
| X3 | Codex | Recheck against the merged #373 content | PARTIALLY VALID | The plan has the Waits for line; the run starts from main after #373 merges. No edit. |

Only Claude found: C1, C2, C3, C5, C6, C7, C8, C9, C11. Only Codex found: X1, X2.

## Validation response

All blocking findings of both reports were applied to the plan. Accepted fixes this round: yes → round 2.

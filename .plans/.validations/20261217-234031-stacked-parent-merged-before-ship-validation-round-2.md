# Validation round 2: 20261217-234031-stacked-parent-merged-before-ship

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 edits: 0 (C1 to C12, X1, X2 checked in the snapshot diff; C2 was incomplete, see C2-1 and C2-2)
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C2-1 | Claude | A plan commit made by hand (or fast lane) writes no `commit:` Timeline line, so the switch would refuse wrongly | VALID | The plan-commit test is now `git cat-file -e HEAD:.plans/done/<slug>.md` (Decisions, steps 3, 4, tests) |
| C2-2 | Claude | Resume still switches before item 5.6 and the decision sheet | VALID | Resume keeps the stacked base while the local ref exists; switches only with no local ref (Decisions, Goal, step 6, tests) |
| C2-3 | Claude, Codex | Read-only report file does not make the rename fail | VALID | Read-only folder only, mode restored in `finally` |
| C2-4 | Claude | Final base line with no Base line gives `base: none` | VALID | Step 2: exit 1 with a fixed text; test |
| C2-5 | Claude | Read the report again before the write | VALID | Step 3 |
| C2-6 | Claude | New resume cases inside the launch test break its later checks; chain PID cleanup | VALID | Step 9: separate tests, `finally` cleanup |
| C2-7 | Claude | `--cleanup` prunes the local ref | VALID | Covered by the no-local-ref path of step 6 (Decisions names it) |
| C2-8 | Claude | Wrong stop text when `stack: kept` after a failed fetch | INVALID | Today's text already says "or no connection"; no change |
| C2-9 | Claude | Root AGENTS.md row names `base` before this repo's own copy | VALID | Step 14 Open items note |
| C2-10 | Claude | Goal named the web repo plan slug and branch | VALID | Goal: only "web repo" and the PR number |
| X2-1 | Codex | Parent branch deleted between `stack: kept` and Ship's fetch | VALID | Step 7: Step 2 retry with `ship.mjs base` after `fetch failed`; rendered text test; Decisions |
| X2-2 | Codex | Changelog validation command missing | VALID | How to verify: `changelog-validate.mjs --base origin/main` must print PASS |
| X2-3 | Codex | Recheck against merged #373 | VALID, no edit | Claude checked: #373 merged (`4f90309d`); key files on main equal the branch |
| X2-4 | Codex | Later resume after a switch keeps the base, no second Timeline line | VALID | Resume test case added |

Only Claude found: C2-1, C2-2, C2-4 to C2-10. Only Codex found: X2-1, X2-2, X2-4.

## Validation response

All blocking findings applied. Round 2 is the last round (`--max-rounds 2`).

## Final edits check

- Diff of pre-round-2 snapshot against the plan read hunk by hunk.
- Fix: the Goal still said the resume "does the same check" → rewritten to the keep-local-ref rule (Goal).
- Fix: no leftover `commit:` Timeline condition (grep found none outside the round 1 decision text).
- Lane re-run: `full (R1 size: 16 files, limit 4)`, unchanged.
- Unresolved: none.

Status: READY (round 2 edits self-checked).

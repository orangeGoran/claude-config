# Validation round 3: 20261129-085803-pipeline-finish-step

- Claude (plan-validator): ON (APPROVE WITH CHANGES, 2 blocking, 7 should-fix, 3 edge cases)
- Codex: ON (7 blocking, 2 non-blocking)
- Regressions from round 2 edits (step a): 2, both found by the validators (H1, H2 below) and fixed this round. Citations of the round 2 hunks (`is_final_status()`, Step 5.5, `field-list`) were opened again and hold.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| H1 | Claude | REGRESSION of round 2 (`RUNNING`): a resume after a crash in the finish step runs the Ship item again | VALID | Resume skips item 5.2 and item 7 when the report has a `PR: <url>` line |
| H2 | both | REGRESSION of round 2: the "second pass of Part 1" for small older defects has no state, resume or commit rule | VALID | Small older defects are on the Part 1 list; no second pass |
| H3 | both | `q<n>` line format differs from Contracts; the item text is lost when the URL replaces it | VALID | `- q<n>: <item text> \| <state>` everywhere; equal texts by order |
| H4 | Claude | Oscillation Decision still says the report holds what each fix changed | VALID | Text says one-line gist, second guard |
| H5 | both | Watcher reason is wrong (Outcome stays `running` during the session; snapshots may miss the change) | VALID | Reason now only `is_final_status()`; watcher claims removed from Decision and Breaking changes |
| H6 | Claude | Report protocol status list not updated | VALID | Step 7 adds the `PR OPEN` → `RUNNING` → `PR OPEN` line |
| H7 | Claude | Two writers of `RUNNING` | VALID | Only `skill-auto-pipeline` writes it, before item 7.5 (also covers the crash-in-7.5 edge case) |
| H8 | Claude | `/test-review --fix` files and new files have no edit line or hash | VALID | Edit lines after `/test-review`; `new` for a new file |
| H9 | Claude | `manual-only` label | VALID | Step 15 |
| H10 | Codex | Crash between the fix commit and the `committed` line | VALID | Step 0 reads `git log origin/<headRefName>..HEAD` for the fix subject |
| H11 | Codex | Part 2 `done` blocks retries of failed actions | VALID | Part 2 runs again on each resume, skips actions that have a URL |
| H12 | Codex | Part 1 reads the local sheet, not the live ticks | VALID | Tick state from the live PR body |
| H13 | Codex | Part 4 sheet rebuild lacks `--report`, `--plan`, `--base` | VALID | Passed; interactive fallback named |
| H14 | Codex | Failed body edit marks Part 4 done | VALID | `BLOCKED: finish (PR body not written: …)`, no done line |
| H15 | Claude | Edge: resume preflight with the plan in `.plans/done/` | NOT CHECKED, no change | Existing pipeline resume behavior (item 5.2 already resumes after the move); out of this plan's scope |
| H16 | Codex | Predecessors not merged; text-only tests | RAISED BEFORE (round 1, F27, F28) | No change |

Only Claude: H1, H4, H6 to H9. Only Codex: H10 to H14.

## Validation response

Applied H1 to H14. H15 not changed (existing behavior). H16 raised before.

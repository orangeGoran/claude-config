# Validation round 4: 20261130-140002-follow-up-turns-end-clean

- Claude: ON (APPROVE WITH CHANGES, no blocking issue), report `-validation-claude-4.md`
- Codex: ON (NEEDS REWORK), report `-validation-codex-4.md`
- Regressions from round 3: none (Claude checked the round-3 diff: order, test strings, cross-plan texts, pr-feedback layout).

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| 1 | Browser-test scope comes from the plan's Browser test section, which can be `None` or other screens | Codex | VALID | Scope from this turn: routes of the screens that render the changed files, siblings by Grep of the changed component; the plan gives only account and data rules; test strings |
| 2 | `/pr-feedback` has its own commit/body/push sequence; overlapping steps | Codex | PARTIALLY VALID | The rule now says it is for a chat turn outside `/pr-feedback`; `/pr-feedback` gets only the state check and the tick exception; its browser test and evidence are Out of scope (four hands-off plans edit it) |
| 3 | Failure handling: report and closing block after a partial failure | Codex | VALID | Timeline line `follow-up pending: <short sha> — <steps left>`; never claim an edit that failed; Open line says what is left |
| 4 | Retry state, SHA reuse, failed comment read | Codex | VALID | A retry reads the pending line, reuses the commit, runs only the steps left; a failed comment read posts nothing |
| 5 | A tick made between the read and the edit cannot be detected | Codex | VALID | Limit stated in the rule; the closing block asks the owner to check |
| 6 | "with their note and their number" conflicts with decision-sheet renumbering and text matching | Claude | VALID | "and their number" dropped; "Match such a box by its text without the note"; Decisions explain |
| 7 | "except the ticket row" wrong without tickets; Context and Decisions disagree | Claude | VALID | Both Step 2.5 ticket rows say "No"; the follow-up's ticket step posts only with `HAS_TICKETS`; texts aligned |
| 8 | Tests do not cover failure and retry paths | Codex | VALID | Assertions for the pending line, commit reuse, failed-read rule and the concurrency limit |
| 9 | The follow-up report is not in the repo | Codex | VALID, no change | The report is in a client project's scratchpad; the public plan names it by date only (hard rule: no private paths) |

## Validation response

All findings applied, except 2 (partly, with the reason) and 9 (no change, hard rule).

## Final edits check

`diff -u` of `-pre-round-4.md` against the plan: every hunk does what its finding asked. Checks:
- Citations: skill-3-test Step 2.5 ticket rows (both variants say "No") and decision-sheet Step 5 "Numbers start at 1" re-read.
- Cross-references: the intro line still contains "ends with these steps, in this order" (the order test anchor); step numbers unchanged.
- Propagation: scope, pending line, failed read, concurrency limit and the `/pr-feedback` boundary are in Decisions, Step 1, Tests and Out of scope.
- Fix made in this check: the claim "hands-off plan 3 owns `/pr-feedback`'s sequence" was not verified; replaced in Decisions and Out of scope by "a separate change after the four hands-off plans that edit it (an open item for the hands-off parent)".
- Unresolved problems: none.

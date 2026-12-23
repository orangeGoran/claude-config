# Validation round 1: 20261223-150046-epic-data.md

- **Claude**: ON (APPROVE WITH CHANGES)
- **Codex**: ON (NEEDS REWORK)

## Findings

| F# | Raised by | Severity | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | An open ticket below a closed, sprint or outside parent is in no list | VALID | Rule 11, steps 5 and 7: the parent key is saved, tests added |
| F2 | Claude | Blocking | A plain HTTP 403 stops all later repos | VALID | Step 8: only a rate-limit text or HTTP 429 stops; test added |
| F3 | Claude | Blocking | A plan that waits for the PO before its start gets a wrong reason | VALID (`watcher.mjs` `notNow()` holds it) | Rule 6, tests |
| F4 | Codex | Blocking | The plan rows have no `hasPipeline`, `slotWaiting()` needs it | VALID (`listPlans()` gives no such field) | Step 3, test |
| F5 | Codex | Blocking | A parent with an incomplete read can look like a ticket with no epic | VALID | Rule 13: the list `unread`, tests |
| F6 | Codex | Blocking | A skipped parent stays in `unread` forever | VALID | Rule 13 and step 5, test |
| F7 | Codex | Blocking | The error of a parent read is not saved or printed | VALID | Steps 8 and 13, tests |
| F8 | Codex | Blocking | An archived plan has `run: null`, so its run start is lost | VALID (`project-runs.mjs`, archived rows) | Steps 4, 5 and 11: `runStart` from `pipelineRunInfo()`, test |
| F9 | Codex | Blocking | No test of the cross-site refusal | VALID | End-to-end test added |
| F10 | Claude | Should fix | The jq filter has no GitHub field names | VALID; names checked with a read-only call | Step 7 has the full filter; an issue with no `total` fails the read |
| F11 | Claude | Should fix | The first text line when one repo was never read, or the refresh is off | VALID | Step 13 |
| F12 | Claude | Should fix | The case of the ticket keys | VALID | Contracts: `ticketKey()`, test |
| F13 | Claude | Should fix | The order of the tickets | VALID | Contracts, test |
| F14 | Claude | Should fix | The state column is too narrow | VALID | 18 characters, example changed |
| F15 | Claude | Should fix | `workRows()` in rule 5 | VALID | Rule 5 |
| F16 | Claude | Should fix | The marker is trusted from any author | PARTIALLY VALID: it only hides a row | Rule 3 has the deviation and its reason |
| F17 | Claude | Should fix | A row in the root `AGENTS.md` table | INVALID: the table comes from `.claude/bootstrap.json` (`stack.extraCommands`), which a run cannot write, and the guide has the list of all `dash` commands | None |
| F18 | Codex | Concern | The list age and the sub-issue age differ | PARTIALLY VALID: the mark check makes unchanged rows as fresh as the list | The calls section says so |
| F19 | Both | Concern | The call counts have no command | VALID | The command is there, and the numbers are called observations |
| F20 | Claude | Edge case | Nested epic, only dropped tickets, empty PR list, no lock, `unclear`, a moved list page | VALID | Rules 6 and 14 to 17, step 8, tests |

Only Claude found F1 to F3 and F10 to F17. Only Codex found F4 to F9 and F18.

## Regressions

None (first round of the run).

## Validation response — 20261223-150046-epic-data.md

Accepted and fixed: F1 to F15, F19, F20.

Partially accepted:
- F16: the reason for the deviation is in the plan; no author check, because the marker starts no action.
- F18: no second age in the text; the plan says why the facts are as fresh as the list.

Rejected:
- F17: the root command table is rendered from `.claude/bootstrap.json`; the guide lists the `dash` commands.

Status: all blocking items are fixed; the plan is ready for round 2.

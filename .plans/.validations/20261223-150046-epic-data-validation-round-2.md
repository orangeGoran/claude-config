# Validation round 2: 20261223-150046-epic-data.md

- **Claude**: ON (APPROVE WITH CHANGES)
- **Codex**: ON (NEEDS REWORK)

## Findings

| F# | Raised by | Severity | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | A ticket of a shown epic can be in the list of tickets with no epic | VALID | Rule 11, test |
| F2 | Codex | Blocking | The group filter does not say which tickets of a shared epic it keeps | PARTIALLY VALID: no group per ticket is necessary | Step 13: a shared epic prints whole, with the same counts; test |
| F3 | Codex (Claude: should fix) | Blocking | A failed first PR read sets `at`, so an open PR shows as not started | VALID; the retry exists (`prsFor()` reads again after `PR_TTL`) | Rule 16 and `prErrors`, tests |
| F4 | Codex | Blocking | The GitHub errors are not redacted | VALID | Steps 8 and 11: `ctx.redact()`, test with a fake token |
| F5 | Codex | Blocking | The tests are not in `apps/dashboard/test/` | INVALID: `apps/dashboard/AGENTS.md` ("A new feature is a folder in `features/`") puts the tests of a feature in its folder, and `npm test` runs `apps/dashboard/features/*/*.test.mjs` | None |
| F6 | Codex | Blocking | No check of the jq filters before the merge | VALID | The issue list has no jq now: `issueRow()` is tested with a fixture. The text of `SUB_JQ` runs with `jq` in a test |
| F7 | Claude | Should fix | A bullet for the PO in the plan file also holds a plan | VALID (`watcher.mjs` `notNow()`) | Rule 6, steps 3, 5 and 11, test |
| F8 | Claude | Should fix | `gone` has no place in the file shape | VALID | Contracts, step 8 |
| F9 | Claude, Codex | Should fix | The freshness of a saved row | VALID; `completed` counts issues closed as not planned (read-only check on 3 parents) | The calls section, and step 5: the list wins; test |
| F10 | Claude | Should fix | The import of `slot-wait.js` and the shape of `pr` are not written | VALID | Wiring, Contracts |
| F11 | Codex | Concern | The changelog audience | INVALID: every entry of the dashboard in `changelog.d/` has `internal`, because it has no customers | None |
| F12 | Both | Edge case | `total` 0, `missing` below 0, the PO questions after a restart, a mark that comes back after a failure | VALID | Rules 9 and 17, step 8, tests |

## Regressions

None. Step a read each hunk of round 1: the citations, the step numbers and the propagation are correct. F1 is a case that the new rules 11 and 13 left open, not a break of something that was correct.

## Final edits check

Each hunk of this round was read again after the edit. No validator read these edits. Three problems were found and fixed:

- Step 5: the result shape had no `prErrors`.
- Step 11: the order of the PR read and `fullState()` was not clear.
- Step 13: the text about `never read` was broken.

Unresolved: none.

## Validation response — 20261223-150046-epic-data.md

Accepted and fixed: F1, F3, F4, F6 to F10, F12.

Partially accepted:
- F2: the filter prints a shared epic whole, so no new field is necessary.

Rejected:
- F5: the tests of a feature are in its folder (`apps/dashboard/AGENTS.md`), and `npm test` runs them.
- F11: the entries of the dashboard are `internal`.

Status: all blocking items are fixed; the edits of round 2 are self-checked.

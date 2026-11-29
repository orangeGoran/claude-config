# Validation round 3: 20261129-085802-pr-body-evidence-first

- Claude (plan-validator): ON, APPROVE WITH CHANGES, report `-validation-claude-3.md`
- Codex: ON, APPROVE WITH CHANGES, report `-validation-codex-3.md`

## Regressions (step a, round 2 edits)

- R3: round 2 F12 put the text "add an `open` line to `## Findings`" into the Summary bullet, before `## Screens`, so the order test (first `indexOf`) fails. Fixed: the text says "under Findings", and the tests match heading lines with regexes (Claude B1).

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | order test hits names inside sentences | VALID (R3) | heading-line regexes; Summary wording |
| F2 | Claude NB1 | `@@IF@@` switches inline in sentences; no `@@IFNOT MOD_CHANGELOG@@` pr-feedback case | VALID (contracts.md: whole-line blocks) | Step 2 rule line; literal part 1 lines; pr-feedback IFNOT case |
| F3 | Claude NB2 | commit mode without browser test | VALID | `None: this project has no browser test` variant |
| F4 | Claude NB3 | a pair that shows no row fails gate row c | VALID | `### Other screens` block; row c counts it |
| F5 | Claude NB4 | CI test cannot catch Step 2 misplacement | VALID | claim reworded |
| F6 | Claude NB5 | Needs you test fragile against inline text | VALID | heading-line regex |
| F7 | Claude NB6 | commit-mode Done when results source | VALID | from `## Tests` / `## Browser test`, else `not checked` |
| F8 | Claude NB7 | file name `<slug>-pr-body-live.md` shared with diet 2 | VALID | `<slug>-pr-body-board.md` |
| F9 | Claude NB8 | stale "other hits" sentence | VALID | removed |
| F10 | Claude NB9 | Goal example `None` vs `none.` | VALID | fixed |
| F11 | Codex B1 | pr-feedback does not rebuild Architecture | VALID | Step 6 rebuilds it from the diff; test |
| F12 | Codex B2 | board update can overwrite a tick made in between | PARTIALLY VALID (window is seconds; gh has no conditional edit) | read back and compare the checkbox lines; a difference goes to Timeline and Step 7 |
| F13 | Codex NB | Checks line with failures and skips | VALID | fourth format |
| F14 | Codex NB | AI output section | INVALID: the section is about AI text that the product writes (skill-1-plan template); skill outputs are template text, covered by render tests and the Harness constraints first-run note | none |
| F15 | Codex NB | depends on plan 1 format | INVALID: the `Waits for` line covers it, and plan 1 is on disk and was checked in round 2 | none |

Only Claude found: F1 to F10. Only Codex found: F11 to F15.

## Validation response

Applied F1 to F13. F14, F15 rejected with the reasons above.

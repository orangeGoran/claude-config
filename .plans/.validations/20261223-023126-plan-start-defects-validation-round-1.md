# Validation round 1 — 20261223-023126-plan-start-defects

Claude: ON (APPROVE WITH CHANGES). Codex: ON (NEEDS REWORK). Regressions: not checked (first round).

| F# | Raised by | Severity | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | both | Blocking | VALID | Start step fetches origin before the last check, in the watcher (Step 5) and the line (Step 8); failure behavior in D8; test with no fetch in between |
| F2 | Codex (Claude: concern) | Blocking | VALID | The questions at the launch are saved as a list; the origin copy is always read; a question that is not in the list holds (D4, Steps 7 to 9) |
| F3 | Codex | Blocking | VALID | `reasonNow()` uses the item read again after the await (Steps 9, 13); test added |
| F4 | Codex | Blocking | VALID | Gate values checked again with no await before the launch (D10, Steps 5, 13); test added |
| F5 | Codex | Blocking | VALID | Release note `audience: both` with customer text; changelog check in How to verify |
| F6 | Claude | Blocking | VALID | A saved sprint reason that is gone is removed (`gone()`, Step 12, also while the gate is closed); `sprintPaused()` checked separately (Step 7); tests added |
| F7 | Codex | Concern | VALID | The kept reason belongs to the item id (Step 10) |
| F8 | Claude | Concern | VALID | `check()` gives an error text for an unreadable file and for a throw (Step 8) |
| F9 | Claude | Concern | VALID | One fetch per repo and check, limit 15 s; the wait for the start lock is named in Context |
| F10 | Claude | Concern | VALID | AGENTS.md example of the exit code rule and the PO rule (Step 19) |
| F11 | Claude | Concern | VALID | Sprint kind named in the tests and the Browser test |
| F12 | Claude | Concern | VALID | Steps split |
| F13 | Codex | Concern | INVALID | "The review ran no tests" is a limit of the review, not a defect of the plan |

Found by one validator only: F3, F4, F5, F7 (Codex); F6, F8, F9, F10, F11, F12 (Claude).

## Validation response — 20261223-023126-plan-start-defects

```
Accepted and fixed:
- F1: fetch before the last check in the watcher and the line (Steps 5, 8, D8)
- F2: saved question list, origin copy always read (D4, Steps 7 to 9)
- F3: the holds of the current item count after the await (Steps 9, 13)
- F4: the gate is checked again before the launch (D10, Steps 5, 13)
- F5: audience both, changelog check added (Step 20, How to verify)
- F6: a gone sprint hold is removed; a pause is checked separately (Steps 7, 12)
- F7 to F12: item id of the kept reason, errors, fetch limit, docs, sprint kind, smaller steps

Rejected:
- F13: a limit of the review, not a plan defect

Status: all blocking items resolved; plan ready for round 2
```

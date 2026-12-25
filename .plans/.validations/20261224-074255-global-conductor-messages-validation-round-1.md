**Validation round:** 1 (k = 1 of 2)
**Target:** .plans/20261224-074255-global-conductor-messages.md
**Validators:** Claude ON (APPROVE WITH CHANGES), Codex ON (NEEDS REWORK)

| F# | Validator | Severity | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | A plain `tell` can pass a message that the chat did not read yet | VALID | R1, R2, R5: one `tell` sends one message; with more than one open message the server lists them and the chat gives a number. This replaces the proposed `--newer` |
| F2 | Codex | Blocking | A message read during a turn stays open, and a turn that claude starts by itself can pass it | VALID | R2: all messages go away when a background task is open at the end of a turn |
| F3 | Codex, Claude (edge case) | Blocking | A message between two turns replaces the kept one | VALID | R2: `TURN_GAP_MS`; both stay open |
| F4 | Codex (blocking), Claude (concern) | Blocking | `addEvents()` can throw after the queue write, so a retry sends twice | VALID | `onQueued` in `addEvents()`; `sent` follows the queue write (steps 5 and 12), with tests |
| F5 | Codex | Concern | "Word for word", but trimmed | PARTIALLY VALID | The chat itself gets the trimmed text (`chatMessage()`), so the same text goes on. R2 now says it exactly |
| F6 | Codex | Concern | No 404 test for an unknown path | INVALID | The route has no resource in its path, and the routing of unknown paths does not change. An unknown group is 400, as in `conductorAsk()` |
| F7 | Claude | Concern | "A self-started turn has an empty list" is not always true | VALID | Same fix as F2 |
| F8 | Claude | Concern | A live chat has no allow rule for `tell` after the restart | VALID | Old data, and an Open item of the report |
| F9 | Claude | Concern | No full run in How to verify | VALID | Added |
| F10 | Claude | Concern | Steps 8 and 14 are too long | VALID | Split into 8, 11, 12 and 16, 17, 18 |
| F11 | Claude | Concern | No end-to-end test with a picture | VALID | Added; the line has no plural form now |
| F12 | Claude | Concern | `waits: "limit"` ignores `LIMIT_SLACK_MS` | VALID | Step 12 uses it |
| F13 | Claude | Edge case | Two messages during one turn, answered in separate turns | VALID | R2: a kept message stays until the owner writes to the idle chat |
| F14 | Claude | Edge case | The conductor goes off or the lock is lost between the check and the write | PARTIALLY VALID | All runs in one call with no `await`; the result is `failed` with a text that fits each reason |

Regressions: 0 (first round). Raised before: 0. Lane: full, no change.

Found by one validator only: F1, F7 to F14 (Claude), F2, F5, F6 (Codex).

## Validation response — .plans/20261224-074255-global-conductor-messages.md

```
Accepted and fixed:
- F1, F13: one tell sends one message, picked by its number when more than one is open (R1, R2, R5, Contracts, steps 1, 6, 11, 13, tests)
- F2, F7: an open background task at the end of a turn removes all messages (R2)
- F3: a message in the gap between two turns is added beside a kept one (R2)
- F4: addEvents() calls onQueued after the queue write; later errors do not change "sent" (steps 5, 12, tests)
- F8, F9, F10, F11, F12: fixed as proposed

Partially accepted:
- F5: the text rule is now exact; the trim stays, because the chat itself gets the same text
- F14: no await between check and write; the text of "failed" fits each reason

Rejected:
- F6: no resource in the path, and unknown paths do not change; an unknown group is 400 as in conductorAsk()

Status: all blocking items resolved; next round follows
```

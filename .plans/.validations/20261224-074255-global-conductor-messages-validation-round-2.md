**Validation round:** 2 (k = 2 of 2)
**Target:** .plans/20261224-074255-global-conductor-messages.md
**Validators:** Claude ON (APPROVE WITH CHANGES), Codex ON (NEEDS REWORK)

| F# | Validator | Severity | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | A single open message can be one that the chat did not read (a restart in the turn, a first message with only pictures, a self-started turn) | VALID | R2: `unread`; such a message needs its number. Steps 1 and 8, tests |
| F2 | Codex | Blocking | A background task that ends before the end of the turn leaves kept messages open for the next self-started turn | VALID | R2: a task that was open at any time in the turn removes all messages; `background()` in steps 8 and 10, test |
| F3 | Codex | Blocking | The handler has no error boundary, and `bad group: <name>` repeats the input | PARTIALLY VALID | The answer is `bad group` now, as in all other group routes. No own boundary: all routes share the one in `server.mjs`, and errors of the writes are caught per group (step 12) |
| F4 | Codex | Blocking | No 404 test | RAISED BEFORE (round 1, F6) | No test. The contract now says why an unknown group is 400 |
| F5 | Codex | Concern | Check the names again after the merge of part 3a | VALID, already there | Step 1 |
| F6 | Codex | Concern | A failed AI line needs a clear report | VALID | AI output |
| F7 | Claude | Concern | Numbers start at 1 again after a restart | VALID | `n` comes from the time |
| F8 | Claude | Concern | The test setup needs `DASH_EPICS_MS=0`, `DASH_BRANCH_SUITE=0`, `DASH_NO_NOTIFY=1` | VALID | Browser test |
| F9 | Claude | Concern | Two `hold-own` tests depend on 500 ms | VALID | One uses `POST /api/chat/stop`; the gap is a unit test now |
| F10 | Claude | Concern | The start of a message with line ends is not defined | VALID | Contracts |
| F11 | Claude | Concern | The output is not clear when every group is `already` | VALID | Step 13 |
| F12 | Claude | Concern | A `failed` group still gets a line in the event log | VALID | Step 16 says it in the docs |
| F13 | Claude | Concern | `paused` with an old `gen` | VALID | Step 12 and the test |
| F14 | Claude | Concern | `conductor.mjs` has 803 lines | VALID | Context: the split is an open item of the report |
| F15 | Claude | Concern | Three comments become wrong | VALID | Steps 8 and 10 |
| F16 | Claude | Edge case | What the chat says when no message is open | VALID | R5 |
| F17 | Claude | Edge case | An old `owner-message` in the facts of the AI runs | VALID | AI output |

Regressions: 0 from the diff check of round 1. Raised before: 1 (F4). Lane: full, no change.

Found by one validator only: F2 to F6 (Codex), F1 and F7 to F17 (Claude).

## Final edits check

All hunks were read after the edits. No step was renumbered in this round. Found and fixed in the check: the command line in Contracts did not have `--message <n>`. No unresolved problem. No validator read the edits of this round.

## Validation response — .plans/20261224-074255-global-conductor-messages.md

```
Accepted and fixed:
- F1: a message that came during a running turn is "unread" and needs its number (R2, steps 1 and 8, tests)
- F2: a background task that was open at any time in the turn removes all messages at its end (R2, steps 8 and 10, tests)
- F6 to F17: fixed as proposed; numbers come from the time

Partially accepted:
- F3: "bad group" without the name, as in the other routes; the shared error boundary of server.mjs stays

Rejected:
- F4: raised before (round 1, F6); the path names no resource

Status: READY (round 2 edits self-checked)
```

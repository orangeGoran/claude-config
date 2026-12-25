# Validation round 2 — 20261224-074316-global-chat-link-cards

- Claude: ON — APPROVE WITH CHANGES (0 blocking)
- Codex: ON — NEEDS REWORK (3 blocking)
- Checked against the worktree of PR #497, commit c145581e.

## Findings

| ID | Raised by | Finding | Verdict | Evidence and fix |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking), Claude (edge case) | A read directly after a good click, during a refresh, still shows the old state | VALID | `relink()` waits for `running` in `epics-read.mjs`. The server keeps the found parent in memory until `relink()` ends: R2, R4, steps 5, 10 and 12, tests |
| F2 | Codex (blocking) | An old `mark` can keep a wrong row for up to 6 hours | VALID | `readSubs()` skips an equal mark. Step 8 sets the mark to null, test added |
| F3 | Codex (blocking) | No time limit for a request of the card | VALID | `post()` in `main.js` has no signal; `loadGroups()` has one. R5, step 17, test. The server already ends each `gh` call after 30 s |
| F4 | Codex | The limit of 5 cards is only an instruction to the chat | VALID | R1, step 1, test |
| F5 | Codex | Browser test steps 5 and 6 need a card with a button | VALID | Each step uses a fresh ticket |
| F6 | Codex | Check the references again after the merge of the predecessor | RAISED BEFORE (round 1, F8) | Round 1 made no edit, because of the `Waits for` line. No new evidence |
| F7 | Codex | An epic with a total but no `subs` entry | VALID | R2 row, test |
| F8 | Claude | A live `setInterval` keeps the card test open | VALID | `stream.js`, `initChatStream()`. Step 22 |
| F9 | Claude | A list as key passes the regular expression and gives 500 | VALID | Step 14, test |
| F10 | Claude | The PR check must come before the address check | VALID | R3 step 3, test |
| F11 | Claude | Missing switches of a test server with the watcher on | VALID | Browser test |
| F12 | Claude | How the test server starts and stops | VALID | Browser test: one click script through `run.mjs` |
| F13 | Claude | The lock can be lost during the reads | VALID | R3 step 6, test |
| F14 | Claude | Steps 14, 16 and 17 are long; a split is optional | PARTIALLY VALID | No edit: each step changes one file for one purpose |

Raised by one validator only: F2 to F7 (Codex); F8 to F14 (Claude). Regressions: 0. Raised before: 1.

## Validation response

```text
The 3 blocking findings of Codex are valid and fixed in the plan: the server remembers a new link until the saved reads have it, the marks of the changed epics are cleared, and the card has time limits. The other findings are fixed too. Not changed: the check after the merge (F6, answered in round 1) and the optional split of steps (F14).
```

## Final edits check

- Problem: step 8 said "change nothing" for a new parent with `rows` null, and also set its mark to null. Fixed in Steps, step 8: the mark changes only when the new parent has `rows`.
- No step was added or removed, so the step references are right.
- Unresolved: none.
- Lane check after the edits: `full (R1 size: 10 files, limit 4)`, as in the header.

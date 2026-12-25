# Validation round 1 — 20261224-074316-global-chat-link-cards

- Claude: ON — NEEDS REWORK (2 blocking)
- Codex: ON — NEEDS REWORK (5 blocking)
- Checked against the worktree of PR #497, commit c145581e.

## Findings

| ID | Raised by | Finding | Verdict | Evidence and fix |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | R3 refuses a missing `parent_issue_url`, but GitHub leaves it out for an issue with no parent | VALID | `gh api repos/orangeGoran/claude-config/issues/487` has no such key. R3 steps 3 and 4, Context and the fixtures changed; `sub_issues_summary.total` proves a complete answer |
| F2 | Claude (blocking) | `link-card.test.mjs` imports the chat feature with no `KNOWN_USES` entry | VALID | `test/features.test.mjs`, "feature imports outside their folders are listed". Added to Affected files, Wiring and step 22 |
| F3 | Codex (blocking) | The ownership check allows two writers with no lock, and the cache is not saved then | VALID | `ownsWatcher()` in `watcher.mjs`, `save()` in `epics-read.mjs`. R3 step 1 uses `holdsLock()`; `conductorNow` is gone from the plan |
| F4 | Codex (blocking) | The click does not check new sub-issues of the ticket | VALID | R3 step 5 added, with tests |
| F5 | Codex (blocking) | A parent URL that cannot be read counts as no parent | VALID | `issueRow()` gives null for it. R3 step 4 makes it an error |
| F6 | Codex (blocking) | `relink()` leaves the ticket in the rows of the old parent | VALID | R2 first row, R4 and step 8 changed, with tests |
| F7 | Codex (blocking) | No field for a retryable error | VALID | `error` added to the contract, R3, R5 and the tests |
| F8 | Codex | Check the references again on the merged predecessor | PARTIALLY VALID | The `Waits for` line starts the run after the merge, and the run reads the merged code. No edit |
| F9 | Codex | The log line of `relink()` needs `redact()` | VALID | Step 12 |
| F10 | Claude, Codex | A late answer to a question must not replace the state after a click | VALID | R5, step 16, tests |
| F11 | Claude, Codex | A block inside a longer fence must stay code | VALID | R1, step 1, tests |
| F12 | Codex | A failed first question leaves "Checking…" | VALID | R5 (**Try again**), step 17, tests |
| F13 | Codex | A failed `POST` and then another parent | VALID | R3 step 7, tests |
| F14 | Claude | Sub-issue rows that are not read give a wrong reason | VALID | New row in R2 |
| F15 | Claude | The rows need their own 400 | VALID | Step 14 |
| F16 | Claude | `esc()` keeps `"` | VALID | Step 15 |
| F17 | Claude | The `#` in the URL | VALID | Step 16, test |
| F18 | Claude | The intro must leave out tickets with another parent | VALID | Step 3 |
| F19 | Claude | The copy test needs a `package.json` | VALID | Step 4 |
| F20 | Claude | `withGroups()` needs `github: true`; remove `epics.json` | VALID | Step 23 |
| F21 | Claude | A refresh can replace the browser test facts | VALID | Browser test: `DASH_EPICS_MS=0` |
| F22 | Claude | Steps 7, 9 and 12 are too long | VALID | Split; now 26 steps |

Raised by one validator only: F1, F2, F14 to F22 (Claude); F3 to F9, F12, F13 (Codex). Regressions: none (first round). Raised before: 0.

## Validation response

```text
All 7 blocking findings are valid and fixed in the plan. The largest one: GitHub gives no parent_issue_url for an issue with no parent, so the old rule refused every good click. The click now needs the watcher lock, reads new sub-issues of the ticket, and has an error field. relink() removes the ticket from its old parent. Not changed: F8, because the plan starts only after the merge of its predecessor.
```

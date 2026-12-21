# Validation round 1: 20261221-115518-account-usage-insights.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (2 blocking). Report: `20261221-115518-account-usage-insights-validation-claude-1.md`
- Codex (`validate-plan`): ON — NEEDS REWORK (7 blocking). Report: `20261221-115518-account-usage-insights-validation-codex-1.md`
- Regressions from the previous round: none (first round).

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B2 | The v 2 → v 3 upgrade runs usageFields() again and can change stored phase costs when subagent transcripts are gone | VALID | ledger.mjs runRecord() reuse rule and usageFields() → loadSubagents(); the v 1 → v 2 upgrade kept the stored fields | Step 9: the upgrade keeps every stored usage field and reads the log only for the split; step 12 test with the subagent transcripts removed |
| F2 | Claude B2, Codex B6 | Existing tests that LINE_V 3 and the new fields break are not listed | VALID | insights-more.test.mjs insightsRuns case ("a v: 3 line is left out", exact key list), newer-format case uses v 3, v 2 asserts in insights-more and insights.test.mjs; routes-usage.test.mjs exact account object | Step 3 and step 12 list each changed assert; the newer-format case uses v 4 |
| F3 | Codex B1 (only Codex) | The run split reads every assistant message of the transcript, also later plan-chat turns in the same session; a run with some transcripts gone gives its unseen part to known accounts | VALID | docs/plans-dashboard.md "Chat usage log": plan chats continue the run session | Context rules and step 5: only the message ids of the run log are weighed (log tokens); a message or session with no transcript goes to Unknown; tests for both |
| F4 | Codex B3 (only Codex) | A backfill chat line is one session and day, not one turn | VALID | backfill.mjs backfillChats(): one line per session and local day | Context rule and step 4 chatAccount(): a backfill day with a switch is Unknown; test |
| F5 | Codex B4, Claude edge case | Shares rounded to 4 decimals may not add up to 1 | VALID | three equal shares give 0.9999 | Context rule: the largest share takes the rest; test with three accounts |
| F6 | Codex B5, Claude should-fix | The 40 MB budget does not cover transcript reads; no yielding or progress rule | VALID | ledger.mjs syncLedger(): only logSize counts in bytes | Steps 5, 6, 9, 10: transcript bytes count, the cache gets the rest of the budget, yields, always makes progress; tests |
| F7 | Codex B7, Claude should-fix | No test for the insightsBody() changes | VALID | dashboard-insights.test.mjs /api/insights case starts a test server with its own HOME | Step 13 extends that case: new fields and a new body after a change of either file |
| F8 | Claude should-fix (only Claude) | A session-cache error in out.errors makes --migrate exit 1 and the watcher log on every tick | VALID | cli.mjs exit rule; watcher.mjs logs out.errors | Step 10: out.sessionsWarning; cli.mjs prints it; cli.mjs added to Affected files |
| F9 | Claude should-fix (only Claude) | Wrong reference: loadSessionUsage() reads main transcripts; loadSubagents() reads every matching folder | VALID | run-usage.mjs loadSessionUsage() | Reference implementation and step 5 (larger file wins, a test) |
| F10 | Claude should-fix (only Claude) | Doc comments of runRecord(), insightsRuns(), syncLedger() still say v 2 | VALID | ledger.mjs comments | Step 9 updates them |
| F11 | Claude should-fix (only Claude) | "insightsRuns() drops v 2 lines today" is false | VALID | LINE_V is 2 today | Breaking changes reworded |
| F12 | Claude should-fix (only Claude) | Chat sessions with no transcript are looked up on every tick | VALID | the plan had no retry time | Step 6: missing map, retry after 10 minutes; test |
| F13 | Claude should-fix (only Claude) | ledger.mjs is 754 lines and could pass 800 | VALID | `wc -l` | Hard rules: new logic in accounts.mjs; an open item when it would pass 800 |
| F14 | Claude and Codex edge cases | A switch at the end of one read; a shorter or gone file; a missing projectsDir; a dry run; accounts after a cleanup | VALID | — | Steps 4, 5, 6, 9 and tests of step 7 and 12 |
| F15 | Codex should-fix (only Codex) | Escape account labels and tooltips | VALID | chat-kinds.js uses esc() and escA() | Steps 15 and 17 |
| F16 | Codex should-fix, Claude not verified | The private transcript facts and headless session-owner lines are not verified by the reviewers | PARTIALLY VALID | the planner's scan: 190 worktree transcripts with session-owner since 20 Dec | Context says so; the owner's check after the merge covers both |
| F17 | Claude context note | The parent plan holds the first 8 characters of real account ids; the repo is public | VALID (context file) | .plans/20261221-115517-account-usage-parent.md Facts | Parent plan: account 1, 2, 3 in place of the ids |

Findings that only one validator found: Codex F3, F4, F15; Claude F8 to F13.

Planner self-fix in this round: step 4 avoided a circular import (accounts.mjs does not import ledger.mjs); the features test path is `apps/dashboard/test/features.test.mjs`.

## Validation response

All 7 Codex blocking items and both Claude blocking items are fixed in the plan. All should-fix items are fixed. No finding needed an owner decision. No finding was rejected.

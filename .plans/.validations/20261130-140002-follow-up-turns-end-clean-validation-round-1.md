# Validation round 1: 20261130-140002-follow-up-turns-end-clean

- Claude: ON (APPROVE WITH CHANGES), report `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK), report `-validation-codex-1.md`
- Regressions: none (round 1)

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| 1 | pr-feedback Step 6 renumbering breaks hands-off plan 2 ("Step 6 item 2" by number) | Claude | VALID | State check at the start of item 1, no renumbering; Context corrected |
| 2 | Tick rule conflicts with pr-feedback Step 5 "Remove a question that a fix answered" and the after-PR partial rebuild | Claude, Codex | VALID | New pr-feedback Step 5 bullet (the existing bullet stays word for word: hands-off plan 1 step 14 replaces it by full text) and a partial sentence: a rebuild keeps chat-ticked boxes with their note; tests added |
| 3 | Order commit / SHA / state check / push / body edit ambiguous; example wrote the SHA before the commit | Codex | VALID | Fixed order in Decisions, Step 1 and the example; failure result defined (example item 8) |
| 4 | Answer-only turns not covered | Codex | VALID | Steps cover "changes code or answers a box"; answer-only skips checks/commit/push; example item 9; "1B" builds B first |
| 5 | Old-data rule treats missing evidence as absence | Codex | VALID | Three states; unknown → owner question in the Question queue; read-only query |
| 6 | Ticket evidence: no Tickets line, several tickets, no before picture | Codex, Claude (non-blocking) | VALID | Per ticket of the Tickets line, skip when none, after-only with reason |
| 7 | Changelog step omits /changelog-entry and the validator | Codex | VALID | Step 8, Hard rules and How to verify |
| 8 | Retake of shots vs new screen test for a code-review fix | Codex (non-blocking) | VALID | Separated in Decisions, Step 1 and Step 2 |
| 9 | Tests do not check ordering or rebuild compatibility | Codex (non-blocking) | VALID | Index-order assertions and rebuild-text assertions added |
| 10 | Waits-for: 125414 and hands-off plan 1 can run at the same time | Claude (non-blocking) | VALID | Waits for 125414 now; Context names the overlap with plan 1 and the test-file merge |
| 11 | "Do not ask first" needs its reason vs plan 140001 | Claude (non-blocking) | VALID | Context paragraph |
| 12 | Live data bullet split around a tag | Claude (non-blocking) | VALID | Two whole-bullet variants |
| 13 | Backslash quotes in the heredoc | Claude (non-blocking) | VALID | Plain double quotes; test checks no backslash |
| 14 | Partial variant 2 grammar | Claude (non-blocking) | VALID | "so they show" |
| 15 | Run report permission in a chat | Claude (non-blocking) | VALID | Context note |
| 16 | "62 sessions" has no source | Claude (non-blocking) | VALID | Source named (the 30 Nov report) |
| 17 | docs/roadmap.md says "Six plans" | Claude (non-blocking) | VALID, out of scope | Out of scope line; reported to the parent |
| 18 | Edge cases: concurrent body edit, CLOSED state, no screen changed, sheet before/after plan 1 | Claude, Codex | VALID | Read right before edit, change only own lines; not OPEN or failing lookup → no push; Done line text; tick rule names no section |

Only Claude found 1, 10-17. Only Codex found 3, 4, 5, 7.

## Validation response

All findings applied to the plan, except 17 (outside this plan; the parent owner updates the roadmap count).

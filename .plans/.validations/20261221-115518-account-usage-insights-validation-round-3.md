# Validation round 3: 20261221-115518-account-usage-insights.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (1 blocking, 10 should-fix). Report: `20261221-115518-account-usage-insights-validation-claude-3.md`
- Codex (`validate-plan`): ON — NEEDS REWORK (5 blocking). Report: `20261221-115518-account-usage-insights-validation-codex-3.md`
- Regressions from round 2 (step a): 1. REGRESSION: round 2 left the old `syncSessionAccounts` signature next to the new one in step 6 (Claude 6). Fixed in this round. The other round 2 hunks did what their findings asked.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1 (only Claude) | The watcher log-once and the CLI warning line have no test | VALID | watcher-insights.test.mjs "logs a run it cannot read once"; insights.test.mjs --migrate case | Step 10: a watcher case and a --migrate case; Tests, Affected files, How to verify |
| F2 | Codex B1, Claude 4 | An account with 0 share units but token units is dropped; the token units then miss 10000 | VALID | the two splits are rounded apart | Context: left out only when both are 0; test |
| F3 | Codex B2 (only Codex) | A turn after the part of the transcript read so far gets the last known account | VALID | step 6 reads in pieces and stops at the budget | Context and steps 4, 6: covered time, a turn or backfill day after it is Unknown until read; tests |
| F4 | Codex B3 (only Codex) | A transient transcript read error becomes a permanent Unknown | PARTIALLY VALID | syncLedger() skips an unchanged v 3 line | Steps 5 and 9: a non-ENOENT read error gives retry: true, no line is written, the run is deferred and read again; ENOENT stays Unknown. No separate retry timer: the deferred run is read on the next call |
| F5 | Codex B4 (only Codex) | A resumed run whose earlier transcript was deleted loses its known split | PARTIALLY VALID | the line keeps no split per session | Rejected as a code change: Claude Code keeps transcripts 30 days by default, and a split per session on every line is new data for a rare case. Accepted as a documented limit: Context and step 18 |
| F6 | Codex B5, Claude 1 | The page call of insAccountPanel() does not pass the looks map | VALID | step 16 had two arguments, step 15 three | Step 16: one accRows / accLooks / names built once, passed to both; test of the page render path |
| F7 | Claude 2 (only Claude) | "Most expensive runs" is drawn in the Plans view too | VALID | page.js insTopPanel call is outside the ternary | Step 16: the looks are built in every view |
| F8 | Claude 3 (only Claude) | .insacct parts need the class pcx, else --pc is not set | VALID | plan-tree.css .pcx rule | Step 16 and step 17 test |
| F9 | Claude 5 (only Claude) | Float "adds up to exactly 1" asserts are fragile | VALID | node -e float check | Steps 7 and 14: unit sums and a $0.01 tolerance |
| F10 | Claude 7 (only Claude) | Say the cache sync runs inside the ledger lock and the fence error is matched by identity; the temp file goes on a write error too | VALID | ledger.mjs upErr rule | Steps 6 and 10 |
| F11 | Claude 8 (only Claude) | insights.test.mjs --migrate v 1 upgrade asserts v 2 | VALID | insights.test.mjs | Step 12 |
| F12 | Claude 9, Codex S1 | The Browser test compares fixture numbers with the real data of :4899 | VALID | — | Browser test: :4899 for the look only, numbers against the fixture |
| F13 | Claude 10 (only Claude) | The log-once reset rule is not said | VALID | watcher.mjs ledgerLogged | Step 10 |
| F14 | Codex edge (only Codex) | Re-check the log and report after the async transcript reads | VALID | ledger.mjs sameSrc check before the record | Step 9: the check moves after the await; test |
| F15 | Codex edge (only Codex) | A file that grows all the time can take every budget | VALID | — | Step 6: oldest readAt first; test |
| F16 | Codex not verified | The transcript facts are not verified by the reviewers | RAISED BEFORE (round 1, F16) | no new evidence | none |

Findings that only one validator found: Codex F3, F4, F5, F14, F15; Claude F1, F7, F8, F9, F10, F11, F13.

## Validation response

All blocking items are fixed in full or in part (F4, F5 with the reasons above). The regression of round 2 is fixed. No finding needed an owner decision.

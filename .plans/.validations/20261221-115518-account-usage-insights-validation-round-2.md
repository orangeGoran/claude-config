# Validation round 2: 20261221-115518-account-usage-insights.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (0 blocking, 12 should-fix). Report: `20261221-115518-account-usage-insights-validation-claude-2.md`
- Codex (`validate-plan`): ON — NEEDS REWORK (3 blocking). Report: `20261221-115518-account-usage-insights-validation-codex-2.md`
- Regressions from round 1 (step a): none found. The step references in Context and Tests (steps 3, 7, 9, 12, 13) point at the right steps. Claude's item 9 (the parse order claim of step 9, "usageFields() returns the parse") is a defect that round 1 added: counted as fixed below (F2).

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B3 (only Codex) | The session cache write has no watcher fence; a catch would hide a lost lock | VALID | watcher.mjs passes beforeWrite: fence to syncLedger(); ledger.mjs rethrows its error | Steps 6, 10: beforeWrite right before the rename, its error goes up; tests in steps 7 and 12 |
| F2 | Claude 1 (only Claude) | Parse order: runRecord() is sync and parses inside usageFields(); runAccounts() is async | VALID | ledger.mjs runRecord() and usageFields() | Step 9: syncLedger() parses once and passes the parse to both; Breaking changes: new optional arguments |
| F3 | Claude 2, Codex round 1 follow-up | "The largest takes the rest" stores float noise; float sums may not equal 1 | VALID | node -e: 0.2+0.7+0.1 is 0.9999999999999999 | Context: whole ten-thousandths, tie rule, 0-unit shares left out; tests |
| F4 | Codex B2 | runAccounts() transcript reads are not bounded per tick; a partial split must not be stored | PARTIALLY VALID | ledger.mjs syncLedger(): the budget check runs before each log, a first larger log is still read | Deviation text and step 9: the same soft rule (checked before each run, one run read whole), never a partial split. A resumable split across ticks is rejected: the repo does not do that for logs either, and a run's transcripts are read once |
| F5 | Claude 4 | The cache gets about 0 budget during the upgrade; whole file or one line per tick | VALID | watcher.mjs maxBytes 40e6 | Step 6: pieces cut at line ends, fixed minimum 8 MB per call; test with maxBytes 0 |
| F6 | Codex B1, Claude edge case | A moved transcript is never found again; "a file with another path" cannot trigger | PARTIALLY VALID | run-usage.mjs loadSessionUsage() | Step 6: a cached session whose file is gone is looked up again after 10 minutes; the dead clause is removed. A larger duplicate that appears later is not re-checked: a session file does not move between project folders in normal use |
| F7 | Claude 3 (only Claude) | sessionFiles() mirroring loadSessionUsage() does one existsSync per session and folder | VALID | run-usage.mjs loadSessionUsage() loop | Step 5 and the mirror line: list each folder once |
| F8 | Claude 5 (only Claude) | A transcript read error in runAccounts() makes the run fail | VALID | ledger.mjs catch puts the run in failed and errors | Step 5: a read error gives Unknown |
| F9 | Claude 6 (only Claude) | The Account cell has no colour source | VALID | .pcx takes --ph | Step 15: insAccountLooks() map for the panel and the cell; test |
| F10 | Claude 7 (only Claude) | insTopPanel() is called with two arguments in stats-panels.test.mjs | VALID | stats-panels.test.mjs | Step 16 defaults; Breaking changes; step 17 test |
| F11 | Claude 8 (only Claude) | The test title "the log is not read" becomes untrue | VALID | insights-more.test.mjs | Step 12: new title |
| F12 | Claude 9 (only Claude) | Wiring table misses SESSION_ACCOUNTS for ledger.mjs | VALID | step 10 uses it | Wiring table |
| F13 | Claude 10 (only Claude) | sessionsWarning is never logged by the watcher | VALID | watcher.mjs insights block | Step 10 and Affected files: log once |
| F14 | Claude 11, Codex S1 | Raw token weights also split the dollars; the split is an estimate | VALID | run-usage.mjs weightOf() and the start-count note | Context: share by weightOf(), tokenShare by tokens; "estimate" in the panel note and the guide |
| F15 | Codex S2 (only Codex) | Keep a direct v 1 → v 3 upgrade test | VALID | insights-more.test.mjs v 1 upgrade case | Step 12 |
| F16 | Codex edge case (only Codex) | Activity before the first session-owner line goes to the first account | VALID | — | Context and step 4: null segment; test |
| F17 | Claude 12 (only Claude) | The Browser test dashboard keeps the real HOME, so the real email shows | VALID | usage.mjs claudeAccount() reads HOME/.claude.json | Browser test: test HOME with a made-up account, DASH_USAGE_URL=off; the command keeps the DASH_PORT= start of its allow rule |
| F18 | Claude edge cases | A file gone between lookup and read; budget 0 on many ticks; equal largest shares; transcripts deleted before the first read | VALID | — | Steps 5, 6, Context, step 18 |
| F19 | Codex non-blocking | The transcript facts are not verified by the reviewers | RAISED BEFORE (round 1, F16) | no new evidence | none |

Findings that only one validator found: Codex F1, F15, F16; Claude F2, F7 to F13, F17.

## Validation response

Codex B3 is fixed in full; B1 and B2 are fixed in part, with the reasons above. All 12 Claude items are fixed. No finding needed an owner decision.

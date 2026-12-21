# Validation round 4: 20261221-115518-account-usage-insights.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (0 blocking, 10 should-fix). Report: `20261221-115518-account-usage-insights-validation-claude-4.md`
- Codex (`validate-plan`): ON — NEEDS REWORK (4 blocking). Report: `20261221-115518-account-usage-insights-validation-codex-4.md`
- Regressions from round 3 (step a): Claude 1 shows that round 3 F8 (`pcx` class) reached only the split bar parts, not the cell dots: counted as REGRESSION and fixed in this round. No other regression.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B1 (only Codex) | `names` in step 16 clashes with the project-chip `names` of renderInsights() | VALID | page.js renderInsights() declares names | Step 16: acctNames |
| F2 | Codex B2 (only Codex) | A full read that ends with a pending switch marks the time after it as covered | VALID | step 6 covered rule | Context: covered stays at the last time stamp while a switch is pending; step 7 test |
| F3 | Codex B3 (only Codex) | A backfill line needs coverage to the end of its day, also on a daylight-saving day | VALID | backfill.mjs one line per session and local day | Step 4: day end = next local 00:00 by Date parts; step 7 test with a made-up TZ |
| F4 | Codex B4, Claude 2 | A retry: true run is read on every tick and takes the budget | VALID | ledger.mjs budget check before each run; failed map with FAILED_RETRY_MS | Step 9: into failed (10-minute retry), not into errors; step 12 test with a second run |
| F5 | Codex S1, Claude 7 | covered never moves for an unchanged, fully read file; the last turn of an idle session stays Unknown | VALID | chat-session.mjs: the line at is Date.now() at the result | Context and step 6: an unchanged, fully read file moves covered to the call time; step 7 test |
| F6 | Claude 1 | Cell dots have no colour (no pcx) | VALID (regression of round 3 F8) | insights.css .insdot, plan-tree.css .pcx | Step 15 and step 17 test |
| F7 | Claude 3 (only Claude) | The "log changes during the reads" test passes without the feature | VALID | insights-more.test.mjs readFile hook case | Step 9: readTranscript option; step 12 test changes the log inside it |
| F8 | Claude 4 (only Claude) | The watcher and --migrate warning tests may never save | VALID | — | Step 6: save only on change; steps 10 and 12 tests have a chat line and a transcript |
| F9 | Claude 5 (only Claude) | The beforeWrite cache test can pass through the run append | VALID | ledger.mjs run append calls beforeWrite | Step 12: a call with no run to write |
| F10 | Claude 6 (only Claude) | No harness draws renderInsights() | VALID | dashboard-insights.test.mjs "run panels" reads source text | Step 17: source-text check plus a unit case with one looks map |
| F11 | Claude 8 (only Claude) | sessionFiles() lists all folders once per run (about 0.5 s each) | VALID | watcher.mjs limit 20 runs per tick | Step 5: sessionIndex() once per syncLedger() call, shared |
| F12 | Claude 9 (only Claude) | Wording: the backfill time, "last time stamp read", the type of covered and readAt | VALID | — | Context, steps 4 and 6 |
| F13 | Claude 10 (only Claude) | The Browser test .claude.json needs planDisplayName | VALID | usage.mjs claudeAccount() | Browser test |
| F14 | Codex edge (only Codex) | A transcript absent during an upgrade that comes back later | PARTIALLY VALID | — | Documented as a limit (Context, step 18); a transcript does not come back in normal use |
| F15 | Codex not verified | The transcript facts are not verified by the reviewers | RAISED BEFORE (round 1, F16) | no new evidence | none |

Findings that only one validator found: Codex F1, F2, F3, F14; Claude F7 to F13.

## Validation response

All 4 Codex blocking items and all 10 Claude items are fixed (F14 as a documented limit). No finding needed an owner decision.

## Final edits check

- Problem: step 6 said the cache uses "the index of the call", but `syncSessionAccounts()` had no index parameter. Fix (Steps, step 6 and step 10): the parameter `index = null` (built from `projectsDir` when missing), and step 10 passes the shared index.
- Problem: that fix left a stray backtick in step 10. Fix (Steps, step 10): the backtick is removed.
- The other round 4 hunks do what their findings asked. `sessionIndex`, `failed`, `readTranscript` and `acctNames` reach every section that names them (Wiring, Affected files, Steps, Tests). No step was added, removed or renumbered.
- Unresolved problems: none.

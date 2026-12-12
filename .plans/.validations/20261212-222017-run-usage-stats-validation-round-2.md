# Validation round 2: 20261212-222017-run-usage-stats.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issues (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK, 4 blocking (`-validation-codex-2.md`)
- Regressions from round 1 edits: 1 found in step a and fixed before the validators ran — a stale "Step 4" reference in Context (the page step became step 5 after the renumbering).

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | Codex window from Launched misses earlier launches in the same log | VALID | `auto-pipeline.sh` writes `- **Launched**: $(now)` in the report header at each launch; docs/plans-dashboard.md, Insights run log: a relaunch or resume writes to the same log | run start = earlier of Launched and first log timestamp (Codex window and run time); relaunch tests |
| X2 / C1 | Codex (blocking) + Claude | `\|` escape breaks the page table | VALID | `page/js/markdown.js` table flush splits on every `|` | cells use `¦`; test checks equal `|` count per row |
| X3 | Codex (blocking) | Missing report not defined as empty | VALID | plan step 3 | `ENOENT` report → null, other errors thrown; unit + route test |
| X4 | Codex (blocking) | Browser test copies a real run log | VALID | AGENTS.md, Test data | synthetic run with known values |
| X5 | Codex | `realpathSync` import missing | VALID | step 1 import list | added |
| X6 | Codex | Page checks are source-text checks | INVALID for this plan | the repo's page tests read served page files (`pageText()`), apps/dashboard/AGENTS.md page-module rule; the browser test covers the click | none |
| X7 | Codex | Verify Codex format with fixtures | RAISED BEFORE (round 1, X5) | — | none |
| X8 | Codex | 401/403/404 contract | INVALID | local dashboard, same access as `/api/report` (Endpoint access); 400 for unknown project is the existing pattern | none |
| X9 | Codex (edge) | Files vanish between check and read | VALID | — | `ENOENT` at read or stat → `(no run log)` |
| X10 | Codex (edge) | Measured + unmeasured in one step | VALID | — | `(+1 not measured)` in the row; test |
| X11 | Codex (edge) | Pane switch while a request is in flight | INVALID for this plan (the same today for `report` in `loadLog()`; not made worse) | `features/chat/log.js` `loadLog()` | none |
| X12 | Codex (edge) | Codex folder missing vs zero sessions | VALID | — | `unavailable` result and Totals text; test |
| C2 | Claude | `sessionMin` null rule differs from `addNull` | VALID | `ledger.mjs` `usageFields()` | follows `addNull` |
| C3 | Claude | No `model_usage_since_last_result` → tokens null | VALID | `run-usage.mjs` `sumModelUsage()` | Totals `n/a`; test |
| C4 | Claude | Step tokens vs total can differ | VALID | run-usage caveats | decision + Notes line |
| C5 | Claude | Last `token_count` with non-null info | VALID | — | step 2; test |
| C6 | Claude | Route test cleanup of report and log; project name | VALID | `test/dashboard-helpers.mjs` shared server | registered project, slug with no plan file, cleanup |
| C7 | Claude | #243 "Missing" item 2 not done | PARTIALLY VALID | — | decision: out of scope, the view covers the request |
| C8 | Claude | Builders lack a `tool_result` line | VALID | `insights.test.mjs` builders | `readResult()` builder |
| C9 | Claude | Sync parse in the server | INFO | same as the ledger | none |

Found by one validator only: X1, X3–X12 (Codex); C2–C9 (Claude). Both: X2/C1.

## Validation response

Accepted: X1, X2/C1, X3, X4, X5, X9, X10, X12, C2–C6, C7 (partial), C8. Rejected: X6, X8, X11 (reasons above). Raised before: X7.

## Final edits check

- Diff of round 2 read hunk by hunk; citations re-opened (`markdown.js` table flush, `auto-pipeline.sh` header lines, `ledger.mjs` `usageFields()`).
- Problem found: run time still started at Launched while the Codex window started at the run start (relaunch case). Fixed in Decisions ("Two total times"), Steps (step 1 `runMin`) and Tests (times test). Re-checked: consistent.
- Lane check: `full (off: pipeline.fastLane is not set)`, unchanged.
- Unresolved: none.

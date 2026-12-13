# Validation round 1: 20261212-222017-run-usage-stats.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (first round of this run)

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | Archived rows have `run: null`, so the archived-branch button never shows | VALID | `apps/dashboard/routes/project-runs.mjs` archived row object sets `run: null`; `pipelineRunInfo()` runs only in the `active` map | Button shows for every archived pipeline plan; Context corrected; page test for the 3 branches |
| X1 | Codex (blocking) | `sessionMin` would count the verify subtotal twice | VALID | `usageFields()` sums original rows; `formatTables()` adds the subtotal for display only | Step 1 computes `sessionMin` before the subtotal; test asserts it |
| X2 | Codex (blocking) | Codex usage hidden when the Claude log has no result line | PARTIALLY VALID (a pipeline run always has Claude sessions, but a run that stops after a Codex step has none finished) | `codex_step()` in `auto-pipeline.sh` writes Codex output outside the log | `runStats()` null only with no result line and no Codex session; Codex-only test |
| X3 | Codex (blocking) | Cache misses Codex files and subagent transcripts | VALID | the inputs are outside the log stamp | 5-minute max age in `cachedRunStatsText()`; unit test for age and for a new Codex file |
| X4 | Codex (blocking) | Missing log: `statSync` throws before `(no run log)` | VALID | plan step 3 stamp | `existsSync` first, no cache entry; unit + route test |
| C2 | Claude | No Launched line: Codex window undefined | VALID | — | No scan, note `Codex: not measured…`; test `from` NaN |
| C3 | Claude | 64 KB first-line read can cut a long line | VALID | — | read in 64 KB parts to the first newline, max 1 MB, with a note |
| C4 | Claude | Step marker search must skip line 1 (AGENTS.md text) | VALID | — | search after line 1; test |
| C5 | Claude | cwd can be a resolved path | VALID | — | compare with `realpathSync` too; test |
| C6 | Claude | Own Launched parse duplicates `reportFields()` | VALID | `ledger.mjs` `reportFields()` not exported | listed as a deviation, same parse rules |
| C7 | Claude | `routes.mjs` has no `path` import | VALID | `features/insights/routes.mjs` | step 4 adds the import |
| C8 | Claude | State tick calls the route while the pane is open | VALID (info) | `page/js/shell/state-poll.js` `if (ctx.logKey) loadLog();` | named in Context; cache covers it |
| C9 | Claude | 500 answer has no test | INVALID for this plan (no clean way to force a read error in the shared server; the handler mirrors `/api/insights`) | — | none |
| C10 | Claude | Route test must remove `.codex` from the test HOME | VALID | `/api/usage` reads it | `finally` cleanup |
| C11 | Claude / Codex | Browser test needs a throwaway HOME; `DASH_PORT` first | VALID | allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` | Browser test line |
| C12 | Claude + Codex | "repo-relative paths" claim is not fully true | VALID | `shortPath()` in `run-usage.mjs` | Hard rules and Notes corrected |
| C13 | Claude | Sibling: `/^(no report yet)$/` never matches | VALID | `features/chat/log.js` `loadLog()` | step 5 fixes it; Context and Affected files |
| X5 | Codex | Verify Codex fields with fixtures | VALID (already planned) | session file read in this session | none (unit tests use fixtures) |
| X6 | Codex (edge) | No `token_count` → unavailable, not zero | VALID | — | "not measured" decision, `unmeasured`, test |
| X7 | Codex (edge) | Resumed run pause in run time | VALID | — | decision + Notes line |

Found by one validator only: C1, C2–C11, C13 (Claude); X1–X4, X6, X7 (Codex). Both: C12.

## Validation response

Accepted: C1, X1, X2 (partial), X3, X4, C2–C8, C10–C13, X5, X6, X7. Rejected: C9 (reason above). Steps renumbered: the route moved to its own step 4; page 5, docs 6, release note 7.

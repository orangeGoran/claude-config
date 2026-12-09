# Validation round 1 — 20261209-104406-lessons-from-run-signals.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `.plans/.validations/20261209-104406-lessons-from-run-signals-validation-claude-1.md`
- Codex (validate-plan): ON — NEEDS REWORK — `.plans/.validations/20261209-104406-lessons-from-run-signals-validation-codex-1.md`
- Regressions from step a: none (first round of this run).

## Findings

| # | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | `insightsRuns()` keeps only `v === 1 \|\| v === LINE_V`; with `LINE_V = 3` the `v: 2` lines disappear from Insights; the plan's consumer claim was wrong | VALID | `apps/dashboard/insights.mjs` `insightsRuns()` (line 438); `test/insights.test.mjs` "insightsRuns: v 1 and v 2 lines"; `test/dashboard.test.mjs` run-log part (3870–3880) | Step 6: keep integer `v` 1..`LINE_V`; Contracts, Breaking changes, Affected files, Tests (insightsRuns test, dashboard.test.mjs note) |
| F2 | Codex (blocking) | `readLedger()` catches every error, so the command cannot report an unreadable run log | VALID | `insights.mjs` `readLedger()` (line 211: `catch { return new Map(); }`) | Step 6: option `strict`; Step 10 uses it; tests for both modes; Breaking changes |
| F3 | Codex (blocking) | A report-only update rebuilds a capped combined list from a truncated previous list and can lose keys | VALID | `syncLedger()` passes `logText: null` when the log is unchanged (line 594); plan's one 30-key list | `signals` is now `{ refused, needsYou }`, each part from one source with its own cap of 50; a missing source keeps the previous part as it is (Context, Contracts, Step 4, test) |
| F4 | Codex (blocking) | `redact()` does not remove every secret form; stored full command examples can leak `--password x`, `-H "Authorization: Basic …"` | VALID | `watch.mjs` `redact()` patterns (lines 177–181) | Context "Examples keep no arguments"; Step 2 `refusedExample()`; tests with fake secrets; Hard rules |
| F5 | Codex (blocking) | How to verify lacks the full test run and the changelog validation | VALID | `changelog.d/AGENTS.md` ("must print PASS"); AGENTS.md "Test (full)" row; precedent `.plans/done/20261207-093511-unit-suite-reruns.md` How to verify | Added both commands (allow rules exist: `.claude/settings.json` lines 36, 46) |
| F6 | Claude (should fix) | `docs/roadmap.md` still says plan 1 "is written" after the build | VALID | `docs/roadmap.md` Harness lessons line | Step 13, Affected files |
| F7 | Claude (should fix) | Step 7 did not name the `--migrate` upgrade test that asserts `v: 2` | VALID | `test/insights.test.mjs` 637–643 | Step 8 names it; Tests |
| F8 | Claude (should fix) | The head-line hint "--migrate" does not help a line whose log is gone | VALID | `syncLedger()` counts a gone log as `changing` (line 582) | Goal example and Step 10: "a run whose log is gone stays unread"; Breaking changes |
| F9 | Claude (should fix) | Context should say `--min-runs 3` does not take the parent's threshold decision | VALID | parent plan, Open decisions | Context bullet |
| F10 | Claude (should fix) | Cost-spike median: all lines or only after `--since`? | VALID | — | Context and Step 10: median over all lines of the project |
| F11 | Codex (concern) | Partial data: `signals` can be null or have one source; define unread counts per source | VALID | — | `unread: { refused, needsYou }`; "Not read yet" line |
| F12 | Codex (concern) | `--limit` and JSON; stable empty JSON shape | VALID | — | Step 10: JSON always the full shape, `--limit` cuts only the text; e2e tests |
| F13 | Codex (concern) | Consumer claim wrong | VALID (same as F1) | — | With F1 |
| F14 | Codex (edge) | Denial with no `tool_use_id` | VALID | — | Step 2: counts every time; test |
| F15 | Codex (edge) | `null` phase cost in the median | VALID | — | Step 10; test |
| F16 | Codex (edge) | Escaped quotes and substitutions inside double quotes | VALID | — | Step 1 `shellWords()`; tests |
| F17 | Codex (edge) | Missing log or report after a partial update | VALID (covered by F3) | — | Step 4 keeps the previous part |
| F18 | Codex (edge) | Missing or bad `ended` | VALID | — | Step 10 date rule; `from`/`to`; test |
| F19 | Claude (not verified) | Shape of a real `permission_denials` entry; repeated denials across result lines | VERIFIED in planning | `node -e` over two real logs: keys `tool_name,tool_use_id,tool_input`; 16 and 12 result lines, 11 and 7 denials, all ids distinct | Context bullet states it |

Only Claude found: F6–F10. Only Codex found: F2–F5, F11, F12, F14–F18. Both: F1.

## Validation response

All blocking findings (F1–F5) are VALID and applied to the plan. All should-fix items and edge cases are applied. No finding needs an owner decision. No rule of AGENTS.md, docs/roadmap.md or docs/plans-dashboard.md was weakened.

Round 1 has accepted fixes → round 2.

# Validation round 1: 20261212-103554-monaco-canceled-crossorigin

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | Third reproduction file path wrong: should be apps/dashboard/test/dashboard-insights.test.mjs | INVALID | `gh pr view 207 --json files` lists `apps/dashboard/features/insights/dashboard-insights.test.mjs`, and `ls` finds it; the old path in the done plan of PR #207 is the path before a later move. No change. |
| X2 | Codex (blocking) | Guard matches a Monaco base anywhere in the stack, so a page error with a Monaco lower frame is hidden | PARTIALLY VALID | Match only the first frame line; new unit test case; Decisions bullet updated. The reproduction does not need to define the frame: the first plan's run saw the top frame in editor.main.js. |
| X3 | Codex (blocking) | Scoped test bypasses the machine-wide test line | VALID | Step 7 and How to verify use `node .claude/scripts/check-slot.mjs one …` in the background. |
| X4 | Codex (should fix) | PR #207 can fall outside the newest 200 PRs | VALID | Step 1 blocked branch names that cause and a fallback PR choice. |
| C1 | Claude (blocking) | CORS check of every Monaco request fails on the worker's importScripts and the CSS link (always no-cors) | VALID | Step 5, Harness constraints and Browser test limit the check to page-frame script requests. |
| C2 | Claude | `grep -n "crossorigin" apps/dashboard/AGENTS.md` passes today | VALID | Grep for corsMonacoScripts. |
| C3 | Claude | Scratch scripts and wc -l: no repo allow rule seen | PARTIALLY VALID | wc -l removed (C5); the flow names the browser-usability-test Playwright, whose scripts have allow rules; the first run ran scratch scripts. |
| C4 | Claude | Flow needs Playwright, not only built-ins | VALID | Step 1 text fixed. |
| C5 | Claude | wc -l counts main.js on main, not at the PR head | VALID | Line count taken from the /api/pr-file answer. |
| C6 | Claude | page.evaluate returning Promise.reject throws instead of an unhandled rejection | VALID | The evaluate does not return the promise. |
| C7 | Claude | loader.js description and PR #207 file list not verified by the validator | INVALID | Both were checked while planning (curl of loader.js; `gh pr view 207`). No change. |

Found by only one validator: X1–X4 (Codex), C1–C7 (Claude).

## Validation response

- Applied: X2, X3, X4, C1, C2, C3 (part), C4, C5, C6.
- Rejected: X1 (gh file list and ls), C7 (checked during planning).
- Accepted blocking fixes this round: X2, X3, C1 → round 2 runs.

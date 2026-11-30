# Validation round 1 — 20261130-100004-insights-more-panels

- Claude (plan-validator): ON — `.plans/.validations/20261130-100004-insights-more-panels-validation-claude-1.md` (APPROVE WITH CHANGES)
- Codex: ON — `.plans/.validations/20261130-100004-insights-more-panels-validation-codex-1.md` (NEEDS REWORK)
- Regressions from step a: none (first round of the run).

## Findings

| # | By | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | `resetsAt: 0` gives a 1970 reset text | VALID | `server.mjs` `usageClaudeSave()` / `usageCodex()` write `(… || 0) * 1000`; `usagePill()` skips the reset text when `resetsAt` is 0 | `insForecast()` gives `resetsAt: null`; panel shows the reset part only when not null; test |
| F2 | Codex (blocking), Claude | The panels ignore the project picker; `apps/dashboard/AGENTS.md` says every view follows it | VALID | `apps/dashboard/AGENTS.md`; `renderInsights()` reads no `projScope` | Whole Insights page follows the picker (`scopeHas`), `insHidden`, `scopeSet()` redraw; Decisions, Breaking changes, Steps, Tests, Browser table |
| F3 | Codex (blocking) | `ended − launched` is not the PR time (`ended` = log mtime; `pr` can be carried) | VALID | `insights.mjs` `runRecord()` (`ended: new Date(src.logMtimeMs)`), `CARRIED` | Launch to PR = plan PR `createdAt` − `launched`, same PR number only; Example, Decisions, Step 4, Tests |
| F4 | Codex (blocking) | `openSession()` returns when `key === selected` | INVALID | `showInsights()` sets `selected = null`; `readUrl()` does the same on `/insights` | Decision text names the evidence |
| F5 | Codex (blocking), Claude | Insights redraws only on a colour change, so PR changes stay stale | VALID | `refreshOnce()` `if (pageNow === 'insights') { projLook(''); if (projLookKey !== insLookDrawn) renderInsights(); }` | `insPrKey()` / `insPrDrawn` redraw; Decisions, Step 9, Wiring, Tests, Browser test |
| F6 | Codex (blocking) | A scout-only project has no chip but can show | VALID | `scoutStatus()` lists every `scout.json` project; `insNames()` lists registry + run-log names | `insScout(projects, names, off)` keeps chip names only; test |
| F7 | Codex, Claude | `WATCH_PR_JQ` adds `createdAt` a second time; `openPrsOf()` gets a field | VALID | `server.mjs` `WATCH_PR_JQ = PR_JQ.replace(…, ', createdAt: .created_at, …')`; `openPrsOf()` uses `PR_JQ` | Step 2 removes it from `WATCH_PR_JQ`; Breaking changes |
| F8 | Claude | Example Time column is `minutes` (30), not 50 | VALID | `insights.mjs` `usageFields()` (`minutes` = sum of phase walls) | Example step 3 |
| F9 | Claude | Focus lost on the 60 s redraw (`focusSel` has no `data-open`) | VALID | `renderInsights()` `focusSel` | Step 9 |
| F10 | Claude | Quota "loading…" forever when `/api/usage` fails; old reading with a past hit time; Scout empty table | VALID | `usagePeek()` returns on error | `usageErr`, state `came`, Scout text "No scout proposals for the shown projects." |
| F11 | Claude | `insDur()` 40 s border not defined | VALID | — | Decisions and Step 4 define `<1 min` under 60 s raw |
| F12 | Claude | The implementing run does not update the parent plan | VALID | parent plan entry 3 says "(planned)" | Step 12 + Affected files |
| F13 | Codex | Newest 200 PRs / one per branch limit not stated | VALID | `listPrs()` (2 pages of 100), `refreshPrList()` (first PR per branch) | Decision + docs step |
| F14 | Codex | Period edge of a merge date | PARTIALLY VALID | the rule is the same as `insPick()` (`> from`, `<= to`); no change of rule needed | Decision names the rule; edge test added |
| F15 | Codex, Claude | The preview page is outside the repo, not checked | INVALID for the plan | The author read the preview this session (`topRuns()`, `minutes()`, `outcomes()`, the Waiting, Quota and Scout markup); it holds private names and stays outside the repo | none |

Found by one validator only: F1, F8–F12 (Claude); F3, F4, F6, F13, F14 (Codex).

## Validation response

- Applied: F1, F2, F3, F5, F6, F7, F8, F9, F10, F11, F12, F13, F14 (edge test).
- Rejected: F4 (selected is null on Insights), F15 (preview read by the author; outside the repo on purpose).
- Owner decisions: none (the owner said "decide by yourself"; F2 follows the written rule of `apps/dashboard/AGENTS.md`).

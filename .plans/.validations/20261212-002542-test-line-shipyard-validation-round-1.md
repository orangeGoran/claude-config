# Validation round 1: 20261212-002542-test-line-shipyard.md

- Claude: ON (APPROVE WITH CHANGES) — `20261212-002542-test-line-shipyard-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `20261212-002542-test-line-shipyard-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| ID | Validator | Kind | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | The gate reason text changes `CPU load 20.0/8` → `/4`; 4 watcher assertions break | VALID | `watcher-hold.test.mjs:198`, `watcher-launch-queue.test.mjs:45,61,65`. Added both files to Affected files, Breaking changes, step 7, step 8 and How to verify. |
| F2 | Claude | Blocking | `gate.budget` breaks the exact key list check | VALID | `watcher-launch-queue.test.mjs:398`. Breaking changes and step 7 add `'budget'`. |
| F3 | Claude | Blocking | The browser test dashboard uses the real HOME, and "Save changes" posts `/api/registry` | VALID | `panel.js` save handler posts `/api/registry`; `apps/dashboard/AGENTS.md` rule. Browser test now uses a throwaway HOME with made-up repos and the `/api/state` root check. |
| F4 | Codex | Blocking | "Open the test line" leaves a dirty Settings form with no confirm | VALID | `panel.js` `addProj` handler confirms. Decision + step 14 + test. |
| F5 | Codex | Blocking | `lineRuns()` is not wired to a consumer | VALID | Grouping runs on the server; `GET /api/test-line` gives `runs` and `waitingRuns`; Wiring row added; card reads `waitingRuns`. |
| F6 | Codex + Claude | Blocking (Codex) / Should fix (Claude) | `waitedMs` = now − join time is not a wait after the start | VALID | Renamed `inLineMs`, only when no part runs; Goal example fixed; Decision added; tests changed. |
| F7 | Claude | Should fix | `liveOldSlots` missing in Affected files, step 4, self-test | VALID | Added in all three. |
| F8 | Claude | Should fix | Step 1 grep misses the private names | VALID | Grep pattern names them. |
| F9 | Claude | Should fix | Temp file name not cleaned by `reclaimLocked` | VALID | `.tmp-<pid>-budget` plus a `finally`. |
| F10 | Claude | Should fix | `path.dirname(worktreeOf(p,'x'))` misses legacy folder and real paths | VALID | `routes/registry.mjs` gives `worktrees`, `legacyWorktrees`. Mapping rule by real paths; `worktreeOf` dropped from NEEDS; test added. |
| F11 | Claude | Should fix | Settings card when `/api/test-line` fails | VALID | Card hidden, not in dirty check or save (Codex edge case too). |
| F12 | Claude | Should fix | Grouping would be duplicated in page code | VALID | Covered by F5. |
| F13 | Claude | Should fix | Empty field meaning and the promised range hint | VALID | Placeholder = default, hint `1–<cores>; empty = default`, cut note. |
| F14 | Claude | Should fix | Overlap with `.plans/20261212-002636-launch-gate-answer-under-load.md` | VALID | Its Affected files name `gateNow`, the GET handler, `panel.js`, `watcher-launch-queue.test.mjs`. Named in Context; no Waits for (no code dependency). |
| F15 | Claude | Small | `hdmenuBtn` title; `availableParallelism` vs `cpus().length` | VALID | Step 13 and step 7. |
| F16 | Claude | Small | Plan 2 hook blocks bare `node --test` later | PARTIALLY VALID | Not true today; a note in step 20. |
| F17 | Claude | Small | Template file size | PARTIALLY VALID | Rule binds `apps/dashboard/` only; named as an open item in step 20. |
| F18 | Claude | Small | Step 15 reason overstated | VALID | Affected files text corrected. |
| F19 | Codex | Non-blocking | "cores − 4" wording is incomplete | VALID | Step 17 doc text names the full rule. |
| F20 | Codex | Non-blocking | Plan 1 not merged; verify names after merge | VALID (already covered) | Step 1 and the Waits for line. No change beyond F8. |
| E1 | Codex + Claude | Edge cases | Saved budget above cores; failed fetch; machine with < 3 cores; body not an object; ticket gone during read; pool with only budget.json; save order | VALID | Contracts and tests: cut note, 400 for `[]`/`"x"`, dangling symlink case, `{"cores": 1}` in the route test, budget-only pool case, `budgetSaved` set after its own good answer. |

Found by one validator only: F1, F2, F3, F7–F18 (Claude); F4, F5, F19 (Codex). Both: F6 and the edge cases.

## Validation response

All 3 Claude blocking and 3 Codex blocking findings are applied. No owner decision needed: each fix follows an existing pattern (the `addProj` confirm, the gate card that hides on no data, the registry project fields, the `.tmp-<pid>-` clean-up rule).

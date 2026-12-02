# Validation round 1: 20261202-214358-conductor-board-columns.md

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round of the run)

## Findings

| # | Validator | Section | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Codex + Claude (blocking) | Cache | Cache key has no board; the cached answer holds `alsoIn`, so a new sprint or a new board within 60 s gives stale data; in-flight read can store stale data | VALID | plan D5, Step 3; 3c D18 computes overlaps from sprint files | D5, Step 3: cache only the parsed `gh` result under `<group>\|<board>\|<column>`, compute `project` and `alsoIn` per request; tests "Cache keeps overlaps live" and "Board change" |
| F2 | Codex + Claude (blocking) | Step 3 | `groupProjects(group)` with one argument throws | VALID | `apps/dashboard/server.mjs:1607` (main), 3b branch `server.mjs:1608`, `:1724` | Step 3 uses `allProjects().filter((p) => p.group === group)`; first member with `issuesUrl` as `gh()` folder, else 409 `no GitHub repo in <g>` (Contracts) |
| F3 | Codex + Claude (blocking) | Error texts | `dash` `call()` prints `dash: <status> <error>`; plan expected `dash: <error>` | VALID | `apps/dashboard/dash.mjs:39-42` | Contracts, Step 5, Tests: `dash: 400 …`, `dash: 409 …`, `dash: 502 …` |
| F4 | Codex (blocking) + Claude (should fix S3, S4) | D4, Step 3 | `sprintOverlaps(name, tickets, others)` call not specified; bare-ref "may be" match lost | VALID | `.plans/20261130-150001-conductor-sprints.md:60`, `:167` | Step 3 writes out `overlapsOf` with `parseRef`; `alsoIn` gets `maybe`; `boardLine` prints `may also be in …`; Wiring adds `sprintOverlaps`, `parseRef`; tests for `maybe` |
| F5 | Claude (blocking) + Codex (non-blocking) | Context, Step 7 | Parent plan has no 3c-2 entry and no decision B; orchestrator parent :124 contradicts a board setting | VALID | `.plans/20261129-172836-conductor-parent.md:32-36`; `.plans/20261123-100855-orchestrator-parent.md:124`; decision B is in 3c `:37` | Context no longer claims the entry; Step 7 adds entry 3c-2 when absent and updates the orchestrator parent; Affected files. This skill edits only the plan, so the parent stays as it is now (see Open note) |
| F6 | Codex (non-blocking) | Base | Check 3b/3c interfaces after merge | INVALID | Step 0 already greps the base symbols and stops with `BLOCKED` when one is missing | none |
| F7 | Codex (edge) + Claude (edge) | D2, Step 6 | `prompt()` Cancel must not clear the board | VALID | `prompt()` returns `null` on Cancel | D2, Step 6 |
| F8 | Codex (edge) + Claude (S6) | D3 | 200 limit before or after skipped items is ambiguous | VALID | plan D3 | D3 exact; unit tests for both cases |
| F9 | Claude (S1) | Step 6 | Bind must set `body._ck = null` and catch a failed post | VALID | 3b branch `app.js:6927`, `:6936` | Step 6 |
| F10 | Claude (S2) | Wiring | `dash.mjs` needs `validBoard` for the local `--set` check | VALID | 3b branch `dash.mjs:19`, `:177` | Wiring, Step 5 |
| F11 | Claude (S5) | D5 | A failed read must not be cached | VALID | plan D5 | D5, Step 3, test |
| F12 | Claude (S7) | D2 | Number accepts `0` and `007` | VALID | plan D2 | D2 `[1-9]\d{0,5}`, tests |
| F13 | Claude (S8) | Step 7 | `docs/plans-dashboard.md:174` already has "## Board" | VALID | `docs/plans-dashboard.md:174` | Step 7, Affected files: "From a GitHub Projects board column" |
| F14 | Claude (S9) | Docs | `docs/roadmap.md` Orchestrator line should name 3c-2 | VALID | `docs/roadmap.md:31` | Hard rules, Affected files, Step 7 |
| F15 | Claude (S10) | Tests | Fake `gh` reads `FAKE_GH_DIR/<cwd folder>` | VALID | 3b branch `test/conductor.test.mjs:329-333` | Tests intro |
| F16 | Claude (S11) | D5 | Use `PR_TTL` | VALID | 3b branch `server.mjs:2183` | D5, Step 3 |
| F17 | Claude (edge) | Contracts, Step 3 | Board option with `"` breaks the query | VALID | plan Step 3 | Contracts, Step 3, test |
| F18 | Claude (edge) | D4 | Two projects with the same repo; a project with no `issuesUrl` | VALID | `triageReader()` pattern | D4, Step 3, unit test |
| F19 | Claude (edge) | D5 | Concurrent reads share one call | VALID | `refreshTriage()` pattern | D5 states it; the cache test covers one call |
| F20 | Claude (edge) | D3 | `field-list` default 30 fields | VALID | `gh project field-list --help` | D3, Step 1, unit test `--limit 100` |

Only Codex: F6. Only Claude: F9–F20 (F5 blocking for Claude, non-blocking for Codex). Both: F1–F4, F7, F8.

## Validation response

Applied: F1–F5, F7–F20 to the plan. Rejected: F6 (Step 0 covers it). No owner decision needed. Note for the owner: the conductor parent plan still has no 3c-2 entry; Step 7 adds it at the run, and the owner can add a "(planned)" entry before the launch.

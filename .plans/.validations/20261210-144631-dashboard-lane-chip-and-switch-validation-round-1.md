# Validation round 1 — 20261210-144631-dashboard-lane-chip-and-switch.md

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: 0 (first round of the run)
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Step 7 group key mixes the mode flag and `--fast`, can become one argument `--to-pr --fast` | VALID | Step 7: groups keep `{ flag, fast, slugs }`; each argument its own array item |
| F2 | Claude + Codex (blocking) | The browser-test dashboard has no `HOME=` / `QA_REPORTS_PORT=` and no "prove it is its own" check (`server.mjs` `const HOME = os.homedir()`, `apps/dashboard/AGENTS.md`) | VALID | Browser test: full command, the root check, never click 4899 |
| F3 | Codex (blocking) | No real-server 400 / 404 cases for `/api/lane` | VALID | End-to-end: 400 bad lane, 400 bad slug, 404 no plan |
| F4 | Claude + Codex | `escA` described as a parameter and as local | VALID | Decisions and Mirror: local `escA` |
| F5 | Claude | `genericRunInfo()` does not spread `parseReport()` | VALID (`server.mjs` `genericRunInfo` builds its own object) | Breaking changes corrected |
| F6 | Claude | Wiring import list of `routes/launch.mjs` differs from step 7 | VALID | Wiring: `fastLaunchArg`, `fastLaunchOf` |
| F7 | Claude | `⚡ fast` chip on a project whose launcher has no `--fast)` | VALID | New decision; chip `full` with "has no --fast"; unit and browser cases |
| F8 | Claude | Switch on a failed run, but ⟳ Resume ignores the pick | VALID | Switch only when `!p.run && !p.live`; test changed |
| F9 | Claude | `wc -l` has no allow rule | VALID | Step 7 uses `grep -c ""` |
| F10 | Claude | `pipeRepo()` fixed plan text and launcher; unsorted two-call log; "run report removed" is a no-op | VALID | Launch case rewritten (second plan `fast-two`, sorted log, rewritten files) |
| F11 | Claude | mtime cache test can flake | VALID | `utimesSync()` |
| F12 | Claude | `apps/scout/scout.mjs` writers missing from the list | VALID | Contracts list |
| F13 | Claude | 4899 cannot show the made-up project | VALID | Expected results as the "before" side |
| F14 | Claude | Owner question must leave the plan before the Waits for start (`notNow()` does not check it) | VALID | Note in Questions for the owner |
| F15 | Claude (edge) | Stale `full` pick on a plan later planned as fast | VALID | `/api/lane full` writes only for a fast plan; test |
| F16 | Claude (edge) | "full" then ▶ Launch at once (queue off) | VALID | `lanePosts` promise awaited by ▶ Launch |
| F17 | Claude (edge) | Queued plan pick change | VALID | Docs sentence |
| F18 | Claude (edge) | Nested parentheses unit case | VALID | Unit case |
| F19 | Codex (non-blocking) | 3c not merged, recheck in step 1 | Already in step 1 | none |
| F20 | Codex (non-blocking) | 3c branch question open | Already a Questions-for-the-owner item | none |

Only Codex found F1 and F3; only Claude found F5–F18.

## Validation response

All blocking findings (F1, F2, F3) are fixed in the plan. The should-fix and edge-case findings F4–F18 are fixed. F19 and F20 need no change. No finding needs an owner decision beyond the existing 3c branch question.

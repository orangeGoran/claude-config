# Validation round 3: 20261213-123701-branch-suite-runner.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `20261213-123701-branch-suite-runner-validation-claude-3.md`
- Codex (validate-plan): ON — NEEDS REWORK — `20261213-123701-branch-suite-runner-validation-codex-3.md`
- Regressions from round 2 edits: 1 (C1 below: the `main.js` wiring of `scopeMuted` would throw a ReferenceError, because `main.js` does not import it). Fixed this round. The other round 2 hunks were read again; Claude round 3 confirms they match the code.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex | Concurrent runNow requests can pass the tip read before either claims | VALID | plan step 7 | One synchronous decision block after the last await; concurrent tests |
| X2 | Codex | A null PID between spawn and the state write can hide a live child | PARTIALLY VALID | `sprint-merge.mjs` `noteChild()` writes the child PID into the lock file synchronously | `onSpawn` writes `<wt>.suite-lock` synchronously in the spawn turn; recovery reads it; test. The window left is two synchronous calls in one turn |
| X3 | Codex | `checkout -f` of a claimed worktree can overwrite changes | PARTIALLY VALID | `sprint-merge.mjs` `runScript()` checks `status --porcelain --untracked-files=no` | Tracked changes → `stopped`, no checkout; untracked files are kept (tests write them, `checkout -f` leaves them); test |
| X4 | Codex | Browser test command starts with `HOME=`; the allow rule starts with `DASH_PORT=` | VALID | `.claude/scripts/auto-pipeline.sh` `RUN_EXTRA_ALLOW`: `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` | Command starts with `DASH_PORT=` |
| X5 | Codex | Browser test uses the machine test line | VALID | `core/test-line.mjs` `lineNow()` reads `CHECK_SLOT_DIR` | `CHECK_SLOT_DIR=<tmp>/check-slots` in the command |
| X6 | Codex (should) | Which stopped paths keep the old tip | VALID | plan step 6 vs the start write test | `tip` written for green, flaky, red, skipped; `stopped` keeps the old tip |
| X7 | Codex (should) | Multi-file grep passes when one file matches | VALID | How to verify | One grep per file |
| C1 | Claude | `main.js` does not import `scopeMuted`; adding it to the call crashes the page | VALID (REGRESSION of round 2) | `page/js/main.js` imports; `features/launch/launch-bar.js` imports `scopeHas` from `../../page/js/shell/scope.js` | `drawer.js` imports `scopeMuted` itself; `main.js` removed from Affected files |
| C2 | Claude | Shipyard hides `#hdmenuBtn` | VALID | `.nativemenu #hdmenuBtn { display:none; }` | Known limit written in Context |
| C3 | Claude | Scout already marks `#hdmenuBtn` with `flag` (`::after` dot) | VALID | `features/scout/drawer.js` toggles `flag` on `hdmenuBtn` | `tl-red` is a separate class with a `box-shadow` outline; both show; page test keeps `flag` |
| C4 | Claude | Page test and harness miss the menu mark, the title restore and the muted case | VALID | `dashboard-test-line.test.mjs` cuts `drawer.js` from the `LINE_TITLE` line | `paintSuiteMark()` below `LINE_TITLE`; page test cases added |
| C5 | Claude | `sprintsLoad` reads every sprint file on each tick | VALID | `features/sprints/routes.mjs` `loadSprints` has no tick cache | Called only for an `active: false` entry and only when tips are read; test |

Found by one validator only: X1–X7 (Codex); C1–C5 (Claude).

## Validation response

All 5 Codex blocking items are fixed (X2 and X3 partly, with reasons). Claude had no blocking items; its 5 should-fix items are fixed, C1 as a regression of round 2. No finding needs an owner decision. Round 4 runs (accepted fixes from blocking findings and a regression); it is the last round.

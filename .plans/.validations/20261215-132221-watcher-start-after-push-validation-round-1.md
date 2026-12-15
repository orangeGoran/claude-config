# Validation round 1: 20261215-132221-watcher-start-after-push

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round of the run)

## Findings

| # | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Three existing tests start a met plan whose path is missing on an existing origin/main; the hold breaks them | VALID | `watcher-ask-po.test.mjs` apo8 asserts "a plan path that is not on origin starts" for `loc`; `watcher-watcher.test.mjs` web13 never commits `sub-wait.md` but pushes main; `watcher-pr-update-a.test.mjs` pu-autostart: `prWorld()` commits only README and package files | New step 7 changes the three tests; Breaking changes, Affected files, Hard rules and How to verify list them |
| F2 | Claude + Codex (blocking) | Step 8 edits `.claude/scripts/auto-pipeline.sh` without "(owner, by hand)" | VALID | AGENTS.md / skill-1-plan: a headless run cannot write `.claude/` | Step 8 removed; the template comment removed too (it would change the templates hash and start a fleet wave, Claude non-blocking); the watcher constant names the launcher line |
| F3 | Claude (blocking) | `dash launch` tests (a) and (c) race: the met tick also starts a pushed met plan, so `launchGo()` gets 409 `pending` | VALID | `watcher.mjs` step 5 sets `met`, step 6 starts in the same tick; `conductor/routes.mjs` `launched[slug]` refusal | The test runs with `setLoad(HIGH)` and waits for `met` first |
| F4 | Codex (blocking) | `gitRaw()` returns a promise; step 3 read `ls.ok` without `await` | VALID | `server.mjs` `gitRaw` is async | Step 3 awaits both reads |
| F5 | Codex (blocking) | A met plan whose push fails while origin has an older version gets 200 `waitsForPush`, but the watcher starts the old origin copy | PARTIALLY VALID | `conductorLaunch()` push step; the watcher starts Waits-for plans from origin | Not a blob-bound start (that would change the Waits-for start for every plan): `dash launch` gives 409 `the plan on origin/<base> differs and the push failed: …` in that case; 200 `waitsForPush` only when origin has no copy (the push hold covers it). Decision bullet, Contracts, step 6, test (e) |
| F6 | Claude + Codex (non-blocking) | A saved `pushWaits` reason can go stale for a plan behind the start order or after `break` | VALID | `watcher.mjs` step 6 `firstBlocker()` and `break` | Step 4: a pre-pass runs the push check for every plan that `canAutoLaunch()` accepts and deletes other entries |
| F7 | Codex (non-blocking) | The docs promise a start at the first check after the push, but the gate, order and holds still apply | VALID | `watcher.mjs` step 6 | Step 10 (b) text qualified |
| F8 | Claude (non-blocking) | `docs/plans-dashboard.md` contracts-jump paragraph ("push it, then launch it by hand") becomes wrong | VALID | `docs/plans-dashboard.md` contracts-jump section | Step 10 (e) |
| F9 | Claude (non-blocking) | `pushCheck()` used a `plansDir`-relative path; the launcher checks `.plans/<file>` | VALID | `auto-pipeline.sh` `$REPO/.plans/$plan_base` | The check uses `'.plans/' + p.file` |
| F10 | Claude (non-blocking) | A retry notification has no hint | VALID | step 7 notification uses `e.output` | Notification detail adds ` — starts again after the push`; conductor `eventLine()` unchanged (decision bullet) |
| F11 | Claude (non-blocking) | For a met plan, `dash launch` applies `sprintHold()`, which the watcher's Waits-for start does not | VALID | `notNow()` uses `sprintPaused()` and `sprintBaseHold()` for Waits-for plans | Met plans use those two in `dash launch`; decision bullet, step 6, test (f) |
| F12 | Claude (non-blocking) | The retry test's launcher script must keep the `--describe` case | VALID | `PIPE_SCRIPT` in `watcher-helpers.mjs` | Test text says the script is built from `PIPE_SCRIPT` |

Only Claude found F1, F3, F8–F12; only Codex found F4, F5, F7. Both found F2 and F6.

## Validation response

- Applied: F1, F2, F3, F4, F6, F7, F8, F9, F10, F11, F12; F5 partly (409 instead of a blob-bound start).
- Rejected: none.
- Owner decisions: none (F5 is a safe engineering choice, recorded under "Decisions taken for the owner").

# Validation round 2 — 20261206-160714-dashboard-routes-sprints

- Claude (plan-validator): ON — `20261206-160714-dashboard-routes-sprints-validation-claude-2.md` (APPROVE WITH CHANGES)
- Codex (validate-plan): ON — `20261206-160714-dashboard-routes-sprints-validation-codex-2.md` (APPROVE WITH CHANGES)
- Regressions from round 1 (step a, `diff -u pre-round-1 pre-round-2`): none. Claude checked every round 1 fix against the tree (six call sites, the step 6 grep, the unit fixtures, the `'error'` tick trace, the 403 paths) and found them correct.

## Findings

| ID | Validator | Section | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Steps 2, 4, 5, 6; How to verify | A headless run cannot run `node -e` or `node --check`; the left-call check never runs | VALID | `.claude/settings.json` allows `Bash(node --test*)` and no `node -e` / `node --check` | `node -e` line removed; the left-call check moved into the source-text test (`doesNotMatch` the four calls, `match` the four `sprints.*` calls); `node --check` steps replaced by `node --test --test-name-pattern=sprints apps/dashboard/test/watcher.test.mjs` (starts the real server) and by the step 3 test run for the module |
| F2 | Codex (blocking) + Claude | Tests | `contextProblems(fakeCtx, …)` passes the function | VALID | plan 2 `contextProblems`: a non-object gives `has no context` | `fakeCtx()`; the missing-key case uses `const { conductorSoon, ...rest } = fakeCtx()` |
| F3 | Claude | Tests | `fakeCtx` needs a default `holdsLock` | VALID | `contextProblems` treats `undefined` as missing | Default `holdsLock: () => false` |
| F4 | Codex + Claude | Parent plan | Parent says "eight" `/api/sprint…` rows | VALID | seven rows | Parent item 3a: "seven" |
| F5 | Claude | Decisions | watcher has three sprint tests, not two | VALID | watcher.test.mjs loop (two) + one | "three tests: two from one loop and one more" |
| F6 | Claude | Tests | The `'error'` tick case: name the exact path and the call | VALID | `sprintTick` `gone` check | Path `<LEDGER_DIR>/acme/sprints/moving.md` and `tick('acme', null, new Map())` written out |
| F7 | Codex (edge) | Tests | Assert the fixed 500 of a good `GET /api/sprint` when the state build fails | VALID | `GET /api/sprint` block, the `catch` with the fixed text | New unit case |
| F8 | Claude | How to verify | `grep sprintsRoutes(CTX)` passes after step 4 | VALID (kept as a wiring check) | F1 adds the failing check to the source-text test | No further change |
| F9 | Codex | Steps | Plans 1 and 2 not merged | RAISED BEFORE (round 1, F12) | step 1 | No change |

Found by one validator only: F1, F3, F5, F6, F8 (Claude); F7 (Codex). Both: F2, F4. F9 raised before.

## Validation response

Accepted and applied: F1, F2, F3, F4, F5, F6, F7. No change: F8 (covered by F1), F9 (raised before). Rejected: none. No owner decision raised.

## Final edits check

`diff -u pre-round-2 <plan>` read hunk by hunk.

- Problem found and fixed: a first version of the F1 fix added `grep -n -w -E "loadSprints|activeSprints|sprintTick|sprintsState" apps/dashboard/server.mjs` to How to verify. On correct code that grep finds no line and exits 1, so the check would fail on good code. Fix: the line was removed (Section: How to verify); the source-text test of `dashboard.test.mjs` carries the check.
- Citations: no `:line` citation in the edited hunks. Cross-references: "step 3" (module test run) and "step 6" (grep) still point at the right steps; no step was added or removed.
- Propagation: `node --check` is gone from every step (steps 2, 4, 5, 6); step 4's sentence "A call left behind is not found by `node --check`" stays true and names the step 6 grep; the source-text test is in Tests → End-to-end tests and its file is in Affected files.
- Unresolved problems: none.

# Validation round 1: 20261213-123701-branch-suite-runner.md

- Claude (plan-validator): ON — NEEDS REWORK — `20261213-123701-branch-suite-runner-validation-claude-1.md`
- Codex (validate-plan): ON — NEEDS REWORK — `20261213-123701-branch-suite-runner-validation-codex-1.md`
- Regressions from the previous round: none (first round).

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex | Red branches skip the 1-hour wait; owner decision 2A has both conditions | VALID | parent plan, Owner decisions 2A | Exception removed; `dueBranch()` keeps 2A for every result; ▶ Run now is the fast path; Goal example step 6 changed |
| X2 | Codex | Worktree name can collide; ownership not checked before `checkout -f` | VALID | `routes/project-runs.mjs` `worktreeOf()` gives any folder of that name | `suiteTreeName()` adds 8 hex of sha1(branch); an existing folder is used only when the state names it, the common dir matches and HEAD is detached |
| X3 | Codex | `test at` locations can be helper files | VALID | `suite-mark.mjs` `normalizeFailed()` | `failedFiles()` checks each name with `normalizeFailed()` against `git ls-files` + `TEST_FILE_RE`; no test file left → red, no flaky check |
| X4 | Codex | SIGKILL of the runner group leaves the detached test groups of check-slot | VALID | `check-slot.mjs` `SIGNALS`, `drainGroup()`, spawn `detached: true` | SIGTERM to the check-slot PID first, SIGKILL to its group after 30 s; real child test |
| X5 | Codex | Run now queue has no response contract | VALID | plan Contracts | One waiting place; 202 started / 202 queued / 200 running / 200 queued / 409 another waits; tests |
| X6 | Codex | Server tests miss bad input, 403 cross-site and 404 for the routes | VALID | `server.mjs` `crossSiteReason()` → 403 | End-to-end test cases added |
| X7 | Codex (should) | Counts only from `ℹ` lines; TAP and shards | VALID | `test/test-cost.test.mjs` | `suiteCounts()` sums every `ℹ` and `#` block |
| X8 | Codex (should) | Red notification repeats when the file list changes | VALID | parent plan: one notification per turn | `noteChange()` only on the turn to red and back to green |
| X9 | Codex (edge) | Stopped run, restart during a run, recreated worktree install, partial flaky | VALID | — | `dueBranch()` order, restart recovery, `made` forces install, per-file split of the `one` result |
| C1 | Claude | `test/features.test.mjs` does not exist | VALID | `apps/dashboard/test/features.test.mjs:133` | Path fixed in Affected files, Step 12, How to verify |
| C2 | Claude | Start write of `tip` marks an untested tip as done | VALID | plan step 7 (old) | `tip`/`result` written only at the end; start writes `running` after the worktree is ready |
| C3 | Claude | Unawaited async tick can reject and end the server | VALID | no `unhandledRejection` handler in `server.mjs` | `suiteTick` async, never rejects, awaited in `watchTick()` |
| C4 | Claude | Tick and runNow can both start a job across an await | VALID | plan step 8 (old) | Claim: check and set `job` with no await between; race test |
| C5 | Claude | Recreated worktree skips install | VALID | — | Same fix as X9 |
| C6 | Claude | End-to-end red case cannot see the new tip within 5 min | VALID | plan step 4 (old) | `DASH_SUITE_LOOK_MS` env, 0 in tests |
| C7 | Claude | `ownsWatcher()` true with no lock holder; state needs `holdsLock()` | VALID | `watcher.mjs` `ownsWatcher()`; `features/sprints/routes.mjs` uses `holdsLock()` | `runNow` checks `holdsLock()`; Endpoint access updated |
| C8 | Claude | Drawer returns early on an empty line or error | VALID | `features/test-line/drawer.js` `renderTestLine()` | Section drawn on every path; page test |
| C9 | Claude (should) | `longSprints(group, cache)` exists | VALID | `server.mjs` CTX `longSprints`; `features/sprints/routes.mjs` `longSprints` | Old step 1 (`longBranches`) and its test removed; runner uses `ctx.longSprints` |
| C10 | Claude (should) | `routes-watcher.test.mjs` not in Breaking changes | VALID | `apps/dashboard/test/routes-watcher.test.mjs` | Added; in How to verify |
| C11 | Claude (should) | Route test cannot see runNow; ctx getters are lazy | VALID | `server.mjs` `features` set after `featureRoutes()` | `testLineRoutes(ctx, { suite })`; lazy-read note in Wiring |
| C12 | Claude (should) | Drawer fetch fake answers every URL the same | VALID | `dashboard-test-line.test.mjs` | Fake answers by URL |
| C13 | Claude (should) | Real-timer test servers would run the step | VALID | `watcher-tick.test.mjs` | `DASH_BRANCH_SUITE: '0'` in both `envFor()` |
| C14 | Claude (should) | End-to-end off check can pass for the wrong reason; detached child | VALID | `watcher-helpers.mjs` `tickServer()`, `quiet()` | Uses `tickServer()`, waits until no job runs, `quiet()` for the off check |
| C15 | Claude (small) | Empty `testScoped`, `index.lock`, `gitIn` timeout for submodules, `canNotify` list mismatch | VALID | `check-slot.mjs` `SUITES`; `sprint-merge.mjs` `runScript()` | Each one handled; `canNotify` dropped (not needed: `notifyMac(proj)` checks the mute) |
| C16 | Claude (small) | `suite-*` worktrees show in the worktree list | PARTIALLY VALID | `routes/worktrees.mjs` `worktreesFor()` lists every worktree; `sprint-*` worktrees show today | No filter; written as a planner decision (same pattern as `sprint-*`) |

Found by one validator only: X1, X2, X3, X4, X5, X6, X7, X8 (Codex); C1, C2, C3, C4, C6, C7, C8, C9–C16 (Claude). Both found: the recreated-worktree install (X9, C5), the restart during a run, the shard counts.

## Validation response

All 6 Codex blocking items and all 8 Claude blocking items are VALID and fixed in the plan. All should-fix items are fixed, except C16, which is kept as the existing pattern with a reason. No finding needs an owner decision: X1 returns the plan to the owner's 2A rule. Round 2 runs (accepted fixes).

# Validation round 4: 20261213-123701-branch-suite-runner.md

- Claude (plan-validator): OFF — the agent stopped when the previous Claude Code session ended and wrote no report (`-validation-claude-4.md` does not exist).
- Codex (validate-plan): ON — NEEDS REWORK — `20261213-123701-branch-suite-runner-validation-codex-4.md`
- Regressions from round 3 edits: none. The round 3 hunks were read again: the runNow decision block, the `<wt>.suite-lock` file, the tracked-changes check, the stopped-tip rule, the browser test command and the drawer import of `scopeMuted` agree with Contracts, Steps and Tests.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex | All failed files run together in one `one` call; the parent says each runs alone | VALID | parent plan 3A: "the failed test files run alone once" | One `check-slot.mjs one <file>` call per file; each file classified by its own exit code; tests |
| X2 | Codex | Output files are appended and shared between runs | VALID | plan step 6 ("new file per run" with an appending runner) | `runJob` empties the output file and deletes the old flaky files at the claim; per-file flaky output `…-flaky-<n>.out`; test |
| X3 | Codex | `gitIn` setup children have no tracked PID; a restart during setup can start a second job | PARTIALLY VALID | plan step 7; `gitIn` children run under a short timeout | Phase `setup` with no live PID waits 5 minutes from `startedAt` before recovery writes `stopped`; test. No PID tracking for `gitIn` (it is a shared server helper) |
| X4 | Codex (should) | Browser test: free port and ownership check | VALID | `apps/dashboard/AGENTS.md` "A test dashboard proves it is its own before it writes" | Check of the `/api/state` project roots before the first click |

## Validation response

All 3 Codex blocking items are fixed (X3 partly, with the reason). The should-fix item is fixed. No finding needs an owner decision. This is round 4 of 4: no round 5.

## Final edits check

- Problem: the "restart recovery, each phase" test said a gone PID always gives `stopped`, but the round 4 edit makes phase `setup` wait 5 minutes. Fix (Tests → Unit tests): the bullet now says "for phase `setup`: and `startedAt` 5 minutes ago or more, see setup recovery". Checked again: it agrees with step 7 and the "setup recovery" bullet.
- Checked with no problem: the flaky rule in step 6 agrees with Contracts (`failed` = the files that failed again alone, `flaky` = passed alone), the Context bullet on failed files, and the flaky test bullets; the output rule agrees with the "output per run" test; the browser test command still starts with `DASH_PORT=`.
- Unresolved problems: none.

# Validation round 1: 20261215-161225-branch-suite-spill-slot.md

- Claude: ON (`-validation-claude-1.md`, NEEDS REWORK)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex | The leftover loop "runs when the project has no job" sees the own live job of another project as a leftover: ▶ Run now gives 409 in the #319 case | VALID | New decision "own job is no leftover"; `leftoverLive()` skips projects with an entry in `jobs`; steps 3, 4, 7, 8; two tests |
| F2 | Codex only | `startWaiting()` from a job's `finally` has no watcher-lock or leftover guard | VALID | New decision "one start guard"; `canStart()` used by every start path; tests for lock loss and a leftover at a job end |
| F3 | Claude + Codex | A client project name in the plan (public repo) | VALID | Goal and Context use made-up names; Hard rules line updated |
| F4 | Claude only | The server test: the test repos do have a Test (full) command (`suiteWorld()`), and `bindOk()` accepts 127.0.0.1 | VALID | E2E case rewritten: a world with no test command, a loopback worker port, an aborted poll, cleanup; the false harness constraint removed |
| F5 | Claude only | `freeWorkers()` is looser than `book.offer()` (1 free core, seen only) | PARTIALLY VALID | `held === 0` (a part with no shards holds the whole worker); the 60 s "seen" rule stays, because the offer comes minutes after the start |
| F6 | Claude only | `lineBusy()` may count the ticket of a part that runs on a worker | INVALID | `withdraw()` in `.claude/scripts/check-slot.mjs` deletes the ticket when the part goes to a worker; a note in Context |
| F7 | Claude only | `branch-suite-merge-back.test.mjs` and `branch-suite-culprit.test.mjs` are missing | VALID | Added to Affected files, Tests, step 10 and How to verify |
| F8 | Claude only | `why: 'report'` and `kind: 'report'` mapping; #276's one-report-job-per-tick rule | VALID | New step 6 |
| F9 | Claude only | Waiting requests do not start with `DASH_BRANCH_SUITE=0` | VALID | Step 5: `startWaiting()` before the `off()` check; one test |
| F10 | Claude only | `wc -l` has no allow rule | VALID | Step 9 uses the Read tool |
| F11 | Claude only | Smaller: suite-slots.mjs shape, the docs line on a missed worker, a concrete #298 line, split steps 4 and 5 | VALID | Step 9 names the export; step 12 docs line; #298 line rewritten; steps split (now 13) |
| F12 | Codex only | Recheck #275/#276 signatures after they merge | VALID | Step 8 says to read the merged code first |

## Validation response

Applied F1–F5 and F7–F12 to the plan. Rejected F6 with evidence (`withdraw()` deletes the ticket of a spilled part). No owner decision needed. Note for the owner (not a plan finding): the issue #319 body names the real client project of the example; the plan no longer does.

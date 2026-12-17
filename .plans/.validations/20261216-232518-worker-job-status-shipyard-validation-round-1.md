# Validation round 1 — 20261216-232518-worker-job-status-shipyard

- Claude: ON (APPROVE WITH CHANGES, 2 blocking) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK, 5 blocking) — `-validation-codex-1.md`
- Regressions: 0 (first round of the run)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | The first beat runs before drain() exists, so its status is null | VALID | Step 3 moves `beat()` and its timer below status(); a test checks the first beat has a status. |
| F2 | Claude + Codex (blocking) | The Browser test starts a worker with no allow rule; no setup for the job | VALID | The Browser test sends beats by curl (no real worker), with the full allowed setup of the test-workers-shipyard-view plan; free ports. |
| F3 | Codex (blocking) | The exact liveJobs() expectation in book.test.mjs breaks | VALID | Step 10 and Affected files. |
| F4 | Codex (blocking) + Claude | Seconds go up only per beat, not per 5 s redraw | VALID | liveJobs() gives `ageMs`; the drawer adds it to both times. |
| F5 | Codex (blocking) + Claude | 5 files kept, but `(+N)` needs the total | VALID | `fileCount` in the status; a test with 7 files. |
| F6 | Codex + Claude | GET /api/workers field list in the docs and the routes doc comment | VALID | Step 7 and Step 13. |
| F7 | Codex | The 31 s stale test loses the job first | VALID | The test sends a beat with no status at 25 s. |
| F8 | Codex | Breaking changes points to Step 5 for the port change | VALID | Now Step 6. |
| F9 | Codex + Claude | Store the tree only after the phase and child guard | VALID | Step 2. |
| F10 | Codex | A path outside the job folder in the status | VALID | statusOf() keeps only the file name of an absolute path. |
| F11 | Codex + Claude | The check result of bad fields, and `status: null` | VALID | The rules are in the Decisions; book tests for each. |
| F12 | Codex | Late beats out of order | VALID | `seq` in the status; the book keeps only a higher seq. |
| F13 | Claude | Name the module-local helpers in Wiring | VALID | wvSecs() and wvBytes() named. |
| F14 | Claude | Lane line count | NO CHANGE BY HAND | The lane line is the output of lane-check.mjs, run again after the edits. |

Only Codex: F3, F7, F8, F10, F12. Only Claude: F13, F14.

## Validation response

All valid findings applied. No owner decision needed.

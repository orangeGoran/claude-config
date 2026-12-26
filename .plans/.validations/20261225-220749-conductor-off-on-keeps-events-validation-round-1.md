# Validation round 1: 20261225-220749-conductor-off-on-keeps-events.md

- Claude: ON (APPROVE WITH CHANGES, 0 blocking)
- Codex: skipped (fast plan)
- Regressions: 0. Raised before: 0.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude | Events that come during the off are still not queued, and the plan did not say so | VALID (`watcher-notify.mjs` → `addEvents()` queues only while on) | Title, Goal, Context, steps 13 and 14 |
| F2 | Claude | The 60 seconds are measured at a check, not at the "on" | VALID (`conductorDeliverOnce()` is the only place that deletes) | Decision 1, step 13 |
| F3 | Claude | Step 6 did not name the other stubs | VALID (`fakeCtx()` throws for each other key) | Step 6 |
| F4 | Claude | PR #509 is merged | VALID (`gh pr view 509`: MERGED, 2026-12-25T21:08:05Z) | Noted in the decision; the header line stays, its condition is true |
| F5 | Claude | `features/conductor/routes.mjs` has 854 lines | VALID (`wc -l`) | The run report names the split as an open item |
| F6 | Claude | Cause 2: the race window is very short | VALID (`FAKE_CLAUDE`: the log, the turn and its end are one handler) | Cause 2 |
| F7 | Claude | A carried batch that ended well during the off goes out again | VALID (`conductorAck()`, the `gen` check; D5 allows it) | Step 5 |
| F8 | Claude | No test for a Stop with a short off and on | VALID | One more assertion in the short-off unit test |

## Validation response

All 8 findings are accepted, and their fixes are in the plan. No finding was blocking, so no second round runs.

## Final edits check

Each hunk does what its finding asked. No step was renumbered. The subjects of F1 and F2 are the same in the Goal, the Context, the decisions and the steps. The lane check still says `fast`. Fixes made in this check: none. Unresolved problems: none.

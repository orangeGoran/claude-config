# Validation round 2: 20261215-132248-test-workers-linux-pc

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 edits (diff pre-round-1 → pre-round-2): one, found by both validators: the `hand()` fix said `confirm()` gives null, but today's `confirm()` turns every false `hand()` into `waiting`. Fixed this round (G1).

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| G1 | Codex (blocking) + Claude | `confirm()` overwrites the new `lost` state with `waiting` after a false `hand()` | VALID — REGRESSION of round 1 (`book.mjs` `confirm()`) | Step 4: `confirm()` gives null for a job that is now `lost`; Tests: held 0 |
| G2 | Claude (blocking) | systemd unit has no PATH for `npm test` / `node` with nvm → exit 127 counted as a failed test | VALID (`check-slot.mjs` runs the command with `/bin/sh -c`; `package.json` test script calls `node`) | Guide step 9: `Environment=PATH=` |
| G3 | Claude | `wait()` hands only the oldest waiting job | VALID (`book.mjs` `wait()`) | Step 4: try the waiting jobs oldest first; Tests |
| G4 | Claude | Which OS value the poll sends after `platform` | VALID | Step 5: the poll keeps `process.platform` |
| G5 | Claude | Grep count is 9, not 12 | VALID | Context |
| G6 | Claude | "The limits" bullet says "not a service" | VALID (`docs/plans-dashboard.md` Test workers, The limits) | Step 8 |
| G7 | Claude | An option value as its own argument counts as a path | VALID (safe side) | Contracts and Tests name it |
| G8 | Codex | The line-holding `full` can spill itself | VALID | Guide step 10: `CHECK_SLOT_NO_REMOTE=1` for terminal 1; the check needs no other test run |
| G9 | Codex | Stop the hand-run worker before the systemd unit | VALID (`takeLock()` in `worker.mjs`) | Guide step 9 |
| G10 | Claude | `grep.fallbackToNoIndex` edge | INVALID for this plan (a user setting; the `-z` parse and the safe default still hold) | none |

## Validation response

9 findings accepted, 1 rejected. No owner decision needed.

## Final edits check

Read the diff pre-round-2 → plan. Each hunk does what its finding asked. Cross-references: steps keep their numbers; the guide refers to "step 7" and "step 2" correctly. Propagation: the `hand()` / `confirm()` / `wait()` change is in Step 4, Contracts, Affected files and Tests; the PATH and the stop of the hand-run worker are only in the guide (step 9). No problem found, no further fix.

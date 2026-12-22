# Validation round 2 — 20261222-145500-snapshot-submodule-runs

Validators: Claude ON (APPROVE WITH CHANGES), Codex ON (NEEDS REWORK).

| F# | Raised by | Severity | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | An ahead offer that fails with a free line prints no reason | VALID | Steps 16 and 17, tests |
| F2 | Codex | Blocking | The Mac-only marks of submodules are not read, so a marked test can go to Linux | VALID | Steps 12 and 13, tests |
| F3 | Claude, Codex | Should fix | `no snapshot worker` is wrong for a busy worker on an ahead offer | VALID | Step 10: `no snapshot worker free`; step 29 |
| F4 | Claude | Should fix | `offerUntil()` must repeat only for `root check not ready` | VALID | Step 11 |
| F5 | Claude | Should fix | A snapshot-only part can share the older list of a normal part | VALID | Step 7, tests |
| F6 | Claude | Should fix | Ahead offer with a late root check starts here with a free line | VALID | Recorded under Decisions taken for the owner |
| F7 | Claude | Should fix | Stale `subs` comment in snapshot-format.mjs | VALID | Step 3, Affected files |
| F8 | Claude | Edge case | A submodule edit during the patch build or upload | VALID | Step 22, tests |
| F9 | Claude | Edge case | `status.showUntrackedFiles=no` hides a new file | VALID (reproduced in a temp repo) | Step 14, test |
| F10 | Claude | Edge case | A nested submodule with `ignore = all` hides an edit | VALID (reproduced in a temp repo) | Steps 12 and 14, test |

Found by one validator only: F1, F4 to F10 (Claude); F2 (Codex).

Regressions from step a: none.
Raised before: 0.

## Final edits check

- Fixed: the reference to the step that adds `whySnap()` (step 16) pointed at the wrong step; it is step 17.
- Fixed: `worker-port.test.mjs` was missing in Affected files, Tests and How to verify; its asserts on `snapshotOf()` and the manifest call change (step 7).
- Unresolved problems: none. No validator read the edits of this round.

## Validation response

Accepted and fixed: F1 to F10.
Status: all blocking items resolved; round 2 edits self-checked.

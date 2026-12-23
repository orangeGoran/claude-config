**Validation round:** 2 (the last round, `--max-rounds 2`)
**Target:** .plans/20261223-143555-group-slot-shares.md
**Validators:** Claude ON (APPROVE WITH CHANGES), Codex ON (NEEDS REWORK)

Regressions from the previous round: 1 (F1), fixed in this round. It comes from the round 1 fixes F1 and F2 together. The step numbers and rule numbers in the round 1 edits are right.

| F# | Raised by | Severity | Verdict | Action taken |
| --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | VALID, REGRESSION | The watcher loop reads only plans that are not archived, so a due key of a plan in `done/` stayed for ever. `rowReady()` now gets the two sets `paused` and `due`; only `paused` counts for an archived row. Rule 2, steps 2 and 5, tests. |
| F2 | Codex | Blocking | VALID | With `DASH_QUEUE_MS=0` and the watcher on, the watcher still calls `gateNow()`. `shareWait()` gives null when `queueOn()` is false. Rule 6 corrected, step 6, a unit test and a server test for both watcher paths. |
| F3 | Codex | Blocking | PARTIALLY VALID | True: with no file, the start values follow the registry, and rule 12 did not say so. No file is written before the owner saves, because a gate check must not write a setting. Rule 12, a test and a decision say it. |
| F4 | Codex | Blocking | PARTIALLY VALID | True: a JSON `null` body gives a 500 before the route runs. This is the shared request handler and is the same for every POST route, and nothing is saved. The contract says so; the handler stays out of this change. |
| F5 | Claude, Codex | Concern | VALID | A group with 0 slots also waits for a later group below its share. Rule 10, the card foot, tests with weight 0 and all weights 0. |
| F6 | Claude | Concern | VALID | `nextHolds()` drops a young record of a group that did not get the turn. Rule 8, step 2, test. |
| F7 | Claude | Concern | VALID | Step 17 names the place of the new term in `settingsDirty`; three test files added to How to verify. |
| F8 | Claude | Concern | VALID | The tests move the project of `goRepo()` to the registry of their own HOME. |
| F9 | Claude | Concern | VALID | Step 20 names the four guide lines. |
| F10 | Claude | Concern | VALID | Step 21 corrects the file in the `envMs()` example. |
| F11 | Claude | Concern | VALID | Step 9 has the start order exception of step 10. |
| F12 | Claude | Concern | VALID | Step 14: the limit of `/api/group-shares` when `/api/launch-gate` cannot be read. |
| F13 | Codex | Edge case | VALID | Every object with group names as keys has no prototype or is a `Map`; test with `constructor` and `__proto__`. |
| F14 | Codex | Concern | INVALID | No plan change. The waiting times come from the research of this session (run records and watcher events), and the plan names that source. Codex did not find them wrong; it did not have the records. They were not measured again in this round. |
| F15 | Claude | Edge case | VALID | A stopped run whose plan is in `done/` shows no reason: accepted and stated in step 12. |

Raised before: 0.

Raised by one validator only: F1, F6 to F12, F15 (Claude); F2, F3, F4, F13, F14 (Codex).

## Final edits check

- Fixed here, read by no validator: the server test for the launch line off had no scenario that could fail (section Tests, End-to-end tests). It now has a `beta` plan that looks ready and does not start.
- Added here, read by no validator: the decision about the start values (section Decisions taken for the owner).
- Citations, step numbers and rule numbers in the edited parts are right. The parent plan needs no change.
- Lane check: `full (R1 size: 12 files, limit 4)`, as in the header.
- Unresolved problems: none.

Status: READY (round 2 edits self-checked). No validator read the edits of this round.

## Validation response

```
## Validation response — .plans/20261223-143555-group-slot-shares.md

Accepted and fixed:
- F1, F2, F5 to F13, F15: see the steps named in the decision log.

Partially accepted:
- F3: the start values follow the registry until the first save. Stated and tested; no file is written by itself.
- F4: a JSON null body gets the shared 500, as on every POST route. Stated; the shared handler does not change.

Rejected:
- F14: the source of the waiting times is named in the plan; no evidence says that they are wrong.

Status: all blocking items resolved; round 2 was the last round
```

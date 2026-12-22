**Validation round:** 2 (last of 2) — Claude ON, Codex ON
**Target:** .plans/20261222-123011-snapshot-root-check-late.md

| F# | Raised by | Severity | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | VALID (REGRESSION of the round 1 edit) | Only the `rootLimitMs` timer is `unref()`ed (steps 4, 7) |
| F2 | Codex | Blocking | VALID | An old not-good result is the fallback when the new check is late too, so a late retry gets no second 204 (step 4, test "A late retry") |
| F3 | Codex | Blocking | VALID | `projectEntriesOf(origin, left)` starts no lookup after the deadline (step 3, a test) |
| F4 | Codex (Claude: non-blocking) | Blocking | VALID | The tests warm the origin first and wait for the `rev-parse` call |
| F5 | Codex (Claude: non-blocking) | Blocking | VALID | The guide and the contract separate a waiting part from an `ahead` offer (steps 10, 11) |
| F6 | Claude | Non-blocking | VALID | `build()` gives `book` and `logs`; the ahead test calls `setRank()` after the build |
| F7 | Codex | Non-blocking | VALID | The guide says that the patch of an ahead offer needs a worker with `patch` caps |
| F8 | Claude | Edge case | VALID | A hanging origin lookup is accepted in words (Decisions) |
| F9 | Codex, Claude | Evidence | No change | The plan already says that the timeout was not observed directly |

Regressions: 1 (F1), fixed.
Raised before: 0.

## Final edits check

- Problem: the new test "The deadline in the project loop" held the first project, but then `projectOf()` never ends and no root check starts. Fixed in the plan section Unit tests: three projects, the second one is held.
- Unresolved: none. No validator read the edits of this round.

```
## Validation response — .plans/20261222-123011-snapshot-root-check-late.md

Accepted and fixed:
- F1 to F8: see the table; Decisions, Steps 3, 4, 7, 8, 10, 11 and Unit tests.

No change:
- F9: the plan states that the timeout itself was not observed; the new log line shows it.

Status: all blocking items resolved; the edits of round 2 were self-checked.
```

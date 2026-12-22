**Validation round:** 1 — Claude ON, Codex ON
**Target:** .plans/20261222-123011-snapshot-root-check-late.md

| F# | Raised by | Severity | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | VALID | "Git held" holds only the root check calls; the lookup has its own test |
| F2 | Codex (Claude: should fix) | Blocking | VALID | `projectOf()` is inside the 1 s wait; late → 204; lookups are shared, limited and kept (steps 1, 2, 7) |
| F3 | Codex (Claude: should fix) | Blocking | VALID | The book logs at the reservation (steps 5, 6); a known id answers at once; `no snapshot caps` and `root check not ready` added |
| F4 | Codex | Blocking | VALID | `build()` keeps the answer and the spec of each offer apart (step 8) |
| F5 | Codex | Blocking | INVALID | Tests of a feature live in its folder: `apps/dashboard/AGENTS.md` ("A new feature is a folder in `features/`"); `package.json` `test` runs `apps/dashboard/features/*/*.test.mjs` |
| F6 | Codex | Blocking | INVALID | No customer or user of an app sees the change: it is an owner tool. The entry of the same feature is `audience: internal` (`changelog.d/20261221-test-worker-snapshot-transport.yaml`) |
| F7 | Claude | Should fix | PARTIALLY VALID | Every result that is not good is kept 30 s. A failed rev-parse stays `not a work tree`: its exit code does not tell the two cases apart |
| F8 | Claude | Should fix | VALID | Git is released in `finally`; the timers are `unref()`ed |
| F9 | Claude, Codex | Should fix | VALID | `rootLimitMs: 60000` in the cancelled-job test |
| F10 | Claude | Should fix | VALID | "The job lines" of the guide and the `jobLine()` comment |
| F11 | Claude | Should fix | VALID | The timings are marked as a one-time measurement |
| F12 | Claude, Codex | Edge cases | VALID | Ahead under load, same id while a handler waits, local ticket in the gap, late end of a timed-out check, cancelled queue entry |

Regressions: none (first round).

```
## Validation response — .plans/20261222-123011-snapshot-root-check-late.md

Accepted and fixed:
- F1, F2, F3, F4, F8, F9, F10, F11, F12: see the table; Steps 1 to 10, Unit tests, Decisions.

Partially accepted:
- F7: every result that is not good is kept 30 s; a failed rev-parse keeps the reason "not a work tree", because the exit code does not separate a git error from a folder that is no repo.

Rejected:
- F5: apps/dashboard/AGENTS.md puts the tests of a feature in its folder, and npm test runs apps/dashboard/features/*/*.test.mjs.
- F6: an owner tool, no customer sees it; the entry of #450 is internal too.

Status: all valid blocking items resolved; ready for round 2.
```

# Validation round 2: 20261217-125906-this-mac-in-worker-order

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from the round 1 edits (step a diff): 0. The step numbers (12 → 15), the Affected files and the Hard rules follow the new steps.
- Raised before: 1 (F9)

## Findings

| # | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | The SIGTERM and pool-error tests use one part; with every part sent the join is skipped, so step 11 never runs | VALID | Step 10 skips the join when no part is left. Tests now use 3 shards (reserved, 204) and take the lock with `tryLineLock(r.pool)` (the lock is `reclaim.lock/`). |
| F2 | Claude B2 | An owner with a My order of today gets `@here` saved below the workers on the next Save, so ahead offers start without asking | VALID | `startOrder()` puts unranked names in the speed part after the ranked ones; Save posts every changed place. Step 13: in My order This Mac with no place goes to place 1; test added; Context "Old data" names it. |
| F3 | Codex B1, Claude S | A `queued` (older dashboard) or `other` answer to an ahead offer leaves an entry that can later run | VALID | `offerPart()` maps 202 to `queued`; the book keeps queued jobs. Step 7 cancels on `queued`, `other`, `error`; test for 202 added. |
| F4 | Codex B2 | On a pool error after a sent part, a failed cancel and a local run can run the part twice | VALID | `cancelJob()` ignores errors. Step 11(b) now ends the run with `cannot run: pool <code>` and exit 2 (as `poolFail` does) and runs no part here; test changed. |
| F5 | Claude S | `need` in steps 7 and 10 not named as `need(p)` | VALID | Steps 7 and 10 name `need(p)`; the stub ticket uses it. |
| F6 | Claude S | The scope of the moved setup and of the ahead call | VALID | Step 9: function scope before `if (!reason)`; step 10: inside its `try`, after `budgetOf()`. |
| F7 | Claude S | Browser test data: free worker port, `CHECK_SLOT_DIR`, the allow-rule order | VALID | Browser test updated. |
| F8 | Claude S | The drawer reads `jobs` and `benchV` too | VALID | Contracts text fixed. |
| F9 | Codex S1 | Open pipeline issue claim not verified | RAISED BEFORE (round 1, F14) | No new evidence. |
| F10 | Claude S | Name `fakeStart()`/`fakeHere()` for the remote.json route test | VALID | routes-rank test bullet names them. |

Only Claude found: F1, F2, F5–F8, F10. Only Codex found: F4.

## Validation response

Applied: F1–F8, F10. Raised before: F9. No owner decision needed.

Propagation fix found in the round 3 step a diff check (before the round 3 snapshot was taken again): step 12 said an ahead offer is "never `queued`"; after F3 it names the older-dashboard 202 and its cancel.

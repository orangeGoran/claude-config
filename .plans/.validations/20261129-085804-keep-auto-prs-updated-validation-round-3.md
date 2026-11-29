# Validation round 3: 20261129-085804-keep-auto-prs-updated

- Claude (`plan-validator`): ON, APPROVE WITH CHANGES (`-validation-claude-3.md`)
- Codex (`validate-plan`): ON, NEEDS REWORK (`-validation-codex-3.md`)
- Regressions from round 2 (diff `-pre-round-2.md` → `-pre-round-3.md`): 2, both found by Claude and fixed this round.
  - REGRESSION R3-1 (from round 2's head-SHA check): the e2e rows keep `prRow()`'s made-up `headRefOid`, so every update case would end as "the branch changed" (Claude F1).
  - REGRESSION R3-2 (from round 2's `prsToUpdate()` rule): two missing repo names compared equal, so the test rows passed the fork guard and could not prove it (Codex B2).

## Findings

| ID | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| C1 | Claude | e2e rows have a fake head SHA | VALID (REGRESSION R3-1) | `watcher.test.mjs` `prRow()` `headRefOid: 'a'.repeat(40)`. `prBranch()` returns the pushed SHA; rows carry it and are rewritten after each dashboard push; new case "a row head that is not the branch head waits, then updates" |
| C2 | Claude | A head mismatch drops the PR for good | VALID | Mismatch is now `retry` |
| C3 | Claude | `updateOnePr()` has no `plan` for the busy re-check | VALID | Signature `updateOnePr(proj, item, fields, plan)` in step 6, step 7 part 3 and Wiring |
| C4 | Claude | `prUpdates` shape lacks `head`, `lastReason` | VALID | Contracts updated; a held skip sets `lastReason: 'held'` |
| C5 | Claude | Step 3b delays and can lose run-outcome events | VALID | The update is now step 8, after step 7 (state, events, notifications and auto-starts first); all "step 3b" references changed |
| C6 | Claude | Entries of a base with `fields === null` crash; `versionFields(null)` | VALID | Such entries are dropped (the base stop was sent once); `versionFields(null)` → `null` |
| C7 | Claude | Lock file trusts PID liveness only | VALID | Lock holds `{ pid, cmd }`; `prUpdateHeld()` compares `psCommand(pid)` as `lockState()` does |
| C8 | Claude | Byte-for-byte round trip stops Prettier-formatted files | VALID | `setVersion()` now replaces only the quoted value of one `"version"` match and checks the result by parse and deep-equal; decision bullet and unit cases changed |
| C9 | Claude | Small gaps (mkdir, is-ancestor codes, docs advice, lock texts in Breaking changes, prune) | VALID | `mkdirSync` in part 0; other exit codes → `stopped`, kind `git`; docs step 12 sentence; Breaking changes row (`grep -rn "Push or Discard is running" apps/` → only `server.mjs`); `worktree prune` only when a remove failed |
| C10 / X-B1 | both | Work that a second dashboard started before the lock is not seen | PARTIALLY VALID | Written as a known limit with the evidence: runs and chats are seen across processes (`pipelineLive()` `pgrep`, `chatActiveIn()` `lsof`); a winning Push makes `ls-remote` or the push fail (nothing lost); a second dashboard of one HOME is a test setup (`docs/plans-dashboard.md`, "Start a test dashboard by hand with `DASH_WATCH_MS=0`"). A shared lock for every action is not added: it is a change of every route for a test-only setup |
| X-B2 | Codex | Missing repo names compare equal | VALID (REGRESSION R3-2) | Both names must be non-empty and equal; test rows carry `headRepo`/`baseRepo`; unit case for a row with neither name |
| X-S1 | Codex | Three updates do not bound the tick | VALID | 5-minute update budget per tick (decision bullet, step 7 part 3) |
| X-S2 | Codex | Recheck the Waits-for plans when this plan runs | INVALID | The Context section already tells the implementer to find each place by symbol and to follow the merged code of the siblings |
| X-E3 | Codex | Head force-moved to an ancestor before the push | RAISED BEFORE (round 2, X-S1) | No new evidence; the plan states the exact guarantee |

Only Claude found: C1 to C9. Only Codex found: X-B2, X-S1, X-S2.

## Validation response

```text
Round 3 of .plans/20261129-085804-keep-auto-prs-updated.md: 15 findings, 12 VALID (2 of them regressions of round 2), 1 PARTIALLY VALID (cross-dashboard lock: known limit), 1 INVALID, 1 RAISED BEFORE. Applied: real head SHAs in the test rows, retry on a head mismatch, plan passed to updateOnePr, full prUpdates shape, the update runs as step 8 after step 7, base stop for fields null, PID+cmd lock, checked text replacement of the version value, mkdir/exit codes/docs/prune gaps, strict fork guard, a 5-minute update budget per tick.
```

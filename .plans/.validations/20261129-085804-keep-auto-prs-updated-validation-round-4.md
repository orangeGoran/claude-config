# Validation round 4: 20261129-085804-keep-auto-prs-updated

- Claude (`plan-validator`): ON, APPROVE WITH CHANGES (`-validation-claude-4.md`)
- Codex (`validate-plan`): ON, NEEDS REWORK (`-validation-codex-4.md`)
- Regressions from round 3 (diff `-pre-round-3.md` → `-pre-round-4.md`): 1.
  - REGRESSION R4-1: round 3 put the `{ pid, cmd }` rule in the decision bullet but left step 5's `prUpdateHeld()` on "PID alive" only (Claude F1, Codex S1). Fixed this round.

## Findings

| ID | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| C1 / X-S1 | both | Step 5 `prUpdateHeld()` lacks the `cmd`/`psCommand()` check | VALID (REGRESSION R4-1) | Step 5 now: parses, `pidAlive()`, `psCommand(pid)` null or equal to `cmd` (`lockState()` rule); a missing, non-JSON or dead/reused lock is not held |
| C2 / X-B3 | both | Base stop sends the event before it saves; entries of a base not read in part 1 dropped with no stop | VALID | Base stop: delete base and its entries, save, then one event and one notification; part 2 does the same base stop |
| C3 | Claude | Budget has no constant and no counting point | VALID | `PR_UPDATE_BUDGET_MS`, counted from the start of each `updateQueuedPrs()` call |
| C4 | Claude | `prUpdateHeld()` reads `localLocks`, so a Push reads as "PR update is running" | VALID | Own set `prUpdateLocks`; a Push in `localLocks` is a busy reason instead |
| C5 | Claude | Step 6.4 always prunes | VALID | Prune only when the remove failed |
| C6 | Claude | Second server started inside a 3000 ms delay | VALID | Started before the merge; delay 8000 ms |
| C7 | Claude | Base-stop notification needs a plan slug; misleading reason for a bad path | VALID | Notification opens the dashboard (query `''`), title names the base; separate reason for an unsafe `VERSION_FILE` value |
| C8 | Claude | `now` undefined in part 3; opted-out projects save every tick | VALID | `now = Date.now()`; save only when the maps were not empty |
| C9 | Claude | ">1000" case: a `pr-merged` event comes; merged row placement | VALID | Wording "no `pr-update` event"; the merged row comes first |
| X-B1 | Codex | A nested `auto/team/feature` reaches the lock before the slug check | VALID | Part 3 checks `safeName()` first and drops it with `skipped` (state first); e2e case |
| X-B2 | Codex | Lock write not atomic, not fenced; an old watcher can remove a new owner's lock | VALID | `takePrLock()`: `fence()`, `linkSync()` (the `linkLock()` pattern); `dropPrLock()` removes only its own PID's file |
| X-B4 | Codex | `VERSION_FILE` read once per base, merge uses a newer base | VALID | Step 6.2 records `baseSha`, reads `fields` again from that commit, and merges that commit; e2e case |
| X-S2 | Codex | Recheck the Waits-for plans when this plan runs | RAISED BEFORE (round 3, X-S2) | No new evidence; Context already says to follow the merged code by symbol |

Only Claude found: C3 to C9. Only Codex found: X-B1, X-B2, X-B4. Both: C1/X-S1, C2/X-B3.

## Final edits check

Diff `-pre-round-4.md` → plan, read hunk by hunk with the three checks (citations, cross-references, propagation):

- Problem: the decision bullet "Only PRs whose head is in the same repo" still said "equal (case-insensitive)", which contradicts the round-3 rule in step 1 (both names non-empty). Fixed in `## Decisions taken for the owner`.
- Problem: the decision bullet "The lock comes first" still said the key goes into `localLocks`. Fixed (own set `prUpdateLocks`, atomic `linkSync()`, removal only of its own PID's file), and the Reference implementation mirror line now names `prUpdateLocks`, `takePrLock()` and `prUpdateHeld()`.
- Problem: the new e2e case "the version file is read from the base that is merged" asserted a per-PR stop, but part 2 can find the change first as a base stop. Fixed in `### End-to-end tests` (one `stopped` event of kind `version`, either path).
- Checked with no change needed: Affected files lists `PR_UPDATE_BUDGET_MS`, `prUpdateLocks`, `takePrLock()`, `dropPrLock()`; step 6.2's `baseSha` sentence says every later `origin/<base>` of step 6 means `baseSha` (steps 6.5 `is-ancestor`, `merge-base`, `merge`); no "step 3b" remains (`grep -n "3b"` finds nothing); the lock texts row in Breaking changes still holds (`grep -rn "Push or Discard is running" apps/` → `server.mjs` only).
- Unresolved problems: none.

## Validation response

```text
Round 4 of .plans/20261129-085804-keep-auto-prs-updated.md: 13 findings, 12 VALID (1 a regression of round 3), 1 RAISED BEFORE. Applied: the PID+cmd lock rule in step 5, atomic link-based plan lock with own-PID removal and fence, own prUpdateLocks set, state-first base stops (also for entries only), PR_UPDATE_BUDGET_MS, nested-branch skip before any lock, baseSha-bound VERSION_FILE read, prune only on a failed remove, test timing and wording fixes. Final edits check fixed 3 stale texts; none unresolved.
```

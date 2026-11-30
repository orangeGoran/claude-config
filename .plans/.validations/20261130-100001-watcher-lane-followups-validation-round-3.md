# Validation round 3: 20261130-100001-watcher-lane-followups

- Claude (plan-validator): ON, APPROVE WITH CHANGES, `-validation-claude-3.md`
- Codex: ON, NEEDS REWORK, `-validation-codex-3.md`
- Run: `--max-rounds 1` (k = 1 of 1). Trigger: owner decision 1A (2026-11-30) changed D1 and D18 before this round (recorded as D20); the snapshot `-pre-round-3.md` already has that change.

## Regressions

None (first round of this run).

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude (should fix) | Test "only a running blocker with no PR holds" gives no `hardFiles` / `files`, so the candidate fails with "no lane data" | VALID | Step 2 failure rules: an entry without `hardFiles` → `lane check failed: no lane data` | Full lane entries spelled out |
| C2 | Claude (should fix) | MERGED row in `web34` makes an extra `pr-merged` event and pull note | VALID | `server.mjs` 2769-2773 | `setPrs()` before `register()` |
| C3 | Claude (should fix) | Step 17 contract line leaves out the D4 and D6 holds | VALID | D4, D6 | Line names all three holds |
| C4 | Claude (should fix) | D1 "D4 holders always hold" wording; D4 leaves out a live plan with a PR | VALID | D4 text | "never released"; D4 says a live plan with an open PR is not a holder |
| C5 | Claude (should fix) + Codex B2 | `allByBranch` keeps only the newest PR per branch: an old MERGED PR of a reused branch releases a run that still runs | VALID | `server.mjs` 2072-2075; `watcher.test.mjs:528` "plan moved back from done/" | Only an `OPEN` PR releases a running run; MERGED/CLOSED do not (a merged run is released because it does not run); `eta` test case with an old MERGED PR |
| X1 | Codex (blocking) | Step 14 does not require `esc()` / `escA()` for plan-lanes values | VALID | `app.js` 4122, 4132 (existing drawer escapes) | Step 14 escaping sentence; Step 15 test with `<b>` and `"` |
| X2 | Codex (blocking) | PR lookup: 200-PR cap, newest per branch, stale list after a failed refresh | PARTIALLY VALID | `server.mjs` 2055-2081 | Newest-per-branch fixed by C5. The cap and a failed refresh only make a running blocker hold (safe side): the PR of a run that runs now is new. D18 now says so. No new lookup. |
| X3 | Codex (should fix) | D6 claims no local path goes into an event; `redact()` does not remove paths | PARTIALLY VALID | `watch.mjs` `redact()` | D6 narrowed: no command line; a path the checker printed can stay; the event is local |

Found by one validator only: C1-C4 (Claude), X1 and X3 (Codex). Both found the newest-PR-per-branch gap (C5 / X2).

Raised before: 0. Round 1 C5 (redaction) was about secrets, not paths.

## Final edits check

- `diff -u -pre-round-3.md <plan>` read hunk by hunk. Propagation of "OPEN only releases a running run": Goal, D1, D4, D18, D20, Step 2 (`released`), Step 6 (d) `hasPr`, Step 6 (e), the `web31` and `web34`-`web37` tests, Step 16 (docs: "open or merged does not hold" stays true, a merged run is not running), Step 17. No `OPEN or MERGED` release text is left.
- Unresolved problems: none.

## Validation response

Accepted and applied: C1, C2, C3, C4, C5, X1. Partly accepted: X2 (no new lookup; the safe-side behavior is written in D18), X3 (claim narrowed). Rejected: none.

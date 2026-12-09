# Validation round 2: 20261209-030144-blocked-run-state.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (3 blocking, 7 should-fix). Report: `20261209-030144-blocked-run-state-validation-claude-2.md`.
- Codex: ON — NEEDS REWORK (3 blocking, 2 non-blocking, 3 edge cases). Report: `20261209-030144-blocked-run-state-validation-codex-2.md`.
- Regressions from round 1 (step a, diff of `-pre-round-1` → `-pre-round-2`): none found by me; the validators found two defects in round-1 edits (L2 `lostRung` not saved, C4 word rule too loose), handled below as findings.
- Raised before: 0.

## Findings

| ID | Source | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 / L-S1 | Codex (blocking), Claude (should-fix) | `checkAlerts()` can alert twice for one transition | VALID | `app.js` `checkAlerts()` stop branch + the new `wasBlocked` branch both match | Step 7: one branch owns each transition; `wasBlocked` updated after both. |
| C2 / L1 | Codex (blocking), Claude (blocking) | `lostRung` is set after `saveWatch()` and shares the object with `saved` | VALID | `watchProject()`: `saveWatch(proj, next)` comes before the notification loop; `next` is a shallow copy | Step 5: own copy, marks set right after `outcomeEvents()`, before the save; `blocked.repeat`. Restart test added. |
| C3 / L2 | Codex (blocking), Claude (blocking) | The word rule lets secrets through and disagrees with its test | PARTIALLY VALID | `-H` and `sk-test-0000` match the old rule | Only the program name (base name of word 1). Rejected part: the status text — the notification already sends `e.status` today (`note(e.slug, 'run failed', e.status)`), so no new exposure; recorded as a decision. |
| L3 | Claude (blocking) | `lastDenial()` reads the `/compact` result line | VALID | `compact_session()` writes `claude -p "/compact …"` stream-json into the same log after the last session | Step 1: the last result line with a non-empty list; unit cases changed. |
| C4 | Codex (should-fix) | Browser baseline on 4899 has no throwaway data | VALID | — | Before: a second test dashboard from the main checkout on the same throwaway HOME. |
| C5 | Codex (should-fix) | The page test is a source check | VALID | — | A `checkAlerts()` harness test with 4 transitions. |
| L-S2 | Claude | Old lost run gets a page toast | VALID | — | Step 7 skips `blocked.old`. |
| L-S3 | Claude | Cache `lastDenial()` | VALID | `sessionIdsInLog()` caches on size and mtime | Step 1. |
| L-S4 | Claude | Flips send repeat events to the conductor | VALID | `conductorSkips()` lets `failed (was running)` through | `blocked.repeat` is skipped by `conductorSkips()`. |
| L-S5 | Claude | `introText` must keep "a version stop" | VALID | `conductor.mjs` `introText()` sentence | Step 6 gives the exact new text. |
| L-S6 | Claude | Watcher tests need a PID-line helper and go before the last test | VALID | `report()` writes only Status | `pidReport()` helper; placement stated. |
| L-S7 | Claude | Say that ENDED keeps its status text | VALID | — | New decision line. |

Found by one validator only: L3, L-S2…L-S7 (Claude); C4, C5 (Codex). Found by both: C1, C2, C3.

## Validation response

Applied every finding except the status-text part of C3 (rejected with evidence above). No owner decision needed. This is round 2 of `--max-rounds 2`: no round 3.

## Final edits check

`diff -u .plans/.validations/20261209-030144-blocked-run-state-pre-round-2.md .plans/20261209-030144-blocked-run-state.md` (24 insertions, 19 deletions) read hunk by hunk:

- Citations: the `step 5` reference in Contracts still points at the watcher step; `introText()` text checked against `conductor.mjs` ("a failure, a version stop, or a decision").
- Cross-references: no step was added or renumbered.
- Propagation: the `Bash: git submodule` examples were changed to `Bash: git` in the decisions, Step 1, the unit tests and the watcher test; `repeat` reached Decisions, Contracts, Step 5, Step 6, the conductor unit test and the docs step; the harness-constraint line no longer says "source checks".
- Fix made in this check: the restart test first said "stops the test server"; that would stop the shared server of the file. Changed to its own test server and HOME (Tests › End-to-end tests).
- Unresolved: none.

# Validation round 4: 20261217-125906-this-mac-in-worker-order

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK)
- Regressions from the round 3 edits (step a diff): 1 — F1 below (the round 3 step 14 change replaced the real server places). Fixed this round.
- Raised before: 2 (F8, F9)

## Findings

| # | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 (REGRESSION of round 3 F1) | Step 14 replaced `rankSaved` with the shown places, so Save can leave an old place on the server and a tie in the file | VALID | panel.js posts `rankChanges(rankSaved, rankNow())`; `saveRank()` accepts ties. Step 14: `rankSaved` stays the server places; a new `rankOpen` serves only the dirty check; panel test with the exact posts. |
| F2 | Claude B2 | The workers-card test bullet expects an unranked This Mac at its speed place in `startOrder()`, against step 13 | VALID | Test bullet rewritten: place 1 of `order`, speed place only in the drawn Fastest first rows. |
| F3 | Claude S | `suggest.mjs` also imports `remoteOf()` | VALID | skills/bootstrap-project/scripts/suggest.mjs:12,393 (null check only). Step 6 and Breaking changes name it. |
| F4 | Claude S | The panel move-up test cannot run with This Mac at place 1 | VALID | Own data (`mini` 1, `hereRank` 2). |
| F5 | Claude S, Codex B2 | The retry of `remote.json` needs the pid check, no repeated log, the start-write failure, and a test that does not wait 5 s | VALID | Step 5: `retryRemote()` with the ownership check, one log, the start write sets `remoteStale`, GET also retries; takeover test added. |
| F6 | Claude edge | A tie of places needs one rule for the card and the book | VALID | Step 13: This Mac before a worker with the same place (book: only a lower place is above); card test. |
| F7 | Claude edge | `@here` counts in OFF_MAX | VALID | Step 4 names it. |
| F8 | Codex B1 | A confirm accepted with a lost answer and a failed cancel can run the part twice | RAISED BEFORE (round 3, F8) | No new evidence; the existing `confirmStep()` pattern. |
| F9 | Codex S | Open pipeline issue claim not verified | RAISED BEFORE (round 1, F14) | No new evidence. |
| F10 | Codex B3 | The browser test must check `/api/state` ownership before a click | VALID | apps/dashboard/AGENTS.md rule. Browser test names the check. |

Only Claude found: F1–F4, F6, F7. Only Codex found: F10.

## Validation response

Applied: F1–F7, F10. Raised before: F8, F9. No owner decision needed.

## Final edits check

Diff of `-pre-round-4.md` against the plan, hunk by hunk:

- Step 5: the retry, the ownership check and the GET call agree with the routes test bullet (GET in place of the expire tick). OK.
- Step 14 against the panel test: shown `mini`, This Mac, `pc` gives places 1, 2, 3; the server has `mini` 1, `pc` 2, `@here` null; `rankChanges()` posts `@here` 2 and `pc` 3 only. The bullet says the same. OK.
- Panel test 3: `mini` 1, `hereRank` 2, move up → `@here` 1, `mini` 2, both posted; "place 1 of 2" fits a list of 2. OK.
- Step 13 tie rule against step 2 (`rank` not lower than `below` → skipped): a worker with the same place is not above This Mac in both. OK.
- Step 6 and Breaking changes name `suggest.mjs` the same way. OK.
- Cross-references: "step 2", "step 13", "step 15" still point to the right steps (no renumbering this round). OK.
- Lane line: `full (R1 size: 16 files, limit 4)` unchanged (lane-check run after the edits).

Fixes made in this check: none. Unresolved problems: none.

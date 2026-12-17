# Validation round 3: 20261217-125906-this-mac-in-worker-order

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)
- Regressions from the round 2 edits (step a diff): 0. One propagation gap (step 12 "never queued") was fixed before this round's snapshot; see the round 2 log.
- Raised before: 1 (F7)

## Findings

| # | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude B | With an order file of today the form opens dirty: the card shows `@here` at 1, `rankSaved` has `@here: null` | VALID | panel.js `workersDirty()` compares `rankSaved` with `ranksOf(ord, wkNames)`. Step 14 sets `rankSaved` to the shown places at open in this case; panel test added. |
| F2 | Claude edge | A switch from Fastest first to My order keeps the speed order, so This Mac can land below a faster worker and ahead offers start | VALID | `startOrder()` builds `order` from the speed order for unranked names. Step 13: an unranked This Mac is at place 1 of `order` in both modes; panel test added. |
| F3 | Claude S | `aheadOffers()` must never throw, or a sent part is lost and can run twice | VALID | The join `catch` sets `reason` and runs the no-line path. Step 8: the body is in a `try` and gives the sent parts. |
| F4 | Claude S | One patch build per part delays the local start | VALID | `keptBy()` shares one Buffer per sha256. Step 8: one build per walk, one upload per job. |
| F5 | Claude S | Browser test: `HOME=` order, the 4897 wording | VALID | Browser test fixed. |
| F6 | Codex B2 | A failed `remote.json` rewrite leaves the wrappers on the old placement with no recovery | VALID | `saveRank()` saves the order first. Step 5: `remoteStale` and a rewrite on each expire tick; route test for both directions. |
| F7 | Codex S | Open pipeline issue claim not verified | RAISED BEFORE (round 1, F14) | No new evidence. |
| F8 | Codex B1 | A confirm accepted with a lost answer, then a cancel that fails, can run the part twice | INVALID | The ahead confirm mirrors `confirmStep()` of today (check-slot.mjs: cancel and `toLine()` after `confirmMs`), and the book ends a cancelled held job for its worker (`cancel()`: reason `cancelled`, the worker's next beat gets `gone`). This is the existing spill behaviour, not a new risk of this plan; a change to it is out of scope. |
| F9 | Codex edge | A signal after a confirmed ahead job and before the walk ends | VALID | Step 11(a) now covers a signal during or right after `aheadOffers()`. |

Only Claude found: F1–F5. Only Codex found: F6, F8, F9.

## Validation response

Applied: F1–F6, F9. Rejected: F8 (existing pattern). Raised before: F7. No owner decision needed.

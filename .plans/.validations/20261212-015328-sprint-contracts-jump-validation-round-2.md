# Validation round 2 — 20261212-015328-sprint-contracts-jump

- Claude (plan-validator): ON — APPROVE WITH CHANGES, 1 blocking (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK, 3 blocking (`-validation-codex-2.md`)
- Regressions from round 1 edits: none that broke a correct part. Two round 1 fixes were incomplete and are finished this round: F1 (the round 1 cache key collided with an existing key) and F3 (the round 1 event memory still dropped a key on a read failure). Claude confirmed that the other round 1 fixes landed (watch.json keeps unknown keys through `next = { ...saved }` and `saveWatch()`; the card keys and their two tests agree).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, B3 | The sprint fetch key `fetch <root> <branch>` is the key of fetches with no explicit refspec in the start loop and `checkCondition()` (`features/watcher/watcher.mjs`, `watcher-conditions.mjs`), so a stale ref can be read | VALID | Step 3: own key `sprintfetch <root> <branch>`; e2e with a go plan that fetches first |
| F2 | Codex B2, Claude S6 | `subNoted` was dropped when a sprint was missing from `longSprints` (an unreadable or oversized file, a stat or listing gap) | VALID | D4, D7, steps 2 and 4: `sprintGone()` with the `sprintTick()` rule (ended, or file and `.note-old` both absent); unit and e2e cases |
| F3 | Claude B1 | The fake gh answers every `/pulls?` read from `list.json`, so a MERGED row also comes back as an open jump PR and blocks the card | VALID | D6 and step 3: the jump PR filter also checks `state === 'OPEN'` (no change in production) |
| F4 | Codex S2, Claude S1 | The existing `deepEqual` of the base event breaks with `sprint: null` | VALID | e2e line |
| F5 | Claude S2 | D9 has no test | VALID | e2e line on the notification query |
| F6 | Claude S3 | A renamed submodule origin also breaks the base record | VALID | e2e case expects both errors |
| F7 | Claude S4 | Card order with two sprints is base, `beta`, `demo` | VALID | e2e case |
| F8 | Claude S5 | `bin/dash.mjs` may import only the conductor feature, so it cannot check the sprint name rule | VALID | Step 8a: the server checks the name (400) |
| F9 | Claude S7 | "Two more arguments" wording | VALID | Breaking changes, Reference, Affected files: one `sprint` argument |
| F10 | Claude S8 | `jumpBlockers()` used an undefined `base` | VALID | Step 5: `sub && sub.base` |
| F11 | Claude S9 | Empty, null or non-string `b.sprint` | VALID | Step 6 |
| F12 | Codex S1 | Recheck the unmerged prerequisites | RAISED BEFORE (round 1, F18) | Context already says so |

Found by one validator only: F3, F5–F11 (Claude); F1, F12 (Codex). Found by both: F2, F4.

## Validation response

All findings except F12 were applied. No owner decision is needed: the fixes follow existing patterns (the `sprintTick()` gone rule, the `once()` keys, `PR_JQ` fields, the import rule of `bin/dash.mjs`). Accepted blocking fixes: F1–F3. This is round 2 of `--max-rounds 2`, so no round 3 runs; step e ran on this round's edits.

## Final edits check

- Read the diff of `-pre-round-2.md` against the plan, hunk by hunk, and ran the three checks of step a (citations, step references, propagation through Decisions, Contracts, Wiring, Breaking changes, Steps, Tests).
- Searched for the old text (`longActive`, the old fetch key, "two more arguments", "pin ref and the branch"): none left.
- Checked: `fileState` is in `SPRINTS_NEEDS`, `sprintFile()` is a local function of `sprintsRoutes()`, `sprintGone` is named in D4, D7, Contracts, step 2, step 4, Wiring, Affected files and the tests.
- Unresolved problems: none.
- Lane check after the last edit: `full (off: pipeline.fastLane is not set)`, unchanged.

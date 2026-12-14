# Validation round 2: 20261214-122554-compaction-restore-and-skill-list

- Claude: ON (APPROVE WITH CHANGES, `-validation-claude-2.md`)
- Codex: ON (NEEDS REWORK, `-validation-codex-2.md`)
- Regressions from round 1 (step a, diff pre-round-1 → pre-round-2): none found by me. The validators found four test or step details of the round 1 fixes that were wrong (F4, F5, F6, F7 below); they are new findings about the new text, not reverted fixes.

## Findings

| # | Raised by | Finding | Verdict | Change |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | `byHand` matches the marker anywhere; this plan's own step 3 quotes it | VALID | Step 3: the marker counts only right after the number on the first line; test |
| F2 | Codex B2, Claude B4 | `cut()` counts plain characters and has a fixed note, but the room is in JSON characters | VALID | Step 5: every part cut in JSON characters with `jsonPrefix(text, room, note)` (new optional `note`); Breaking changes lists it |
| F3 | Codex B3 | The `Hard rules` entry can fall out of the index budget | VALID | Step 5: the `Hard rules` entry is always first and kept; test with 40 sections |
| F4 | Claude B1 | The step 12 search for backtick `/<name>` finds `/skill-1-plan` (skill-4-verify template), so a correct implementation fails | VALID | Step 12: only `skill: "<name>"` matches, without the person-only skill files (verified: the templates hold `code-review` ×3, `test-review` ×1, and `skill-auto-validate-plan` in skill-1-plan only) |
| F5 | Claude B2 | A `1-65` range counts only for step 1 (`MAX_RANGE`) | VALID | Step 2 states the rule; test uses `1-50` and checks `1-65` |
| F6 | Claude B3 | The later-phase tests cannot fail (by-hand and skipped steps are never open) | VALID | Tests use a normal step with no Step line |
| F7 | Claude N | The test fixture (Steps 1–3 handled, items 0–3) gives step 0, not 2; the by-hand case needs more items | VALID | Tests write their own report and plans with items 0–8 / 0–7 |
| F8 | Claude N | The room must be measured with `PLAN_RULE` in the head; head rebuilt with `CONTINUE_RULE` on null | VALID | Step 7 |
| F9 | Claude N | The small-room fallback still prints a 900-character index; plain Step lines cannot reach room < 1,200 | VALID | Step 7 fits the index to the room; test uses escape-heavy Step lines |
| F10 | Claude N | `## Implementation` match should allow trailing whitespace | VALID | Step 2 |
| F11 | Claude N | "A by-hand step gets no Step line" is not in skill-2-implement | VALID | Step 4 states it as a rule of this plan |
| F12 | Claude N | A resume after NEEDS DECISION gets the old text | VALID | Context: known gap, safe |
| F13 | Claude N | The 400 reserve wording | VALID | Step 7 wording |
| F14 | Codex N1 | Savings and skill hiding not proven by tests | RAISED BEFORE (round 1, F15) | no change |

## Validation response

- Accepted: F1–F13. Raised before: F14. Rejected: none. Owner decisions: none.

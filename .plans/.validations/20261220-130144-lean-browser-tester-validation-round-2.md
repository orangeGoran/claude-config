# Validation round 2 — 20261220-130144-lean-browser-tester

- Claude: ON (APPROVE WITH CHANGES; all 15 round 1 fixes landed, no regression)
- Codex: ON (NEEDS REWORK)

## Regressions (step a)

None. One citation fixed before the round: "as in Scope" → "as in Step 0 — Scope" (the section heading of skill-3-test).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F16 | Claude B1, Codex B2 | Round 1 with no finding but a budget stop never starts round 2; untested items vanish | VALID | Each not-tested item is a finding `not tested (budget)`, class inside the plan; it starts round 2 like any open finding |
| F17 | Codex B1 | The brief drops the plan's checks and the "Same in every place" table | VALID | The brief keeps the plan's section in full, plus the caller's scope |
| F18 | Codex B3 | The decision sheet can show green with untested checks | VALID | Not-tested items are open findings, so the sheet and PR Findings show them with no text change |
| F19 | Codex B4 | A budget stop can lose Ship's ticket pictures | VALID | `changeShot` pairs first; Ship's gate unchanged (blocks as today) |
| F20 | Codex B5 | A finding found and fixed in the last round has no retest | VALID | Reported as `fixed, not retested` |
| F21 | Claude S1 | A round 2 that cannot test: BLOCKED and "keep round 1" conflict | VALID | Round 1 → BLOCKED; round 2 → no BLOCKED, round 1 stays, retests are `not retested (<reason>)` |
| F22 | Claude S2 | The brief still gives both URLs in a fast run | VALID | Old URL only when the compare mode has the old code |
| F23 | Claude S3 | `model: "sonnet"` as a kept check | VALID | Named in Tests |
| F24 | Claude S4, Codex B2 | Not-tested items in the one-round finish rerun and the follow-ups | VALID | Breaking changes: finish "Needs you", follow-ups Open line |
| F25 | Codex S1 | Smoke and sibling screenshots | VALID | Named as required screenshots |
| F26 | Codex S2 | Baseline not verifiable in the repo | VALID, no change | The 3-run measurement already checks it |

Only Codex: F17–F20, F25, F26. Only Claude: F21–F23.

## Validation response

All findings valid; applied to the plan. No owner decision needed. Lane unchanged: full (R1 size: 5 files, limit 4).

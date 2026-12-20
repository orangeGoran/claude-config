# Validation round 3 — 20261220-130144-lean-browser-tester

- Claude: ON (APPROVE WITH CHANGES)
- Codex: ON (NEEDS REWORK)

## Regressions (step a)

- REGRESSION (from F16, round 2): making a not-tested item a finding "inside the plan" sent it into item 4 (fix it now), into the decision sheet as a `deferred finding`, and into finish Part 1's fix round, which could report an untested screen as `fixed`. Raised by Claude B1 and Codex B1. Fixed this round (F27), not by rollback: the rest of round 2 stays.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F27 | Claude B1, Codex B1 | A not-tested item as a finding goes into the fix paths | VALID | A not-tested item is its own `notTested` list, never a finding; item 4 does not fix it; the loop also runs while the list is not empty |
| F28 | Codex B2 | The sheet shows ✅ with ticket pictures while items are untested | VALID | Step 4a: both sheet variants need "no `incomplete` line" for ✅; the `incomplete` line is a Needs you item |
| F29 | Codex B3 | The fallback has none of the agent rules | VALID | Fallback says `general-purpose fallback, no budget`: the budget and the list are agent rules |
| F30 | Codex B4 | No transition for a not-tested item that a later round tests | VALID | The tester removes it from `notTested`, and adds a finding only for a real defect |
| F31 | Claude S1 | Two contradicting URL sentences in the brief | VALID | Replace the old sentence, no second one |
| F32 | Claude S2 | Item 4 would fix a not-tested item | VALID | Covered by F27 ("item 4 does not fix it") |
| F33 | Claude S3 | `fixed, not retested` and `incomplete` stop at item 5 | VALID | Step 4 summary bullet and the phase-implement-test copy list carry them; the PR Findings form stays `fixed in <sha>` (known limit, written in Breaking changes) |
| F34 | Claude S4 | "changeShot pairs first" contradicts "Start with smoke.mjs" | VALID | Removed; "evidence screenshots are never skipped for the budget" |
| F35 | Claude S5 | The start of Step 2.5 says BLOCKED for every round | VALID | "(in round 2, item 5 decides)" |
| F36 | Claude S6 | `items.json` place of the not-tested items | VALID | The existing `notTested` list |
| F37 | Codex S1 | Final evidence after a fix in the last round | INVALID for this plan | Existing behavior (browser-usability-test section 8 retakes after pictures); this plan does not change it |
| F38 | Codex S2 | Rendered-string tests | PARTIALLY VALID | A decision-sheet test in both ticket variants added; the behavior is measured on the 3 runs |

Lane: full (R1 size: 5 files) → full (R1 size: 8 files).

## Validation response

12 findings: 11 valid or partly valid and applied, 1 invalid (pre-existing behavior). One regression of round 2, fixed. No owner decision needed.

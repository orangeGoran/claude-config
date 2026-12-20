# Validation round 5 — 20261220-130144-lean-browser-tester

- Claude: ON (APPROVE WITH CHANGES)
- Codex: ON (NEEDS REWORK)
- Run: round 1 of 2 of this run (`--max-rounds 2`); it checks the unchecked round 4 fixes F39-F48.

## Regressions (step a)

None to diff (first round of this run). The validators checked the round 4 edits: F39, F41-F43, F45-F47 hold; F40 left one stale test string (F49); F44 missed the fast lane (F51).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F49 | Claude B1, Codex B4 | Test still checks "the tester's `notTested` list is empty", which step 3 no longer writes (F40 leftover) | VALID | String removed from the Step 2.5 test; the test now checks that it is absent |
| F50 | Codex B1, Claude S5 | A round 2 in the fallback or run by the session after a refused command loses round 1's budget items | VALID | Step 3: such rounds write no budget items; round 1's items stay unless reported tested; test strings added |
| F51 | Codex B3, Claude S1 | Fast lane (`phase-fast.md:18`) copies no `incomplete` line and writes no Open items lines | VALID | New step 4d, Affected files +1, Breaking changes, test checks; lane 9 → 10 files |
| F52 | Codex B2 | Finish's incomplete item has no durable place for the Part 4 sheet rebuild and a resume | PARTIALLY VALID | Step 4a: written at once as a `## Finish` `- browser: needs you (...)` line (the sheet reads such lines, `decision-sheet/SKILL.md:222`); test string added |
| F53 | Claude S2 | The second "Add:" of step 3 lands after the Summary sentence, outside the section the test reads | VALID | "Add to item 5:" |
| F54 | Claude S3 | Step 3 names one Summary Browser test bullet; there are two (`skill-3-test/SKILL.md:214`, `:217`) | VALID | Both bullets; test checks both variants |
| F55 | Claude S4 | With the sheet on, each Open items line is its own sheet item (`decision-sheet/SKILL.md:50`): duplicates | VALID | Step 4c: the `browser test incomplete:` lines are the one Browser test item; test string added |
| F56 | Claude S6 | "An incomplete test does not fail the run." not quoted in step 4 | VALID | Moved inside the quoted text |
| F57 | Claude S7 | Every project gets the agent file, also without a browser test | VALID, no change | Same as `lean-reviewer`; harmless |
| F58 | Codex S1 | Transcript baseline is not verified by the review | INVALID | How to verify item 2 already names the transcripts and the counting method; the baseline is parent plan evidence |

Found by one validator only: F52, F58 (Codex); F53-F57 (Claude).

Lane: full (R1 size: 9 files) → full (R1 size: 10 files).

## Validation response

10 findings: 7 applied, 1 partially applied (F52), 1 valid with no change, 1 invalid. No owner decision needed. Accepted fixes → round 6.

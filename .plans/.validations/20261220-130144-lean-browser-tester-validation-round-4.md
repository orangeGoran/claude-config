# Validation round 4 — 20261220-130144-lean-browser-tester

- Claude: ON (APPROVE WITH CHANGES)
- Codex: ON (NEEDS REWORK)

## Regressions (step a)

None from the round 3 edits; the leftover of F31 (a test string that could not match the rendered URL) is F39.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F39 | Claude B1, Codex B7 | Test string "the URL of the old code only when" cannot match the rendered text | VALID | Test checks "only when the compare mode has the old code" |
| F40 | Claude B2, Codex B5 | The whole `notTested` list drives the loop; the skill also puts other items there | VALID | Only items that start with `not tested (budget):` drive the loop and the count |
| F41 | Codex B1, Claude S1 | Finish's rerun result does not reach the sheet | VALID | Step 4a: finish makes the untested items a Needs you item itself |
| F42 | Codex B2 | Follow-ups override items 4 and 5 | VALID | Step 4b: untested items on the Open line |
| F43 | Codex B3 | A blocked round 2 loses round 1's untested items | VALID | They also go to the `incomplete` line |
| F44 | Codex B4 | Decision-sheet module off: no owner-facing line | VALID | Step 4: one line per item under the report's `## Open items` |
| F45 | Codex B6 | The fallback has no list contract | VALID | The fallback writes no budget items; the loop reads only findings |
| F46 | Claude S2 | No no-ticket browser fixture in the pipeline-skill test file | VALID | The new test moves to `test/bootstrap-project-pr-body.test.mjs` with its existing no-ticket fixture |
| F47 | Claude S3 | The sheet's read sentences do not read the `incomplete` line | VALID | Step 4c adds it |
| F48 | Codex S1 | Agent discovery after the upgrade is not proven | VALID, no change | Runbook item 1 checks the file; the 3 runs prove the dispatch |

Lane: full (R1 size: 8 files) → full (R1 size: 9 files). No round is left (round 4 of 4).

## Final edits check

- Step labels: the new sub-steps were inserted out of order; relabeled 4a finish, 4b follow-ups, 4c decision sheet, and "step 4a" → "step 4c" in Breaking changes (Breaking changes, Steps).
- Breaking changes still said finish's items reach the sheet and the follow-ups use their "cannot run" sentence; rewritten to steps 4a and 4b (Breaking changes).
- Edge cases line still named the old finish path; rewritten (Tests).
- A test string named "start with" while the step writes "starts with"; aligned (Tests).
- The Affected files list, the How to verify commands and step 7 match: 2 test files.
- Unresolved: none.

## Validation response

10 findings: 9 applied, 1 valid with no change. No owner decision needed.

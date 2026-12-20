# Validation round 6 — 20261220-130144-lean-browser-tester

- Claude: ON (APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (NEEDS REWORK)
- Run: round 2 of 2 of this run (`--max-rounds 2`), the last round.

## Regressions (step a)

None. The round 5 diff (pre-round-5 → pre-round-6) was read hunk by hunk: step labels 4, 4a, 4b, 4c, 4d are in order; Affected files has `phase-fast.md`; Breaking changes names step 4d; each new test string matches the step text. The Claude validator confirmed F49-F56 against the templates.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F59 | Codex B1 | Agent screenshot rule asks for `changeShot` pairs also in a new-code-only (fast) run | VALID | Step 1 How to work: "the After shot only" in that mode; agent test string |
| F60 | Codex B2 | A last-round fix leaves the evidence shots from before the fix | PARTIALLY VALID | Older than this plan (same after round 3 today); written as part of the Known limit in Breaking changes, pointing to plan 2 (#434); no new mechanism |
| F61 | Codex B3 | A retest that round 2 could not do does not reach `## Open items` | VALID | Steps 4 and 4d: `browser test not retested: <finding> (<reason>)` lines; test strings |
| F62 | Codex B4 | "Fix only the failing step" can turn a real app defect into a passing script | VALID | Step 1: fix a step only when the script is wrong; a FAIL that shows an app defect is a finding; agent test string |
| F63 | Codex B5 | The write limits forbid the version files that `compare.mjs` writes (`compare.mjs:60` `writeVersioned`) | VALID | Step 1 Limits: the report page "with the version files that it keeps"; agent test string |
| F64 | Codex S1 | The 3 post-merge runs should observe the cases the text tests cannot prove | VALID | How to verify item 2 lists them |
| F65 | Claude S1 | The Summary-bullet check passes without the Summary edit (Step 2.5 has the same string) | VALID | Test reads only the `- **Browser test:**` line under `## Step 4 — Summary`, both fixtures |
| F66 | Claude S2 | The finish `## Finish` line also holds the `incomplete` text: one gap, two sheet items | VALID | Step 4c: the ✅ condition reads only the `## Browser test` section; the finish line is its own item; Breaking changes and test aligned |
| F67 | Claude S3 | A resume or fast-to-full fall back repeats the Open items lines | VALID | Steps 4 and 4d: replace the earlier lines; test string |
| F68 | Claude S4 | The finish line can hold `'`, backtick, `$` or `|`, and the `(budget)` prefix nests brackets | VALID | Step 4a: items without the prefix; such a line written by hand as for an exit 2 |
| F69 | Claude S5 | Round 2 also tests round 1's untested items, beyond the parent's "retests only the failed and fixed items" | VALID | Context: one line why this is a first test, not a retest, so the owner decision holds |
| F70 | Claude (optional) | Finish checks fit better in `test/bootstrap-project-finish.test.mjs`; `checklist.md` does not list core agents | INVALID (style) / older gap | No change: the round 4 decision (F46) put the test where the no-ticket fixture is; the checklist gap is older than the plan |

Found by one validator only: F59-F64 (Codex); F65-F70 (Claude).

Lane: full (R1 size: 10 files), no change.

## Final edits check

- Removed a stray sentence that the F65 edit left in the Step 2.5 test bullet (Tests).
- Breaking changes still said "when the report has an `incomplete` line"; aligned with F66 to the `## Browser test` section (Breaking changes).
- Each new test string appears in both the step text and the Tests section (agent strings in step 1; `not retested` and "replace the earlier" in steps 4 and 4d; the step 4c sentence).
- Step labels and references (step 4a-4d, item 3, item 5) unchanged.
- Unresolved: none.

## Validation response

12 findings: 10 applied (F60 partially, as a note), 1 valid with no new mechanism inside F60, 1 invalid. No owner decision needed. Round 2 of 2: no round left; the round 6 edits are self-checked only.

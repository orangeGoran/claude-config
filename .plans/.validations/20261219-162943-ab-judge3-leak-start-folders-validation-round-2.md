# Validation round 2: 20261219-162943-ab-judge3-leak-start-folders

- Claude: ON (APPROVE WITH CHANGES, no blocking issue) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Last round of this run (`--max-rounds 2`).

## Regressions (step a, diff pre-round-1 → pre-round-2)

- R1 REGRESSION (fixed before the validators ran): the round 1 refresh rule read a triage only when "needed" (an `aDefect` or `bad-test`/`unsure` entry). `nameGuesses()` can move every `aDefect` entry to `name not in plan`, so a real triage leak could be cleared. Fix: a triage that passes its provenance check always counts; "not needed" is no proof.

## Findings

| # | By | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | merge + suiteHash does not prove the triage that made the kept set; `failuresHash` is part of the reuse check (`triageFailures()`), so a later clean triage could clear a real leak | VALID | judge3() records `suites.<suite>.triage = { failuresHash } \| null` in kept.json; the refresh checks it; a recorded triage that fails → the suite stays; old kept.json uses merge + suiteHash with the limit named; Contracts, Step 4, Step 7, tests, docs step updated |
| F2 | Codex B2 | An unproven suite keeps its kept.json flag but the refresh still copies it into quality3, which can differ after a stopped judge3 call | VALID (`judge3()` writes kept.json before the quality3 loop) | A suite left as it was is never written into quality3; test added |
| F3 | Claude S1 | Step 3 clears "below" the start folder name but not the folder itself (`ls ../tests` from `code/`) | VALID | "at or below"; test added |
| F4 | Claude S2 | A not-needed triage that passes the old-data check can raise a flag judge3 never set | VALID | Old data: a not-needed triage only keeps a true flag; with the new record the check is exact |
| F5 | Claude S3 | The review regression test `cat ../../code/x` cannot fail | VALID | Replaced by `cat ../code/../../reviews/code/y` |
| F6 | Claude S4 | Small clarifications: only the v3 branch reads `tree`; write kept.json with writeMetrics(); `<n>` = files written | VALID | Steps 2, 7, 8 |
| F7 | Claude edge | `cd ..` from a start folder stays a hit; kept.json with no `suites.<suite>` must not throw; another refresh error → exit 1 | VALID | Decision text, Step 7 (`no kept suite`), Step 8 (exit 1), test |
| F8 | Codex edge | A refresh that stops part-way must be safe to run again | VALID | Decision text + test (second call gives the same files) |
| F9 | Codex, Claude (non-blocking) | #290 data not verified by the validators | RAISED BEFORE (round 1, F12) | No change; the owner's rescan after the merge is in How to verify |

Only Codex found F1, F2, F8; only Claude found F3–F7.

## Validation response

Applied: F1–F8 and R1. Rejected: none. Raised before: F9.

## Final edits check

- Diff pre-round-2 → plan read hunk by hunk. One problem found and fixed: with a non-null `triage` record, a triage that fails the check and is "not needed" was ignored, which could clear the flag of the recorded (now missing) triage. Fix: a recorded triage that fails its check leaves the suite as it is, needed or not (Decisions taken, refresh bullet; Step 7). Checked again: Tests (the `failuresHash` case) and the docs step agree.
- Citations: no new `:line` citations in the plan. Cross-references: Steps 1–11 unchanged in number; "Step 3", "Step 6", "Step 7" references still point at the right steps. Propagation: the `triage` record reached Contracts, Affected files (judge3.mjs), Step 4, Step 7, Tests, Step 10.
- Lane check after the edits: `full (R1 size: 9 files, limit 4)`, unchanged.
- Unresolved: none.

Status: READY (round 2 edits self-checked).

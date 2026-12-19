# Validation round 3: 20261219-162943-ab-judge3-leak-start-folders

Second run of the validation (owner request: Part 2, judge v3 tests of prose check the meaning). Round 1 of this run.

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-3.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-3.md`
- Regressions: 0 (first round of this run)

## Findings

| # | By | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | One `wording-only` verdict drops the test for every result, also when another result fails it for a real reason | VALID (`scoreResult()` counts no dropped test) | Decision + Step 12: a test leaves only when every result that fails it has a counted `wording-only`; test added |
| F2 | Claude B2, Codex B1 | The wording copies break the blind rule (no BLIND_EXCLUDES, no STRIP, agent config back from origin/main; copy paths in failure text); the deviation reason was wrong | VALID (`extractTree()` in `judge2.mjs`, `makeResultCopy()` in `judge.mjs`) | `results/r<k>/` = `extractTree()` of the run tree with the blind excludes; copy paths replaced by `<result>`; Reference deviation fixed; test added |
| F3 | Claude B3 | The owner's exact-name exception is missing from the judge prompts and the checks | VALID | Exact-name sentence in both prompts; `checkWording()` and `checkEvidence()` give `unsure` when a backticked plan token in the test quote is missing from the result or code quote; tests added (also the owner's `find` case passes) |
| F4 | Codex B2, Claude S2 | Reuse of a done wording stage ignores the result contents and does not re-check verdicts | VALID | Reuse key adds the `results` list (label, variant, resultCommit); verdicts checked again on reuse; test with a new result commit and the same failure text |
| F5 | Codex B3 | `file` of a wording answer is not checked as a safe path inside its result | VALID | `checkWording()` path rules (normalized relative, real path below the result root, no suite file); tests for absolute, `..`, `./` and symlink |
| F6 | Claude S1 | The collected failures are not defined | VALID | Decision + Step 11: a named failure in a loaded, judged file, not `aDefect`, not `shape` |
| F7 | Claude S3 | The `r<k>` → variant map is not recorded | VALID | Wording `metrics.json` `results`; runbook step 5 names it |
| F8 | Claude S4 | `engines.test.mjs` asserts exactly 7 schemas | VALID (`engines.test.mjs` line 26) | Breaking changes + Step 21 + test bullet |
| F9 | Claude S5 | The fake codex already uses the schema name; `wording` must join two kind lists | VALID (`ab-helpers.mjs` lines 477, 483, 517) | Step 20 rewritten |
| F10 | Claude S6 | A failed wording stage must write no `kept.json` | VALID | Decision + Step 12 + test |
| F11 | Claude S7 | The report cost line doubles after a rerun | VALID (`writeCost()` counts `.try`) | Runbook step 6 + docs step |
| F12 | Claude S8 | The meaning-based test can see a wording call from the default codex suite | VALID (`ab-helpers.mjs` default acceptance answer) | Test limited to the claude suite |
| F13 | Claude S9 | The runbook does not say where the first model options are and misses `--codex-effort` | VALID | Runbook step 3 |
| F14 | Claude S10 | Steps 9, 10 and 15 are too long | VALID | Split into Steps 8–12 and 17–18; steps renumbered (only "Step 3" and "Step 6" references exist; checked) |
| F15 | Codex (non-blocking) | #290 facts not verified by the validators | RAISED BEFORE (round 1, F12) | No change |

Only Claude found F1, F3, F6–F14; only Codex found F5; both found F2 and F4.

## Validation response

Applied: F1–F14. Raised before: F15.

Accepted blocking fixes: yes → round 4.

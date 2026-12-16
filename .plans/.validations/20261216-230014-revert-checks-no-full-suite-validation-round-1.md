# Validation round 1 — 20261216-230014-revert-checks-no-full-suite

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: 0 (first round of the run)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | The `Revert checks:` line format changes, but `apps/dashboard/AGENTS.md` makes it a contract of `qualityFields()` | VALID | Kept the line format; NOT RUN goes under `Open for a human`. No dashboard change, no `LINE_V` raise. |
| F2 | Claude + Codex (blocking) | The final grep over `test` finds the new negative asserts | VALID | Grep only `skills`; the negative assert builds the text from two parts; exit 2 named as an error. |
| F3 | Codex (blocking) | The Codex rule points at Claude Step 2, which can be old; and it came after the baseline sentence | VALID | Codex bullet starts with its own NOT RUN rule, before the command check and the baseline; an order assert. |
| F4 | Codex (blocking) | NOT RUN bullet after the `find` and production-code checks → can become INVALID | VALID | NOT RUN bullet is first in Step 2; an order assert. |
| F5 | Claude (should fix) | `skill-4-verify` fallback on `INVALID (sandbox: …)` missing in Breaking changes | VALID | Added; no `skill-4-verify` change needed. |
| F6 | Claude (should fix) | `docs/plans-dashboard.md:613` shows the three-count line | VALID, no edit now | The line format is unchanged after F1; Hard rules say so. |
| F7 | Claude (should fix) | Goal says "up to 10"; pipeline uses `--max-checks 3` | VALID | Goal and example use 3. |
| F8 | Claude (should fix) | Step 7 asserts only `NOT RUN` | VALID | Asserts `NOT RUN (full suite)`. |
| F9 | Claude (should fix) | Codex NOT RUN sentence after the baseline sentence | VALID | Same fix as F3. |
| F10 | Claude (should fix) | Do NOT RUN checks count under `--max-checks`? | VALID | Step 2 says they are not valid checks and do not count. |
| F11 | Claude (edge case) | `--fix` Step 4 item 2 can still run "Test (full)" for a new test | VALID | Step 4 item 2 rule + test. |
| F12 | Codex (non-blocking) | Test the regex through `qualityFields()` | MOOT | After F1 the line does not change; the regex test was removed. |
| F13 | Codex (non-blocking) | "The project has no HTTP API" is wrong | VALID | Now: adds or changes no endpoint. |

Only Codex: F3, F4, F12, F13. Only Claude: F5–F11.

## Validation response

All blocking findings accepted and applied to the plan. No owner decision needed: F1 had two safe fixes (change the parser, or keep the line), and the plan took the smaller one, recorded under ## Decisions taken for the owner.

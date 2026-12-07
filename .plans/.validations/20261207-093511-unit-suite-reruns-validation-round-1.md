# Validation round 1 — 20261207-093511-unit-suite-reruns

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | `git grep` has no allow rule in headless runs (render.mjs leaves it out on purpose) | VALID | The selection moves into `suite-mark.mjs` (`scopedTests()`); no `git grep`, no new allow rule |
| F2 | Claude B2, Codex B2 | The base-name match picks too few (imports without extension) or too many (`SKILL.md` in 7 test files); no test file definition; no fallback for 0 tests | VALID | Name key = stem, or the parent folder when the base name is not unique; `TEST_FILE_RE`; fallback exit 1 for `no test`, `too many tests` (≥ half), odd names; self-tests for each; example step 2 corrected with the measured 2 test files |
| F3 | Claude B3, Codex B3 | "Files of the change" from `git diff origin/<base>...HEAD` misses uncommitted and untracked files | VALID | Scope = `changedPaths(root, mark.base)` (working tree + untracked + merged files); self-test with an uncommitted edit and an untracked test |
| F4 | Claude B4 | Ship keeps two opposite retry rules; tests at the retry and "always runs" sentences not listed | VALID | Step 5 deletes both retry sentences together; Breaking changes lists them |
| F5 | Claude O1 | More tests break: selftest "covers takes only the suite e2e" (covers full → usage), bootstrap-project tests of the regression gate and item 5.5, the start-line count | VALID | Listed in Breaking changes; steps 2 and 8 update them |
| F6 | Claude O2 | The gate text inside `## Report protocol` is out of place (#70 adds `## Fresh sessions`) | VALID | New section `## Unit-suite gate` before `## Phases` |
| F7 | Claude O3 | `check-slots.md` edits the same paragraphs | VALID | Context names it; no Waits-for (no code dependency; `/merge-parent`) |
| F8 | Claude O4 | `docs/roadmap.md` and the owner's 2A decision in the parent are missing | VALID | Step 9 + Affected files; parent got "Decisions taken by the owner (2026-12-07)" |
| F9 | Claude O5 | An explicit `npm test` in a plan's How to verify would quietly become scoped | PARTIALLY VALID | Kept the gate for it, but made it a stated decision and a Timeline line that names the outcome |
| F10 | Claude O6 | Root AGENTS.md row would name `covers full` before this repo's own script has it | VALID | Root AGENTS.md removed from the run; it comes with the bootstrap upgrade (step 11) |
| F11 | Claude (soundness note) | "changes no result" is slightly too strong (tests that read `.plans/` or `changelog.d/`) | VALID | Wording changed to "the same counted-file rule as every reuse today" |
| F12 | Codex S1 | Recheck the templates after #70 merges | VALID | Step 0 |
| F13 | Codex edge cases | No test / empty set; untracked, deleted, renamed, newline paths; failed scoped run must not count as skip | VALID | Selection rule and fallbacks; self-tests for deleted and untracked; failed scoped run counts toward the failure budget and is never `skipped` |

Only Claude found: F4–F11. Only Codex found: F12 (and the deleted/newline edge cases).

## Validation response

All blocking findings of both validators were accepted and applied to the plan. No owner question: each fix is an engineering choice inside the owner's 2A request.

# Validation round 1 — 20261218-114812-test-stage-cost-measure

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: OFF (codex exec exit 1: the configured model `gpt-6.3-astra` is not supported with a ChatGPT account, `model_not_found`)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | `node scripts/test-stage-cost.mjs --run bad` has no allow rule for a headless run | VALID | removed from How to verify; the parseArgs tests prove exit 2 |
| F2 | Claude (blocking) | the template `suite-mark.mjs` is imported by `apps/dashboard/features/test-line/branch-suite-core.mjs` and `branch-suite.mjs`, so the restart rule applies | VALID | Hard rules: restart under Open items |
| F3 | Claude (blocking) | `prTestsPicked` is always n of n: `testsOf()` lists a changed test file for itself | VALID | new decision "safety number counts only the code change"; step 9 and a test where the count goes below n |
| F4 | Claude | `nameKey: false` fixture: key `b` is under 3 characters | VALID | fixture `src/gamma.mjs` + `test/key.test.mjs` |
| F5 | Claude | `npm test` does not run the template selftest | PARTIALLY VALID | it does, through `test/bootstrap-project-pipeline-skill.test.mjs:193`; that file is added to How to verify and named in Hard rules |
| F6 | Claude | the new files can join the over-selection through folder texts | VALID | decision: no quoted folder texts in the script |
| F7 | Claude | `claudeTestCost` counts all rows of a test session | VALID | only `preflight` and `test` rows |
| F8 | Claude | the Codex window is not defined; local vs UTC times | VALID | decision "The Codex window" |
| F9 | Claude | `changeOf` gets no version file | VALID (documented) | step 9: as the pipeline's `scope full --base` call |
| F10 | Claude | the output can hold a private path | VALID | Hard rules: no worktree, home or rollout path in the output |
| F11 | Claude | the Commands row needs "(hand-run only)" | VALID | step 12 |
| F12 | Claude | the squash branch of `prCommits` never matches | VALID | one-parent commit → reason |
| F13 | Claude | "205 of 263" has no source | VALID | cited `.plans/auto-runs/ab-round-1-notes.md` |
| F14 | Claude | edge cases: cut path in the change, slug twice, 0 or 2+ rollouts, no failed lines, stale worktree, merge missing | VALID | steps 5, 8, 9 and tests |

## Regressions

None (round 1).

## Validation response

14 findings from Claude: 13 VALID, 1 PARTIALLY VALID, 0 INVALID; all applied. Codex was OFF.

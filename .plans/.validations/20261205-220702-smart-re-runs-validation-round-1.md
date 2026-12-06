# Validation round 1 — 20261205-220702-smart-re-runs

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | `test/handoff-pilot.test.mjs` copies the raw template `suite-mark.mjs` (`:16`, `:49`) and runs it; a `@@E2E_PATHS@@` placeholder is a JS syntax error | VALID | No placeholder: `suite-mark.mjs` reads `pipeline.e2ePaths` from `.claude/bootstrap.json` when it runs (`e2ePathsOf()`); the handoff test stays unchanged and is in How to verify |
| F2 | Claude + Codex (blocking) | ship Step 3 `:139` still says "a merge that brought commits → run the suite"; conflicts with the new skip | VALID | Step 7 rewrites that sentence and gives one end-to-end flow for both merge outcomes |
| F3 | Codex (blocking) | an existing CONFIG block is kept on upgrade (`render.mjs` `keepConfig()`, `plan()`), so a changed answer never reaches `E2E_PATHS` | VALID | Same fix as F1 (run-time read); new self-test case: a changed answers file changes the result |
| F4 | Codex (blocking) | a resumed merge (Step 1 item 2) skips the Step 2 branches that kept the both-sides list | VALID | Step 3 computes the list from the merge commit (`HEAD^1`, `HEAD^2`); the old Step 2 edit is removed |
| F5 | Claude (edge case) | after verify skipped e2e, an "Already up to date" ship `check e2e` exits 1 and the reuse paragraph runs the suite again | VALID | One flow: `check e2e` → on exit 1 `covers e2e` in both merge outcomes (Step 7, Decisions) |
| F6 | Claude (should fix) | the ship test `:2161` asserts the exact exception sentence | VALID | Step 7 keeps the old sentence and adds "A second: …"; the test keeps its assertion and adds one |
| F7 | Claude (should fix) | `references/contracts.md` documents the answers fields and is not listed | VALID | Added to Affected files and step 9 |
| F8 | Claude (should fix) | `checklist.md` should say `suite-mark.mjs` has a CONFIG block | INVALID after F1 | No CONFIG block any more |
| F9 | Claude (should fix) | an upgrade keeps the CONFIG block; a later answer needs `--reset-config` | Moot after F1/F3 | — |
| F10 | Claude (should fix) | step 8 numbered list starts at "2." without refresh | VALID | Step 8 is a bullet list |
| F11 | Claude (should fix) | no test that `covers` keeps the mark on an error | VALID | Self-test case added; step 2 names the `catch` change |
| F12 | Claude (should fix) | Affected files and step 12 disagreed on the roadmap text | VALID | Both say "built" (step 11) |
| F13 | Codex (non-blocking) | the observation needs a `covers` Timeline line for every exit | VALID | Step 6 writes `covers e2e exit <code>` for every exit; Harness constraints say "any exit" |
| F14 | Codex (non-blocking) | the cited run reports are gitignored | PARTIALLY VALID | The Goal says the committed evidence is the parent's Findings, and the run reports are local to the owner's machine |
| F15 | Claude (note) | `bootstrap-project.test.mjs:2126-2129` described wrongly, no code change needed | VALID | Breaking changes now says the current assertions stay true |

Found only by Claude: F1, F5–F12, F15. Found only by Codex: F3, F4, F13, F14. Found by both: F2.

## Validation response

Applied: F1, F2, F3, F4, F5, F6, F7, F10, F11, F12, F13, F14 (partly). Rejected or moot: F8, F9 (the CONFIG block is gone). No finding needed an owner decision; the two parent open decisions stay under Questions for the owner.

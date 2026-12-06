# Validation round 2 — 20261205-220702-smart-re-runs

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 (step a, diff pre-round-1 → pre-round-2): none. Citations re-opened: `suite-mark.mjs` `main()` catch branch (`a.cmd !== 'check'`), `test/bootstrap-project.test.mjs` `SUITE_MARK_ROWS` and the ship test (`:2157-2168`), `test/handoff-pilot.test.mjs:16,49`. Cross-references: steps renumbered (old 7 removed); "step 10" and "step 11" references checked. Propagation: the run-time read reached Goal, Decisions, Contracts, Reference, Affected files, Wiring, Tests.

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | `HEAD^1`/`HEAD^2` are wrong after a follow-up commit | VALID | Step 8 finds `<merge>` with `git rev-list --merges --max-count=1 origin/<base>..HEAD` (pilot: `<sha>..HEAD`); follow-up commit only after the last bullet |
| F2 | Codex (blocking) | a retry after the merge sees "Already up to date" and skips the post-merge checks | VALID | Step 8 and Decisions: the paragraph also applies when "Already up to date" and `<merge>` exists; the "Test (full)" reuse does not apply then |
| F3 | Claude (should fix) | the example paths leave out the e2e test files, config and manifest | VALID | checklist row and example list name the suite's own files, manifest and lockfiles |
| F4 | Claude (should fix) | the `Checks:` line rule (`skill-5-ship` Step 5) does not know the new skipped row | VALID | Step 8 tail and Affected files |
| F5 | Claude (should fix) | step 11 could record the recommendation as an owner decision | VALID | Step 11 moves a decision only when the plan holds an owner or conductor answer |
| F6 | Claude (should fix) | Breaking changes missed the `:2165` assertion | VALID | Breaking changes and Tests name it |
| F7 | Claude (should fix) | the contracts row needs "only with testE2e" and the `--rehash` note | VALID | step 9 |
| F8 | Claude (edge case) | an empty pattern `""` matches every path | VALID | `checkParams()` refuses it; test case added |
| F9 | Codex (non-blocking) | the observation accepts any exit code | VALID | Harness constraints and step 13 require both exit 0 and exit 1 runs |
| F10 | Claude (edge case) | uninitialised submodules make `covers` always exit 1 | NOTED | Safe direction (runs the suite); no change |

Found only by Claude: F3–F8, F10. Found only by Codex: F2, F9. Found by both: F1.

## Validation response

Applied: F1–F9. F10 needs no change (it errs toward running the suite). No finding needed an owner decision.

## Final edits check

Diff pre-round-2 → plan read hunk by hunk. Each hunk does what its finding asked. One propagation gap found and fixed: Affected files (`skill-5-ship` line) did not name the `rev-list` merge lookup and the `Checks:` rule — added. Steps 7 and 8 agree: step 7 says "after a merge that brought commits, Test (full) always runs"; step 8 extends that to the retry case and turns the reuse off there. No unresolved problem.

Status: READY (round 2 edits self-checked).

# Validation round 5: 20261217-090858-stacked-pr-final-base.md

- Run: owner answer 2A, validate again on top of today's main (main pulled; #363, #357, #358, #359, #361, #362 merged today). `--max-rounds 2`, round k = 1 of this run.
- Claude (plan-validator): ON, NEEDS REWORK, report `-validation-claude-5.md`
- Codex (validate-plan): ON, NEEDS REWORK, report `-validation-codex-5.md`
- Regressions from the previous round: none checked (first round of this run).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (B1) | #363 case "merge with a failed read of the merged PR" (`dashboard-github.test.mjs:305-311`) turns on `fail-pr`, which fails every `pulls/<n>` read (`test/dashboard-helpers.mjs:64`); the guard's first read refuses, the test breaks. Plan said "pass unchanged". | VALID | Step 9a: new fake gh switch `fail-pr-after-merge`, the case uses it, new `fail-pr` refusal check; Affected files, Breaking changes, Tests updated. |
| F2 | Claude (B2) + Codex (B1) | #363 report scan (`watcher-stack.mjs:183-218`, `movedReport()` in `core/pr-update.mjs`) rewrites a new child's report after the parent merges (Base → final base, Stacked on removed, `stack-moved already-moved` event). Contradicts parent D9/D12. Codex: limit the scan to old PRs; Claude: keep #363 (option A). | PARTIALLY VALID | Safe engineering choice under the standing answer: keep #363 (option A). The plan now states the behavior (Goal example, Context, Contracts, step 11, step 12, Tests) and the guard reads the PR body after the rewrite. Codex's fix (change the watcher) not taken: no marker tells a GitHub-moved old PR from a new one; recorded under Decisions taken for the owner. Parent D9/D12 got a fact sentence. |
| F3 | Claude (B3) | Goal and step 15 say close draft PR #363 with no merge and move its plan; #363 is merged, the plan is in `.plans/done/`. Parent line 18 same. | VALID | Goal, step 15 and parent item 2 fixed. |
| F4 | Claude (B4) | Step 12 quotes of `docs/plans-dashboard.md:109` and `:1210` are stale; the new sentence "until GitHub moves that PR" is false; the stack step paragraph `:1044` is missing. | VALID | Step 12 rewritten with today's quotes and an added sentence for `:1044`. |
| F5 | Claude (stale quote) | Context line and step 8 quote the old `go-after.mjs:49` comment. | VALID | Context and step 8 use today's text. |
| F6 | Claude (stale quote) + Codex (SHOULD FIX 1) | Contracts Stacked on row (`contracts.md:20`) now names the watcher as remover; Base row names the watcher as writer. | VALID | Step 11 changes the Stacked on writer text; Base row stays (still true). |
| F7 | Claude (stale quote) | Old data paragraph says "GitHub moves them". | VALID | Now says the watcher's stack step moves them. |
| F8 | Claude (non-blocking) | Third copy of the Final base reader; name the watcher's private one and say why. | VALID | Reference implementation, Deviations. |
| F9 | Claude (non-blocking) | `fakeCtx` has `pipelineLive: never(...)`: a guard test with `deleteBranch` throws. | VALID | Tests note. |
| F10 | Claude (non-blocking) | The #363 head-move update reaches only PRs on the parent branch; new children wait for child 3. | INVALID for this plan | Child 3 scope in the parent plan (D3); no change. |
| F11 | Claude (non-blocking) | A closed parent gives a new child no comment or event. | VALID | Context known limit; step 12 stack step sentence. |
| F12 | Claude (non-blocking) | Lane count 14 → more files. | VALID | Lane line 16 files. |
| F13 | Codex (edge cases) | Parent merges while the child run is live; an older moved PR still needs report repair. | VALID (covered) | Behavior of #363 kept unchanged (scan waits while busy); stated in Context; no new step. |

Only Claude found F1, F3, F4, F5, F7–F12. Only Codex asked to change the watcher code (F2 option B).

## Validation response

Applied: F1, F2 (option A), F3–F9, F11, F12, F13 (as a statement). Rejected: F10 (child 3). Raised before: 0. Regressions: 0.
Parent plan changed: `.plans/20261216-101615-stacked-plans-parent.md` (item 2, D9, D12: facts after #363 merged).

# Validation round 3 — 20261218-114812-test-stage-cost-measure

New run (`--max-rounds 2`), round k = 1, after the owner fixed the Codex model (answer A).

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | a linked worktree and `git worktree prune` change the source repo; the parent calls the script read-only | VALID | step 9: throwaway `git clone --shared` + checkout, no worktree, no prune; new decision "never changes the repo"; deviation noted in Reference implementation; test checks `git worktree list --porcelain` and `git for-each-ref` before and after |
| F2 | Codex (blocking) | `sortLines()` puts every non-diff failure under "only scoped", but `sortFailures()` writes other reasons too | VALID | step 6: `other` class by `<why>`; test with 4 lines |
| F3 | Codex (blocking) | the `unknown` list of `changeOf()` is not handled | VALID | step 9: non-empty `unknown` → `n/a` with `unknown submodule:`; gitlink fixture (the clone does not init submodules) |
| F4 | Codex (blocking) | the 6-run command sits in How to verify with no allow rule | VALID | moved to a new section **After the merge (hand run)** |
| F5 | Claude (blocking) | the `main` test is not isolated: `root` is the real repo, home folders are the defaults | VALID | step 5: `--repo` (default `git rev-parse --show-toplevel`); `main` test with temp repo, temp projects and codex folders, a pr not on `--ref` |
| F6 | Codex | no direct `claudeTestCost()` test | VALID | test with a test session and a verify session, and a log with no result line |
| F7 | Codex | Claude USD is an estimate | VALID | step 7 and Goal: `≈ … (estimate)` |
| F8 | Codex + Claude | Codex window differs from `runStats()` (earlier of Launched and first log time) | VALID | Codex window decision now mirrors `runStats()`; missing values handled |
| F9 | Codex | edge cases: no `token_count`, several waits before one `token_count`, partial totals, deleted test | VALID | step 6 (`null` not 0, one rise counted once, `waitsUnmeasured`), step 10 (`k of n runs measured`), step 9 (deleted test is not a PR test); tests |
| F10 | Claude | Affected files lists the parent plan, but no step edits it | VALID | removed; the After-the-merge section says the lead chat marks item 1 built |
| F11 | Claude | step 13 names the plan path that the Document phase moves to `.plans/done/` | VALID | step 13 uses `.plans/done/…` |
| F12 | Claude | step 8 does not copy `PROMPT_RE` / the AGENTS.md skip | VALID | step 8 |
| F13 | Claude | rollout line shape not named for `codexWaits` | VALID | step 6 names the `payload.type` values of the probe |
| F14 | Claude | `tail` counts as a wait | VALID (documented) | decision: on purpose; the row says "incl. tail" |
| F15 | Claude | folder-text rule should cover the test file | VALID | decision covers both files |
| F16 | Claude | `diffFiles` source and the n/a output unclear | VALID | step 6: `git diff --name-only <base> <head>` |
| F17 | Claude | the #340 numbers of the Goal have no source | VALID | cited the 2026-12-18 probe |
| F18 | Claude | no changelog-validate check in How to verify | INVALID | `/changelog-entry` (step 14) runs the validator itself; the plan does not need a second check |

Found by only one validator: Codex F1–F4, F6, F7, F9; Claude F5, F10–F18. Both: F8.

## Regressions

None (first round of this run).

## Validation response

18 findings: 17 VALID, 1 INVALID. All valid fixes are in the plan. Accepted blocking fixes → round 4.

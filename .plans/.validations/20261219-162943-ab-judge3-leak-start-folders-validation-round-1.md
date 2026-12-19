# Validation round 1: 20261219-162943-ab-judge3-leak-start-folders

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: 0 (first round of the run)
- Raised before: 0

## Findings

| # | By | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | The stand-in tree can turn a clean old stage into a leak (a `cd` to the real temp folder by its absolute path resolves outside the stand-in tree), and refreshV3Leak() would copy it | VALID (`metrics.mjs` `folderOf()`, `inTree()`, the `persist` line of `leakScan()`) | Decision + Step 6: with no recorded `tree`, a rescan never raises a flag (`kept: no tree recorded`); test added |
| F2 | Claude B2, Codex B4 | refreshV3Leak() drops the requirements leak that #403 adds to both suites | VALID (#403 plan, decision "judge3 makes the requirement list" and Step 12) | Decision, Step 7, Context overlap: the flag also reads `judge/v2/requirements.json` `leak.suspect`; test added |
| F3 | Claude B3, Codex B3 | refreshV3Leak() can read a stale triage folder (no failures → no new triage, `triageFailures()` early return) or a failed writer try | VALID (`judge3.mjs` `triageFailures()` first return, `freshStage()`) | Decision + Step 7: writers must be `done` and give `kept.keptId` through `keptIdOf()`; a triage counts only when needed (triage-derived kept entries) and matches `merge` and `suiteHash`; tests added |
| F4 | Codex B2 | A missing stage metrics file is read as clean | VALID | Step 7: a missing or unreadable writer → `refreshed: false`, no write; a needed triage that cannot be proved keeps its flag; tests added |
| F5 | Codex B5 | Stage rescans and the refresh use separate locks, so a judge3 call between them can mix results | PARTIALLY VALID: each stage rescan is atomic by itself and a judge3 call rewrites its stages with today's rules; the real risk is the refresh mixing stages and kept set | Step 7: the refresh reads every input under one lock and proves the writers through `keptId`; no extra concurrency test (the `keptId` mismatch test covers a changed writer) |
| F6 | Codex B1 | The sibling-folder rule can clear a root-started read of `<os tmp>/code/…` or `<os tmp>/tests/…` | PARTIALLY VALID: true, but it is the same limit that #401 accepted for input names (codex.jsonl gives no per-call folder); nothing of the harness lives at those paths; the sandbox, checkout, worktree and other temp folders stay hits | Decision text names the limit; test: `../ab-v3-other/plan.md` stays a hit; docs step names the limit |
| F7 | Claude, Codex (should fix) | Breaking changes misses `runReview()` and `runRecheck()` as `stageNeedles()` consumers | VALID (`variants.mjs` lines 389, 732) | Breaking changes updated |
| F8 | Claude (should fix) | The stand-in name `ab-v3-rescan` has the `mkdtemp('ab-v3-')` shape | VALID | Renamed to `ab-v3-rescan-stand-in` |
| F9 | Claude (should fix) | The end-to-end case expects `quality3 of 2 results` but sets up no results | VALID | Case sets up `runs/a-1` and `runs/b-1` with `quality3` |
| F10 | Claude (should fix) | Step 7 does not say what happens to an unreadable result file or one with no `quality3` | VALID | Step 7: skipped; test added |
| F11 | Claude (should fix) | Parent item 12 says "only their own input files" while Step 10 also clears the other start folder | VALID | Parent item 12 text fixed |
| F12 | Codex (should fix) | The #290 data was not verified by the validator | INVALID: the planner read the #290 files in the plan session (commands named in Context); the validators may not read the cache | No change |

Only Claude found F8–F11; only Codex found F4, F5, F6.

## Validation response

Applied: F1, F2, F3, F4, F5 (partial), F6 (partial), F7, F8, F9, F10, F11. Rejected: F12 (evidence is in the plan Context with its commands).

Accepted blocking fixes this round: yes → round 2.

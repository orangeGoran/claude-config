# Validation round 2: 20261215-124858-test-workers-offer-queue.md

- Claude: ON (APPROVE WITH CHANGES, no blocking issues) — `20261215-124858-test-workers-offer-queue-validation-claude-2.md`
- Codex: ON (NEEDS REWORK, 2 blocking) — `20261215-124858-test-workers-offer-queue-validation-codex-2.md`
- Raised before: 0 (no finding repeats the rejected round-1 F19)

## Regressions (step a: round 1 edits)

- R1 `REGRESSION` — Breaking changes named two book tests by names that do not exist ("seen but not polling", "cores reserved"; taken from the round-1 Claude report) and claimed a routes test that expects 204 with a seen worker. The real tests are `book.test.mjs:18` and `:40`; the only routes 204 assert is the origin case (`routes-test-workers.test.mjs:211-215`), which does not change. Fixed this round (also found by Claude S3).

## Findings

| # | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude S1 | The shared "after reserved" helper leaves a queued part `queued` with a cancelled job on the tree-change and withdraw-false exits | VALID | template `check-slot.mjs:1323` sets `wait` before the helper code today. Step 5: the helper sets `wait`, `p.job = null` (and `p.try` + 1 on withdraw false) itself. Two wrapper tests added. |
| F2 | Codex B2, Claude S2 | The parent plan still says 15 s | VALID | `.plans/20261213-231135-test-workers-parent.md:33`. Parent item 5 now says 60 s and the poll-or-seen rule, with the reason. |
| F3 | Codex N1, Codex edge | `match()` "at the end of done()/cancel()" misses the `refused` return and the held-job cancel | VALID | `book.mjs:167-176`, `:188-194`. Step 2 names every path; book test for refused and cancel added. |
| F4 | Claude S3 | Breaking changes names tests that do not exist | VALID | = R1. |
| F5 | Claude S4 | How to verify misses `worker-port.test.mjs` (it calls `book.offer()`) | VALID | Row added; Breaking changes says why its offers stay `reserved`. |
| F6 | Claude S5 | Context leaves out the `error` kind of `offerPart()` | VALID | `check-slot-remote.mjs:145-156`. Added. |
| F7 | Claude S6 | Step 9: this repo has no `.claude/scripts/check-slot-remote.mjs` yet | VALID | Step 9 says the upgrade adds it. |
| F8 | Claude S7 | No branch for other job states of a queued part | VALID | Step 5: any other state is treated as lost. |
| F9 | Claude S8 | Missing wrapper test: queued → reserved, then the local ticket starts before withdraw | VALID | Test added (mirrors `test/check-slot-remote.test.mjs:433`). |
| F10 | Claude edge | The 10 s confirm window starts at the match; a slow loop loses it | VALID (decision) | Decision recorded: keep 10 s, the part goes back to the line as a slow confirm does in plan 1. |
| F11 | Claude edge | `GET /api/workers` can reserve parts (expire → match) | VALID (note) | Step 2 says it is correct. |
| F12 | Codex edge | A queued job becomes reserved while its local ticket starts or goes — one execution only | VALID | Covered by step 5 (start scan cancels; withdraw false cancels) and the tests of F1 and F9. |

Found by only one validator: F3 (Codex); F5, F6, F7, F8, F9, F10, F11 (Claude).

## Validation response

```text
Round 2 of /skill-auto-validate-plan on .plans/20261215-124858-test-workers-offer-queue.md.
Accepted (applied): F1-F12, and the round-1 regression R1.
Rejected: none.
Parent plan changed: item 5 of .plans/20261213-231135-test-workers-parent.md (60 s, poll-or-seen rule).
```

## Final edits check

- Diff of `-pre-round-2.md` against the plan read hunk by hand. Citations checked again: `book.test.mjs:18`, `:40`, `routes-test-workers.test.mjs:211-215`, `book.mjs:167-176`, `test/check-slot-remote.test.mjs:433`. All hold.
- Propagation problem found: step 6 still said "expect null or 204 with a seen worker", against the new Breaking changes text. Fixed (Steps, step 6: "the two plan-1 book cases of Breaking changes"). Checked again: no other mention of a 204 test change.
- Cross-references: no step was added or renumbered.
- Lane check: full, unchanged.
- Unresolved problems: none.

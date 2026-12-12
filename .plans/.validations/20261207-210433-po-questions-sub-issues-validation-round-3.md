# Validation round 3: 20261207-210433-po-questions-sub-issues

Run: k = 1 of max 2 (`--max-rounds 2`). Context: bring the Dec 7 plan up to date with main after the dashboard split and 3d-1/3d-2 (PR #213, #232).

- Claude (plan-validator): ON — NEEDS REWORK — `-validation-claude-3.md`
- Codex (validate-plan): ON — NEEDS REWORK — `-validation-codex-3.md`

## Regressions

None (first round of this run).

## Findings

| # | Finding | Raised by | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Dashboard paths stale: questions.mjs, server section "PO questions", watcher step 2b, test files moved | Claude, Codex | VALID | `features/checklist/questions.mjs`, `routes/gh-lists.mjs:145`, `features/watcher/watcher.mjs:79`, `server.mjs:288-290` | Retargeted Goal, Hard rules, Contracts, Reference, Affected files, Wiring, Breaking changes, Steps 1-6, Tests; new D13 |
| F2 | Second `'github-comments'` assertion missed: `watcher-ledger.test.mjs:35` | Claude | VALID | `grep -rn github-comments` | Added to Contracts, Affected files, Breaking changes, Step 6, How to verify |
| F3 | Finish tests moved to `test/bootstrap-project-finish.test.mjs` | Claude | VALID | `test/bootstrap-project-finish.test.mjs:14`, `:69` | Step 8, Contracts, Hard rules, Harness, Reference |
| F4 | `node --test` blocked by the test-line hook | Claude, Codex | VALID | AGENTS.md "Commands" test-line rule | Every scoped run uses `check-slot.mjs one <file>` |
| F5 | `unknown flag: --parent` leaves a `posting:` line with no outcome; resume goes to unknown-create recovery | Codex | VALID | plan D4 (3), D5 (b) | New Timeline line `sub-issue not posted: <id> (old gh)`; D4 (3), D5, Contracts, Step 7, Step 8, contracts.md row |
| F6 | 404 taken as empty after a restart (empty in-memory cache) can drop saved states and re-send an answer | Codex | VALID | `answerEvents()` `questions.mjs:231-253` resets states of a read key | D9: cache `noSubs`; watcher step 2b leaves the ticket out of `okReads` when a saved id is missing; new test "A 404 after a restart"; Step 4, Wiring |
| F7 | `watcher-helpers.mjs` is 790 lines; step 5 crosses 800 | Claude | VALID | `wc -l`; apps/dashboard/AGENTS.md 800-line rule | D14: `setSubs()`, `poSub()` go into the test file |
| F8 | `page/app.js` gone; consumer is `features/checklist/panel.js:112` | Claude | VALID | grep | Contracts, D12, Browser test |
| F9 | Browser-test rationale contradicts D12 (box removed vs renders rows) | Codex | VALID | plan D12, Browser test | Browser test rewritten |
| F10 | docs/plans-dashboard.md:747 still says "Questions" fold opens | Claude | VALID | docs line | Step 9 fixes the sentence |
| F11 | Overlap section stale (3d-1 done, 3d-2 merged) | Claude | VALID | `.plans/done/20261207-205558-plan-base-drives-run.md` | Overlap rewritten |
| F12 | `routes-gh-lists.test.mjs` not listed under Breaking changes | Claude | VALID (non-blocking) | `apps/dashboard/test/routes-gh-lists.test.mjs` | Listed as unaffected; Step 3 runs it |
| F13 | Real GitHub response and `--parent` not proven by the harness | Codex | VALID (no change) | plan Harness constraints | Already an Open item of the run report |

Only one validator: F2, F3, F7, F8, F10, F11, F12 (Claude); F5, F6, F9, F13 (Codex).

## Validation response

Accepted fixes: F1-F12. No change: F13 (already covered). Rejected: none. Owner questions: none (every choice is a safe engineering choice; D13, D14 added under Decisions taken for the owner; F5 and F6 fixes are written into D5 and D9).

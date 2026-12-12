# Validation round 1: 20261212-015601-files-changed-monaco-canceled

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: 0 (first round)
- Raised before: 0

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Group fold does not throw a page error: bare `closedGroups` sits in a `try` with an empty `catch` (monaco.js fold handler); the real defect is a fold that is never saved. The planned fold test passes on old code. | Claude (blocking), Codex (non-blocking + blocking test item) | VALID | Goal, Decisions, Browser test corrected; new exported saveClosedGroups(groups, store) with a behavioral unit test (fake store, value read back as main.js does); browser test folds, reloads, checks still folded. |
| F2 | Guard matches only name and message, so an unrelated `Error('Canceled')` with name Canceled is also hidden; step 1 kept the guard even when the source is elsewhere. | Codex (blocking) | PARTIALLY VALID | Match now also needs a stack with the Monaco CDN base (`MONACO`); `instanceof` is not usable because Monaco's `canceled()` makes plain Errors. Step 1 now stops (no widening, skip steps 2–3, open item) when the shape or source differs. Test for same name/message with a non-Monaco stack added. |
| F3 | Test dashboard: no `/api/state` ownership check before clicks (apps/dashboard/AGENTS.md rule). | Codex (blocking) | VALID | Added to step 1 and Browser test. |
| F4 | "Once per window" with a module flag is once per module. | Claude, Codex (should fix) | VALID | WeakSet of windows; test with two fake windows. |
| F5 | `byId` error is wider: every key that reaches the file list, also typing in the search box. | Claude (should fix) | VALID | Goal and Browser test updated. |
| F6 | Source check should be the default test for the names (whole-view fake DOM too large). | Claude (should fix) | VALID | Source check is now the test for byId and the fold call; behavior covered by saveClosedGroups test and browser test. |
| F7 | Made-up project has no real PR, so `/api/pr-file` cannot work; use local worktree changes (`/api/local-file`). | Claude (should fix) | VALID | Step 1 and Browser test use a plan with worktree changes. |
| F8 | Stop the test dashboard by task id (no `kill` allow rule). | Claude (should fix) | VALID | Step 1, Hard rules, Browser test. |
| F9 | Edge cases: `new Error('Canceled')`, null/undefined reason, reload keeps fold. | Claude, Codex | VALID | Added to unit tests / browser test. |
| F10 | preventDefault hiding from page-error count not verified. | Claude, Codex (verification) | VALID (note) | Harness constraints names the browser test as the proof. |

Only Codex found F2 and F3; only Claude found F5, F7, F8.

## Validation response

Accepted: F1–F10 (F2 partially: stack-based distinction instead of a new mechanism). Rejected: none. Owner questions: none.

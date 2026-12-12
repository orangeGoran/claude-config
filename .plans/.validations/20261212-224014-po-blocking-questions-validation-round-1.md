# Validation round 1 — 20261212-224014-po-blocking-questions

- Claude: ON (NEEDS REWORK) — `.plans/.validations/20261212-224014-po-blocking-questions-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261212-224014-po-blocking-questions-validation-codex-1.md`
- Regressions: none (first round of this run).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) / Claude (should) | A lost create answer or an unlinked issue gives a duplicate on retry; old gh has no handling | VALID | New D4a: pending record in `<state dir>/ask-po.json`; url + no hit → not-linked 409; no url → exact-title search, young record → wait, old record → create again; `unknown flag: --parent` → 409 and no record; tests for each |
| F2 | Codex (blocking) / Claude (should) | An answer before the ticket's first read is a baseline: no event, plan held for good | VALID | New D7a: `answerEvents()` gives a blocking answer an event on a first read too (step 7a, unit tests); D9: the conductor finds a missed answer in `dash ledger --json` |
| F3 | Claude + Codex (blocking) | `sectionBullets()` cuts bullets at 300 and stops at 50 | VALID | D2: `cut` parameter, `PO_BULLET_MAX` 2000, a bullet at the cap is refused, more than 20 questions refused; tests |
| F4 | Claude + Codex (blocking) | The parent 4c-2 line contradicts D6 (same-ticket hold, push held) | PARTIALLY VALID | Not an owner decision: the parent text was a lead proposal. D6 keeps the per-plan hold with the owner's Q2 words as reason; the parent line is corrected by this session |
| F5 | Claude (blocking) | `features.test.mjs` `KNOWN_USES` fails on the new imports | VALID | New D13 and step 10: two pairs; ask-po imports parseMarker, GITHUB_LOGIN_RE, QUESTION_KINDS |
| F6 | Claude (blocking) | A Waits-for plan can start from the origin copy that still has the question | VALID | New D6a: `poCheck()` reads the origin copy; `notNow()` holds on either copy; origin test |
| F7 | Claude (should) | `notifyMac` can throw LOST_LOCK after a create | VALID | D7: try/catch |
| F8 | Claude (should) | No tests for not-owner and two calls at once | VALID | Tests added |
| F9 | Claude (should) | The go-branch "does not start" test cannot fail without the change | VALID | The case now checks only the held text; the start hold is proven by the Waits-for and origin cases |
| F10 | Claude (should) | Step 9 header and call signature differ | VALID | Header text fixed |
| F11 | Claude (should) | `kind=blocking` written by hand | VALID | D3: from `QUESTION_KINDS` |
| F12 | Claude (should) | `watcher-helpers.mjs` ends near 799 lines | VALID (note) | Step 9 keeps the `wc -l` check; no change |
| F13 | Codex (should) | The reply line names only A and B | VALID | D3: every letter named; test with C |
| F14 | Codex (should) | 4b/4c-1 symbols not yet in the tree | VALID (note) | Covered by the Waits for line; no change |

Found by one validator only: F5, F6, F7, F8, F9, F10, F11, F12 (Claude); F13, F14 (Codex).

## Validation response

Applied F1–F11 and F13 to the plan (D2, D3, D4a, D6, D6a, D7, D7a, D9, D13; Context, Contracts, Affected files, Breaking changes, Reference deviations, Hard rules, Steps 1, 4, 7, 7a, 9, 10; Tests; How to verify). F4 applied as a plan and parent text fix, not an owner question. F12 and F14 need no change.

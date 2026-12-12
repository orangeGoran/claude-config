# Validation round 2: 20261211-215548-test-line-guards

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 (step a): none found (the round-1 hunks match their findings; the Goal example still matches the block text). Two round-1 test expectations were wrong; the validators found them (F4, F6) and they are fixed in this round.

## Findings

| ID | Validator | Severity | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex | Blocking | A runner with no equivalent row is sent to another suite as if it were the same tests (pytest in a vitest repo) | VALID | Decisions "Which rows exist, and which row runs the same tests"; the "no row" text in Contracts; Step 2 `row: null`; Step 3; tests |
| F2 | Codex | Blocking | e2e runners pass when the e2e row is absent, against 2A | VALID | Now blocked with the "no row" text when any row exists; only "no row at all" passes (stated as the one exception); tests |
| F3 | Codex | Blocking | Exemption for any script that ends in `check-slot.mjs` | VALID | Only `<root>/.claude/scripts/check-slot.mjs` (relative forms only with no `cd` and `cwd` = root), no `--test`; tests for `tools/check-slot.mjs` and `node --test .claude/scripts/check-slot.mjs …` |
| F4 | Claude | Blocking | Project prefixes before the pass rules block this repo's self-test rows (testScoped `node --test <file>`) | VALID | Decisions "The order of the checks per segment"; Step 2; test with this repo's answers |
| F5 | Claude | Blocking | Root-test loop expects the Limits sentence in validate-plan and validate-implementation | VALID | Tests and Step 8: each skill asserts its own sentence; the loop skips those two |
| F6 | Claude | Blocking | Root e2e case: `src/orders.test.ts` does not exist in the rendered repo | VALID | The test writes the file first |
| F7 | Codex | Non-blocking | Keep the live-session checks visible | VALID (no edit) | Step 13 lists them as PR Open items already |
| F8 | Claude | Non-blocking | No path → empty `one` | VALID | "at least one such word"; test |
| F9 | Claude | Non-blocking | Paths against the root, not the session folder | VALID | Paths resolved from the input `cwd`, given relative to the root; tests |
| F10 | Claude | Non-blocking | Shell keywords not skipped (`do node --test`) | VALID | Order rule skips the `LEAD` keywords; test |
| F11 | Claude | Non-blocking | Redirections split segments | VALID | Redirections dropped; test |
| F12 | Claude | Non-blocking | `node --test` + check-slot path passes | VALID | Covered by F3 |
| F13 | Claude | Non-blocking | Longest prefix wins not stated | VALID | Order rule |
| F14 | Claude | Non-blocking | `npm run test…` blocks a lint or type-check row like `pnpm run test:types` | VALID | Non-test row prefixes pass; `rowsOf`; test |
| F15 | Claude | Non-blocking | Playwright as testScoped with testE2e empty | VALID | Runner words in a row's command → that row; test |
| F16 | Claude | Non-blocking | Tests may read the real session env | VALID | Tests build their own env |
| F17 | Claude | Non-blocking | Step 6 must keep "the compact-hooks row" last | VALID | Step 6 exact wording |
| F18 | Claude | Non-blocking | "About 50 ms" not measured; import cost | VALID | Breaking changes wording |
| F19 | Claude | Non-blocking | How to verify intro counts | VALID | Intro names all four |

Only Codex: F1, F2, F3, F7. Only Claude: F4–F6, F8–F19.

## Validation response

Accepted and applied: F1–F6, F8–F11, F13–F19 (F12 through F3). No edit: F7. Rejected: none. Raised before: 0.

## Final edits check

- Problem: under the default answers (pnpm), the new "same tests" rule gives the "no row" text for `node --test`, `npm test`, `jest`, `cargo test`, but the blocked-case list still said they name the one or full row. Fix (Tests, Unit tests): the list is split into "row text" cases (pnpm, vitest, playwright) and "no row" cases; the `node --test` file cases moved to the "this repo's answers" bullet.
- Problem: the "this repo's answers" bullet said test is `node --test`; `.claude/bootstrap.json` has `npm test`. Fix (Tests): corrected, with `npm test` → full row.
- Checked again after the fixes: Goal example (pnpm vitest → one row) holds; Contracts block text and the "no row" text match Decisions; Step 2 return shape `row`/`files` matches Step 3; the cross-reference "Which rows exist" in Contracts and Step 2 still points at the renamed Decisions bullet.
- Unresolved: none.
- Lane check after the edits: `full (off: pipeline.fastLane is not set)`, unchanged.

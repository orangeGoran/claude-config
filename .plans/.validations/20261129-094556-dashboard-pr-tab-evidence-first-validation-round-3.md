# Validation round 3: 20261129-094556-dashboard-pr-tab-evidence-first

- Claude (plan-validator): ON, APPROVE WITH CHANGES (1 blocking, 9 non-blocking, 3 edge cases)
- Codex: ON, NEEDS REWORK (2 blocking, 2 non-blocking, 2 edge cases)

## Regressions (step a, round 2 edits)

| # | Regression | Fix |
| --- | --- | --- |
| R1 | Round 2 F5 (fold state in memory) only partly applied: Step 10's `isOpen` read `prSecOpen` for the fold too, and the saving listener selector `details[data-sec]` also matched the fold (Claude) | One exact `isOpen`; `prFoldOpen` declared; saving listener only on `details.prsec[data-sec]`; fold listener memory only; browser step 3 checks the fold stays open after a tick |

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Claude | Fold state contradiction (see R1) | VALID | R1 |
| F2 | Codex | Own-repo call uses gh's `{owner}/{repo}`, which can differ from the checked `origin` repo | VALID (`issuesUrlFor()` reads `origin`; gh resolves its own base) | Call names `repos/<owner>/<repo>` from the URL; decision, deviation, e2e `calls.log` assertion |
| F3 | Codex | Decision-sheet markers split across sections show as raw text | INVALID: each marker is a complete one-line comment (`<!-- decision-sheet:start v1 -->`, `<!-- decision-sheet:end -->`), and `render` removes every complete comment with `/<!-{2}[\s\S]*?-{2}>/g` (`app.js` `drawPr()`), per item | none |
| F4 | Codex | Slash ref can show another existing file | VALID (description) | Decision rewritten to say so accurately |
| F5 | Claude | Two endpoint cases share PR 7 and the 60 s cache | VALID | PRs 17, 27, 28 |
| F6 | Claude | Browser test fake `gh` gives no number, state, title or per-PR body | VALID (`FAKE_GH` in `dashboard.test.mjs`) | Browser-test fake described |
| F7 | Claude | Browser test named `body.html` | VALID | `body-40.html` |
| F8 | Claude | `prdec` rule "same as `splitPrBody()`" but no end bound | VALID (wording) | Step 9 says the difference |
| F9 | Claude | Backslash in a picture address | VALID | Refused on both sides; decision; table rows |
| F10 | Claude | Alt text with inline code keeps NUL marks | VALID | Image step runs before the inline-code step |
| F11 | Claude | Wiring row says the server imports `imageHostOk` | VALID | Row corrected |
| F12 | Claude | No tests for the redirect-body cancel and a throwing reader | VALID | readImage test rows |
| F13 | Claude | Cancel the body on every early return | VALID | Step 1 |
| F14 | Claude | Unclosed `<details>` / stray `</details>` | VALID | Decision, Step 9, test |
| F15 | Claude | Picture added within 60 s gives 404 | VALID | Known limits |
| F16 | Codex | Private body_html shape unverified | RAISED BEFORE (round 1, X-n1) | none |

Findings only one validator found: Claude F1, F5 to F15; Codex F2, F3, F4.

## Owner decisions

None asked; defaults recorded under "Decisions taken for the owner".

## Validation response

Accepted blocking fixes: F1/R1 and F2. F3 rejected with evidence. Next: round 4 (the last).

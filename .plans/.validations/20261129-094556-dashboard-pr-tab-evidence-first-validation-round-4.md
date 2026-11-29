# Validation round 4: 20261129-094556-dashboard-pr-tab-evidence-first

- Claude (plan-validator): ON, APPROVE WITH CHANGES (0 blocking, 7 should-fix, 2 edge cases)
- Codex: ON, NEEDS REWORK (2 blocking, 1 non-blocking, 2 edge cases)
- Regressions from round 3 edits: 1 (F1 below: the round 3 `prTaskRender()` move left Step 10 naming the old local `n`)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Claude | Step 10 says the box listener keeps `n`, which moved into `prTaskRender()` (REGRESSION of round 1 C-s7) | VALID | Step 10 sends `count()` |
| F2 | Codex | `Cache-Control: private, max-age=3600` skips the membership check and shows stale own-repo files | VALID | `private, no-cache`; decision; test |
| F3 | Codex | A box inside an HTML comment counts on the server (`taskLines()`) but the page drops it, so ticks are refused | VALID (`server.mjs` `taskLines()`; `app.js` `render` drops comments); a defect today in the same flow | Decision; new Step 4a; Contracts, Breaking changes, Affected files; endpoint and page tests |
| F4 | Claude | "Bad requests" asserts no html line in a log shared by the whole file | VALID (`calls.log` is per file) | Count before and after |
| F5 | Claude | Allow rows do not assert `owner`, `repo` | VALID | Table text |
| F6 | Claude | content-length case should assert `cancel()` | VALID | Test row |
| F7 | Claude | Browser fake `gh` must answer `repo view` as JSON (`mergeSettings()` parses it) | VALID | Browser test |
| F8 | Claude | `prFoldOpen` missing from Affected files | VALID | Affected files |
| F9 | Claude | `!= null` matches inherited names | VALID | `Object.hasOwn` in `isOpen` and the listener; test |
| F10 | Claude | Picture inside inline code breaks after the round 3 order change (REGRESSION of round 3 F10) | VALID | Image step back after the code step; alt restores code text; test |
| F11 | Claude | Saved value of the wrong type passes `|| {}` | VALID | Plain-object check; test |
| F12 | Codex | Private body_html shape unverified | RAISED BEFORE (round 1, X-n1) | none |

Findings only one validator found: Claude F1, F4 to F11; Codex F2, F3.

## Owner decisions

None asked; F2 and F3 defaults recorded under "Decisions taken for the owner".

## Validation response

Round 4 is the last round (max 4). Accepted fixes applied; the final edits check below covers them.

## Final edits check

- Propagation fix: the allow-table header now says `{ kind, owner, repo, ref, segments }` (Tests, "Allow rule table").
- Propagation fix: Contracts, "Task box numbering" said "unchanged"; it now names the Step 4a change.
- Step numbering: the new `taskLines()` step is `4a` (before Step 5), so no later step number moved; no `step <n>` reference in the plan points at a moved step.
- Checked: `isOpen` and the section listener both use `Object.hasOwn`; the fold map test still holds; the image step order matches the new tests ("picture in code" and "code in the alt text").
- Unresolved problems: none.

# Validation round 2: 20261212-222204-po-review-handoff

- Claude: ON (APPROVE WITH CHANGES, 2 blocking, 8 non-blocking)
- Codex: ON (NEEDS REWORK, 3 blocking, 1 non-blocking)
- Regressions found in step a (round-1 edits): 2 — the per-login split and the pending mark clashed with D3 ("`requested` is final"); both raised by the validators below (C-B1/X-B2, C-B2/X-B3).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 / X-B2 | both | REGRESSION: the per-login split stops at the POST cap and `requested` makes the record final, so the rest are never sent; (a) overwrites earlier successes | VALID | `todo` list saved after each POST; final = `done` (no posting, no todo, ≥1 requested/unconfirmed); (a) merges; tests: 10 logins/1 refused over 2 ticks, crash between POSTs |
| C-B2 / X-B3 | both | REGRESSION: `unconfirmed` is not shown; an extra fence lets a lock loss leave a mark with no POST that reads as "requested" | VALID | `unconfirmed` in `reviews`, card, issue line and the error/event text; extra fence dropped (the save fences, no await before the gh call); tests |
| X-B1 | Codex | A 5xx or network failure clears `posting` and retries, though GitHub may have applied it | VALID | D4: only success and 4xx are clear; every other outcome → `unconfirmed`, no retry; test |
| C-N1 | Claude | 4xx state has no field; `ghProblem()` cuts the text (routes/gh-lists.mjs) | VALID | `isRefusal()` on the raw output; `refused` map + `trusted` mark |
| C-N2 | Claude | Author-only path reads the PR at every tick | VALID | sets `trusted`; test |
| C-N3 | Claude | `reviewSection()` shows the error of a `prClosed` record | VALID | hidden; test |
| C-N4 | Claude | Context names `choice`; the item has `answer.choice`, `n`, `note` (questions.mjs `ticketQuestions()`) | VALID | Context and `reviewSection()` text fixed |
| C-N5 | Claude | Partial-refusal event text reads wrong | VALID | event line `PO review of <pull>: <error>` |
| C-N6 | Claude | Reopened PR keeps `prClosed` | VALID | an `open` read clears it; test |
| C-N7 | Claude | Which sprint a record shows under after a Sprint line change | VALID | D5: a record keeps the sprint of its first save |
| C-N8 | Claude | Goal step 5 record has no `title` | VALID | example record completed |
| X-N1 | Codex | 3h-1 interfaces not verifiable before merge | RAISED BEFORE (round 1, X-N1) | no change; step 1 checks them |

## Validation response

5 blocking findings (3 distinct) accepted and applied; 7 non-blocking accepted; 1 raised before. Round 2 is the last round (`--max-rounds 2`), so the edits are self-checked below.

## Final edits check

- Propagation fix: D3 still said "a record with `requested` set is final" → changed to `done: true` (Decisions, D3).
- Propagation fix: Goal step 7 said "the record has `requested`" → `done: true` (Goal).
- Checked: Contracts field list, `reviews` item shape, step 3 helpers (`isRefusal`, `parsePrRead`), step 5 (a)–(c) and the POST rule, step 9 card (the unconfirmed text reaches it through `error`), step 10 event text, unit tests, page test — consistent.
- Cross-references (`step 1`, `step 2`, `step 3`, `step 5`, `step 11`) still point at the right steps.
- Unresolved: none.

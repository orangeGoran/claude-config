# Validation round 2: 20261218-133305-telegram-readable-cards

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions of the round 1 edits: none. The Claude validator checked the step numbers, Affected files and every round 1 hunk against the code; the three checks of step a (citations, cross-references, propagation) found no wrong anchor (the plan cites symbols, not lines).

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | A failed conductor send drops the held run card (safety net lost) | VALID | `routes.mjs` `send()` does not await `sendTelegram()`, which gives false on a refusal or an error | Step 9: on a false result, send the removed run cards at once; case (k) |
| F2 | Codex (blocking) | The plain fallback can pass 4096 with a long link | VALID | old step 2: text up to 3900 plus an unbounded link; step 3 skips the 4000 cut for cards | Step 2: `CARD_TEXT_MAX = 3500`, `CARD_LINK_MAX = 500` (a longer link is not used); tests for both |
| F3 | Codex (blocking) | The PR and quota route checks also expect plain titles | VALID | `rules.test.mjs` routes test: `startsWith('shop · PR #88 opened')`, `/^Claude 5-hour usage 85%/` | Step 12 lists them; the `send` free-text check stays plain |
| F4 | Claude + Codex | A PR card shows its URL twice | VALID | `rules.mjs` `eventTexts()` puts `e.url` as the last line of a PR text | Step 5: the card text has no URL line; `texts` unchanged |
| F5 | Claude | Case (j) can pass without step 8c | VALID | `onTick()` saves only when its state changed; a small hold time releases in 8a first | Step 12 (j): large hold time during the tick, a new idle rule |
| F6 | Claude | The hold cases need an active `conductor-asks` rule; the existing test removes `r3` | VALID | `rules.test.mjs` routes test removes `r3` | Step 12: a new test with its own central folder |
| F7 | Claude | The e2e write needs `mkdirSync` of `pipeline-dashboard` | VALID | `newHome()` in `conductor-helpers.mjs` makes only `<home>/.claude` | Step 13 |
| F8 | Claude | The `DASH_NO_NOTIFY` change has no test | VALID | the ask e2e test runs with `DASH_NO_NOTIFY: ''` | Step 13: a short e2e test with the default `envFor()` |
| F9 | Claude | The lane line count is stale | INVALID | `node .claude/scripts/lane-check.mjs plan <plan>` prints `full (R1 size: 11 files, limit 4)` after the round 2 edits; the line is the tool's output | none |
| F10 | Claude (edge) | A conductor switched off while a card is held: the card waits the full time | VALID | step 8a had no live check | Step 8a releases when `conductorLive(group)` is false; case (l); step 14 docs |
| F11 | Claude (edge) | A conductor message about another topic ends the hold; say so in the docs | VALID | decision 1A | Step 14 |
| F12 | Codex (edge) | A timeout that Telegram took after all | VALID | — | Step 9: both cards then; a second card is better than none |

Only Codex found F1, F2, F3, F12. Only Claude found F5–F11.

## Validation response

Accepted and applied: F1–F8, F10–F12. Rejected with evidence: F9. No owner decision needed.

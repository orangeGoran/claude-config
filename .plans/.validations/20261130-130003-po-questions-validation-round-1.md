# Validation round 1: 20261130-130003-po-questions

- Claude (plan-validator): ON, APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON, NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

Note for the owner: D1 of the plan takes the parent open decision "one parent issue per ticket or per delivery" (the owner said "decide by yourself if possible"); the parent plan marks it decided by D1.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | `watchProject()` filters archived plans before step 2b (`const plans = (await listPlans(proj)).filter((p) => !p.archived);`), so archived plans never give an event | VALID (checked in `server.mjs` `watchProject()`) | Step 6 keeps `allPlans` for `ticketsToRead()`; the archived end-to-end case asserts the event with no `/api/ledger` request |
| F2 | Claude B2 | `watcher.test.mjs` asserts `assert.equal(b.questions.source, null);` (line 937) | VALID (grep) | Contracts and Breaking changes list it; step 10 changes it to `'github-comments'` |
| F3 | Codex B2 | A bad comment line is skipped and the read still counts as good | VALID | D9 and step 4: a bad line fails the whole read; new end-to-end case with `raw-comments-<n>` |
| F4 | Codex B3, Claude S4 | Any `<n><letter>` token in a trusted comment counts ("see step 2b"); conflicting letters | VALID | D5: only answer lines (tokens at the start of a line); two letters for one question in one comment → `unclear`; unit and end-to-end cases |
| F5 | Codex B4 | The `unclear` note asks for a reply form the parser does not read | VALID | D6: an id line `<id> B` answers exactly one question and clears `unclear`; unit case |
| F6 | Codex B5 | The 4,000-character cut can lose a marker or cut an HTML comment | VALID | D9 and step 4: no cut; unclosed `<!--` drops the rest; unit cases with long bodies |
| F7 | Claude S3 | The `FAKE_GH` branch needs doubled backslashes | VALID | Step 10 says so; the branch is now one `if/else` |
| F8 | Claude S5 | The 2,000-state cap can drop a state that is still read | VALID | D10 and `answerEvents()`: states per ticket key, dropped only with the key |
| F9 | Claude S6 | 20 sequential reads with a 30 s timeout hold the tick | VALID | D8: `QUESTION_POOL = 5`, step 3 and step 6 |
| F10 | Claude S7 | The last verify check cannot fail for the page and the docs | VALID (`app.js` "Questions from agents will show here", docs "until a question source exists") | One old text per file |
| F11 | Claude S8 | "the first 20" instead of `QUESTION_TICKETS_MAX` | VALID | Step 4 |
| F12 | Claude S9 | D1 takes a parent open decision | VALID (note) | Named above for the owner |
| F13 | Claude S10 | A private org member can show as `CONTRIBUTOR` or `NONE` | PARTIALLY VALID (not checked against a real org) | Added to the open decision |
| F14 | Codex S1 | Real GitHub pagination, associations and the merged finish step need a first real check | VALID, already in Harness constraints | No change |
| F15 | Codex S2 | A crash can lose an event | VALID | D11 says so |
| F16 | Claude edge cases | Edited or deleted answer comment, ticket 404, shared cache | VALID | D5 and D10 (edited/deleted); 404 shows as an error row as every failed read; the shared cache is in the design (key per ticket) |

Only Codex: F3, F5, F6, F15. Only Claude: F2, F7 to F13.

## Validation response

Applied: F1 to F11, F13, F15, F16 to the plan. F12 is a note for the owner. F14 needs no change. No finding was rejected. No owner decision is needed.

# Validation round 2: 20261130-130003-po-questions

- Claude (plan-validator): ON, APPROVE WITH CHANGES (`-validation-claude-2.md`); it confirmed that every round-1 fix (F1 to F16) landed.
- Codex (validate-plan): ON, NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1: two, found by both validators (R1 and R2 below), fixed this round.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| R1 | Claude B1, Codex B1 | REGRESSION of round-1 F4: the answer-line lookahead rejects `1B, the finance team sorts by amount` (the Goal's own example); the id-line regex too | VALID (traced the regex) | `,` and `;` added to both lookaheads and to D5; unit cases `1B, …`, `1B; ok`, `<id> B, because …` |
| R2 | Claude B2, Codex B2 | REGRESSION of round-1 F5: an id token skips the kind and option checks | VALID | D6 and step 1: the same checks; unit cases (`<id> Z`, a `for-information` question) |
| G3 | Codex B3, Claude S1 | `questionsFor()` copies `triageFor()` and starts reads from the 5 s ledger poll | VALID | D8, new D18: only the watcher reads; `questionsFor(t)` is cache only; a note when the watcher does not run here; end-to-end case "a ledger request starts no read" |
| G4 | Codex B4, Claude S2 | The 2-minute bound is per project; `watchTick()` runs projects one after another | VALID (`watchTick()` loop) | Tick-wide budget `QUESTION_TICK_READS = 20` (`questionReadsLeft`, reset in `watchTick()`), new pure `pickStale()` with a unit test, an end-to-end budget case |
| G5 | Claude S3 | `esc()` throws on a number | VALID | Step 8: `String()` for `q.n` and the choice |
| G6 | Claude S4 | The conductor-box page test has `questions: { items: [] }` | VALID | Step 8 reads `Q.items || []`, `Q.errors || []` |
| G7 | Claude S5 | `n: null` items show `qnull` | VALID | `parseMarker()` gives null for an id with no `-q<n>` |
| G8 | Claude S6 | The Goal event has no `kind` | VALID | Added |
| G9 | Claude S7 | The archived end-to-end case needs `.plans/done/` | VALID (`makeRepo()`) | Named in the case |
| G10 | Claude S8 | The `full` hint text | VALID | "More than 20 tickets to read: only the 20 newest are read." |
| G11 | Claude edge cases | CRLF, re-answer after unclear, fenced answer lines, a deleted user | VALID | CRLF and fences in D5 and step 1; re-answer = a new event (D10); `user: null` is not trusted; unit cases |
| G12 | Codex S1 | D1 settles a parent open decision | VALID (note) | The owner said "decide by yourself if possible" for this plan; D1 records it, and the parent marks it decided by D1 |
| G13 | Codex S2 | First real run for GitHub pagination and associations | RAISED BEFORE (round 1, F14) | No change |

## Final edits check

- D18 was first inserted before D16; moved after D17. The parent's phase 4a entry now says D1 to D18.
- Reference implementation: added the deviation "`questionsFor()` is cache only … tick-wide budget".
- The three checks (citations, cross-references, propagation) over the hunks: `pickStale` is in step 1, step 3 (import), step 6, Affected files, Wiring and Tests; `QUESTION_TICK_READS`, `QUESTION_POOL` and `questionReadsLeft` are in D8, step 3, step 6 and Affected files; no `300000`, no `questionsFor(reg`, no `n: null` left. Unresolved problems: none.

## Validation response

Applied: R1, R2, G3 to G11. G12 is a note for the owner. G13 is raised before. No finding was rejected. No owner decision is needed. Round 2 is the last round (`--max-rounds 2`).

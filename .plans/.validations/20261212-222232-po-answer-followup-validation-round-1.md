# Validation round 1 — 20261212-222232-po-answer-followup

- Claude: ON (APPROVE WITH CHANGES) — `.plans/.validations/20261212-222232-po-answer-followup-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261212-222232-po-answer-followup-validation-codex-1.md`
- Regressions from the previous round: none (first round of this run).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | Question text from GitHub goes unescaped into `dash send "…"` and `gh issue create` | VALID | New D3a: `cmdSafe()` in `eventLine()` removes single and double quotes, backticks, `$`, `\`; lead commands use single quotes; step 5 and a unit test |
| F2 | Codex (blocking) | The "asked lead" note is written before the send; a stop or failed send hides the answer for good; no path for a failed lead reply | VALID | D4 rewritten: the note is written only after `sent to lead-<n>`; states `sent`, `→`, `failed (<reason>)`; refused send → owner message and no note (retried on the next delivery); failed lead reply → `failed` note + owner message |
| F3 | Codex (blocking) | The answer link is not in the line, but the ticket body needs it | VALID | D2, D3: ` answer <url>` (the event's existing `url`) in the line and in the lead request; tests with and without links |
| F4 | Codex (blocking) | Title search then create is not atomic; match rule and failed search not defined | PARTIALLY VALID | The conductor is one session with serial turns, so concurrent requests for one id cannot come from it (D4 says so); exact title prefix `PO follow-up <id>:`, a hit open or closed → create nothing, a failed search → create nothing (fail closed). No concurrency test: no second requester exists |
| F5 | Codex (should) | Confirm and unknown lines lack the exact id | VALID | D3: every bracket form names the id |
| F6 | Codex (should) / Claude (should) | 4b not merged; its new watcher tests may compare full `po-answer` events | VALID | Step 4: grep `type: 'po-answer'` in the test file after 4b and update every exact check |
| F7 | Claude (should) | `docs/plans-dashboard.md:747` still says the click opens the "Questions" fold | VALID | Step 7 fixes the sentence |
| F8 | Claude (should) | The long-value test never reaches the "PO no" branch | VALID | Tests: the long case uses check-after-push, shipped A, choice B |
| F9 | Claude (should) | D1: the parent split is already written | VALID | D1 says so; the run does not edit the parent plan |
| F10 | Claude (should) | Hard rules intro sentence contradicts itself | VALID | Rewritten: the 3e intro hash check sends the changed intro to a running session (`features/conductor/routes.mjs` `introHash`) |
| F11 | Claude (no change) | D6 plans follow-ups with no owner question | VALID (note) | D6 says the decision sheet names it |
| E1 | Claude + Codex (edge) | PO changes B to C, or back after a confirm | VALID | D4: another letter for the same id → owner message, no second ticket |
| E2 | Claude (edge) | GitHub search lag | VALID | D4: the notes are the main guard, the search the second |
| E3 | Claude (edge) | A project with no GitHub repo | VALID | D4: owner message + `failed (no repo)` note |
| E4 | Codex (edge) | A closed ticket with the same id | VALID | D4: reuse it, report it closed, owner message |

Found by one validator only: F2, F3, F4, F5 (Codex); F7, F8, F9, F10, F11, E2, E3 (Claude).

## Validation response

Applied F1–F11 and E1–E4 to the plan (D2, D3, D3a new, D4, D1, D6, Goal example, Hard rules, Contracts, Breaking changes, Steps 4, 5 and 7, Unit tests). Rejected none in full; F4 partly: no concurrency test, because the conductor is the only requester and its turns are serial.

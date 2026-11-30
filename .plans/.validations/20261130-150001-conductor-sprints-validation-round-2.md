# Validation round 2: 20261130-150001-conductor-sprints

- Claude (plan-validator): ON — `20261130-150001-conductor-sprints-validation-claude-2.md`, APPROVE WITH CHANGES
- Codex: ON — `20261130-150001-conductor-sprints-validation-codex-2.md`, NEEDS REWORK
- Regressions (step a, round 1 edits): 3 propagation gaps, fixed before the validators ran (the snapshot was taken again after them):
  - REGRESSION R1: Hard rules "Tests for logic changes" did not name `planRows()` — fixed.
  - REGRESSION R2: Affected files `server.mjs` imports did not name `planRows` and `writeIfUnchanged` — fixed.
  - REGRESSION R3: Reference implementation still said `buildChain()` decides "done" — fixed (`planRows()`, D10).

## Findings

| ID | By | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C2-B1 | Claude | The slot-order watcher test "stays for 3 ticks" cannot pass: the fake launcher ends at once, a pending launch does not count in `runningCount()` | VALID (`watch.mjs` `runningCount()`, `watcher.test.mjs` `PIPE_SCRIPT`) | Test asserts the order of the launch lines |
| C2-B2 / X2-B2 | Claude, Codex | `sprintTick` signature differs (Wiring, Mirror, How to verify grep) | VALID | All say `sprintTick(group, st)`; grep `sprintTick(g, st)` |
| X2-B1 / C2-S9 | Codex, Claude | State clean-up skipped when the group has no active sprint; a reused name keeps old ids | VALID | Step 7: clean-up first, always; `watchTick()` calls `sprintTick(g, st)` with `st` null; new e2e "The last sprint ends, its name comes back" |
| X2-B3 | Codex | An error-only sprint object has no tickets/checkpoints for `sprintView()` | VALID | Step 5: `parseSprint('')` full empty shape with the one error; e2e "A damaged file beside a good sprint" |
| C2-S1 | Claude | Step 4 does not add `planRows` to the import | VALID | Step 4 adds `ticketKey` and `planRows` to the import (duplicate later sentence removed) |
| C2-S2 | Claude | Re-proposal lowers its own default priority | VALID | D6: other sprints only; a replaced proposal keeps its priority; e2e |
| C2-S3 | Claude | Fixed id `deadline` hides a second miss after a moved deadline | VALID | id `deadline <YYYY-MM-DD HH:MM>` in D9, Step 2, tests |
| C2-S4 | Claude | Confirm after a checkpoint time gives an instant miss | VALID | D7: Confirm refuses a passed checkpoint; e2e |
| C2-S5 | Claude | `@project` not in the group never done, no error | VALID | Step 5 error; Confirm refuses; e2e route case |
| C2-S6 | Claude | `sprintText()` accepts `## ` or fences | VALID | Step 2: `bad <field>`; e2e `goal: '## Tickets'` |
| C2-S7 | Claude | Stat before read | VALID | Step 5 |
| C2-S8 | Claude | No 409 text for a missing or bad Status | VALID | D6 text |
| C2-S10 | Claude | Count checkpoint events by id | VALID | "reached" and "missed" tests count by `id` |
| C2-S11 | Claude | Step 15: parent 3c path to `.plans/done/` | VALID | Step 15 |
| X2-N1 | Codex | 3b and 100001 not verifiable yet | RAISED BEFORE (round 1, X-N1) | none |
| X2-N2 | Codex | Route cases per endpoint | VALID | Routes test: 400/404 per new route, `bad status` |
| X2-E3 | Codex | Overlapping writes | VALID | Overlap e2e (Confirm then propose → 409, text unchanged); the stamp path is the existing `writeIfUnchanged()` unit tests |

## Validation response

Accepted 16 findings, 1 raised before. Round 2 is the last round of this run (`--max-rounds 2`), so the final edits check below ran.

## Final edits check

`diff -u` of the round 2 snapshot against the plan, read hunk by hunk:

- Citations: the new names (`planRows`, `writeIfUnchanged`, `noteRecover`, `parseSprint('')`, `runningCount()`) exist or are defined in the plan's own steps; no `:line` citation was added.
- Cross-references: no step was added, removed or renumbered; "Step 7", "Step 15", "D6", "D7", "D9" still point at the right text.
- Propagation: the `deadline <time>` id reached D9, Step 2 and both tests; `sprintTick(group, st)` reached Mirror, Wiring, Step 7 and How to verify; the Confirm refusals reached D7 and the tests; the clean-up rule reached D9 (unchanged wording, still true) and Step 7.
- Fixes made in this check: none needed beyond the edits above.
- Unresolved: none.

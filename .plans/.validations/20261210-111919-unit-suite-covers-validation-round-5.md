# Validation round 5: 20261210-111919-unit-suite-covers

- Claude: ON (`20261210-111919-unit-suite-covers-validation-claude-5.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`20261210-111919-unit-suite-covers-validation-codex-5.md`, NEEDS REWORK, 2 blocking)
- Regressions: none checked (first round of this run, k = 1). New since round 4: header lines `Tickets: #73`, `Sprint: fast-lane`, and the owner decision bullet (1A, 2A).

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
|---|---|---|---|---|---|
| F1 | Claude (should) | The Flaky-rule order test slices from `- **Flaky rule**`, whose header already holds "`/skill-3-test` Step 3 item 2a", so the order check always fails | VALID | skill-auto-pipeline template SKILL.md, Flaky rule header "(after a failed full run, before `/skill-3-test` Step 3 item 2a)" | Tests: assert before "`/skill-3-test` Step 3 item 2a decides" and before "The run failed, as today" |
| F2 | Claude (should) | In "stop at verify" and "full" modes a failed suite between sessions is never used; the launcher's `start full` deleted the mark, so **Covers** compares against the merge base and can skip a change it found covered before the cut | VALID | SKILL.md **Suite result** ("in "stop at verify" and "full" modes … a failed result there is never used"); `auto-pipeline.sh` writes `suite full between sessions: exit <code>` | **Covers** condition: the newest `suite full between sessions: exit` line is not `exit 1`; Goal, decision, step 5, tests, harness |
| F3 | Claude (should) | Merge hazard with #103 (same Suite cut bullet, same Part 4 item 1 sentence) not written in the plan | VALID | `.plans/20261209-025957-finish-without-second-suite.md` steps 4 and 9 | Context: "Shared files with other open plans" bullet (#103, #115–#117) |
| F4 | Claude (should) | Step 12 names the owner-values PR, which asks only for `OWNER_VALUES` keys | VALID | `render.mjs` `OWNER_VALUES` (line 352) | Step 12: upgrade interview or a hand edit + `render.mjs <repo> --rehash` |
| F5 | Claude (should) | "12-minute suite" in the example is not measured | VALID | parent plan Findings give no suite time | "no full suite run" |
| F6 | Claude (should) | Step 5 Flaky-rule text reads as several copies of one sentence | VALID | step 5 wording | One sentence right after the Flaky rule header |
| F7 | Claude (note) | Sprint `fast-lane` existence not verified | INVALID for the plan | Owner decision 1A creates the sprint; a dashboard state, not a plan defect | none |
| F8 | Codex (blocking) | `check full` reuse ignores configured `.plans/`/`changelog.d/` paths | RAISED BEFORE (round 3, F1; round 4, F3) | no new evidence | none |
| F9 | Codex (blocking) | A crash after a failed full run, before the failure line, can use Covers on resume; include the between-sessions path | PARTIALLY VALID | The between-sessions part is new and is F2 (fixed: the launcher's own `exit 1` line is durable). The in-session crash is RAISED BEFORE (round 4, F7, known limit) | via F2 |
| F10 | Codex (should) | Goal says no later Final run skips, but `check full` can reuse a later green mark | PARTIALLY VALID | the reuse is intended: a mark is recorded only after a green run | Goal: "no later Final run skips through `covers full`; a later green run can still be reused with `check full`" |

Only Claude found F1–F6. Only Codex found F8–F10; F9 overlaps F2 in its between-sessions part.

## Validation response

Applied: F1, F2, F3, F4, F5, F6, F9 (part), F10 (part). Rejected: F7. Raised before: F8, F9 (in-session crash part). No owner decisions.

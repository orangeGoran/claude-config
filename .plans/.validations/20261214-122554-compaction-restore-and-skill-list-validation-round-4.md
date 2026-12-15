# Validation round 4: 20261214-122554-compaction-restore-and-skill-list

- Claude: ON (APPROVE WITH CHANGES, `-validation-claude-4.md`)
- Codex: ON (NEEDS REWORK, `-validation-codex-4.md`)
- Regressions from round 3 (step a): one. The round 3 by-hand rule (round 3 F2, marker anywhere on the first line) skips real automatic work; both validators show it (F1).

## Findings

| # | Raised by | Finding | Verdict | Change |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude B1 (REGRESSION of round 3 F2) | A step with the marker on its first line is skipped, but many such steps are mixed (automatic work plus an owner part, or a quote the run writes): `.plans/done/20261210-111919-unit-suite-covers.md` step 12, release-note steps | VALID | Steps 3–5: the marker never makes a step skip; `ownerMark` only adds a note that tells the session to do the automatic part and write the Step line (done, or skipped — owner, by hand). Tests changed |
| F2 | Claude B2 | The small-room test still uses "room under 1,200", not step 7's condition | VALID | Test uses "room left for the step text under 600" |
| F3 | Codex N2 | `PLAN_RULE` asks to read the Hard rules range when the plan has none | VALID | Step 6: "when the list names it" |
| F4 | Claude N | `run-report.selftest.mjs` also imports `readReport()`; `postText()` and `jsonPrefix()` have only the template selftest as a test consumer | VALID | Breaking changes |
| F5 | Claude N | Step 7 should say the plan lines stay whole with no handoff file | VALID | Step 7 |
| F6 | Codex N1 | Skill hiding and savings not verified | RAISED BEFORE (round 1, F15) | no change |

## Validation response

- Accepted: F1–F5. Raised before: F6. Rejected: none. Owner decisions: none.

## Final edits check

- Read every hunk of `diff -u …-pre-round-4.md <plan>`: each one does what its finding asked.
- Citations: step references 5, 7, 8 and 11 in the edited text point at the right steps; `20261210-111919-unit-suite-covers.md` step 12 opened in round 4 by Codex (line 123).
- Propagation: no `byHand` or "never open" text is left (grep); Goal, Context, Breaking changes, Tests and steps 3–7 agree that a marked step is shown with a note.
- Fixes made in this check: none needed.
- Unresolved problems: none.
- Status: READY (round 4 edits self-checked).

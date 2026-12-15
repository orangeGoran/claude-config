# Validation round 3: 20261214-122554-compaction-restore-and-skill-list

- Claude: ON (APPROVE WITH CHANGES, `-validation-claude-3.md`)
- Codex: ON (NEEDS REWORK, `-validation-codex-3.md`)
- Regressions from round 2 (step a): one. The round 2 fix of the by-hand rule (round 2 F1) was too strict: Claude B1 shows that real plans put the marker later on the first line. Fixed below (F2).

## Findings

| # | Raised by | Finding | Verdict | Change |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | Fences are matched only at column 0; plans indent fences inside list items | VALID | Step 3: a fence at any indent, closed by the same character with at least the same length; tests with an indented and a four-backtick fence |
| F2 | Claude B1 (REGRESSION of round 2 F1) | The marker counts only right after the number; 33 step first lines in `.plans/done/` hold it, only 12 right after the number (measured with grep and `wc -l`) | VALID | Step 3: the marker anywhere on the first line, outside a backtick span, with or without `**`; tests |
| F3 | Codex B2 | Count a marker on an indented continuation line too | PARTIALLY VALID | Rejected for continuation lines: in `.plans/20261209-104406-lessons-from-run-signals.md` step 12 the continuation marker covers one sentence for the owner after automatic work; skipping the whole step would drop that work. Step 3 states the rule; a test proves a continuation marker does not mark the step |
| F4 | Claude N | Step text can be empty when room is 1,200–1,600 | VALID | Step 7: the decision uses the room left for the step text (under 600 → short form) |
| F5 | Claude N | No fallback for a very small or negative room | VALID | Step 7: `planLines()` gives null and the old text stays; test |
| F6 | Claude N | Header cut note would say "read the handoff file" | VALID | Step 5: own note |
| F7 | Claude N | "A repo skill of that name wins" for a bundled name is untested | VALID | Step 12: `dataviz` case |
| F8 | Claude N | The existing `none` case expects `{}` and will change | VALID | Step 12 names the change of the `none`, `on` and `main` cases |
| F9 | Claude N | An answered skipped step still counts as handled | VALID | Context: known gap, with why it is safe |
| F10 | Codex N1 | Skill hiding and savings not verified | RAISED BEFORE (round 1, F15) | no change |

## Validation response

- Accepted: F1, F2, F4–F9; partly accepted: F3; raised before: F10. Rejected: the continuation-line part of F3, with the evidence above. Owner decisions: none.

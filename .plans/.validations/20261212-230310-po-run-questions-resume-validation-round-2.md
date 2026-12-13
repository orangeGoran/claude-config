# Validation round 2 — 20261212-230310-po-run-questions-resume

- Claude: ON (NEEDS REWORK) — `.plans/.validations/20261212-230310-po-run-questions-resume-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261212-230310-po-run-questions-resume-validation-codex-2.md`
- Regressions from round 1 (diff pre-round-1 → pre-round-2): two, both raised by the validators: the Affected files budget said 13800 against 13900 elsewhere, and the KNOWN_USES text said "(watcher, checklist)" against step 7's `watcher` (REGRESSION, fixed below as F5, F6). No step was renumbered.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | `ticket against plan` loops: its policy row comes before `decided in the plan` and also matches an answered choice | VALID | D3: PO questions are only `open decision` with product-behavior options; `ticket against plan` and `no rule` stay with the owner; Goal example and Context rewritten; render test |
| F2 | Codex (blocking) / Claude (should) | The applied-id match is a substring match (`-run-q1` in `-run-q10`) | VALID | D8: the id is the whole token after `**PO (<url>):** `; Q1/Q10 test both ways |
| F3 | Codex (blocking) | `changelog-validate.mjs` is not in the Commands table | INVALID | `.claude/settings.json:49` allows `Bash(node .claude/scripts/changelog-validate.mjs*)`, the `/changelog-entry` skill runs it, and every plan of this repo uses it as its release-note check |
| F4 | Claude (should) | The chat check is not repeated after the await in `resumeRun()` | VALID | D9: `before()` may return a stop text; `dash resume` checks the chat again there; unit test |
| F5 | Claude + Codex (should, REGRESSION) | Two intro budgets (13800 / 13900) | VALID | Affected files: 13900 |
| F6 | Claude (should, REGRESSION) | KNOWN_USES text mismatch | VALID | Affected files: `watcher` only |
| F7 | Claude (should) | `needs-you` also comes for PR OPEN, COMMITTED, VERIFIED; Context line contradicts D4 | VALID | D10: the `run-outcome` line shows the status; the conductor runs ask-po only for `NEEDS DECISION`; Context fixed; unit test |
| F8 | Claude (should) | `pipelineLive()` is also true for an interactive session | VALID | Breaking changes says so |
| F9 | Claude (should) | `busy: 'write'` has no text | VALID | D9 text; test |
| F10 | Claude (should) | The unit test does not say how to count launches | VALID | Tests: use the way `routes-launch.test.mjs` already sees a start |
| F11 | Claude (should) | `ask-po.mjs` may pass 800 lines | VALID | Step 4: split to `run-resume.mjs` first when it would; Affected files |
| F12 | Claude (edge) | An old answered `## Questions` keeps `ownerQuestions` at 1 | VALID | D3: `## Questions` is written new at each stop |
| F13 | Claude (edge) | A stopped run with an unposted 4c-2 plan question | VALID | D4: the plan section is not read for a stopped run (such a plan cannot launch) |
| F14 | Codex (edge) | A stop above Q99 | VALID | D3: that question goes to the owner |
| F15 | Codex (should) | 4c-2 not in the tree | RAISED BEFORE (round 1, F14) | No change |

Found by one validator only: F1, F4, F6–F13 (Claude); F3, F14 (Codex).
Raised before: 1.

## Validation response

Applied F1, F2, F4–F14 (D3, D4, D8, D9, D10; Goal; Context; Affected files; Breaking changes; Steps 1, 4, 6; Tests). Rejected F3 with evidence. F15 raised before.

## Final edits check

Diff of `-pre-round-2.md` to the plan, read hunk by hunk.
- Fixed in this check: D8 had a broken sentence ("Such a line it is not written again") → "An applied question's line is not written again" (D8).
- Checked: no PO rule still names `ticket against plan` as a PO kind (it is named only as an owner kind in D3, step 1, Context and the render test); the Goal example uses `open decision`; the D10 status text matches the unit test; the budget is 13900 in D10, step 6, Affected files and Tests; `run-resume.mjs` is conditional in step 4 and Affected files; the `run-outcome` field `status` exists in `outcomeEvents()` of `core/watch.mjs`.
- Unresolved: none.
- Lane check after the last edit: `full (off: pipeline.fastLane is not set)`, unchanged.

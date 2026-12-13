# Validation round 1 — 20261212-230310-po-run-questions-resume

- Claude: ON (NEEDS REWORK) — `.plans/.validations/20261212-230310-po-run-questions-resume-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261212-230310-po-run-questions-resume-validation-codex-1.md`
- Regressions: none (first round of this run).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | The no-repeat key `Q<n>` matches a 4c-2 plan-question line | VALID | D8: line and key use the full id `<slug>-run-q<n>` (with the question text); test with a 4c-2 Q1 line |
| F2 | Codex (blocking) | Answered bullets stay; later stops reprocess them; the limit; a changed answer | VALID | D4, D7: only open questions (id with no applied line) are posted or read; the limit counts open ones; the first applied answer stays; tests for a later stop and a changed answer |
| F3 | Codex (blocking) / Claude (should) | Owner Resume and dash resume can race; two launchers | VALID | D9: one `resumeRun()` with a lock, the starting state and the live check, and the plan write as a sync callback after the live check; both routes use it; unit and e2e tests |
| F4 | Codex (blocking) | The template rule appended after a conflicting paragraph | VALID | D3 and step 1: the paragraph is rewritten as one split; `## Questions` only when there is an owner question |
| F5 | Claude (blocking) | `runLauncher()` ends the plan chat; no chat-busy check | VALID | D6: the chat check of `conductorMergeParent()`; `chats`, `parkedWorking` in needs; test |
| F6 | Claude (blocking) | Owner questions can be lost (mixed stop, later owner-only stop) | VALID | D4: `ownerQuestions` and `open` counts in the ask-po answer; D10 acts on them; tests |
| F7 | Claude (blocking) | `--forget` cannot clear a run question | VALID | D4: `--forget` takes the same source; test |
| F8 | Codex (should) | A cache with an error can authorize a resume | VALID | D7: a cache `error` → 409; test |
| F9 | Claude (should) | The owner-question check misses prose | VALID | D6: any text other than `None` counts; test |
| F10 | Claude (should) | The template text needs the decision-sheet block too | VALID | D3: nested in `MOD_DECISION_SHEET` and `HAS_TICKETS`; render test with the module off |
| F11 | Claude (should) | Fixture gaps (policy.backend.status, Mode line, KNOWN_USES checklist pair) | VALID | Tests and step 7 fixed |
| F12 | Claude (should) | `/api/resume` consumers not all listed | VALID | Breaking changes lists them |
| F13 | Claude (should) | `## Context` hard-coded; the line lacks the question text | VALID | D8: append the section at the end when missing; the line holds `(Q<n>: <what>)`; deviation noted |
| F14 | Codex (should) | 4c-2 not in the tree | VALID (note) | Covered by the Waits for line |

Found by one validator only: F2, F4, F8 (Codex); F5, F6, F7, F9–F13 (Claude).

## Validation response

Applied F1–F13 (D3, D4, D6–D10; Goal example; Contracts; Reference deviations; Affected files; Wiring; Breaking changes; Hard rules; Steps 1, 3, 4, 5, 6, 7; Tests). F14 needs no change.

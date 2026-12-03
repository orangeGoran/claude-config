# Validation round 2: 20261203-150721-remove-pr-feedback-module

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, APPROVE WITH CHANGES)

## Regressions (step a, edits of round 1)

- R1 (REGRESSION, found by Claude C1): the round 1 fix of F3 put the `Decided by the owner.` plan-line rule into the tick bullet of the follow-up list, which comes after "Commit by path." and Push (`AGENTS.md.tmpl` follow-up list, "in this order"). Fixed: step 7 adds a new `@@IF MOD_DECISION_SHEET@@` bullet right before "- Commit by path."; the paragraph insertion is gone; the test asserts the order.
- R2 (REGRESSION, found by Claude C2): the round 1 dangling-symlink test passes on the old code (with the key `true` the old render gives the link `status: 'new'`, and the existing changed-file check throws the same error). Fixed: the test writes the key `false`, `retire(t)` gets options, the folder is made first, `noLeftover` is asserted.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | Plan-line rule placed after commit and push | VALID (R1) | `AGENTS.md.tmpl` follow-up list order: "Commit by path." before the tick bullet | Step 7 rewritten; D7 says where the rule sits; test checks the order |
| C2 | Claude (blocking) | Dangling-symlink test cannot fail | VALID (R2) | `render.mjs` `plan()` gives `new` for an absent file of an on module; `upgrade-run.mjs` changed-file `symlinkedPath()` check | Test rewritten |
| C3 | Claude (should) | The retired symlink check fails every run of a repo whose `.claude/skills` is a symlink, even with no retired file | VALID | `symlinkedPath()` checks every parent part of the path | Step 15 checks only paths whose `lstatSync()` succeeds; new test "a symlinked parent folder with no retired file does not stop the run" |
| C4 | Claude (should) | Breaking changes lacks the other `checkParams()` callers | VALID | `verify.mjs` (two calls), `register.mjs` | Breaking changes line added |
| C5 | Claude (should) | The follow-up rule test should assert `pr-feedback` is gone | VALID | — | Test asserts the rule has no `pr-feedback` |
| X1 | Codex (blocking) | Moving the hands-off parent claims "Done when" outcomes nobody checked | VALID | Hands-off parent "Done when" names real-project outcomes | D9 changed: no move; the run report lists the move as an owner item; Goal, step 22, Affected files, roadmap text follow |
| X2 | Codex (blocking) | Moving the parent breaks active links | VALID (resolved by X1) | `.plans/20261123-100855-orchestrator-parent.md`, `.plans/20261130-130003-po-questions.md` link the parent path | No move, so no broken link |
| X3 | Codex (should) | "The project has no HTTP API" is wrong | VALID | `docs/plans-dashboard.md` documents `/api/*` | End-to-end text: this plan adds or changes no endpoint |
| X4 | Codex (should) | Six-project claim | PARTIALLY VALID | Checked on 2026-12-03 (round 1 F7) | Context says the fleet wave confirms it per project |
| X5 | Codex (edge case) | A later owner answer for the same question title | VALID | decision-sheet reads the plan line by title | Rule: replace the line of that title; the newest answer wins |
| X6 | Codex (edge case) | Interactive delete of a symlinked retired path | VALID | `upgrade-run.mjs` refuses symlinked paths; `SKILL.md` Step 3a had no guard | Step 18: do not delete a symlinked path; tell the owner |

Found by only one validator: C1–C5 (Claude), X1–X6 (Codex).

## Validation response

Accepted and applied: C1–C5, X1–X3, X5, X6. Partially accepted: X4 (wording). Rejected: none. No owner decision needed (X1 keeps today's state: the parent stays open).

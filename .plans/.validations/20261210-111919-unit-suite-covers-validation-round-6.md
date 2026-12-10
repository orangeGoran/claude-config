# Validation round 6: 20261210-111919-unit-suite-covers

- Claude: ON (`20261210-111919-unit-suite-covers-validation-claude-6.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`20261210-111919-unit-suite-covers-validation-codex-6.md`, NEEDS REWORK, 1 blocking)
- Regressions from round 5 edits: none. Claude checked each round 5 hunk against the repo (`auto-pipeline.sh:794` line text, Flaky rule anchors at `SKILL.md:168,175`, the #103 steps, `OWNER_VALUES` at `render.mjs:352`). Cross-references and propagation checked: no step number moved.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
|---|---|---|---|---|---|
| F1 | Claude (note) | The "No skip after a failed full run" decision does not name the failed suite between sessions that the Goal now lists | VALID | plan Goal vs decision | Decision lists "or a failed suite between sessions" |
| F2 | Claude (note) | Write "is not exactly `exit 1`" | INVALID | the launcher line is `exit <code> — <file>`; "is `exit 1`" is clear, and step 5 names the line | none |
| F3 | Claude (note) | The parent plan still says the owner fills `pipeline.unitPaths` in "the owner-values PR" | VALID | parent plan Rollout line; `render.mjs` `OWNER_VALUES` | Parent plan Rollout line aligned with step 12 |
| F4 | Codex (blocking) | `check full` reuse ignores `.plans/`/`changelog.d/` paths that a pattern names | RAISED BEFORE (round 3, F1; round 4, F3; round 5, F8) | no new evidence | none |

## Final edits check

- Hunk: the decision bullet adds "or a failed suite between sessions"; it matches the Goal, step 5 and the **Covers** condition. No citation or step number changed.
- Parent plan (context): Rollout line now names the upgrade interview or a hand edit with `render.mjs <repo> --rehash`, as step 12.
- Unresolved: none.

## Validation response

Applied: F1, F3. Rejected: F2. Raised before: F4. No owner decisions. No blocking finding accepted this round → stop. Status: READY.

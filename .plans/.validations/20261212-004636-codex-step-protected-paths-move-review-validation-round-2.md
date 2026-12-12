# Validation round 2 — 20261212-004636-codex-step-protected-paths-move-review

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issue (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions (round 1 edits, step a): none. Claude confirmed every round-1 edit across Decisions, Steps, Affected files and Tests.
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F14 | Codex (blocking) | `//…` and `~/…` globs are dropped (globToRegExp returns null) and can bypass the check | INVALID — lane-check.mjs globToRegExp doc comment: an absolute glob "never matches a repo path"; the mark lists repo paths only, so no form of the glob could refuse such a path; the Claude deny rule for it stays (render.mjs) | Decision "Absolute globs stay out" records the reason; no code change |
| F15 | Codex (blocking) | The gate misses a small split (< 30 removed lines into a new file) | PARTIALLY VALID — the threshold was arbitrary | Gate lowered to 10 removed lines and made a candidate filter; the subagent confirms that removed code reappears in a target, else `no move`; sources and targets named; moves between two old files named as not covered |
| F16 | Codex | Object spread reads getters once (keeps a plain value), it does not drop the value; an intended snapshot is no hit | VALID | Step 5 item (2) reworded |
| F17 | Codex | Keep the gitignored-file limit visible | Already applied in round 1 (step 9 contracts row and docs sentence) | None |
| F18 | Claude | pipeline-implement move-keeps item still says "a copy or a re-export" | VALID | Step 4 rewrites the item; Affected files and rendering test |
| F19 | Claude | Parent item 3 still says "behind a copy or re-export" | VALID | Parent plan item 3 reworded |
| F20 | Claude | test-reviewer exception relies on the skill-4-verify gate, which does not run outside a pipeline | VALID | Step 8 defines a move from the diff itself |
| F21 | Claude (edge) | Moves between two existing files; local base behind origin | VALID as notes | Move gate decision names both |

Found by one validator only: F14–F17 (Codex), F18–F21 (Claude).

## Validation response

F14 rejected with evidence; F15 partly applied; F16, F18–F21 applied. This is the last round (`--max-rounds 2`).

## Final edits check

Diff of `-pre-round-2.md` against the plan, read hunk by hunk, with the three checks (citations, cross-references, propagation):

- Fixed: the Move gate decision said "a tracked delete and an untracked new file count as a move" — now "a candidate" (Decisions).
- Fixed: step 5 still said "no move → row 1" and did not state the 10-line rule that the rendering test asserts — it now states the candidate rule and maps "no candidate, or a subagent reply `no move`" to `move check: no move` (Steps, step 5).
- Fixed: Affected files line of pipeline-implement did not name the move-keeps edit (Affected files).
- No step was added or renumbered; the citations in the edited hunks (lane-check.mjs globToRegExp, render.mjs deny rules, test/bootstrap-project-run-rules.test.mjs) were opened in this session.
- Unresolved: none.

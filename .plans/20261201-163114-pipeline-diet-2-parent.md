# Plan: Pipeline diet 2 (fewer repeated full test runs) — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

An unattended pipeline run runs a full test suite again only when a file that counts changed since the last green run of that suite. Today a run can run the same full suite three times (the test step, the verify regression gate, the ship checks after the merge of the base branch). On a web run of 2026-12-01 the two repeated runs took about 12 of 37 minutes.

## Findings (2026-12-01)

- An audit of 334 pipeline logs (api 150, web 102, end-to-end test repo 6, showpane 9, claude-config 34) found 0 real new defects in the repeated full runs after the test step (verify regression gate: api 129 runs, web 72, claude-config 33; ship gate after the merge: api 73, web 43, claude-config 31). Every late failure was a flaky test, an environment problem or a test that also fails on the base branch.
- The three real defects that a merge of the base branch brought were found by the type check, the lint and scoped tests, not by a full suite.
- The ship merge was "Already up to date" in 48 of 98 api merges, 29 of 88 web merges and 10 of 32 claude-config merges.
- In api, 58 full verify runs had no file change since the full run before them.

## Decisions taken by the owner (2026-12-01, in chat)

- Run a full suite again only when a counted file changed since its last green run. Edits under `.plans/`, under `changelog.d/` and the version field of the version file do not count.
- Q1 A — the run knows "nothing changed" from a small script that hashes file contents (`suite-mark.mjs`), not from the tree mark that the model writes. Only a content hash survives the commit, so ship can use it.
- A run in a fresh context for ship is out of scope; it needs a measurement first.

## Plans

1. **Suite marks** — `.plans/done/20261201-163115-suite-marks.md`. A new core script `.claude/scripts/suite-mark.mjs` records the content of the changed files after a green full run and checks them before the next one. The test step wraps each full command in `start` and `record`; the verify regression gate, the plan's verification commands, the decision-sheet test gate and ship (after an "Already up to date" merge) skip a suite whose files did not change. No new project answer.
2. **Smart re-runs** — plan not written yet. A new project answer lists the paths that the end-to-end suite covers (for an API: controller, DTO, guard, repository, entity, migration); verify runs the full end-to-end suite only when a review fix changed one of them. After a merge that brought commits, ship runs a refresh command when the project has one (a build output such as `dist/`, submodules), then the type check, the lint, the scoped tests of the files that both sides changed and the unit suite; the full end-to-end suite only when the merge touched a listed path.

3. **Handoff pilot** — `.plans/done/20261204-001650-handoff-pilot.md` (built: `scripts/handoff-pilot.mjs`; the dry run and the 6 pilot runs are next). Measures on 6 real runs (3 in an API repo, 3 in a web repo) whether verify and ship cost less from a compacted session or from a fresh session with a handoff file, against today's single session, with the same review findings. It changes no default; the result decides a later template plan.

## Open decisions

- Plan 2: the name and the shape of the new answer (a list of globs, or the existing lane patterns), and its default for a project that has no answer (today's behaviour: always run).
- Plan 2: the refresh command after a merge (a new answer, or the install command).

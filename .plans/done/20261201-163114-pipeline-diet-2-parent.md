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

## Findings of the handoff pilot (2026-12-06)

- 6 pilot runs (3 API, 3 web; the first was the dry run), each paused before verify; three arms ran verify + ship from the same snapshot: 0 (today's single session), A (compacted session), B (fresh session with the handoff file).
- Tokens of verify + ship (cache read + write), saving against arm 0: A −45.6%, B −49.7% (repo-weighted −44.9% and −48.6%). B passed the 30% target in every run (−32% to −59%); the saving grows with the size of the run.
- Time of verify + ship: B 161 minutes against 208 for arm 0 (−23%), never slower; A 209 minutes.
- Quality (56 real findings, each judged by hand against the code): arm 0 found 63%, A 57%, B 48%. Each arm also found real findings that the others missed; 1 serious miss per arm. A repeat of arm 0 on a copy agreed with arm 0 on 60–71% of the findings; a repeat of B agreed with B on 0–29%. Codex findings were the same in every arm.
- A review focus list in B's handoff file (plan headings, AGENTS.md files, sibling sweep) gave no consistent gain.
- The pilot's quality rule ("misses no real finding of arm 0") cannot be met by any arm, also not by a repeat of arm 0. The fair rule: no more misses than the noise of a repeated review, and no serious miss that stays in the end code.
- Report: `~/.claude/browser-usability-test/projects/plans-dashboard/artifacts/2026-12-06-handoff-pilot-results-2026-12-06.html`; data: `.plans/auto-runs/pilot/` of the API and web repos.

## Decisions taken by the owner (2026-12-01, in chat)

- Run a full suite again only when a counted file changed since its last green run. Edits under `.plans/`, under `changelog.d/` and the version field of the version file do not count.
- Q1 A — the run knows "nothing changed" from a small script that hashes file contents (`suite-mark.mjs`), not from the tree mark that the model writes. Only a content hash survives the commit, so ship can use it.
- A run in a fresh context for ship is out of scope; it needs a measurement first.

## Decisions taken by the owner (2026-12-06, in chat)

- Handoff pilot result: arm B. Verify and ship start in a fresh session that reads the handoff file (plan 4). No review focus list.
- The pilot-only parts (`--pilot`, `--pilot-arm`, the pilot stops, the pinned base, the `ship: checks done` checkpoint, `scripts/handoff-pilot.mjs`) are removed in plan 4, not in a separate plan: one bootstrap upgrade round. Plan 4 keeps the handoff file and `--start-at` / `--handoff`.
- Plan 2 Q1 A: a new answer `pipeline.e2ePaths`, a list of regular expressions; no answer or an empty list = today's behaviour (the suite always runs).
- Plan 2 Q2 A: a new answer `stack.commands.refresh`, one bare command; empty = no refresh step.

## Decisions taken by the owner (2026-12-07, through the conductor)

- 2A: ticket #73 and plan 5 (unit-suite re-runs). Goal: at most about 2 full unit-suite runs per pipeline run. A new project answer (like `pipeline.e2ePaths`) says which changed paths need the full unit suite; a project without it keeps today's behaviour. No speed work on the test files in this plan (#69, #57, #58 cover it).
- Plan 5, rejected: a project answer `pipeline.fullPaths` (a list of regular expressions). It needs constant upkeep and is soon forgotten.
- Plan 5, 1B: the test and verify steps run only scoped tests (the changed files and the tests that read them). The full unit suite runs once, at the end, on the final tree: in "to PR" mode in ship, after the merge of the base and before the push; in "stop at verify" and "full" mode at the end of the last step. A green run is reused when `suite-mark.mjs check full` exits 0, also after a merge that brought commits.
- Plan 5, 2A: when the full suite fails only in test files that the change does not touch (not in the change and not a scoped test of it), only those files run again, one time. All pass → the suite counts as green, and the report gets one line `flaky: <file>` for each file. One fails again → the suite failed, as today. This closes the open decision about flaky failures.
- Plan 5, 3A (rule **Merge only on conflict**): finish merges the base again only when `gh pr view <n> --json mergeable` says `CONFLICTING`. `MERGEABLE` → no merge and no new checks. `UNKNOWN` → today's behaviour (merge and check).
- Plan 5, question 1 B: a changed file with no test gets no test in the test and verify steps; the final full run on the final tree (before any push or commit) covers it, so a docs-only change costs 1 full run. The fail-safes for no mark and a bad mark stay (full suite).

## Plans

1. **Suite marks** — `.plans/done/20261201-163115-suite-marks.md`. A new core script `.claude/scripts/suite-mark.mjs` records the content of the changed files after a green full run and checks them before the next one. The test step wraps each full command in `start` and `record`; the verify regression gate, the plan's verification commands, the decision-sheet test gate and ship (after an "Already up to date" merge) skip a suite whose files did not change. No new project answer.
2. **Smart re-runs** — `.plans/done/20261205-220702-smart-re-runs.md` (built; owner answers Q1 A and Q2 A, 2026-12-06). A new project answer `pipeline.e2ePaths` lists the paths that the end-to-end suite covers (for an API: controller, DTO, guard, repository, entity, migration); `suite-mark.mjs covers e2e` matches the files changed since the last green end-to-end run against it, and verify and ship skip the full end-to-end suite when none matches. After a merge that brought commits, ship runs a refresh command when the project has one (`stack.commands.refresh`: a build output such as `dist/`, submodules), then the type check, the lint, the scoped tests of the files that both sides changed and the unit suite; the full end-to-end suite only when `covers e2e` finds a listed path.

3. **Handoff pilot** — `.plans/done/20261204-001650-handoff-pilot.md` (done 2026-12-06: the dry run and 6 pilot runs; result under "Findings of the handoff pilot": arm B). Measures on 6 real runs (3 in an API repo, 3 in a web repo) whether verify and ship cost less from a compacted session or from a fresh session with a handoff file, against today's single session, with the same review findings. It changes no default; the result decides a later template plan.

4. **Handoff default** — `.plans/done/20261206-151536-handoff-default.md` (ticket #55; built). Verify and ship start in a fresh session with `--start-at` and `--handoff` (arm B of the pilot); the test step writes the handoff file, verify updates it. The same plan removes the pilot-only parts (see Decisions 2026-12-06). It runs after plan 2: both change the `skill-4-verify` and `skill-5-ship` templates.

5. **Unit-suite re-runs** — `.plans/done/20261207-093511-unit-suite-reruns.md` (ticket #73, sprint pipeline-speed; owner answers 1B, 2A and 3A of 2026-12-07). Run d614df24 (#55) spent about 4.5 of 5 h waiting for full test runs, and a "to PR" run in an API project with Jest ran the full suite 5 times for a change of 3 Markdown files. The test and verify steps run only the scoped tests that `suite-mark.mjs scope full` picks; the full unit suite runs once at the end on the final tree (ship in "to PR" mode), and `check full` exit 0 reuses it; a full run that fails only in untouched test files reruns those files alone (`suite-mark.mjs flaky full`); finish merges the base only when the PR is `CONFLICTING`. No new project answer. Goal: 1 full unit-suite run per run.

## Open decisions

- Plan 4, optional later test: Codex gets the decisions of the handoff file, so it stops raising items that the plan decided.

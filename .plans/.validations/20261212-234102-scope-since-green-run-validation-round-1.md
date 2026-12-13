# Validation round 1: 20261212-234102-scope-since-green-run

- Claude (plan-validator): ON — APPROVE WITH CHANGES (3 blocking, 10 non-blocking)
- Codex (validate-plan): ON — NEEDS REWORK (4 blocking)
- Regressions from the previous round: none (first round)

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B3, Codex B1 | `git grep` in How to verify (and in Breaking changes, Tests) has no headless allow rule | VALID | `.claude/settings.json` allows `Bash(grep *)` and specific git subcommands, no `git grep` | How to verify uses `grep -n -F -e …`; the Breaking changes note uses `grep -rn`; the Tests note was rewritten |
| F2 | Codex B2 | `onlyTests()` accepts a deleted end-to-end file that is test-shaped | VALID | plan step 1 used `testShaped()` for deleted paths; `isUnitTestPath()` (template `suite-mark.mjs`) checks the e2e name part and `pipeline.e2ePaths` and not the disk | step 1: `isUnitTestPath()` for every path, also deleted; Contracts; Tests add a deleted e2e file by name part and by `pipeline.e2ePaths` |
| F3 | Codex B3 | Tests only does not say what happens when "Test (one file)" is not available | VALID | `unit-suite.md` Scoped gate item 3 falls back for that case | step 4: the condition includes "Test (one file)" is available; else the next bullet (the full run); the rendered-text test checks the phrase |
| F4 | Codex B4, Claude N4 | A failed Tests only run leaves the mark; Covers or Tests only can skip the next Final run | VALID | `unit-suite.md` Covers condition reads only `full run failed — fix round`, which only the Flaky rule writes | step 4: a failure writes `<gate>: tests only failed — fix round`; Covers and Tests only check it; the Fix round runs without both; Reference deviation added |
| F5 | Claude B1 | The default render has a version bump, so the planned assertion `--base origin/<base> --report <report>` fails there | VALID | `test/bootstrap-project-check-slots.test.mjs`: `bootstrapRepo()` default has `package.json`; the version-bump test has `def` and `noBump` | Tests: form-neutral parts in the order tests; exact forms in the version-bump test |
| F6 | Claude B2 | The inline `@@CHANGELOG_VERSION_FILE@@` renders as `--version-file ` with no bump; the count of scope/flaky lines (2) changes | VALID | template `unit-suite.md` uses `@@IF HAS_VERSION_BUMP@@` blocks for every suite-mark command; `check-slots.test.mjs` `assert.equal(scoped.length, 2, …)` | step 4: two `@@IF`/`@@IFNOT` blocks; Tests: the count becomes 3; Affected files names it |
| F7 | Claude N1 | `--only` would be accepted by start, record, check, covers | VALID | `parseArgs()` `names` map is shared | step 1: usage error outside `scope`; Tests: a case for it |
| F8 | Claude N2 | With a mark, a bad `--base` exits 0 | VALID | header says a bad base is exit 2; `covers full` always runs `git merge-base` | step 1: `git merge-base` first in every mode; Contracts; Tests: a case |
| F9 | Claude N3 | The `main()` comment "scope and flaky take no --report" becomes false | VALID | template `suite-mark.mjs` `main()` | step 1 names the comment |
| F10 | Claude N5 | Suite cut "Tests only did not run" is unclear after exit 1 or 2 | VALID | — | step 4: "did not apply (its condition was false, or it exited 1 or 2)"; test text changed |
| F11 | Claude N6 | A merge of the base after the mark counts the merged files (unlike today's merge-base mode); not pinned | VALID | self-test `scope full: the files that a merge of the base brought are not in the change` | Context sentence; step 4 adds one skill sentence; Tests: a case |
| F12 | Claude N7 | No case for a version-only raise after the mark in `--only tests` | VALID | — | Tests: a case |
| F13 | Claude N8 | Context should say why the fast lane and the Codex test skill need no edit | VALID | `phase-fast.md` items 3 and the regression gate; Codex `pipeline-test/SKILL.md` | Context bullet |
| F14 | Claude N9 | The rendered Commands row for `scope` keeps the old usage | INVALID (no change) | the row names the base form; the allow rule `Bash(node .claude/scripts/suite-mark.mjs *)` matches the new flags; `test/bootstrap-project-pipeline-skill.test.mjs` pins the row text | none |
| F15 | Claude N10 | Tests only runs any test-shaped file, also one the runner never runs | INVALID (no change) | the Scoped gate does the same today with `isUnitTestPath()`; "Test (one file)" with a file the runner does not run fails visibly, it does not pass by mistake | none |

Found by one validator only: Codex F2, F3; Claude F5, F6, F7, F8, F9, F10, F11, F12, F13. Both: F1, F4.

## Validation response

- Applied: F1–F13 to `.plans/20261212-234102-scope-since-green-run.md` (Contracts, Reference implementation deviations, Context, Affected files, Breaking changes, Steps 1 and 4, Tests, How to verify).
- Extra fix found while applying F4: the planned Fix round text would have dropped the phrase `without the **Covers** bullet` that `test/bootstrap-project-check-slots.test.mjs` pins; step 4 keeps the phrase and adds the Tests only bullet after it.
- Rejected: F14, F15 (reasons above).
- Owner decisions: none.
- Lane check: `full (off: pipeline.fastLane is not set)`, unchanged.
- Next: round 2 (accepted blocking fixes in this round).

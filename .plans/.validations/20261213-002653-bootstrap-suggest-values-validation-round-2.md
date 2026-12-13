# Validation round 2 — 20261213-002653-bootstrap-suggest-values

- Claude: ON (`-validation-claude-2.md`, NEEDS REWORK; confirms the round-1 fixes F1, F2, F3, F5, F6, F9, F11, F12, F13, F15, F16, F17 landed)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 (step a): none found by the validators or by the diff review; the round-1 fresh-setup flow (F9) was incomplete, handled as G1 below.
- Raised before: 0

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| G1 | `--take` on a new or adopted setup writes rendered files before the Step 2 diff; 13a order conflicts with `SKILL.md` Step 1 | both | VALID (`render.mjs` setValues writes missing files; `renderHash` set only by `--apply`) | answers-only `--take`/`--decline` when no `renderHash` (Deviations, step 9, step 11); 13a order: check → --gaps → summary → take; fresh-setup test checks no file is added |
| G2 | Rollback can destroy hand-merged text; no re-check before `--take` | Claude (Codex should-fix) | VALID (`--apply` writes the whole render) | 13b: `--gaps` again, stop on difference; 13c: `--apply` only the `written` paths, hand-merged lines removed by hand |
| G3 | Baseline order (before `--take`), and fresh setup has no test line for a baseline | both | VALID | 13b baseline after the apply and before `--take`; 13a baseline after Step 4 with shards 1 |
| G4 | unitPaths miss future top-level folders | Codex | VALID (`suite-mark.mjs covers full` matches only listed patterns) | step 5: one negative-lookahead pattern that covers every path except the left-out ones; tests for a new folder |
| G5 | Managed `<workers>` mark counted as a fixed limit | Codex | VALID (the plan's own test case) | step 1/3: a flag with the `<workers>` value is the managed mark |
| G6 | Extra arguments after the script name lost (`pnpm test -- --ci`, `pnpm test -- <file>`) | Claude | VALID | step 3; test |
| G7 | Runners outside the table get the wrong reason; bun | Claude | VALID | step 3 new reason; test |
| G8 | `--config <file>` limit ignored | Claude | VALID | step 3; test |
| G9 | package-lock.json changes with each version raise | Claude | VALID (`checklist.md:84`) | step 5 effect note; test |
| G10 | CLI test setup keeps example values; helper test script | Claude | VALID (`bootstrap.example.json` unitPaths/e2ePaths/shards; `bootstrap-project-helpers.mjs` `bootstrapRepo()`) | setup paragraph in End-to-end tests |
| G11 | Backticked symbols in Affected files count as paths for the lane check | Claude | VALID (skill-1-plan template note) | backticks removed |
| G12 | Test file count pattern differs from suite-mark | Claude | VALID (`suite-mark.mjs` TEST_FILE_RE, TEST_EXT_RE) | step 6 uses the same expressions |
| G13 | Nits: reply line item number and example table; --take before --decline; Node 20.10; non-text command | Claude | VALID | step 12, 13b, step 1, step 3, step 10 (`gaps: []` on error) |
| G14 | Measured facts about other local projects not verifiable | Codex | PARTIALLY VALID | Context line says who measured it and that no step depends on it |

## Validation response

All blocking findings of both validators are valid and fixed in the plan. No finding needs an owner decision.

## Final edits check

Read the full diff `pre-round-2` → plan. Checks:
- Citations: no `:line` citations added; symbols `TEST_FILE_RE`, `TEST_EXT_RE` (suite-mark.mjs), `renderHash`, `bootstrapRepo()` verified.
- Cross-references: step numbers unchanged (1–16); "Step 2.3" still names the `--apply` item of `SKILL.md` Step 2; the Goal example order (apply → baseline → --gaps → --take → proof) matches step 13b/13c.
- Propagation: the unit paths change reached the Goal example, step 5, the Unit tests; answers-only `--take` reached Deviations, step 9, step 11, step 13a and the fresh-setup test; the managed mark reached step 1/3 and the existing test case.
- Fix made in this check: the fresh-setup test wording ("no other file exists") replaced by a `git status` check, since the fresh repo already has files.
- Unresolved: none.

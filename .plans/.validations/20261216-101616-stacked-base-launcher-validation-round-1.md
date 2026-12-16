# Validation round 1: 20261216-101616-stacked-base-launcher.md

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: none (first round of the run, no diff)

## Findings

| ID | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The `--status`/`--cleanup` and plan-lanes tests use Final base `develop`; today a bad `auto/` Base already reads as `develop` (auto-pipeline.sh `rb` rules, plan-lanes.mjs report Base read), so they pass without steps 6 and 7 | VALID | Tests use a sprint plan with Final base `sprint/demo`, done file on `origin/sprint/demo` only, then on `origin/develop` only |
| F2 | Codex (blocking) + Claude (should fix 4) | The batched suite row of `unit-suite.md` would claim a suite on `auto/<parent>` (parent D13) | VALID | S7, step 9, unit-suite.md + phase-verify.md + skill-5-ship Step 3 in Affected files, rendered-text test |
| F3 | Codex (blocking) + Claude (should fix 3) | `--stack-on=` (empty) starts a normal run | VALID | S3: `STACK_SET` tracked apart from the value; empty and twice refused; tests |
| F4 | Codex (blocking) | The manual launch does not check that the parent PR goes to the plan base (parent D6) | VALID | S4: one `gh pr list --head` check at launch (open, not a fork, same base); skips tested with a fake `gh` |
| F5 | Codex (blocking) | Final base wins also next to a normal report Base (stale or conflicting pair) | VALID | S5: the pair counts only when the Base passes `stack_problem()`; `report_landed_base()`; stale-pair tests |
| F6 | Codex (blocking) | `runBase()` does not use the `.lock` and own-branch rules of S1 | VALID | S1 and step 10 name the same rules; dashboard test covers `.lock` and own slug |
| F7 | Claude (should fix 1) | `launchRepo()` needs the test file's `git` helper; `git` is a parameter name of `chainSetup()` in the helpers file | VALID | Step 1 moves it as `runGit()` |
| F8 | Claude (should fix 2) | `usage()` prints fixed lines `2,49p`; a new header line cuts the last one | VALID | Step 3 updates the range; `--help` test |
| F9 | Claude (should fix 5) + Codex (non-blocking 3) | The parent PR lookup at ship time can give a merged or closed PR, and a gh failure is not told apart | VALID | The number comes from the launch check (S4) into `- **Stacked on**: #<n>`; S6 reads the report, no GitHub call |
| F10 | Claude (should fix 6) | Commit mode writes its PR body in `phase-document-commit.md`, with no Stacked on line | VALID | S6 and step 8 cover it |
| F11 | Claude (should fix 7) | Until child 4 the Merge button of an `auto/*` base merges into the parent branch | VALID | Context known limits; docs line warns |
| F12 | Claude (should fix 8) | plan-lanes file list of a stacked run holds the parent's files | VALID (advisory) | S5 states it is accepted |
| F13 | Claude (should fix 9) | The dashboard test uses `start`/`stop`, not `stopServer()` | VALID | Hard rules line fixed |
| F14 | Claude (edge) | `/decision-sheet` resolves a bare `auto/` base to a possibly old local branch | VALID | S7, step 9, decision-sheet SKILL.md in Affected files |
| F15 | Claude (edge) | Parent branch deleted before child 2; launch on a live parent run | VALID | Context known limits |
| F16 | Codex (non-blocking 1) | Keep the manual PR trial as evidence | VALID | Step 15 and Harness constraints |
| F17 | Codex (non-blocking 2) | The roadmap line states later behavior as current | VALID | Step 13 roadmap text says "the goal is" and names plan 1 as the launch by hand |

Found by one validator only: F1, F7, F8, F10 to F15 (Claude); F4, F5, F6, F16, F17 (Codex).

## Validation response

All 17 findings are valid and applied to the plan. No finding needed an owner decision: each one follows from a decision of the parent plan (D6, D7, D13) or from the repo code. The parent plan's child 1 line now names D6, D7 and the Stacked on line.

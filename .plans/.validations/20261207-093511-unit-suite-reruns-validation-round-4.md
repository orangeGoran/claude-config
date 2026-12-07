# Validation round 4 — 20261207-093511-unit-suite-reruns

Round 2 of this run (`--max-rounds 2`, the last round).

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-4.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-4.md`)
- Regressions from round 3 (diff pre-round-3 → pre-round-4): none. Checked: the `finish part 3` line is a `done` line in the example, step 7, the tests and step 12; the `TEST_EXT_RE` filter is in the rule, step 2 and the tests; the Final run is the first item of finish Part 4 in the decision, step 7 and the tests; the e2e wrap names `start e2e` / `record e2e` in step 4 and the tests.

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude B1 | A fix in the Final run's Fix round has no commit path and no fresh lint and type check (commit mode after `git add`; ship stops on a failure and adds no commit; finish commits only in Parts 1 and 3) | VALID (`skill-auto-pipeline/SKILL.md:19-26, 256-257`, `skill-5-ship/SKILL.md:130,139`, `skill-6-finish/SKILL.md:21,44`) | Fix round runs "Test (one file)", the type check and the lint for the touched files; commit mode runs the Final run before item 6.1; ship and finish commit `fix(<scope>): fix the final unit-suite run`; the commit rules and ship's stop rules name it; tests |
| F2 | Codex B2 | Several files in one "Test (one file)" call can leave files unrun | PARTIALLY VALID | One call stays (the `skill-3-test` Step 2 pattern today), plus the existing check of the file list or count; fewer ran → one call per file. Decision, step 4 (b), test |
| F3 | Claude S1 | `flaky full` exit 1 reasons have no order | VALID | Contracts: order `not a test file`, `unknown submodule`, `touched by the change`; the self-test case says so |
| F4 | Claude S2 | macOS `/var` → `/private/var` breaks the absolute-path cases | VALID | Contracts: `realpathSync` on both sides; tests build paths from `realpathSync(r.dir)` |
| F5 | Claude S3 | Fixtures: test files added on the branch are part of the change; "not listed" cases need an exit code | VALID | Tests: files are in the base commit unless the case says "on the branch"; each "not listed" case asserts exit 0 |
| F6 | Claude S4 | The start-line test will see 2 start lines (`start full`, `start e2e`) | VALID | Breaking changes corrected |
| F7 | Claude S5 | `skill-3-test` "count not 0", the red flag for 0 tests, and Step 2 item 4 "Step 3 runs the full suites." | VALID | Step 5: a 0-file gate runs nothing and says so; the two rules apply only to a command that ran; the item 4 sentence changes |
| F8 | Claude S6 | `skill-6-finish` line 10 and `AGENTS.md.tmpl` line 72 say finish always merges | VALID | Step 7, Affected files (`AGENTS.md.tmpl`), step 12 (root `AGENTS.md` Workflow line via upgrade) |
| F9 | Claude S7 | A change of only e2e specs or snapshots always falls back to a full run | VALID | Written as a known limit, tied to the open owner question |
| F10 | Codex S1 | The first upgraded run check must stay open | VALID, already in the plan | No change (Harness constraints and step 12 keep it open) |
| F11 | Claude S8 | The open owner question is fine as written | — | No change |

Only Claude found: F3–F9. Only Codex found: F2, F10. Both: F1.

## Validation response

All blocking findings applied (F2 as a check on top of the existing one-call pattern). The owner question (a changed file with no test in the test and verify steps) stays open in the plan.

## Final edits check

Read each hunk of `diff -u pre-round-4 → plan`:

- Citations: `skill-auto-pipeline/SKILL.md` lines 19–26 (commit rules) and 256–257 (items 6.1, 6.2), `skill-5-ship/SKILL.md` 130 and 139 (stop rules), `skill-6-finish/SKILL.md` 10 and 49–51 (intro, Resume), `AGENTS.md.tmpl` 72, `skill-3-test/SKILL.md` 104, 171, 182 were opened in this round.
- Cross-references: step numbers 0–12 and 5a are unchanged; "step 12" still points at the Open points step.
- Propagation: the fix commit is in the decision, step 4 (Fix round and item 6), step 6 (ship stop rules), step 7 (finish Part 4), Affected files (fixes made in this check: the `skill-auto-pipeline`, `skill-5-ship` and `skill-6-finish` lines of Affected files now name the commit rules, the stop rules and the Part 4 item) and the tests. The `AGENTS.md.tmpl` change is in step 7, Affected files and step 12.
- Unresolved problems: none.

**Validation round:** 1

## Plan validation: 20261212-234102-scope-since-green-run.md

**Verdict:** APPROVE WITH CHANGES

The script design is correct. It mirrors `covers full` closely, and the self-test cases do what the plan says they do (I traced each one against `changedEntries()`, `testsOf()` and the `scopeRepo()` fixture). Three blocking gaps remain. (1) As written, the rendered-text assertions fail on the default render, which has a version bump. (2) The inline `--version-file @@CHANGELOG_VERSION_FILE@@` text renders badly in a repo with no version bump, and an existing count assertion breaks. (3) The How-to-verify `git grep` command has no allow rule.

### Blocking issues

- [Tests / discrepancy] The planned render assertions look for strings that the default render does not contain. The default `bootstrapRepo()` has a version bump: `test/bootstrap-project-check-slots.test.mjs:171` asserts `l.includes('--version-file package.json') === (r === def.repo)`. The Scoped gate order test reads `pipelineOf(def.repo)` (`:193`, `:199-200`), and the Final run order test loops over `def.repo` and `noSheet.repo` (`:242`; `noSheet` only turns off the decision-sheet module, so it has the bump too). After steps 3 and 4, those renders contain `--base origin/<base> --version-file package.json --report <report>`, not `--base origin/<base> --report <report>`. So these assertions fail even when the steps are done right: Tests bullet 1 (`--base origin/<base> --report <report>`) and Tests bullet 2 (`scope full --base origin/<base> --report <report> --only tests`). Fix: in those tests, assert the bump form (`--version-file package.json --report <report>` and `... --version-file package.json --report <report> --only tests`). Assert the plain form in a render with `p.changelog.versionFile = ''`, in the `noBump` render of the test at `:147-182`.
- [Template correctness / tests] Step 4 puts the version file inline in prose: "(with `--version-file @@CHANGELOG_VERSION_FILE@@` in the version-bump variant, before `--report`)". In a project with no version bump, the placeholder renders as an empty string (`skills/bootstrap-project/scripts/render.mjs:1098` `CHANGELOG_VERSION_FILE: clVersionFile`, `:1114` `HAS_VERSION_BUMP: Boolean(clVersionFile)`). That project then gets the broken text "`--version-file ` in the version-bump variant". Every other suite-mark command in the file uses `@@IF HAS_VERSION_BUMP@@` / `@@IFNOT HAS_VERSION_BUMP@@` blocks with one command line each (`unit-suite.md:15-20`, `:31-36`, `:44-49`, `:52-57`). Fix: put the Tests only command in the same two blocks, as its own backtick lines. Then the existing assertion `test/bootstrap-project-check-slots.test.mjs:169-171` counts 3 lines, not 2 (it counts lines that start with a backtick and match `suite-mark\.mjs (scope|flaky) full`), so the plan must update that count to 3. Also add a check like the Covers check at `:172-177`: exactly one `scope full ... --only tests` line in the Final run, with `--version-file package.json --report <report> --only tests` only in the bump render. Neither change is in **Tests** or step 8.
- [How to verify / permissions] `git grep -n "scope full --base origin/<base> --report <report>" -- skills/...` has no allow rule for a headless run. `.claude/settings.json:4-54` allows only named git subcommands (status, diff, log, show, ls-files, merge-base, ...), with no `git grep`. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:81`) and the fixed rules of `write_run_settings()` (`:451-460`) have none either. The run stops as BLOCKED at that command. Fix: use `grep -n "scope full --base origin/<base> --report <report>" skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md` (`Bash(grep *)`, settings.json:25). The same applies to the `git grep` instructions in Breaking changes and in Tests bullet 4: use `grep -rn`.

### Non-blocking concerns

- [Script / parse] Step 1 adds `'--only': 'only'` to `names` (`suite-mark.mjs:521`). The parser then also accepts `--only tests` for `start`, `record`, `check` and `covers`, because the checks at `:533-538` never look at `opts.only`. Suggestion: reject `--only` for every command except `scope` (usage, exit 2), and add one usage-case line to the self-test (for example `coversFull(r, '--only', 'tests')` gives exit 2).
- [Script / bad base] With a mark, `scopedTests(..., mark)` never calls `git merge-base`, so `scope full --base no-such-ref --report R` exits 0. The header says that a bad base is exit 2 (`suite-mark.mjs:37-38`), and `covers full` always reads the merge base "so a bad base is always exit 2" (`:605-606`). Suggestion: also run `git merge-base HEAD <base>` in the mark branch, and add a self-test line.
- [Script / comment] Step 1 updates the header line `:43`, but the comment in `main()` at `:557` ("scope and flaky take no --report: only the other commands have a mark") also becomes false. Name it in step 1.
- [Skill text / Fix round] A failed **Tests only** run goes "→ the **Fix round**". But the Fix round is defined as "a failed Final run that the Flaky rule did not make green" (`unit-suite.md:59`). Only the Flaky rule writes the `full run failed — fix round` line (`:51`) that turns Covers off. So after a Tests only failure, the next Final run can use **Covers** again, and Covers can skip the suite. Say what applies: either write the `<gate>: full run failed — fix round` line for a Tests only failure too, or state that the Fix round's next Final run may use Covers and Tests only again.
- [Skill text / Suite cut] "and **Tests only** did not run" is not clear for exit 1 or 2 (the command ran but no tests ran). Suggestion: "and **Tests only** did not end the run (it exited 1 or 2, or did not apply)". The pinned text `**Covers** did not skip` (`check-slots.test.mjs:278`) stays inside, so this is safe.
- [Behaviour change not pinned] In mark mode, the files that a later merge of the base brings count as changed, because `changedEntries()` compares against `mark.base` (`suite-mark.mjs:227-232`). In merge-base mode they do not count (self-test `scope full: the files that a merge of the base brought are not in the change`, `suite-mark.selftest.mjs:844-860`). This is the safe choice, and it matters for finish Part 1 after a Part 3 merge and for ship's Final run after the base merge. Add a self-test case: green, then a merge of a base commit that changes `src/other.js` plus `test/other.test.js`. `scope --report` then lists `test/other.test.js`, and `--only tests` exits 1 with `src/other.js`. Add one sentence to the Scoped gate text.
- [Edge case / version file] There is no case for a version-only raise of the version file after the mark. `changedEntries()` masks it through `mark.versionFile`, so `--only tests` should still exit 0. Add a case with `green(r, '--version-file', 'package.json')` followed by a version raise and a test-file edit.
- [Context completeness] The fast lane uses the same Scoped gate (`phase-fast.md:16`, `:25`) and Final run, so it gets `--report` and Tests only with no edit. The Codex `pipeline-test/SKILL.md:13` runs only in the test step, before any mark exists, so "no `--report`" is correct there. Say both in Context, so a reviewer does not flag them as forgotten.
- [Commands row] The rendered row `Suite mark: scope (pipeline runs)` (`render.mjs:669`, pinned in `test/bootstrap-project-pipeline-skill.test.mjs:180`) keeps the old usage. That is acceptable (the allow rule `SUITE_MARK_RULE`, `render.mjs:530`, matches), but the row no longer shows the full usage. Optional: leave it as it is, and record the choice in Breaking changes.
- [Edge case / runner glob] Tests only runs any path that `isUnitTestPath()` names (a test-shaped name). That includes a test-shaped file that the project's `npm test` glob never runs: Tests only then runs a file that the full suite skips. This is harmless, but say it in Context or in the Tests only bullet.

### Edge cases the plan should address

- A merge of the base after the mark (ship merge, finish Part 3 on a conflict): the merged files count as changed in mark mode. That is safe, but no test pins it.
- A version-only raise of the version file after the mark, in `--only tests` mode.
- A bad `--base` with a mark: exit 2, the same as `covers full`.
- `--only` given to a command other than `scope`: a usage error.
- A Tests only failure, then the Fix round: are Covers and Tests only allowed in the next Final run?
- A changed test-shaped file that the project's test runner does not pick up.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`changedEntries`, `readMark`, `hhmm`, `scopedTests`, `testShaped`, `isUnitTestPath`, `parseArgs`, `main`, `listPaths`, `ALWAYS_CHANGED`; self-test helpers `repo`, `run`, `green`, `expect`, `scopeRepo`, `scope`, `outLines`, `editOrders`, `ORDERS`, `REPORT`; the cited test names; checklist.md row `:21`; `run-report.mjs:598`; commit feddb42d changed only templates)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `scopedTests` is used only in `suite-mark.mjs`)
- [x] Wiring & registration matches the code (`SUITE_MARK_RULE`, `render.mjs:530`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; not applicable)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates; short text) — but see the empty version-file render
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the render assertions as written fail on the default render; the 2-line count at `:170` is not updated)
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`git grep` has no allow rule)

```
Update the plan at .plans/20261212-234102-scope-since-green-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Tests (rendered skill text), assert the version-bump form for the default renders (def and noSheet both have a version bump): the Scoped gate holds `--version-file package.json --report <report>`, and the Tests only command is `... --version-file package.json --report <report> --only tests`. Assert the plain forms (`--base origin/<base> --report <report>` and `--base origin/<base> --report <report> --only tests`) in the noBump render (`p.changelog.versionFile = ''`) of the test "the suite-mark start lines take --version-file only with a version bump". (evidence: test/bootstrap-project-check-slots.test.mjs:171, :193-200, :242)
2. In step 4, write the Tests only command as two command lines in @@IF HAS_VERSION_BUMP@@ / @@IFNOT HAS_VERSION_BUMP@@ blocks, as the Covers bullet does. Do not use the inline "(with `--version-file @@CHANGELOG_VERSION_FILE@@` in the version-bump variant)" text, which renders as "`--version-file `" in a repo with no version bump. In step 8 and Tests, update the count at check-slots.test.mjs:170 from 2 to 3 scope/flaky command lines. Add a check like the Covers check (exactly one `scope full ... --only tests` command line in the Final run; `--version-file package.json` only in the bump render). (evidence: skills/bootstrap-project/scripts/render.mjs:1098,1114; unit-suite.md:31-36; test/bootstrap-project-check-slots.test.mjs:169-177)
3. In How to verify, replace `git grep -n "..." -- <file>` with `grep -n "scope full --base origin/<base> --report <report>" skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md`. `git grep` has no allow rule. Also use `grep -rn` in place of `git grep` in Breaking changes and in Tests bullet 4. (evidence: .claude/settings.json:4-54; .claude/scripts/auto-pipeline.sh:81, :451-460)

SHOULD FIX:
1. In step 1 parseArgs, reject `--only` for every command except `scope` (exit 2 usage), and add a self-test line for it. (evidence: suite-mark.mjs:521, :533-538)
2. In step 1, with a mark, still run `git merge-base HEAD <base>`, so that a bad base exits 2 as the header says; add a self-test line. (evidence: suite-mark.mjs:37-38, :605-606)
3. In step 1, also update the main() comment "scope and flaky take no --report". (evidence: suite-mark.mjs:557)
4. In step 4, say what a Tests only failure does to the next Final run: either write the `<gate>: full run failed — fix round` line, or state that Covers and Tests only may run again. (evidence: unit-suite.md:51, :59)
5. In step 4, write the Suite cut clause as "**Tests only** did not end the run" (exit 1 or 2, or not applicable), not "did not run". (evidence: unit-suite.md:38)
6. In Context, say that the fast lane (phase-fast.md:16, :25) inherits the change with no edit, and that the Codex pipeline-test skill runs only before a mark exists. (evidence: templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md:13)

ADD THESE EDGE CASES:
- A self-test case: green, then a merge of a base commit that changes src/other.js and test/other.test.js. `scope --report` lists test/other.test.js, and `--only tests` exits 1 with src/other.js. (Mark mode differs from suite-mark.selftest.mjs:844-860.)
- A self-test case: `green(r, '--version-file', 'package.json')`, then a version-only raise plus a test-file edit. `--only tests` (with --version-file) exits 0.
- A test-shaped file that the project's test runner does not pick up: Tests only runs it alone (say so in the bullet or in Context).

Do not change anything the validation did not flag.
```

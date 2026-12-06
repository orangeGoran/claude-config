**Validation round:** 1

## Plan validation: 20261205-220702-smart-re-runs.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Breaking changes / Tests for logic changes] The CONFIG placeholder breaks a test that the plan does not list: `test/handoff-pilot.test.mjs` copies the raw template script and runs it. — `test/handoff-pilot.test.mjs:16` (`SUITE_MARK = …/templates/core/dot-claude/scripts/suite-mark.mjs`), `:49` (`copyFileSync(SUITE_MARK, …/.claude/scripts/suite-mark.mjs)`), `:90-92` (`start` and `record` must exit 0), `:197` (`check full` must exit 0); `scripts/handoff-pilot.mjs:216-224` (`suiteResults` spawns that copy). — After Step 1, the template has `const E2E_PATHS = @@E2E_PATHS@@;` and `// ==== CONFIG (@@PROJECT_NAME@@) ====`. `@@E2E_PATHS@@` is a JavaScript syntax error, so every fixture with `mark: true` fails (`start` exits 1, not 0) and the test "marks: a valid mark is valid in the attempt" (`:189-201`) gets `none` in place of `valid`. `npm test` (How to verify, last line) fails. The plan's Deviations (line 74) claim that "the bootstrap test already runs it there" and that only the plan-1 How to verify line ran the template directly; that is wrong. — Fix: add `test/handoff-pilot.test.mjs` to Affected files and Breaking changes, and add a step: the fixture writes a rendered copy (for example `renderText(readFileSync(SUITE_MARK, 'utf8'), { PROJECT_NAME: 'acme-web', E2E_PATHS: '[]' })` from `skills/bootstrap-project/scripts/render.mjs`, which is exported at `render.mjs:1008`), not the raw template. Run `node --test test/handoff-pilot.test.mjs` in How to verify.

- [Discrepancies / skill text] Ship Step 3 keeps a sentence that says the opposite of the new paragraph. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:139` ends: "Any other case (interactive, a merge that brought commits, exit 1 or 2) → run the suite as above." The plan's Step 8 adds "After a merge that brought commits" next to it (an end-to-end run is skipped when `covers e2e` exits 0) but does not change this sentence. The existing test asserts it: `test/bootstrap-project.test.mjs:2165` (`'a merge that brought commits, exit 1 or 2) → run the suite'`). — The model reads two rules for the same case: "run the suite" and "skip it when not covered". The skip that is the goal of this plan can be ignored. — Fix: in Step 8, change the "Any other case" sentence of the "Reuse of a green suite" paragraph so that a merge that brought commits points at the new paragraph (for example "After a merge that brought commits → the next paragraph. Any other case (interactive, exit 1 or 2) → run the suite as above."), and list the test at `test/bootstrap-project.test.mjs:2165` under Breaking changes and Tests as updated.

### Non-blocking concerns

- [Breaking changes] The exception sentence test is not listed. — `test/bootstrap-project.test.mjs:2161` asserts the exact text `One exception: a suite that \`suite-mark.mjs check\` reports unchanged after an "Already up to date" merge`; Step 8 (plan line 123) rewrites that sentence. — Keep that text as the first half of the new sentence, or list the test as updated.
- [Contracts / docs] The answers reference is not in Affected files. — `skills/bootstrap-project/references/contracts.md:107` lists `stack.commands.{test,testScoped,testE2e,lint,lintCheck,format,typecheck,build}` and `:133` documents `layout.lanes.{ignorePatterns,labelPatterns}`, the pattern the plan mirrors. — Add `refresh` to the `stack.commands` row and a `pipeline.e2ePaths[]` row (list of regular expression texts, empty = the suite always runs, rendered into the `suite-mark.mjs` CONFIG block).
- [Docs] `references/checklist.md:19` names the core scripts with CONFIG blocks (`auto-pipeline.sh`, `plan-lanes.mjs`, `vscode-session-copy.mjs`) and `:21` describes `suite-mark.mjs` with no CONFIG. — Step 9 updates only the "Find these yourself" table (`:75`, `:80`). Add `suite-mark.mjs` to the CONFIG row, or say "CONFIG block with `E2E_PATHS`" in its row.
- [Edge / upgrade] A later change of `pipeline.e2ePaths` does not reach a repo by itself. — `render.mjs:1274-1281` keeps the repo's CONFIG block on `--upgrade` (`keepConfig()`), and `verify.mjs:249-252` only gives a `config-drift` tip. A project that upgrades first with no answer gets `const E2E_PATHS = [];` and keeps it after it adds the answer, until `--reset-config --apply .claude/scripts/suite-mark.mjs`. — Say this in Breaking changes and in the new `checklist.md` row (as for `layout.lanes`).
- [Template gaps] The numbered list in Step 8 starts at "2." when `HAS_REFRESH` is false. — plan line 118-122. A rendered list "2., 3., 4., 5." is harmless for a model but the planned test "five items in order" (plan line 158) only holds with a refresh answer. — Use bullets, or say that the test checks four items without the answer.
- [Tests] No test covers the `catch` branch of `covers`. — `suite-mark.mjs:306-310` deletes the mark for every command except `check`. Step 2 says `covers` must keep it, but the listed cases (plan line 143) cover only "no mark" and "bad mark". — Add a case where `covers` fails inside the `try` (for example a `--report` path in a folder that is not a git repository) and the e2e mark still exists after it.
- [Tests] The `covers` self-test cases call `main()` in process; the plan does not say how they read the printed text. — `suite-mark.mjs:30-31` imports `console` from `node:console` (the same object as the global console), so `t.mock.method(console, 'log')` works. — Name the capture method in Step 3, or run the CLI with a spawn for the cases that need the printed text.
- [Consistency] Affected files says `docs/roadmap.md` will say "plan 2 is planned" (plan line 87), but Step 12 writes "is built". — Choose one (Step 12 matches the Document phase).
- [Wiring] The plan's Breaking changes item 4 (plan line 106) calls `test/bootstrap-project.test.mjs:2111-2139` "the regression-gate test" and says that it asserts the old sentence. The test asserts substrings of the "Run every command" line (`:2126-2129`) that Step 6 keeps, so it does not break. — Fix the description; no code change needed.

### Edge cases the plan should address

- "Already up to date" ship after a verify skip — verify skips the end-to-end run (the mark stays from the test step). Ship then runs `check e2e` (`skill-5-ship/SKILL.md:139`), which exits 1 because of the fixes, and the "Reuse" paragraph runs the full end-to-end suite. With about half of all merges "Already up to date" (parent plan Findings), the 14-minute run that verify skipped comes back in ship. Decide whether `covers e2e` also decides after "Already up to date" (with the same skip text), or write in the plan why it does not.
- A refresh command that changes a tracked file (a committed build output) — the "When a check changes a tracked file" rule (`skill-5-ship/SKILL.md:141-144`) then makes a follow-up commit. Say that the refresh falls under that rule.
- A refresh command that fails (for example a submodule fetch without network) — say that it is a stop like the other checks (Step 8 says "each failure a stop"; also name it in the Verification table).
- An entry in `pipeline.e2ePaths` that matches every path (for example `"."`) — `covers` then never skips. That is safe; the `checklist.md` row can warn against it.
- A merge that deletes or renames a covered file — `compare()` lists the deleted path (its entry is `null` now and not null in the mark or base), so `covers` reports it as covered. Add one self-test case with a deleted `src/orders.controller.js`.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated — they exist (`main`, `compare`, `readMark`, `parseArgs`, `listPaths`, `ALWAYS_CHANGED`, `entryOf` in `suite-mark.mjs`; `checkParams`, `buildVars`, `reList` at `render.mjs:564`, `commandRows` `:573`, `usageRows` `:583`, `allowCmds` `:593`, `SUITE_MARK_RULE` `:459`, `HAS_INSTALL` `:930`, `configBlock` `:1170`, `keepConfig` `:1230`; ship Step 2 `:76-85`, Step 3 `:130-139`; pipeline Phase 3 `:136`; roadmap line 37 quoted correctly), but the Deviations claim about who runs the template file is wrong (blocking 1)
- [x] Reference implementation mirrored, deviations justified (`plan-lanes.mjs:19,33,56`; `checkParams()` lanes rule `render.mjs:214-216`)
- [ ] Breaking changes for changed symbols listed (consumer search done) — misses `test/handoff-pilot.test.mjs` and `test/bootstrap-project.test.mjs:2161,2165`
- [x] Wiring & registration matches the code (`SUITE_MARK_RULE` in `allow` `:613` and `runExtra` `:645` matches `covers`; `allowCmds` and the `checkParams()` command check `:160` take every `stack.commands` value; the render leftover check `:1036-1037` passes for the rendered file and the directives on their own lines)
- [x] Scope stays inside the goal; no open decision is taken silently (Q1 and Q2 are written as questions; the steps follow option A)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — no endpoint
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected (`RegExp` only)
- [x] Public repo: no private data respected (`acme-api` values)
- [x] Global rules affect every project respected (bootstrap templates only; projects get it through their upgrade)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — the plan's tests are good, but one existing test breaks with no step to fix it (blocking 1)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail — they are real and can fail; `npm test` fails until blocking 1 is fixed; add `node --test test/handoff-pilot.test.mjs`

```
Update the plan at .plans/20261205-220702-smart-re-runs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add test/handoff-pilot.test.mjs to Affected files and Breaking changes, and add a step: its fixture must write a rendered suite-mark.mjs (for example renderText() from skills/bootstrap-project/scripts/render.mjs with PROJECT_NAME and E2E_PATHS '[]'), not copy the raw template, because `@@E2E_PATHS@@` is a JS syntax error and the `mark: true` fixtures and the "marks: a valid mark is valid" test then fail. Correct the Deviations sentence that says only the plan-1 How to verify line runs the template directly. Add `node --test test/handoff-pilot.test.mjs` to How to verify. (evidence: test/handoff-pilot.test.mjs:16, :49, :90-92, :197; scripts/handoff-pilot.mjs:216-224)
2. In Step 8, change the last sentence of the "Reuse of a green suite" paragraph ("Any other case (interactive, a merge that brought commits, exit 1 or 2) → run the suite as above.") so that a merge that brought commits points at the new "After a merge that brought commits" paragraph; list the test that asserts the old text as updated in Breaking changes and Tests. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:139; test/bootstrap-project.test.mjs:2165)

SHOULD FIX:
1. List test/bootstrap-project.test.mjs:2161 (exact "One exception: …" text) as updated, or keep that text as the start of the new exception sentence. (evidence: test/bootstrap-project.test.mjs:2161)
2. Add skills/bootstrap-project/references/contracts.md to Affected files: `refresh` in the stack.commands row and a new pipeline.e2ePaths[] row. (evidence: references/contracts.md:107, :133)
3. In Step 9, also update references/checklist.md:19/:21 so suite-mark.mjs is named as a script with a CONFIG block. (evidence: references/checklist.md:19, :21)
4. Say in Breaking changes and in the checklist row that a later change of pipeline.e2ePaths needs `--reset-config --apply .claude/scripts/suite-mark.mjs` (keepConfig keeps the repo block). (evidence: skills/bootstrap-project/scripts/render.mjs:1274-1281; scripts/verify.mjs:249-252)
5. In Step 8, use bullets (or say the rendered numbering) so the list without HAS_REFRESH is not "2.–5."; make the ship test check four items without the refresh answer. (evidence: plan lines 118-122, 158)
6. Add a self-test case for the covers catch branch (an error inside try keeps the e2e mark), and name how the in-process main() cases read the printed text. (evidence: suite-mark.mjs:306-310, :30-31)
7. Make Affected files and Step 12 agree on the roadmap text ("built"). (evidence: plan lines 87, 127)
8. Correct Breaking changes item 4: test/bootstrap-project.test.mjs:2126-2129 asserts substrings that Step 6 keeps; it is not "the regression-gate test" and does not break. (evidence: test/bootstrap-project.test.mjs:2111-2129)

ADD THESE EDGE CASES:
- "Already up to date" ship after a verify skip: check e2e exits 1 and the Reuse paragraph runs the full end-to-end suite again; decide whether covers e2e also decides there, or say why not.
- A refresh command that changes a tracked file falls under the "When a check changes a tracked file" rule.
- A refresh command that fails is a stop and shows in the Verification table.
- A pattern that matches every path (".") never skips; warn in the checklist row.
- A deleted or renamed covered file counts as covered; add a self-test case.

Do not change anything the validation did not flag.
```

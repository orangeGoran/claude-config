**Validation round:** 1

## Plan validation: 20261211-215548-test-line-guards.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancies / Edge cases] The rule for the file arguments does not give the output that the plan's own example and end-to-end test need. — Plan Step 2 (`.plans/20261211-215548-test-line-guards.md:113`): wrappers (`pnpm exec`, `npx`, ...) are skipped first, then "`files` = the arguments that do not start with `-` and are not a runner word". The example (`:19-21`) and the root e2e test (`:147`) expect `pnpm exec vitest run src/orders.test.ts` → `check-slot.mjs one src/orders.test.ts`. — With the rule as written, `pnpm exec` is skipped, the runner is `vitest`, and `run` is an argument that does not start with `-`, so `files` = `run src/orders.test.ts`. The plan also does not say whether the project command words (`pnpm exec vitest run`, from `bootstrap.example.json:24`) are matched before or after the wrapper skip; after the skip they can never match. The same problem gives wrong files for `npx playwright test`, `cargo test <name>`, `jest -t <sentinel>` (a quote sentinel becomes a "file"), `--reporter dot` (an option value becomes a "file"). Plan 1's `splitArgs` treats a word that is not an existing path as an option (`.plans/20261211-202116-test-line.md:36`), so the named command `check-slot.mjs one run src/orders.test.ts` runs `pnpm exec vitest run run src/orders.test.ts` (a wrong filter), and `check-slot.mjs one <test-name>` exits 2. — Fix: in Step 2, (a) match the project command words on the raw segment words (after `VAR=value` only, before the wrapper skip), and take the words after the matched prefix as the arguments; (b) for a RUNNERS hit, give each runner its subcommand words as part of the prefix (`vitest run`, `vitest watch`, `playwright test`, `cypress run`, `python -m pytest`, `go test`, `cargo test`, `bun test`, `deno test`, `dotnet test`, `npm run test…`); (c) `files` = the arguments after the prefix that are not options, not the value of a `--name value` option, and not a quote sentinel. Add unit cases: `pnpm exec vitest run src/orders.test.ts` → `one src/orders.test.ts`; `npx vitest run src/a.test.ts` → `one src/a.test.ts`; `jest -t "adds a row" src/a.test.js` → `one src/a.test.js`.

### Non-blocking concerns

- [Edge cases] An e2e runner with no "Test (end to end)" row names the wrong row. — Plan `:38` and Step 3 (`:114`): with testE2e empty, `npx playwright test` falls to the `files` or full row, so the text tells the session to run `check-slot.mjs full` (the unit suite) or `one <e2e files>` (the unit runner). The session then has no way to run its Playwright tests. — Apply the plan's own rule "No line command → pass" (`:37`) per row: a segment of kind `e2e` passes when testE2e is empty. Add a unit case.
- [Edge cases] A runner that no project row uses is blocked with a row that cannot run it. — Plan `:35` blocks every known runner (`pytest`, `go test`, `cargo test`, `rspec`, ...) in every project. In a repo whose rows run `pnpm exec vitest run`, a `pytest tests/test_a.py` in a Python subfolder is blocked and told to run `check-slot.mjs one tests/test_a.py`, which runs vitest. — Block a generic runner only when it is the runner of a project row (the first command word after the wrappers of test/testScoped/testE2e), or for `node --test` and the package-manager `test` scripts; else pass. Or write the gap down as a known limit in `references/contracts.md`.
- [Edge cases] The hook names the row with only `test` or only `testScoped` set. — Plan `:37` passes only when both are empty. With testScoped set and test empty, a bare `npm test` gets "Run the "Test (full)" row: node .claude/scripts/check-slot.mjs full", which exits 2 (missing command, `check-slot.mjs:28`). — Name the full row only when `test` is set; else name the one row, or pass.
- [Edge cases] File arguments relative to a subfolder. — `cd app && npx vitest run src/x.test.ts` gives `files` relative to `app/`, but `check-slot.mjs one` resolves paths from the repo root (plan 1 `:36`), so the named command exits 2 with `one: give at least one test file`. Prefix the files with the `cd` folder, or say in the text that the paths are from the repo root.
- [Edge cases] The block text shows the segment with quote sentinels. — Contracts `:62` quotes `<segment>`; Step 1 puts a sentinel in place of each quoted text. Say that the text shows the original words of the segment.
- [Edge cases] Wrappers and command words not covered. — `timeout 600 npm test`, `nohup`, `xargs`, `caffeinate`, `npx -y vitest` (an option of the wrapper), `./node_modules/.bin/vitest` or `/usr/local/bin/node --test` (a path as command word), `npm --prefix app test`, `pnpm -r test`, `pnpm --filter api test`, `node --run test`. Decide which of these count (basename of the command word; skip wrapper options) and add the decided cases to the unit tests.
- [Edge cases] Easy passes. — Step 2 (`:113`) passes a segment when any word is `check-slot.mjs` or ends with `/check-slot.mjs`, so `npm test check-slot.mjs` passes; a command substitution inside double quotes (`echo "$(npm test)"`) is a sentinel and passes. Require `check-slot.mjs` as the script argument of `node`, and check the text of `$(…)` inside double quotes as a segment (or name both as known limits). The model is not hostile, so this is not blocking.
- [Docs] `skills/bootstrap-project/references/checklist.md:15` says the settings.json hooks come from "(modules)". After this plan a core hook is there. Add `checklist.md:15` to Step 9.
- [Docs] `docs/roadmap.md:42` still says "plan 2 (the guards) ... not written yet", while the parent plan item 2 (`.plans/20261211-202116-test-line-parent.md:25`) names this file. Update the roadmap line now, with the plan push (Step 12 then only marks it built).
- [Breaking changes] Allow rules that the hook makes useless. — `render.mjs:690-691,717` gives every project a prefix allow rule for its raw test commands (`Bash(pnpm test*)`, `Bash(pnpm exec vitest run*)`); this repo has `Bash(npm test*)` and `Bash(node --test*)` (`.claude/settings.json:40-41`). After the hook these commands are allowed by permissions and blocked by the hook. Not wrong, but the plan should say that the rules stay on purpose (or drop the test rows from `allowCmds`), so a reviewer does not flag it.
- [Reference implementation] Top folder from `git rev-parse`. — Step 3 (`:114`) spawns `git rev-parse --show-toplevel` on every Bash call (as `big-file-guard.mjs:85-90`, which runs only on Read of big files). The hook gets `CLAUDE_PROJECT_DIR` in its env; using it first (then git, then cwd) saves one process per Bash call. A cwd in a submodule or another repo then also reads the project's own `bootstrap.json`.
- [Tests] Spawning `node --test` from a root test. — The rendered self-test run of `test/test-line-guard.test.mjs` (`:144`) must delete `NODE_TEST_CONTEXT` from the child env, as `test/bootstrap-project.test.mjs:532-534` does; else the child reports to the parent runner and the assertion on the exit code can be wrong. Add this to the Harness constraints.
- [Not verified] The owner switch. — Plan `:39` says `env` of `.claude/settings.local.json` reaches the hook process. That Claude Code passes settings `env` to hook processes is not verified within this review; the owner check of Step 13 proves it.
- [Not verified] Other shell tools. — The matcher is `Bash` only. When the Claude Code version has another tool that runs shell commands (for example a monitor tool), a test runner started there passes. Not verified here.
- [Scope] Step 8, last sentence (`:119`), changes "each other Codex skill that runs a test row (for example `pipeline-test` and `pipeline-implement` when plan 8b merged first)". Today `templates/modules/codex/dot-codex/skills/` holds only `validate-implementation` and `validate-plan`. The step is conditional and has no test; say that the root test asserts the sentence in every Codex skill that the grep lists, or drop the condition.

### Edge cases the plan should address

- `pnpm exec vitest run <file>` and `npx vitest run <file>` — the subcommand `run` must not become a file argument (see blocking item).
- `playwright test` / `cypress run` with testE2e empty — pass, do not name the full row.
- testScoped set, test empty, bare `npm test` — do not name a row that exits 2.
- `cd sub && <runner> <relative file>` — the named command must use paths from the repo root.
- `jest -t "name"` and `--reporter dot` — a quote sentinel or an option value is not a file.
- A runner of another language than the project rows (`pytest` in a vitest repo) — pass or say it is a known limit.
- `timeout 600 npm test`, `npx -y vitest`, `./node_modules/.bin/jest`, `npm --prefix app test`, `pnpm --filter api test` — decide and test.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`render.mjs` `buildVars` `:613`, `usageRows` `:660-679`, `allow` `:697-723`, `hooks` `:736-742`, `SETTINGS_HOOKS` `:989`; `big-file-guard.mjs` `readStdin` export `:218`, `run`/`message`/`decide`; `check-slot.mjs` `suiteCommand` export `:89`, `SUITES` `:65` without `one` today, plan 1 Step 1 adds it; main guards in `check-slot.mjs:599` and `run-report.mjs:1020`, so the imports start nothing; `workflow-guard.sh` `SHELL_LINE`/`HEREDOC` `:57-58`; `test/bootstrap-project-helpers.mjs` `bootstrapRepo` `:25`, `readF` `:16`; template `plan-validator.md:48` check 4, Codex `validate-plan/SKILL.md:55` item 4, `validate-implementation/SKILL.md:190` sentence, Codex `test-review/SKILL.md:20` Limits; `AGENTS.md.tmpl:99` "the big-file-guard row")
- [ ] Reference implementation mirrored, deviations justified (mirrors `big-file-guard.mjs`; the file-argument rule is underspecified, see blocking item)
- [x] Breaking changes for changed symbols listed (consumer search done: no test asserts the project settings `hooks` shape; `test/big-file-guard.test.mjs` and `test/compact-hooks.test.mjs` assert only the run overlay; `test/bootstrap-project.test.mjs:523-550` asserts rows by inclusion, so a new row breaks nothing)
- [x] Wiring & registration matches the code (`hooks.PreToolUse` shape matches `render.mjs:738`; core scripts folder copied as a whole; row and rule next to the big-file-guard row and rule)
- [x] Scope stays inside the goal; no open decision is taken silently (no `apps/dashboard/` file; the sandbox question goes to the owner; the open decision "taking turns" is not touched)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (template only; root CLAUDE.md not touched)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (template self-test + root `test/test-line-guard.test.mjs`, which the `npm test` glob `test/*.test.mjs` in `package.json` picks up)
- [ ] Docs: current state only respected (`checklist.md:15` "hooks (modules)" and `docs/roadmap.md:42` stay wrong)
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test …` → `Bash(node --test*)` `.claude/settings.json:41`; `node .claude/scripts/changelog-validate.mjs --base origin/main` → `:49`; `node .claude/scripts/check-slot.mjs full` → `:38`; no deny rule matches; this repo's copies get the hook only with the owner's upgrade, so the bare `node --test` commands still run during the run)

```
Update the plan at .plans/20261211-215548-test-line-guards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define the file arguments so the example and the e2e test can pass: match the project command words on the raw segment words (after VAR=value only, before the wrapper skip) and take the words after that prefix; for a RUNNERS hit, include the runner's subcommand words in the prefix (vitest run, vitest watch, playwright test, cypress run, python -m pytest, go test, cargo test, bun test, deno test, dotnet test, npm run test…); files = the words after the prefix that are not options, not the value of a "--name value" option and not a quote sentinel. Add unit cases: "pnpm exec vitest run src/orders.test.ts" → "one src/orders.test.ts"; "npx vitest run src/a.test.ts" → "one src/a.test.ts"; 'jest -t "adds a row" src/a.test.js' → "one src/a.test.js". (evidence: plan Step 2 line 113 vs. example lines 19-21 and the e2e test line 147; bootstrap.example.json:24; plan 1 splitArgs, .plans/20261211-202116-test-line.md:36)

SHOULD FIX:
1. A segment of kind e2e (playwright test, cypress run, the testE2e words) passes when testE2e is empty; add a unit case. (evidence: plan lines 37-38, Step 3 line 114)
2. Name the "Test (full)" row only when stack.commands.test is set; with only testScoped set and no files, pass (or name the one row). (evidence: plan line 37; check-slot.mjs:28 exits 2 on a missing command)
3. Decide what happens to a runner that no project row uses (pytest in a vitest repo): pass it, or write it down in references/contracts.md as a known limit. (evidence: plan line 35)
4. After "cd <dir> &&", give the files from the repo root in the block text, or say in the text that paths are from the repo root. (evidence: plan 1 line 36, paths relative to the repo root)
5. Say that the block text shows the original words of the segment, not the quote sentinels. (evidence: plan lines 62 and 112)
6. Add checklist.md:15 ("hooks (modules)") to Step 9: the settings hooks now also come from the core. (evidence: skills/bootstrap-project/references/checklist.md:15)
7. Update docs/roadmap.md:42 now ("plan 2 ... not written yet" is already wrong). (evidence: docs/roadmap.md:42, parent plan line 25)
8. Use CLAUDE_PROJECT_DIR first for the top folder (then git rev-parse, then cwd), to save one process per Bash call. (evidence: big-file-guard.mjs:85-90, plan Step 3 line 114)
9. In the Harness constraints, say that the root test deletes NODE_TEST_CONTEXT before it spawns node --test of the rendered self-test. (evidence: test/bootstrap-project.test.mjs:532-534)
10. Say in Breaking changes that the raw test-command allow rules stay on purpose (or drop the test rows from allowCmds). (evidence: render.mjs:690-691,717; .claude/settings.json:40-41)
11. Step 8: make the root test assert the Limits sentence in every Codex skill that the grep lists, or drop the "when plan 8b merged first" condition. (evidence: plan line 119; templates/modules/codex/dot-codex/skills/ holds only validate-implementation and validate-plan)

ADD THESE EDGE CASES:
- "timeout 600 npm test", "npx -y vitest", "./node_modules/.bin/jest", "/usr/local/bin/node --test x.test.mjs", "npm --prefix app test", "pnpm --filter api test", "node --run test": decide and test.
- "npm test check-slot.mjs" must not pass (check-slot.mjs only as the script of node); 'echo "$(npm test)"': check it or name it as a known limit.
- Note that the CHECK_SLOT_GUARD=0 switch through settings env is proven only by the owner check of Step 13.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

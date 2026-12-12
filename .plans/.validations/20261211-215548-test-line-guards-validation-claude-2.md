**Validation round:** 2

## Plan validation: 20261211-215548-test-line-guards.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round-1 rewrite (shell word tokenizer, project prefixes before the wrapper skip, the real check-slot call exemption, rows that exist, the safe file list or the `<file>` placeholder), checked across Decisions, Contracts, Steps 1–3 and Tests. Settled round-1 items (F1–F17) are not raised again unless there is new evidence.

### Blocking issues

- [Discrepancy / order of rules] The project prefixes are matched before the fixed self-test exemption, so a project whose testScoped starts with `node --test` blocks its own fixed self-test rows. — Plan line 36 ("First, the project test commands … are matched as word prefixes … before any wrapper skip") and Step 2, line 116 (order: "skip `VAR=value` words; match the project command prefixes of `rows`; skip the wrappers …; return null for a real `check-slot.mjs` call … and for exactly `node --test .claude/scripts/<name>.selftest.mjs`; match `RUNNERS`"). This repo's own answers have `"testScoped": "node --test <file>"` (`.claude/bootstrap.json:100`), and plan 1 Step 14 sets `node --test --test-concurrency=<workers> <file>`. Cut at the first mark word, that gives the project prefix `node --test`. — This matches `node --test .claude/scripts/run-usage.selftest.mjs` (and every other fixed row of `render.mjs:661-679`) before the exemption, so the hook blocks it. That breaks Decisions line 37 ("a fixed self-test row … passes") and Breaking changes line 110 ("Fixed self-test rows … pass"). After the owner's upgrade, every run of this repo whose How to verify uses a fixed self-test row gets blocked. The unit tests do not catch it: all of them use pnpm answers (line 135), and so does the root test (`references/bootstrap.example.json:23-24`). — Fix: in Decisions line 36/37 and Step 2, check the two pass rules (a real `check-slot.mjs` call, a fixed self-test row) first, after the `VAR=value` skip and before the project prefixes. Add a unit case: testScoped `node --test <file>` → `node --test .claude/scripts/check-slot.selftest.mjs` passes, and `node --test src/a.test.mjs` is still blocked with `one src/a.test.mjs`.

- [Tests vs Steps] The root-test loop expects the Step 8 Limits sentence in every Codex skill that names "Test (one file)", but Steps 7 and 8 give that sentence to only some of them. — Tests line 154 ("every rendered `.codex/skills/*/SKILL.md` that names "Test (one file)" holds the Limits sentence of Step 8"). Step 7 (line 121) adds text that names "Test (one file)" to the Codex `validate-plan/SKILL.md`. Step 8 (line 122) gives `validate-implementation/SKILL.md` a different sentence ("Never run a test runner bare … every test run goes through the test line"), not the Limits sentence "Run tests only through the test rows of AGENTS.md, Commands (`check-slot.mjs`); never a bare test runner." Its grep then adds the Limits sentence only to "each other Codex skill". — As written, the loop fails on `validate-plan` and `validate-implementation`, or the implementer quietly changes either the skills or the test. — Fix: pick one of these. (a) The loop checks only skills that run a test row (an explicit list: `validate-implementation`, `test-review`, plus the grep hits of Step 8 other than `validate-plan`), and each of them gets the Limits sentence, `validate-implementation` too. (b) The loop asserts the same sentence that Step 8 gives each skill. Say in Step 8 whether `validate-implementation` also gets the Limits sentence.

- [Tests: expected result does not follow from the rules] The root end-to-end case expects `check-slot.mjs one src/orders.test.ts`, but the rendered repo has no `src/orders.test.ts`. — Tests line 153. `bootstrapRepo()` (`test/bootstrap-project-helpers.mjs:25-35`) writes only `package.json` and `.claude/bootstrap.json`, then renders. Decisions line 39 copies files only when "the words … are all paths that exist relative to the repo root". — The hook prints `one <file>`, and the assertion fails. — Fix: in Tests line 153, first create `src/orders.test.ts` in the rendered repo. Or assert the `<file>` text for a missing file, and add a second input whose file exists.

### Non-blocking concerns

- [Rules gap] "The files in the text" does not say that at least one path is needed. — Line 39 ("the words after the matched prefix that do not start with `-` are all paths that exist"). With no words (`node --test`, `npm test`), "all" is true for an empty list, so a literal implementation prints `check-slot.mjs one ` with nothing after it. Plan 1 exits 2 for that (`one: give at least one test file`). The unit case on line 137 expects `<file>`. — Add "and there is at least one such path" to line 39 and to Step 2 (`files` = null when the list is empty).

- [Rules gap] The session folder is not the repo root. — Line 39 checks paths "relative to the repo root" and drops files only after a `cd`/`pushd` in the same command. Claude Code's Bash keeps its folder across calls, and the hook input `cwd` shows it. A `node --test a.test.mjs` sent from `<root>/app` then copies a wrong or missing path. — Check the paths relative to the input `cwd` and write them relative to the root. Or treat an input `cwd` other than the root like `afterCd`. Add a unit case.

- [Reference deviation, easy bypass] The shell keywords are not skipped. — The wrapper list on line 36 has `time` and `command` but not `if`, `then`, `else`, `elif`, `do`, `while`, `until` and `!`. `workflow-guard.sh:108` (`LEAD`) skips them, and the plan names CLASSIFY as its reference (line 72). With the plan as written, `for f in src/a.test.mjs; do node --test "$f"; done` and `if npm test; then echo ok; fi` pass. A session writes such loops often. — Add the `LEAD` words to the skip list, plus `exec`, `nohup`, `xargs` and `sudo` (or say why they are left out), and add a unit case.

- [Reference deviation] Redirections with `&` are split as background `&`. — Step 1 (line 115) splits on `&`. `workflow-guard.sh:88` first turns `2>&1`, `>&2` and `&>file` into one word. Without that, `node --test src/a.test.mjs 2>&1` gives the words `src/a.test.mjs`, `2>`, so the file list is lost and the text falls back to `<file>`. Redirection words (`>`, `out.txt`) also make the list unsafe. — Port the redirection rule and drop redirection words before the file check.

- [Bypass] The check-slot exemption accepts `node --test .claude/scripts/check-slot.mjs src/a.test.mjs`. — Line 37 and Step 2 exempt any `node` command whose first non-option argument ends with `check-slot.mjs`. With `--test`, node runs both files, and the second one runs outside the line. — Exempt only when `node` has no `--test` option.

- [Rules gap] Overlapping prefixes have no order. — Decisions line 36 lists `vitest run` before `vitest`, and the unit case `npx -y vitest run src/orders.test.ts` → `one src/orders.test.ts` (line 137) needs that order. The project prefixes can overlap too (test `pnpm test`, testScoped `pnpm test -- <file>`), and a testE2e prefix can overlap a test prefix. — State "the longest matching prefix wins" for both the project prefixes and `RUNNERS`.

- [False block] Other project rows that start with `npm run test…`. — The `RUNNERS` entries `npm run test…`, `pnpm run test…` and the others (line 36) also match a project's Lint, Type check or extra rows such as `pnpm run test:types` or `npm run test:lint`. The hook then blocks a row that AGENTS.md tells the session to run. — Let the exact project commands of the other `stack.commands` keys and of `stack.extraCommands` pass, or name the risk in Breaking changes.

- [Edge case] A project whose "Test (one file)" command is Playwright. — When testScoped is `pnpm exec playwright test <file>` and testE2e is empty, `npx playwright test` is an `e2e` hit with no e2e row, so it passes (line 38). The project's own one row would catch it. — Name this case or map it to the one row.

- [Test isolation] The env of the tests. — Unit tests (line 133) pass "an `env` object", and the root test (line 153) spawns the hook. When `npm test` runs inside a Claude session, `process.env` holds `CLAUDE_PROJECT_DIR` (this repo) and maybe `CHECK_SLOT_GUARD=0` (the owner switch, line 40). A test that spreads `process.env` then reads this repo's answers or gets exit 0. — Say that the unit env objects are built new (not copied from `process.env`), and that the root test deletes `CHECK_SLOT_GUARD` and sets `CLAUDE_PROJECT_DIR`, as it deletes `NODE_TEST_CONTEXT`.

- [Template text] Keep "the compact-hooks row" last in the standard rows sentence. — Step 6 (line 120) adds "the test-line-guard row" after "the big-file-guard row". `test/compact-hooks.test.mjs:104` matches `\([^)]*the compact-hooks row\)`, so the sentence must still end with "the compact-hooks row)". `test/big-file-guard.test.mjs:86` also matches the sentence. — Write the target sentence out in full in Step 6.

- [Estimate vs measurement] "about 50 ms" (line 108) has no measurement. The hook also imports `big-file-guard.mjs`, which imports `run-report.mjs` (1020 lines, `wc -l`), and `check-slot.mjs` (607 lines), on every Bash call. — Measure it, or say it is an estimate. Think about copying `readStdin` (about 20 lines) in place of importing it, so the import of `run-report.mjs` goes away.

- [Rules gap] A row can exist but be refused. — `rowsOf()` (Step 2) treats a non-empty command as a row. `check-slot.mjs` `loadSuite()` refuses a command with a bad mark (`check-slot.mjs:469-470`). The text then names a row that exits 2. This is rare, because `checkParams()` refuses such answers at render time. — Optional: use `commandProblem()` in `rowsOf()` as well.

- [Docs] The How to verify intro (line 174) says "The first two commands … The last one", but the block has four commands. — Name the changelog command too.

### Edge cases the plan should address

- `for f in a b; do node --test "$f"; done`, `if npm test; then …; fi`, `! npm test`, `xargs node --test`, `nohup npm test` — the shell keywords and the wrappers of `workflow-guard.sh` `LEAD`.
- `node --test src/a.test.mjs 2>&1` and `node --test src/a.test.mjs > out.txt` — redirections must not split the segment or spoil the file list.
- `node --test` with no file — the placeholder, never an empty `one`.
- A session folder below the root (input `cwd` = `<root>/app`) with no `cd` in the command.
- testScoped `node --test <file>` (this repo) — the fixed self-test rows pass, and a bare `node --test <file>` is still blocked.
- `node --test .claude/scripts/check-slot.mjs src/a.test.mjs` — no exemption.
- A Lint or Type check row such as `pnpm run test:types` — not blocked.
- `npm --workspace web test`, `npm -w web test`, `yarn workspace web test`, `pnpm -r test` — the wrapper list.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; `src/orders.test.ts` is missing in the rendered repo of the root e2e case)
- [ ] Reference implementation mirrored, deviations justified (the `LEAD` words and the redirection rule of `workflow-guard.sh` are left out without a reason)
- [x] Breaking changes for changed symbols listed (consumer search done; no test asserts the rendered `hooks` of the project settings; `verify.mjs` does not check hooks)
- [x] Wiring & registration matches the code (`render.mjs:736-739` `hooks.PreToolUse`, `usageRows` 660-679, `allow` 713-716, `SETTINGS_HOOKS` 989; `readStdin` and `suiteCommand` are exported)
- [x] Scope stays inside the goal; no open decision is taken silently (no `apps/dashboard/` change; the lane prompts question is written down)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; not applicable)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (present, but three expected results do not follow from the rules: see Blocking)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json` allow; no deny rule matches)

```
Update the plan at .plans/20261211-215548-test-line-guards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Check the two pass rules (a real check-slot.mjs call; exactly node --test .claude/scripts/<name>.selftest.mjs) before the project command prefixes, right after the VAR=value skip, in Decisions "What counts as a test command" / "What passes" and in Step 2. Add a unit case: testScoped "node --test <file>" → "node --test .claude/scripts/check-slot.selftest.mjs" passes, and "node --test src/a.test.mjs" is still blocked with "one src/a.test.mjs". (evidence: plan lines 36, 116; .claude/bootstrap.json:100 testScoped "node --test <file>"; render.mjs:661-679 fixed rows)
2. Make the root-test loop over the Codex skills match Steps 7–8. Either loop only over the skills that run a test row (not validate-plan) and give each of them, validate-implementation too, the Limits sentence of Step 8; or assert the sentence that each skill actually gets. Say in Step 8 whether validate-implementation gets the Limits sentence. (evidence: plan lines 121, 122, 154)
3. In the root end-to-end case, create src/orders.test.ts in the rendered repo before you spawn the hook, or expect "one <file>" for a missing file. (evidence: plan line 153; test/bootstrap-project-helpers.mjs:25-35; Decisions line 39 needs existing paths)

SHOULD FIX:
1. "The files in the text": add "and there is at least one such path"; with no path, files = null (the <file> placeholder). (evidence: plan line 39; unit case "node --test" on line 137)
2. Check file paths against the input cwd (and write them relative to the root), or treat an input cwd other than the root like afterCd. (evidence: plan line 39)
3. Skip the shell keywords if, then, else, elif, do, while, until and ! (workflow-guard.sh LEAD), plus exec, nohup, xargs and sudo, or say why not. Add the unit cases "for f in src/a.test.mjs; do node --test \"$f\"; done" and "if npm test; then echo ok; fi". (evidence: .claude/scripts/workflow-guard.sh:108; plan line 36)
4. Port the redirection rule of workflow-guard.sh (2>&1, >&2, &>file are one word, not a background &) and drop redirection words before the file check. (evidence: .claude/scripts/workflow-guard.sh:88; Step 1 line 115)
5. Exempt a check-slot.mjs call only when node has no --test option. (evidence: plan lines 37, 116)
6. State that the longest matching prefix wins, for the project prefixes and for RUNNERS. (evidence: plan line 36; unit case "npx -y vitest run src/orders.test.ts")
7. Let the exact commands of the other stack.commands keys (lint, typecheck, format, build) and of stack.extraCommands pass, or list the false block of "npm run test:types"-style rows in Breaking changes. (evidence: plan line 36)
8. Tests: build the unit env objects new (not from process.env); the root test sets CLAUDE_PROJECT_DIR and deletes CHECK_SLOT_GUARD from the child env. (evidence: plan lines 40, 133, 153)
9. Step 6: write out the full new standard rows sentence and keep "the compact-hooks row" as its last item. (evidence: test/compact-hooks.test.mjs:104; test/big-file-guard.test.mjs:86)
10. Mark "about 50 ms" as an estimate or measure it; think about copying readStdin so that run-report.mjs (1020 lines) is not loaded on every Bash call. (evidence: plan line 108; big-file-guard.mjs:33)
11. How to verify intro: name all four commands. (evidence: plan line 174)

ADD THESE EDGE CASES:
- node --test src/a.test.mjs 2>&1, and node --test src/a.test.mjs > out.txt
- node --test .claude/scripts/check-slot.mjs src/a.test.mjs (blocked)
- Input cwd <root>/app with no cd in the command
- testScoped "pnpm exec playwright test <file>" with testE2e empty: npx playwright test
- npm --workspace web test, npm -w web test, yarn workspace web test, pnpm -r test
- A Lint row "pnpm run test:types" passes

Do not change anything the validation did not flag.
```

**Validation round:** 4

## Plan validation: 20261211-215548-test-line-guards.md

**Verdict:** APPROVE WITH CHANGES

The round-3 edits mostly match the repository. These parts check out: `CORE_SELFTESTS` (9 core self-tests today, plus the hook's own), the `env` rule, the safe path regex, the swap of Steps 11 and 12, the quoted Codex sentences of Steps 8 to 10, and the `parseResult()` expectation. Nothing is blocking. Five problems should be fixed: one gap in the order of the checks, one unit test that cannot pass as written, one mismatch between Decisions and Step 9 (d), one plan-language phrase in a doc, and one unhandled `env` option form.

### Blocking issues

None.

### Non-blocking concerns

- [Edge cases / guard gap] A project test command that is not a known runner is missed when a wrapper is in front of it. Decisions line 40 (step 3 before step 4) and line 41 match the project prefixes "after its `VAR=value` words only (before any wrapper skip)". The wrapper skip comes only before the `RUNNERS` match. So, with `stack.commands.test` = `make check-all` (the plan's own test case, line 154), `timeout 60 make check-all`, `env CI=1 make check-all` and `nice make check-all` all pass: `make` is not in `RUNNERS`. The `env` fix of round 3 (H3) covers only the runner list. Suggestion: after the wrapper skip, match the project prefixes again (before `RUNNERS`), and add `timeout 60 make check-all` and `env CI=1 make check-all` as blocked cases (full row).
- [Tests / harness] The unit case "Files (this repo's answers): with the input `cwd` = `<root>/src` and `node --test a.test.mjs` → `one src/a.test.mjs`" (line 162) cannot pass as written. The unit env is built by the test and has no `CLAUDE_PROJECT_DIR` (line 150). Then Step 3 takes `git rev-parse --show-toplevel` in `<root>/src`, and the temp repo is not said to be a git repo. The fallback root is then `<root>/src`, which has no `.claude/bootstrap.json`, so the hook fails open (exit 0). Suggestion: say that this case (and the "path outside the root" case) sets `CLAUDE_PROJECT_DIR` = the temp root in the test's env object, or runs `git init` in the temp repo.
- [Discrepancy] Decisions and Step 9 (d) give different long-wait lines. Decisions line 56 says implement writes `sandbox: <file>`. Step 9 (d) (line 137) says implement writes `sandbox: <file> — test line wait` under `## Summary`. Suggestion: use one form. `parseResult()` reads no implement sandbox lines (`skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:194-198`), so either form works, but the two sections must agree.
- [Docs: current state only] Step 12 (line 140) writes into `references/contracts.md` that the read-only Codex reviews run outside the line "while the owner question "The read-only Codex reviews" is open". A reference doc must describe the current state, not an open plan question. Suggestion: write only the fact ("The read-only Codex reviews (`--sandbox read-only`) run a "Test (one file)" check outside the line: `no line (pool: …)`"). Answer B would then change that sentence in the step it adds.
- [Edge cases / env] The `env` wrapper skips "its options and every `VAR=value` word after it" (line 41). `env -u NAME npm test` and `env -C dir npm test` have an option with a separate value, so `NAME` or `dir` would be taken as the command word, and the command passes. Suggestion: skip the value of `-u` and `-C` (and treat `-S <text>` / `--split-string` as more segments, or block it). Add one test.
- [Edge cases / pool folder] Step 10 hard-codes the writable root `$HOME/.cache/claude-check-slots`, and Step 9 (b) names `~/.cache/claude-check-slots/`. Plan 1's `check-slot.mjs` reads `CHECK_SLOT_DIR` first (worktree `.../templates/core/dot-claude/scripts/check-slot.mjs:759`). When the owner sets `CHECK_SLOT_DIR`, the Codex test review writes no ticket (`no line (pool: …)`), and Step 9 (b)'s exception names the wrong folder. Suggestion: one sentence in the "Test line guard" section of Step 11: the Codex writable root is the default pool folder, and `CHECK_SLOT_DIR` is not supported inside the Codex test review.
- [Scope / validator rule] Step 7 makes "a bare test runner in How to verify" a blocking finding in every project. Decisions line 43 says a project with no test row gets no hook (every command passes). In such a project the validator would still block, and "the fix is the … row" names a row that does not exist. Suggestion: add "when the project has at least one test row" to the Step 7 sentence.
- [Tests placement] The `CORE_SELFTESTS` bullet (line 158) is under "Unit tests", which opens with "All in `test-line-guard.selftest.mjs`" (line 150). The bullet itself says the check is in `test/test-line-guard.test.mjs`. Suggestion: move it to the root test list (lines 172-180).
- [Context, not this plan] `docs/roadmap.md:42` still says "plan 2 (the guards) … not written yet". The parent plan (line 25) already names the file. Step 15 updates the roadmap at build time. That is fine, but a `dash push` of this plan could also fix the roadmap line now.

### Edge cases the plan should address

- A project test command that is not a runner, behind a wrapper (`timeout 60 make check-all`, `env CI=1 ./scripts/test.sh`). Today it passes the hook (see the first concern).
- `env -u NAME <runner>`, `env -C dir <runner>` and `env -S "npm test"`: a guard bypass through `env` options that take a value.
- A `CHECK_SLOT_DIR` that is not the default: the Codex writable root and the skill exception then name another folder.
- A unit test whose `cwd` is a subfolder: the root must come from `CLAUDE_PROJECT_DIR` or git, else the hook fails open and the assertion is wrong.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked: `big-file-guard.mjs` `readStdin` (line 218) and `run` (line 179); `suiteCommand` in plan 1's worktree `check-slot.mjs:119`; plan 1's `[check-slot] in line:` (line 902), `started after` (line 893) and `no line (pool: …)` (lines 813, 823); `codex-step.mjs` `parseResult` (lines 169-204) and `CODEX_STEP_TIMEOUT` with `danger-full-access` (`auto-pipeline.sh:940`, `:1025`); the quoted texts of `pipeline-implement` (lines 3, 18, 20, 47) and `pipeline-test` (lines 3, 13, 21, 43); `validate-implementation:190`; `validate-plan:55`; `plan-validator.md:48`; the `skill-4-verify` template call at line 192 (workspace-write, network false) and the read-only calls at line 68 and `decision-sheet:74`; `render.mjs` `usageRows` (660-681), `allow` (699-726) and `hooks` (739-742); `AGENTS.md.tmpl:99`, whose standard rows sentence still ends "plus the big-file-guard row and the compact-hooks row"; `checklist.md:15` "hooks (modules)"; the line-84 standard rows list.
- [x] Reference implementation mirrored, deviations justified.
- [x] Breaking changes for changed symbols listed (consumer search done). No test asserts the rendered `settings.json` hooks or the changed Codex texts. `test/big-file-guard.test.mjs` and `test/compact-hooks.test.mjs` check only the run overlay's `PreToolUse`.
- [x] Wiring & registration matches the code.
- [x] Scope stays inside the goal. The read-only question stays open, and no step depends on it.
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint).
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file).
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected (`$HOME` in place of a home path; `acme-web`, `Ana Example`).
- [x] Global rules affect every project respected (template only; the impact is described).
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected (one unit case needs a harness detail, see above).
- [ ] Docs: current state only respected (Step 12 "while the owner question … is open").
- [x] Contracts respected (`CORE_SELFTESTS` is synced to the template folder by a `readdirSync` test).
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `node --test …` → `.claude/settings.json:41` `Bash(node --test*)`; `node .claude/scripts/changelog-validate.mjs --base origin/main` → line 49; `node .claude/scripts/check-slot.mjs full` → line 38. No deny rule matches (lines 55-70).

```
Update the plan at .plans/20261211-215548-test-line-guards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Decisions "The order of the checks per segment" and "What counts as a test command", and in Step 2, match the project test prefixes a second time after the wrapper skip (before RUNNERS). Then `timeout 60 make check-all` and `env CI=1 make check-all` are blocked with the full row. Add both as blocked unit cases. (evidence: .plans/20261211-215548-test-line-guards.md:40-41, :154)
2. In the Unit tests, say that the "input cwd = <root>/src" and "path outside the root" cases set CLAUDE_PROJECT_DIR = the temp root in the test's env object (or git-init the temp repo). Else the hook takes <root>/src as the root and fails open. (evidence: .plans/20261211-215548-test-line-guards.md:131, :150, :162)
3. Make the implement long-wait line the same in Decisions ("A long wait in the line inside a Codex step") and in Step 9 (d): either `sandbox: <file>` or `sandbox: <file> — test line wait`. (evidence: .plans/20261211-215548-test-line-guards.md:56, :137)
4. In Step 12, write the read-only Codex review fact as current state ("run a Test (one file) check outside the line: no line (pool: …)"), without "while the owner question … is open". (evidence: .plans/20261211-215548-test-line-guards.md:140; AGENTS.md hard rule "Docs: current state only")
5. In the env wrapper rule, skip the value of `env -u <name>` and `env -C <dir>`, and check the text of `env -S <text>` as a segment. Add `env -u FOO npm test` as a blocked case. (evidence: .plans/20261211-215548-test-line-guards.md:41, :159)
6. In the Step 11 "Test line guard" section, say that the Codex writable root and the pipeline-* exception name the default pool folder only, so a CHECK_SLOT_DIR override is not supported inside the Codex test review. (evidence: worktree check-slot.mjs:759; plan :137, :138)
7. In Step 7, add "when the project has at least one test row", so a project with no test row (where the hook passes every command) gets no blocking finding that names a row that does not exist. (evidence: .plans/20261211-215548-test-line-guards.md:43, :135)
8. Move the CORE_SELFTESTS readdirSync bullet from "Unit tests" to the test/test-line-guard.test.mjs list. (evidence: .plans/20261211-215548-test-line-guards.md:150, :158)

ADD THESE EDGE CASES:
- A non-runner project test command behind a wrapper (`timeout 60 make check-all`).
- `env -u NAME npm test`, `env -C dir npm test`, `env -S "npm test"`.
- A CHECK_SLOT_DIR override with the Codex writable root.

Do not change anything the validation did not flag.
```

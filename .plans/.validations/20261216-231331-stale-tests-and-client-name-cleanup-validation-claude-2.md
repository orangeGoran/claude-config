**Validation round:** 2

## Plan validation: 20261216-231331-stale-tests-and-client-name-cleanup.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [How to verify / owner step] The Step 6 check cannot pass as written. The plan says `git diff --no-index --stat <template> .claude/scripts/ship.selftest.mjs` "prints nothing" for identical files. On today's identical files it prints a rename line and `1 file changed, 0 insertions(+), 0 deletions(-)` (run in this review). So the owner's check reports a difference even when the copy is right. — plan line 96; the same command is the byte-identical claim on plan line 41 (that claim holds: 0 insertions, 0 deletions). — Use `cmp skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs .claude/scripts/ship.selftest.mjs`: it prints nothing and exits 0 when the files are byte-identical.
- [Tests] Step 5 does not say that the new test removes its temp folder. The first test of the file removes it in a `finally` (`test/ship-script.test.mjs:34`). — plan line 95. — Add "remove `dir` with `rmSync(dir, { recursive: true, force: true })` in a `finally`, as the first test does".
- [Not verified] Case B depends on how git behaves: git still reads `$XDG_CONFIG_HOME/git/ignore` when `GIT_CONFIG_GLOBAL=/dev/null`, and does not read it when `core.excludesFile=/dev/null`. The git docs say so (the default of core.excludesFile is that path, separate from the global config file), but this review did not run it. — plan lines 94-95. — Proof: the Step 5 test, when you run it once before and once after the excludesFile keys go in. The plan already asks for that check. No change is needed.
- [Plan header] The Lane line says "8 files", but Affected files lists 9 (one is the owner's `.claude/` copy). — plan lines 6 and 71-79. — Say which file the count leaves out, or correct the number.
- [Order] The Step 4 block runs after `./ship.mjs` is imported (ES imports are hoisted). That is safe: ship.mjs reads `process.env` only inside its git calls (`skills/bootstrap-project/templates/core/dot-claude/scripts/ship.mjs:7`, `:17`), not when it is imported. — Optional: add one sentence about this to Step 4, so that the implementer does not move the block above the imports.

Checked and correct:
- `chat-pr-checklist-modules.test.mjs:766` has `aria-pressed="true"`. `features/checklist/view.js:28,32` sets `aria-current="true"` only when `cur` is true. With a `null` second argument there is no `aria-current` (line 763 is the call), so the new `doesNotMatch` of Step 1 is correct.
- `dashboard-scope-page.test.mjs:36` and `:97` are the two stale regexes. `features/plans/plan-detail.js:65-67` has the line, the comment and the `p.kind !== 'ck'` guard as quoted. The test reads `detail` with `ctx.` removed (line 30), so the Step 2 regex matches. `features/tabs/session-tabs.js:163-164` matches Step 3 after `ctx.` and `export ` are removed (the page text of line 62).
- The commits 67baed10, baf842ba, ca7c1e74 and bbf2fe5b exist, and their subjects agree with the plan.
- The name pattern `left out|staged env` matches exactly 3 tests (template lines 24, 203, 265).
- The seal does not break the self-test. Every commit sets GIT_AUTHOR_* and GIT_COMMITTER_* (template lines 45, 93). Each submodule add passes `-c protocol.file.allow=always` itself (lines 159, 248, 380), so it is safe to remove the worker's inherited GIT_CONFIG_ keys (gitAuthEnv, `apps/test-worker/test/warm-folders.test.mjs:530`).
- The "ship scripts import their globals explicitly" test (`test/ship-script.test.mjs:67-75`) still passes: Step 4 adds no new global import.
- The reference patterns exist as cited: `test/merge-parent-script.test.mjs:14-16` and `apps/test-worker/test/warm-folders.test.mjs:625`.
- For #323, the client name is only in `scripts/pipeline-projects.example.json:5-7` (the `git grep -il` excludes `.plans/`), and its short tag is only in `apps/dashboard/page/js/ship/plan-rows.js:106`. The second example entry (group `acme-product`, paths under `~/Workspace/acme/`) passes the new guard. The plan text does not name the client.
- Breaking changes: only comments and docs name `pipeline-projects.example` (`apps/dashboard/server.mjs:11,172`, `docs/add-project.md:102`, `docs/plans-dashboard.md:84`). No code reads the file.
- Wiring: the `package.json:10` test script includes `test/*.test.mjs`.
- `main.js:177` has the "acme-solver-api → api" comment as cited.

### Edge cases the plan should address

- A test worker whose env already has `GIT_CONFIG_COUNT=5` (gitAuthEnv). Case B inherits those keys and Step 4 removes them in the child. Case A overwrites only COUNT, KEY_0 and VALUE_0. Git ignores the extra KEY_1..4 because COUNT=1, so both cases work. No change is needed; this note is for the implementer.
- An owner's global config with `commit.gpgsign=true` or `init.defaultBranch`. The seal removes it. The self-test sets its branches explicitly (`checkout -qb main`), so nothing depends on the default branch.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the Step 6 "prints nothing" result)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoints: N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(grep *)` in `.claude/settings.json:38,49,25`; every test command goes through the test line)

```
Update the plan at .plans/20261216-231331-stale-tests-and-client-name-cleanup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Step 6, replace the check "git diff --no-index --stat ... prints nothing" with "cmp skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs .claude/scripts/ship.selftest.mjs prints nothing and exits 0". git diff --no-index --stat prints a rename line for identical files. (evidence: plan line 96; observed output "1 file changed, 0 insertions(+), 0 deletions(-)")
2. In Step 5, say that the new test removes its temp folder with rmSync(dir, { recursive: true, force: true }) in a finally, as the first test does. (evidence: test/ship-script.test.mjs:34)
3. Make the Lane line count agree with Affected files (9 entries), or say which file the count leaves out. (evidence: plan lines 6, 71-79)
4. Optional: in Step 4, add that the block stays after the imports, and that this is safe because ship.mjs reads process.env only inside its git calls. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/ship.mjs:7,17)

ADD THESE EDGE CASES:
- A test worker env that already has GIT_CONFIG_COUNT=5 (gitAuthEnv): Step 4 removes those keys in the child, and case A overwrites COUNT, KEY_0 and VALUE_0.

Do not change anything the validation did not flag.
```

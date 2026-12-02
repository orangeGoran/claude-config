**Validation round:** 3

## Plan validation: 20261201-163115-suite-marks.md

**Verdict:** APPROVE WITH CHANGES

TLDR: the round-2 edits landed in every section (Contracts, Reference implementation, Affected files, Wiring, Steps 1/4/5/7/8/12, Tests). No blocking issue. Four should-fix items: the `@@IF HAS_VERSION_BUMP@@` wording does not match how the renderer works (it handles whole lines only), the submodule tests have no exit-0 baseline (so a path-compare bug that marks every submodule "uninitialized" would pass them), the `drop_suite_marks` test must set `RUNS_DIR` itself, and Step 5 does not say what to do after a full run that passes only through the item 2a retry.

### Blocking issues

None.

### Non-blocking concerns

- [Template engine] Steps 5, 7 and 8 say to put ` --version-file @@CHANGELOG_VERSION_FILE@@` "inside `@@IF HAS_VERSION_BUMP@@`". The renderer only accepts a directive on its own line (`skills/bootstrap-project/scripts/render.mjs:832`, the regex is anchored `^\s*…@@(IF|IFNOT|END)…@@\s*$`). An inline `@@IF …@@` is not parsed and is caught as a leftover (`render.mjs:854-855`), so render throws. Suggestion: tell the implementer to write the full sentence twice, as an `@@IF HAS_VERSION_BUMP@@` line (with `--version-file @@CHANGELOG_VERSION_FILE@@`) and an `@@IFNOT HAS_VERSION_BUMP@@` line (without it), the way `skill-5-ship/SKILL.md:148-151` does it.
- [Tests can pass on a broken build] The submodule unit case (plan Tests, "a submodule …") checks only exit 1 outcomes: edited, untracked, uninitialized. `entryOf` compares `git -C <path> rev-parse --show-toplevel` with "that directory". git prints the resolved path. On macOS `os.tmpdir()` is under `/var/folders/…`, which is a symlink to `/private/var/…`. A plain string compare reads every initialized submodule as `160000:uninitialized`, so `check` always exits 1. All the listed cases still pass. Suggestion: add "a clean submodule, recorded, then check with no change → exit 0, and its entry is `160000:<sha>`", and say in Step 1 that both sides are compared after `fs.realpathSync`.
- [Test harness] `pipelineBash` slices from `# ============================ CONFIG` to `usage() {` (`test/bootstrap-project.test.mjs:120`). `RUNS_DIR` is set at `auto-pipeline.sh:43`, before that marker, so the slice does not include it, and the body runs with `set -u` (`test/bootstrap-project.test.mjs:122`). The cleanup test must pass `RUNS_DIR` as env (or set it in the body), or `drop_suite_marks` fails with "unbound variable". Suggestion: name this in the cleanup test bullet.
- [Test harness] The function regex `^${f}\(\) \{[\s\S]*?^\}` (`test/bootstrap-project.test.mjs:121`) needs a line that starts with `}`. The planned one-liner `drop_suite_marks() { rm -f …; }` has no such line, so the match runs on to the end of the next multi-line function. That works today for `now()` (`auto-pipeline.sh:99`), but it depends on where the function is put. Suggestion: write `drop_suite_marks` over several lines, with the closing `}` on its own line.
- [Skill text gap] `skill-3-test` Step 3 item 2a lets the gate pass after a full run that failed, when each failed suite was an infra failure and its retry alone passed (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:159`). Plan Step 5 records "right after a full command passes". It does not say whether a pass through the retry counts. The safe reading (no record, so `check` exits 2 later and the suite runs again) is fine, but a model can read it either way. Suggestion: add one sentence, for example "A gate that passed only through an item 2a retry records nothing."
- [Hard rules wording] The built-in list in Hard rules (`node:fs`, `node:child_process`, `node:crypto`, `node:path`, `node:test`) does not have the modules that the plan needs: the deep-equal check (`node:util` `isDeepStrictEqual` or `node:assert`), the temp folders of the self-test (`node:os`), and the explicit `node:process` / `node:console` imports that the lint test requires (`test/bootstrap-project.test.mjs:1849-1852`). Suggestion: say "Node built-ins only (for example …)" so the list does not read as complete.
- [Render test precondition] Item 5.5 exists only inside `@@IF MOD_DECISION_SHEET@@` (`skill-auto-pipeline/SKILL.md:153-175`). The decision-sheet module is on by default (`render.mjs:231,237`), so the planned render test works with the default fixture. A project with the module off has no item 5.5 and no record line there. Suggestion: the item 5.5 assertions use a fixture with the module on (the default), and the text says so.

### Edge cases the plan should address

- An untracked nested git repo that is not a submodule. `git ls-files --others` lists it as `nested/` with a trailing slash. `entryOf` sees a directory and treats it as a submodule. When the repo has no commit, `rev-parse HEAD` fails, so `check` and `record` exit 2. That is safe (the suite runs), but it means no reuse in that tree. One line in Step 1 is enough: a path that ends with `/` is an untracked repo, and its entry is its `HEAD` or `160000:uninitialized`.
- A JSON version value that contains characters that JSON escapes (for example `"1.0.0-a"`). The regex looks for the parsed value, which is not the raw text. Then the deep-equal check fails, and the raw bytes are used. That is safe, and needs no change. It is listed here so the self-test does not assert otherwise.

### Checks of the round-2 focus items (no finding)

- Submodule entries: `160000:dirty` / `160000:uninitialized` are in Contracts (line 37), Step 1 `entryOf` / `check` (lines 98, 103) and Tests (line 147). They are consistent. Feasibility: `git -c protocol.file.allow=always submodule add <local temp repo> sub` is the standard way past the file-protocol limit of git 2.38.1 and later. The `-c` reaches the clone subprocess through `GIT_CONFIG_PARAMETERS`. An uninitialized submodule can be made with `git submodule deinit -f sub`, which leaves an empty folder. Its gitlink still differs from the base, so `changedPaths` lists it. I did not run this (the review does not create repositories). Running the self-test after Step 2 proves it. Local git is 2.54.0.
- JSON deep-equal and TOML table rules (Step 1, lines 95-97): a fallback to the raw bytes always counts a version change as a change, so the failure mode is safe. The unit cases at lines 145-146 cover reformatting, a nested key, a dependency version and a trailing comment.
- Bad-mark fields: in Contracts (line 37) and Step 1 `check` (line 103), with a unit case (line 144).
- `drop_suite_marks`: Affected files, Wiring, Step 4 and Tests agree. The call sites exist: `echo "== $slug =="` at `auto-pipeline.sh:771` and `rm -f "$RUNS_DIR/$slug-settings.json"` at `auto-pipeline.sh:614`. Both come after the helper block, so a function defined with the helpers is in scope. The source-text check of both call sites follows the existing tests.
- `run_commands()` (`auto-pipeline.sh:317-328`): the new `check full --report x.md` line matches `Bash(node .claude/scripts/suite-mark.mjs *)` through `rule_matches` (`auto-pipeline.sh:302-314`). The preflight test (`test/bootstrap-project.test.mjs:278-292`) builds `ALLOW_RULES` from `RUN_EXTRA_ALLOW`, which gets the rule through `runExtra` (`render.mjs:485-500`, 668), so it passes unchanged.
- Steps 7 and 8 give the full record command. Step 12 now also fixes the parent's "The pipeline records after the test step" (`.plans/20261201-163114-pipeline-diet-2-parent.md:26`). The roadmap text in Step 12 matches `docs/roadmap.md:37`.
- Summary and Timeline lines: `suite mark: <suite> recorded (<n> files)`, `… not recorded (<reason>)` and `regression gate: skipped — <output>` are defined (Steps 5 and 7), and Phase 2 copies them (Step 6).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `skill-3-test` argument text appears only in the template and this repo's own `.claude/skills` copies, which Step 14 covers)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (gap: no exit-0 submodule baseline, see above)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261201-163115-suite-marks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Steps 5, 7 and 8, replace "with ` --version-file @@CHANGELOG_VERSION_FILE@@` inside `@@IF HAS_VERSION_BUMP@@`" with: write the whole record sentence twice, once in an `@@IF HAS_VERSION_BUMP@@` block (with `--version-file @@CHANGELOG_VERSION_FILE@@`) and once in an `@@IFNOT HAS_VERSION_BUMP@@` block (without it), each directive on its own line, as skill-5-ship/SKILL.md:148-151 does. The renderer reads directives only as whole lines (evidence: skills/bootstrap-project/scripts/render.mjs:832, 854-855).
2. In Step 1 `entryOf`, compare the `rev-parse --show-toplevel` output and the submodule path after `fs.realpathSync` on both. In Tests, add the case "a clean submodule recorded, then check with no change → exit 0, and its entry is `160000:<40-hex>`". Without that case, a build that marks every submodule uninitialized passes all submodule tests (macOS tmpdir /var → /private/var). (evidence: plan Tests line 147 has only exit-1 cases)
3. In the cleanup test bullet, say that the test passes `RUNS_DIR` (a temp folder) as env. The `pipelineBash` slice starts at the CONFIG marker, after `RUNS_DIR=`, and runs with `set -u`. In Step 4, write `drop_suite_marks` over several lines with `}` on its own line, so the function regex of `pipelineBash` takes only that function. (evidence: test/bootstrap-project.test.mjs:120-122; auto-pipeline.sh:43,45)
4. In Step 5, add: "A gate that passed only through an item 2a retry records nothing." (evidence: skill-3-test/SKILL.md:159)
5. In Hard rules, write the built-ins as examples ("Node built-ins only, for example …"), or add `node:os`, `node:util` (deep-equal), `node:process` and `node:console`. (evidence: test/bootstrap-project.test.mjs:1849-1852)

ADD THESE EDGE CASES:
- An untracked nested git repo that is not a submodule: `ls-files --others` lists it as `nested/`. Its entry is its HEAD, or `160000:uninitialized` when it has no commit; it never makes the run fail in another way.
- The item 5.5 render assertions use a fixture with the decision-sheet module on (the default); with the module off, item 5.5 is not rendered.

Do not change anything the validation did not flag.
```

**Validation round:** 2

## Plan validation: 20261201-163115-suite-marks.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in place and they agree across Contracts, Affected files, Wiring, Breaking changes, Steps 1–14 and Tests. Every symbol that the new text names exists where the plan says. Three gaps are left, and none of them is blocking: a cleanup test that cannot run as written, a `--version-file` that the pipeline's own record lines may drop, and a summary-line format that Phase 2 copies but Step 5 does not define.

### Round-1 fixes checked against the repo

- F1/F7/F8 (version file, TOML, `check` reads the version file from the mark): Contracts line 36 and Step 1 `versionlessText`/`entryOf`/`baseEntry` (plan lines 93–95) use the versionless hash on both sides. The unit case at plan line 131 covers JSON and TOML. `HAS_VERSION_BUMP` and `CHANGELOG_VERSION_FILE` exist (`render.mjs:792`, `:808`). The version raise edits only the version file (`changelog-entry/SKILL.md:85`), so no lockfile changes alongside it. Consistent.
- F2 (stale marks): fresh launch `echo "== $slug =="` is at `auto-pipeline.sh:771`, after every SKIP check, so a skipped launch keeps the marks of a live run. `--cleanup` `rm -f "$RUNS_DIR/$slug-settings.json"` is at `:614`. `--resume` (`:630–684`) has no delete. The script runs `set -euo pipefail` (`:33`) with no `failglob`, so an `rm -f` of a glob that matches nothing is safe. Step 1 has `record` delete first and write atomically. Consistent.
- F3 (record inside skill-3-test): `argument-hint` is at `skill-3-test/SKILL.md:4`, Step 3 item 1 at `:157` and item 2a at `:159`. The only caller of `/skill-3-test … --unattended` is `skill-auto-pipeline/SKILL.md:78` (repo-wide grep), and Step 6 changes it. Consistent.
- F4 (`-z`, `--no-renames`, mode/symlink/submodule entries): Step 1 lines 91–95 and the unit cases at lines 134–137. Consistent.
- F5 (preflight test): `test/bootstrap-project.test.mjs:282` allows only `RUN_EXTRA_ALLOW`. Step 3 pushes the rule onto `runExtra` (`render.mjs:485–500`, the same pattern as step-gate at `:462` and `:486`). Consistent.
- F6 (no `|` in a cell): Step 3 has three rows with no `|` inside a cell, and the render test asserts two cells per row. Consistent.
- F9: `references/checklist.md:74` ("The repo's own command rows … The two `run-usage` rows are standard rows") and the core-scripts row at `:20` exist. Step 10 edits both.
- F10–F12: applied (plan lines 155, 99 and 112, 123).

### Blocking issues

None.

### Non-blocking concerns

- [Tests / harness] The cleanup test (plan line 147) says "with `pipelineBash`, a fresh-launch slug and `--cleanup` delete `<slug>-suite-*.json`". `pipelineBash` (`test/bootstrap-project.test.mjs:118–123`) runs only the CONFIG block and named `name() { … }` functions. The fresh launch (`auto-pipeline.sh:747–771`) and `--cleanup` (`:581–627`) are top-level code, not functions, and a real launch needs `claude`, `jq` and `git fetch origin`. The test cannot be built as written. Fix: either move the delete into a function (for example `drop_suite_marks() { rm -f "$RUNS_DIR/$1"-suite-*.json; return 0; }`), call it from both places and test it with `pipelineBash`, plus a source-slice assertion that both blocks call it. Or assert only the source text, as the existing cleanup test does at `:192–194`.
- [Consistency / version file] Only Step 5 (skill-3-test) puts ` --version-file @@CHANGELOG_VERSION_FILE@@` inside `@@IF HAS_VERSION_BUMP@@`. Steps 7 and 8 (the regression gate, the "Run every command" line, item 5.5) only say "`record full` (as in step 5)", and the tests check `--version-file` only in skill-3-test (plan line 149). In the plan's own example, the 11:12 mark comes from the regression gate (Example step 2), and the Document phase raises the version after it (`skill-auto-pipeline/SKILL.md:150–151`). The raise is still ignored when `package.json` is not in the mark: `check` hashes it without its version field at the base too. But when `package.json` was changed at record time, the mark holds the plain hash, a version-only raise reads as a change, and ship runs the suite again. That is safe but wasteful. Fix: write the full record command, with the same `@@IF HAS_VERSION_BUMP@@` block, into Steps 7 and 8. Then extend the render test so that the rendered `skill-auto-pipeline` has `--version-file` only with `HAS_VERSION_BUMP`.
- [Spec gap] Step 6 copies "its `suite mark` lines" into the Timeline, and the Harness constraints expect `suite mark: full recorded` (plan line 159). Step 5 defines only the failure line ("one line in the summary"). Fix: name both summary lines in Step 5 (for example `suite mark: <suite> recorded (<n> files)` and `suite mark: <suite> not recorded (<reason>)`), and let the skill-3-test render test assert them.
- [Wording] Parent plan item 1 (`.plans/20261201-163114-pipeline-diet-2-parent.md:26`) still says "The pipeline records after the test step". The plan now records inside the test step, right after each pass. This is not a contradiction, but Step 12 edits that item anyway and could say "inside the test step".
- [Edge] `entryOf` of a submodule uses `git -C <path> rev-parse HEAD`. Uncommitted edits inside a submodule do not change the entry, but `git diff <base>` lists the submodule as changed. A suite that passed on dirty submodule content, followed by a revert of that content, reads as "unchanged". This is rare, and the pipeline's cleanup already refuses dirty submodules (`auto-pipeline.sh:594`). A one-line note in Step 1 is enough.

### Edge cases the plan should address

- A suite that writes tracked or untracked, non-ignored files while it runs (snapshots, `test-results/`): `record` runs after the pass, so the mark holds those outputs, and a later run that rewrites them gives exit 1. This is conservative and needs no change. Say it in the script's header comment, so a run that never reuses is easy to diagnose.
- A TOML `version = "1.0.0"  # comment` line does not match the regex at plan line 93, so a version-only raise reads as a change (safe, no reuse). Allow an optional trailing comment, or accept the case on purpose.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `/skill-3-test` has one caller, `skill-auto-pipeline/SKILL.md:78`; the regression-gate assertions are at `test/bootstrap-project.test.mjs:1354–1359`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; not applicable)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the cleanup test cannot be built as written; see above)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261201-163115-suite-marks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Make the cleanup test buildable: pipelineBash runs only the CONFIG block and named functions, and the fresh launch and --cleanup are top-level code. Move the delete into a function (for example drop_suite_marks <slug>), call it after `echo "== $slug =="` and next to `rm -f "$RUNS_DIR/$slug-settings.json"`, test the function with pipelineBash (deletes <slug>-suite-*.json and keeps another slug's mark), and add a source-slice assertion that both blocks call it. Update Step 4, Affected files and Tests to match. (evidence: test/bootstrap-project.test.mjs:118-123, :192-194; auto-pipeline.sh:614, :771)
2. In Steps 7 and 8, write the full record command with ` --version-file @@CHANGELOG_VERSION_FILE@@` inside `@@IF HAS_VERSION_BUMP@@`, as Step 5 does. Do not only refer to step 5. Extend the render test so that the rendered skill-auto-pipeline has --version-file only with HAS_VERSION_BUMP. (evidence: skill-auto-pipeline/SKILL.md:91, :172, :150-151; plan lines 110-111, 149)
3. In Step 5, define the exact summary lines that Phase 2 copies (for example `suite mark: <suite> recorded (<n> files)` and `suite mark: <suite> not recorded (<reason>)`), and assert them in the skill-3-test render test. (evidence: plan lines 108, 109, 159)
4. In Step 12, also change parent plan item 1 from "records after the test step" to "records inside the test step, right after each green full run". (evidence: .plans/20261201-163114-pipeline-diet-2-parent.md:26)

ADD THESE EDGE CASES:
- A submodule with uncommitted content: its entry is the HEAD commit only. Note it in Step 1 or the script header.
- A TOML version line with a trailing comment: allow it in the regex, or accept no reuse on purpose.
- A suite that writes non-ignored files while it runs: the mark holds them; say so in the script header.

Do not change anything the validation did not flag.
```

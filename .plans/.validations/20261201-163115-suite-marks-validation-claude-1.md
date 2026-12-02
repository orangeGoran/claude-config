**Validation round:** 1

## Plan validation: 20261201-163115-suite-marks.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy / design] The expected hash of a path that the mark does not hold is `git rev-parse <base>:<path>` (a git blob SHA). For the version file, `check` hashes the current file with `versionlessHash` (SHA of `JSON.stringify` without `version`). The two hashes can never match — plan Step 1, `.plans/20261201-163115-suite-marks.md:90` and `:93`. In the plan's own example (lines 12–15), `package.json` is not changed at record time (11:05), so it is not in the mark. At ship (11:20) the version raise puts it in `git diff --name-only <base>`, and the expected hash is the blob SHA. The actual hash is the versionless hash, so `check` prints `changed: package.json` and exits 1. The main use case (ship after "Already up to date" with a version raise) never skips. — Fix: for the version file, the expected hash of a path absent from the mark is `versionlessHash(git show <base>:<path>)` (missing → `null`). Other paths absent from the mark that `git diff` lists differ from the base by definition, so they are "changed". State this rule in Step 1 and in the Tests list. Make the unit case "raise only `version`" explicit: `package.json` is unchanged at record time, and the version is raised after record and after a commit.

- [Breaking changes / tests] Step 4 adds an unconditional `echo "node .claude/scripts/suite-mark.mjs check full --report x.md"` to `run_commands()`. The existing test "the launch preflight refuses a command that no allow rule matches, and passes when all match" (`test/bootstrap-project.test.mjs:278-292`) sets `ALLOW_RULES=("${RUN_EXTRA_ALLOW[@]}")` only (line 282) and asserts `PASSED`. The new `allow` rule of Step 3 goes into `settings.json` (`render.mjs:448-466`), not into `runExtra` / `RUN_EXTRA_ALLOW` (`render.mjs:485`, `:668`). So that test fails after Step 4. The plan's **Breaking changes** and Step 10 do not name it. — Fix: name this test as a consumer. Either add the settings allow rules to the test's `ALLOW_RULES` (closer to the real `build_allow_rules`, `auto-pipeline.sh:279-294`, which merges settings.json and the overlay), or also push `Bash(node .claude/scripts/suite-mark.mjs *)` into `runExtra`. Add one assertion that a run without the rule is refused with `suite-mark` in the FATAL list.

- [Discrepancy / wiring] The new Commands row in Step 3 is `| Suite mark (pipeline runs) | \`node .claude/scripts/suite-mark.mjs <record|check> <suite> --report <report .md>\` |` (`.plans/20261201-163115-suite-marks.md:96`). A `|` inside a code span still splits a GFM table cell. The rendered AGENTS.md and README.md Commands tables (`render.mjs:439-440`) get a broken row with three cells. The skills read commands from this table. — Fix: write the row without a bare pipe, for example two rows (`record`, `check`), or `<record or check>`, or escape it as `\|`, and assert the exact row in the new render test.

### Non-blocking concerns

- [Design] `git diff --name-only <base>` uses rename detection by default (`diff.renames`). A rename lists only the new path, so the mark does not hold the deleted old path. When a later edit brings back the old file with its base content, `check` does not see it and exits 0. — Use `git diff --name-only --no-renames -z <base>` and `git ls-files --others --exclude-standard -z`. `-z` also stops the quoting of non-ASCII paths (`core.quotePath`).
- [Design] The version-field rule handles JSON only. `changelog-validate.mjs:30` and `:187-190` accept a TOML version file (`version = "…"`). For a TOML project (`pyproject.toml`, `Cargo.toml`), every version raise counts as a change, so ship never reuses the run. — Mirror `readVersion` of `changelog-validate.mjs`: replace the first `"version": "…"` (JSON) or `^version = "…"` (TOML) value with a fixed placeholder, then hash. Or say in the plan that TOML projects get no reuse, with a reason.
- [Contract] The contract gives `check` an optional `--version-file`, and the mark stores `versionFile` (plan lines 36–37). It does not say which one wins. A `check` without the flag compares versionless hashes with blob hashes (always "changed"). — Let `check` take `versionFile` from the mark and drop the flag from `check`. Then Steps 6–8 cannot pass a different value or forget it.
- [Design] Submodule paths: `git diff --name-only` lists a submodule whose pointer changed, and `blobHash` of a folder fails (EISDIR). Projects have submodules (`render.mjs:464` `submoduleAllow`). An uncaught error exits 1, which the contract does not define for `record`. — Hash a gitlink as `git rev-parse HEAD` in the submodule (or `git ls-files -s`), or treat it as "changed". Catch every error: `record` exits 2, `check` exits 2.
- [Wiring] `references/checklist.md:74` says "The two `run-usage` rows are standard rows: never copy them" into `stack.extraCommands`. After this plan, the two `suite-mark` rows are standard rows too. A later upgrade can copy them into `extraCommands` and render them twice. — Change that sentence to name the `run-usage` and `suite-mark` rows (Step 9 edits only line 20).
- [Edge case] Old marks stay. `auto-pipeline.sh --cleanup` removes a fixed list of report files (`auto-pipeline.sh:614-616`), and the dashboard cleanup removes a fixed list of extensions (`apps/dashboard/server.mjs:1520`). A new launch of the same slug finds the `-suite-e2e.json` mark of an earlier run, and ship Step 3 checks e2e "when its mark file exists". — Have `--cleanup` remove `"$RUNS_DIR/$slug"-suite-*.json` (template only; a dashboard change would need the restart rule). Or have ship use an e2e mark only when this run's Timeline has `suite mark: e2e recorded`.
- [Clarity] The PR-body line `green run at <HH:MM>` is local time (11:12), but `recordedAt` is UTC (`10:12:40Z`) in the example. The model must convert. — Let `check` print the local `HH:MM` too, or write the line from the Timeline entry `suite mark: full recorded`.
- [Tests] The self-test makes commits in temp repos. A machine with no git identity, or with `commit.gpgsign=true`, fails it. — Run git with `-c user.name="Ana Example" -c user.email=ana@example.test -c commit.gpgsign=false` and `git init -b main`, and say so under Harness constraints.
- [Consistency] Steps 6 and 7 write `… check full …` and do not say whether `--version-file` is passed. Only Step 8 says "as in step 5". — Write one rule for all calls (or the mark-based rule above).
- [Tests] Add a unit case "rename `src/app.js` → `src/main.js` after record" (exit 1, both paths listed) and a TOML version-file case or its documented exclusion.

### Edge cases the plan should address

- Version file not in the mark, version raised after record (the ship case of the example) — today's design gives exit 1.
- A rename after record, then the old path restored — a missed change without `--no-renames`.
- A submodule pointer in the diff — `blobHash` of a folder crashes.
- `check` called without `--version-file` for a mark recorded with one — always "changed".
- A relaunch (not a resume) of the same slug that finds an old e2e mark.
- A full run that writes untracked, not-ignored output files (coverage, reports with timestamps): they go into the mark and make the next `check` exit 1. This is safe, but the Harness constraints should say so, because it explains a missed skip.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated — they exist (`usageRows` render.mjs:437, `allow` :448, `run_commands()` auto-pipeline.sh:317, `check_run_permissions` :331, Phase 2/3 SKILL.md:78/91-92, items 5.1–5.7 :156-174, ship Steps 2/3 skill-5-ship/SKILL.md:72-140, tests :1355-1359, :1472, :1846; `HAS_VERSION_BUMP` and `CHANGELOG_VERSION_FILE` are global render vars, render.mjs:792/808, so they work outside MOD_CHANGELOG blocks). The Commands row text is broken (pipe).
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — preflight test test/bootstrap-project.test.mjs:278-292 missing
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) — checklist.md:74 not updated
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — N/A (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`bash -n` on the template passes today; the greps fail when the text is missing)

```
Update the plan at .plans/20261201-163115-suite-marks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix the expected hash of the version file when the mark does not hold it: use versionlessHash(git show <base>:<path>) (missing -> null), not git rev-parse <base>:<path>. State that any other path that git diff lists and the mark does not hold counts as changed. Make the unit case explicit: package.json unchanged at record, version raised after record and after a commit -> exit 0. (evidence: plan lines 90, 93 vs the example at lines 12-15)
2. Add the preflight test "the launch preflight refuses a command that no allow rule matches" to Breaking changes and Step 10: it sets ALLOW_RULES to RUN_EXTRA_ALLOW only, so the new unconditional suite-mark line in run_commands() makes it fail. Either add the settings.json allow rules to the test's ALLOW_RULES, or also push Bash(node .claude/scripts/suite-mark.mjs *) into runExtra; add an assertion that a run without the rule is refused with suite-mark in the FATAL list. (evidence: test/bootstrap-project.test.mjs:278-292, render.mjs:448-466 and :485)
3. Rewrite the "Suite mark (pipeline runs)" Commands row without a bare "|" inside the cell (two rows, "<record or check>", or "\|"), and assert the exact row in the render test. (evidence: plan line 96, render.mjs:439-440)

SHOULD FIX:
1. Use git diff --name-only --no-renames -z <base> and git ls-files --others --exclude-standard -z in changedPaths(). (evidence: plan line 89)
2. Handle a TOML version file like changelog-validate.mjs readVersion (JSON "version" or TOML version = "..."), or state that TOML projects get no reuse. (evidence: skills/bootstrap-project/templates/modules/changelog/dot-claude/scripts/changelog-validate.mjs:30, :187-190)
3. Let check take versionFile from the mark and drop --version-file from check; write one rule for Steps 5-8. (evidence: plan lines 36-37, 98-101)
4. Handle submodule (gitlink) paths and catch every error: record and check exit 2 on any error. (evidence: render.mjs:464 submoduleAllow)
5. Update references/checklist.md:74 so the suite-mark rows are also "standard rows: never copy them". (evidence: skills/bootstrap-project/references/checklist.md:74)
6. Have auto-pipeline.sh --cleanup remove "$RUNS_DIR/$slug"-suite-*.json, or have ship use an e2e mark only when this run's Timeline recorded it. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:614-616)
7. Make the PR-body time unambiguous: check prints local HH:MM, or take it from the Timeline line. (evidence: plan line 15)
8. In the self-test, run git with a made-up identity, commit.gpgsign=false and git init -b main; say so under Harness constraints.

ADD THESE EDGE CASES:
- Rename after record (both paths listed, exit 1).
- A submodule pointer in the diff.
- check without --version-file on a mark recorded with one.
- A relaunch of the same slug that finds an old e2e mark.
- A full run that writes untracked, not-ignored output files (the next check exits 1).

Do not change anything the validation did not flag.
```

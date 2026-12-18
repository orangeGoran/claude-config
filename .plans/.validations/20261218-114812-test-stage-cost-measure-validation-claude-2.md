**Validation round:** 2

## Plan validation: 20261218-114812-test-stage-cost-measure.md

**Verdict:** APPROVE WITH CHANGES

Round-1 fixes F1-F14 landed and are consistent across Goal, Decisions, Hard rules, Steps 5-14, Tests and How to verify. Two of the new test fixtures cannot pass against the current graph code (`importGraph()` / `testsOf()` of the template `suite-mark.mjs`); both are fixture fixes, not design changes.

### Blocking issues

- [Discrepancy / test not achievable] The `nameKey: false` case says `src/gamma.mjs` has "no graph test" and gives `[]` with `nameKey: false`, `test/key.test.mjs` with the default. But the same fixture has `tools/roots.mjs` with the text `'src/'`. In the template `suite-mark.mjs:653-656` that text is a folder text (`dirText` true, `folderText` true), and `resolveOne()` at `:630` returns `below.get('src')`, which holds every file below `src/`, `src/gamma.mjs` included. So `tools/roots.mjs` imports `src/gamma.mjs`, `reachedTests('src/gamma.mjs')` = `[test/roots.test.mjs]`, and `testsOf()` at `:731` takes the `reached.length` branch: the default gives `[test/roots.test.mjs]` (no `test/key.test.mjs`, because `byKey(otherTests)` reads only non-JS tests, `:689`), and `nameKey: false` also gives `[test/roots.test.mjs]`, not `[]`. — plan lines 99 and 105 — the case fails, or the implementer changes the fixture silently. — Fix: move the file out of `src/` (for example `util/gamma.mjs`, which no file imports and no folder text names). Then the default gives `[test/key.test.mjs]` through `byKey(testFiles)` and `nameKey: false` gives `[]`.
- [Discrepancy / test not achievable] The `scopeVariants` case says "`no-folders` picks fewer files than `today`" for a change of `tools/roots.mjs`, `test/roots.test.mjs` and a new `test/extra.test.mjs`. The folder rule only adds edges out of `tools/roots.mjs` (to the `src/` files, `suite-mark.mjs:630,641`); no file links to `tools/roots.mjs` through a folder text. So `today` = `{test/roots.test.mjs, test/extra.test.mjs}` and `no-folders` = the same 2 files. — plan line 116 — the assertion fails. The `prTests 2` / `prTestsPicked 1` part is correct for this change (only `tools/roots.mjs` is a code path; its importer is `test/roots.test.mjs`). — Fix: a change that edits `src/b.mjs` and `test/reg.test.mjs` and adds `test/extra.test.mjs`: `today` picks `{reg, roots, extra}` = 3 (`src/b.mjs` reaches `test/roots.test.mjs` through the `'src/'` folder text), `no-folders` picks `{reg, extra}` = 2; `prTests` = 2, `prTestsPicked` = 1 (`test/reg.test.mjs` through `lib/registry.mjs`; `test/extra.test.mjs` not). Or keep the change and drop the "fewer" assertion from this case, and assert "fewer" in a second change.

### Non-blocking concerns

- [Edge case / step 3] `cut` says "`reachedTests()` never queues them", and step 9 says "A `--cut` path that is in the change is still a path of the change; it is only not walked through". `reachedTests(p)` puts `p` in the queue first (`suite-mark.mjs:705`). It is not clear whether a cut path that is itself `p` is walked from (its importers found) or not. With `--cut apps/dashboard/features/index.mjs` and a change that edits that file, "not walked" gives no reached test, and `:731` then falls back to `byKey(testFiles)` with the key `features` (base name `index.mjs` repeats), which can pick many files. — Say which one, and add a selftest case for a cut path that is also `p`.
- [Edge case / step 9] "removed in `finally` ... with `git worktree remove --force`" plus the test "also after a thrown error (a bad head ref)": with a bad ref, `git worktree add` fails before the folder is a worktree, so `git worktree remove --force` in `finally` also throws and hides the first error. — Say: remove only when the add succeeded (or ignore the remove error), then `git worktree prune` and `rmSync` the temp folder.
- [Clarity / Codex window] Decision line 28 sets `from` = Launched − 1 min; the mirror line 54 says "start from `from` − 1 min to `to` + 1 min" (`codexRunUsage()` adds `SLACK_MS` = 60 s itself, `run-stats.mjs:23,104`). Read together, that is a 2-minute slack. — Say the slack is applied once.
- [Clarity / wait rule] Decision line 30: "a call whose arguments match `write_stdin`". `write_stdin` is a tool name, not an argument text (the test at line 112 counts "2 `write_stdin`" calls). — Say "a `write_stdin` call, or an `exec_command` whose command matches ...".
- [Commands] Step 12 adds a "(hand-run only)" Commands row and no allow rule. AGENTS.md says a new row gets a `permissions.allow` rule in the same change; the precedent is the A/B rows, which are hand-run only and have no rule either (`.claude/settings.json` has no `ab.mjs` rule). The lead chat runs the 6-run command after the merge; if that chat is headless, the command needs an allow rule (owner, by hand, in `.claude/settings.json`) or a permission prompt. — Name this in the plan or in the Open items.

### Edge cases the plan should address

- A `--cut` path that is also the changed path itself (see above) — decides whether the `cut` and `combined` counts are real.
- `git worktree add` fails (bad ref) — the `finally` must not throw over the first error.

### Checked and correct

- Template `run-usage.mjs` exports `parseLog`, `loadSessionUsage`, `applySessionUsage`, `loadSubagents`, `phaseRows`, `applyCosts` and has the `realpathSync(process.argv[1])` entry guard (`run-usage.mjs:103-712`).
- `importGraph(root, files, extra = [])` at `suite-mark.mjs:610`, `testsOf(root, paths, e2ePatterns, unitTestPatterns = [])` at `:685`; the folder branches named in step 2 are `:630` and `:641`; `changeOf(root, base, versionFile)` at `:420`; `isUnitTestPath`, `e2ePathsOf`, `unitTestFilesOf` are exported.
- The `folders: false`, `testWalk: false`, `cut` and `importGraph(..., { folders: false })` selftest cases are achievable with the fixture as written.
- `prTests 2 / prTestsPicked 1` is achievable for the stated change.
- Report lines exist in a real run report: `- **Launched**:`, `- **Worktree**:`, `codex test: started`, `test engine: codex → claude (tests failing)`, `test step: scope full exit 0 — scoped: 205 test files (9 changed files)`; the `-codex-test.txt` file has `- failed: ` lines.
- `test/bootstrap-project-pipeline-skill.test.mjs:193` runs the rendered template selftest (round-1 F5).
- Lane line matches `lane-check.mjs plan` (prints `full (R1 size: 6 files, limit 4)`).
- How to verify: `node .claude/scripts/check-slot.mjs one ...` (several files accepted) is allowed by `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38` and `RUN_EXTRA_ALLOW`, `auto-pipeline.sh:82`); both `grep -n` lines by `Bash(grep *)` (`settings.json:25`). No deny rule matches. No test runner outside the test line. Each command can fail.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint: not applicable)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (two fixture cases cannot pass as written)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261218-114812-test-stage-cost-measure.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Tests -> Unit tests (selftest fixture), move `src/gamma.mjs` out of `src/` (for example `util/gamma.mjs`, no importer, no folder text names it). Today the text `'src/'` in `tools/roots.mjs` links every file below `src/` to it, so `src/gamma.mjs` is reached by `test/roots.test.mjs` and `nameKey: false` does not give `[]`. Update the fixture list and the `nameKey: false` case. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:630, :731)
2. In Tests -> `scopeVariants`, change the fixture change so that `no-folders` really picks fewer files: edit `src/b.mjs` and `test/reg.test.mjs` and add `test/extra.test.mjs`; then today = 3 files, no-folders = 2, prTests = 2, prTestsPicked = 1. A change of `tools/roots.mjs` gives the same 2 files for both variants. (evidence: suite-mark.mjs:630, :641, :721)

SHOULD FIX:
1. Step 3 / step 9: say whether a `cut` path that is itself the start path p is walked from, and add a selftest case for it. (evidence: suite-mark.mjs:705, :731)
2. Step 9: run `git worktree remove --force` only when the add succeeded (or ignore its error), then `git worktree prune` and remove the temp folder, so a bad head ref throws its own error. (evidence: plan Tests scopeVariants "a bad head ref")
3. Decisions "The Codex window" and Reference implementation mirror: say the 1-minute slack is applied once. (evidence: apps/dashboard/features/insights/run-stats.mjs:23, :104)
4. Decisions "A wait is a tool call that only waits": say "a `write_stdin` call" (a tool name), not "arguments match `write_stdin`".
5. Name in the plan that the new hand-run Commands row has no allow rule (as the A/B rows), so a headless lead chat needs an owner-added rule or a permission prompt for the 6-run command.

ADD THESE EDGE CASES:
- A `--cut` path that is also the changed path itself.
- `git worktree add` fails on a bad ref: the cleanup must not hide the error.

Do not change anything the validation did not flag.
```

.plans/.validations/20261218-114812-test-stage-cost-measure-validation-claude-2.md

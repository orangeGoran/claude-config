**Validation round:** 4

## Plan validation: 20261201-163115-suite-marks.md

**Verdict:** APPROVE WITH CHANGES

The design from round 3 holds up against the repo. The three commands (`start`, `record`, `check`), the `@@IF HAS_VERSION_BUMP@@` / `@@IFNOT HAS_VERSION_BUMP@@` blocks, the use of realpathSync, `drop_suite_marks` and the retry rule all match the code they depend on. One mechanical defect from the round-3 edit damaged the plan file itself, and it must be fixed before the plan runs.

### Blocking issues
- [Discrepancy / plan integrity] The round-3 edit corrupted the plan file. Line 36 ends with `` `^[a-z0-9-]+ `` and then holds a second copy of the plan, from `# Plan: Suite marks …` to the Hard rules (lines 36–70). The Contracts bullet then goes on at line 71 with ` (the skills use `full` and `e2e`):`. This is the signature of a JavaScript `String.replace` whose replacement text held `` $` ``: the `$` closing the regex `^[a-z0-9-]+$` and the backtick after it were read as "the text before the match". — `.plans/20261201-163115-suite-marks.md:36-71` (`grep -n "^# Plan\|^## Goal"` finds `# Plan` at lines 1 and 36 and `## Goal` at lines 6 and 41); pre-round-3 line 36 has the correct `` `^[a-z0-9-]+$` (the skills use … `` — Why it breaks: (1) the suite-name contract lost its `$` anchor, so an implementer who copies it gets a regex that accepts `full!` or `full/../x`, a suite name that goes into the mark file name (`markPath`); (2) the plan has two Goal, Context and Hard rules sections, and the Contracts section begins in the middle of a sentence. — Fix: in line 36, replace everything from `` `^[a-z0-9-]+ `` through line 70 with `` `^[a-z0-9-]+$` ``, so that the line reads `` … three commands; `<suite>` matches `^[a-z0-9-]+$` (the skills use `full` and `e2e`): ``. Make the edit with a tool that does not expand `$` patterns (the Edit tool, not `String.replace` with a string replacement).

### Non-blocking concerns
- [Edge case wording] Step 1 (line 143) says that an untracked nested git repository "gives `160000:uninitialized` or an error … so a tree with one never reuses a suite". That is not true for a clean nested repository that has commits. `git ls-files --others --exclude-standard` lists it as `dir/`. `rev-parse --show-toplevel` of that folder is the folder itself, so the realpath check passes. `status --porcelain` prints nothing, so the entry is `160000:<its HEAD>`, and that entry can be the same at start, record and check. The result is still safe (a commit or an edit inside it changes the entry), but the sentence is wrong. — Suggestion: write "gives `160000:<HEAD>`, `160000:dirty`, `160000:uninitialized` or an error; a change inside it always counts", or drop the "never reuses" claim.
- [Consistency] Contracts (line 73) says `record` "renames the pending mark to `<slug>-suite-<suite>.json` with `recordedAt` = now". Step 1 (line 142) says it writes the mark to a temp file, renames it, then deletes the pending mark. Both give the same result, but give one wording. Also say that the bad-mark field check (line 76: "`recordedAt` is not a date → bad") does not apply to the pending mark, which has no `recordedAt`, so that `record` does not reject every pending mark.
- [Edge case] A failed run, or a pass only through the item 2a retry, leaves `<slug>-suite-<suite>.pending.json` in place (Step 5, line 175: "record nothing"). This is safe because `start` deleted the mark and `check` reads only the mark. But a later `record` without a new `start` would turn a pending mark from a run that failed into a mark. — Suggestion: in Step 5, after a failed run or a pass through a retry, the step also skips any later `record` of that suite until a new `start`. Or `start` writes a run id that `record` must get. At minimum, add a unit case: start, then record twice, and the second record exits 2 (no pending mark).

### Edge cases the plan should address
- A pending mark left behind by a failed run, then `record` without a new `start` (see above). It matters because that record would mark a run that failed as green.

### Checks done (no finding)
- `render.mjs:832` accepts a directive line with leading spaces, so the indented `@@IF HAS_VERSION_BUMP@@` lines in Step 5 render. `render.mjs:845` skips the lines of a block that is off before it replaces placeholders, so `@@CHANGELOG_VERSION_FILE@@` (an empty string when there is no bump, `render.mjs:602,792,808`) is never rendered empty. Blocks nest through the stack (`:842`), so the blocks inside item 5.5's `@@IF MOD_DECISION_SHEET@@` render. `skill-5-ship/SKILL.md:148-153` is the pattern that the plan names.
- `auto-pipeline.sh`: `RUNS_DIR=` is at line 43, before the CONFIG marker at line 45, and `pipelineBash` (`test/bootstrap-project.test.mjs:118-123`) slices CONFIG to `usage() {` (line 97). So `RUNS_DIR` from the env survives under `set -u`, and the multi-line function matches the `^\}` regex. `echo "== $slug =="` is at line 771 and `rm -f "$RUNS_DIR/$slug-settings.json"` at line 614 (`--cleanup`). `run_commands()` is at lines 317-328, after the `PREFLIGHT_CMDS` loop. The glob `"$RUNS_DIR/$1"-suite-*.json` also matches `*.pending.json`.
- `rule_matches` (`auto-pipeline.sh:302-314`) matches `node .claude/scripts/suite-mark.mjs check full --report x.md` against `Bash(node .claude/scripts/suite-mark.mjs *)`. `runExtra` goes into `RUN_EXTRA_ALLOW_BASH` (`render.mjs:668`), so the preflight test at `test/bootstrap-project.test.mjs:278-292` still passes.
- `skill-3-test/SKILL.md:4` (argument-hint), `:157` (background full run) and `:159` (item 2a retry) match Steps 5 and 6. `skill-auto-pipeline/SKILL.md:17,78,91,92,172,207` match Steps 6–8 (`<base>` is a bare branch name, so `origin/<base>` is correct). `skill-5-ship/SKILL.md:132` is the "Nothing is pushed …" paragraph.
- The run-usage test (`test/bootstrap-project.test.mjs:1472`) and the explicit-imports test (`:1846-1855`) exist as the plan describes. The parent plan's line 26 holds "The pipeline records after the test step", and `docs/roadmap.md:37` holds the "is planned" text that Step 12 changes.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (the plan file is corrupted at lines 36–71)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261201-163115-suite-marks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Repair the corruption in Contracts. In line 36, replace everything from "`^[a-z0-9-]+" through the end of line 70 (a second copy of the title, Goal, Example, Context and Hard rules) with "`^[a-z0-9-]+$`", so the line reads: "- New CLI contract (template script, used by the skill texts), three commands; `<suite>` matches `^[a-z0-9-]+$` (the skills use `full` and `e2e`):". Use the Edit tool, not a String.replace whose replacement text contains "$`". (evidence: .plans/20261201-163115-suite-marks.md:36-71; the file has "# Plan" at lines 1 and 36 and "## Goal" at lines 6 and 41)

SHOULD FIX:
1. Step 1, the untracked nested repository bullet: say that a clean nested repository with commits gets "160000:<HEAD>" and that a change inside it always counts. Remove "never reuses a suite". (evidence: plan line 143; git ls-files --others lists it as "dir/", and its show-toplevel is the folder itself)
2. Give one wording for how `record` writes the mark (rename the pending mark, or write a temp file, rename it and delete the pending mark). Say that the bad-mark check of `recordedAt` does not apply to the pending mark. (evidence: plan lines 73, 76, 142)
3. Step 5: after a failed run or a pass through a retry, no `record` of that suite runs until a new `start`. Add a unit case: start, record, record again → the second record exits 2. (evidence: plan line 175)

ADD THESE EDGE CASES:
- A pending mark that a failed run left behind, then `record` without a new `start`: it must not become a mark.

Do not change anything the validation did not flag.
```

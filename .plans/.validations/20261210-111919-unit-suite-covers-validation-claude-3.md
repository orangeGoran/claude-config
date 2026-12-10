**Validation round:** 3

## Plan validation: 20261210-111919-unit-suite-covers.md

**Verdict:** APPROVE WITH CHANGES

The round-2 edits are correct against the code, and they reached every section they had to reach. I found no blocking issue. Four small points remain.

### Round-2 changes checked

- **Signatures used in step 2 exist as the plan uses them.** In `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs`:
  - `git(args, cwd)` (exported, line 82). The plan's call `git(['merge-base', 'HEAD', a.base], root)` has the right argument order, the same as `start` at line 553 and `changeOf()` at line 339.
  - `oneLine(buf)` (module-level const, line 87). `main()` can use it.
  - `ignored(p)` (exported, line 95). It matches only `.plans/` and `changelog.d/`.
  - `changedPaths(cwd, base)` (exported, line 115). It returns diff paths, untracked paths and every index submodule. After the `ignored()` filter, only `.plans/` and `changelog.d/` paths stay.
  - `coveredPaths(changed, patterns)` (line 306), `changeOf(root, base, versionFile)` (line 338), `changedEntries(cwd, mark)` (line 219), `readMark(file, suite, pending)` (private, line 249, gives `reason: 'missing'` for ENOENT), `listPaths()` (line 276), `normalVersionFile()` (line 311) and `ALWAYS_CHANGED` (line 59) all exist.
- **The merge base is always computed, and a bad base is always exit 2.** The `git merge-base` call throws, and the `catch` at line 594 returns 2 without deleting a mark (lines 596–599 delete only for `start`/`record`). Contracts, Decisions ("always reads `--base`"), step 2 and the Tests ("a valid mark and `--base no-such-ref` → exit 2"; "a bad base with no mark → exit 2") all say the same thing.
- **`parseArgs()` change.** Line 490 rejects `covers` unless the suite is `e2e`. Line 509 rejects `--base`/`--version-file` for every command except `start`. Step 2 says `covers full` needs `--report` and `--base` and takes an optional `--version-file`, so both lines must change. The step text makes that clear.
- **The ignored-path `extra`.** Contracts ("with or without a mark", "`n` does not count the ignored paths"), Decisions, step 2 ("In both cases add `extra` to `hit`"), Tests (one case with a mark and one without, both using `^changelog\\.d/`) and checklist step 9 ("a pattern that names `.plans/` or `changelog.d/` counts there too") all agree.
- **"→ the next bullet".**
  - `skill-auto-pipeline/SKILL.md:157` ends with "Any other case (…) → the ordinary path below." Step 5 changes only that occurrence.
  - The earlier "a non-zero `record` → not green: the ordinary path below runs "Test (full)" … (it counts as the Fix round's next Final run" in the same bullet is kept. That is correct: it bypasses Covers, in line with the Fix-round decision.
  - "First the two cases of a run with fresh sessions:" exists at line 156.
  - No test asserts the old text. `grep "ordinary path"` on `test/bootstrap-project.test.mjs` finds nothing.
- **Covers wording for a Scoped gate fallback.** Scoped gate item 3 (line 153) leads to "the full run of the **Final run** below", which is item 2. The text "Exit 0 → no full run (also for a Scoped gate that fell back to it) … in the Final run, the Verification row is …" fits. The Suite cut needs gate `final unit-suite run` (line 158), so a Scoped gate never cuts, and the Covers → Suite cut order does not change that.
- **Existing tests that must keep passing.**
  - The order test at `test/bootstrap-project.test.mjs:2358` (`check full` < `start full` < `record full`) holds: the Covers text has "covers full", not "check full" or "start full".
  - The order test at `test/bootstrap-project.test.mjs:4809-4810` (Suite result < Suite cut < "Right before it, run:") holds, because Covers is placed between those two bullets.
  - The ship test at `:2497-2499` still passes: the new "One exception" sentence still ends with "and reruns flaky files alone (below)." and "A second: …" follows it.
  - The `:2481` and `:2523` exact assertions are listed in Breaking changes and step 8.
- **The `(suite-mark covers)` skipped rule exists.** `run-report.mjs:524` has `result.endsWith('(suite-mark covers)')`.
- **Consumer search.**
  - `grep -rn "unitPaths\|covers full"` in `skills/`, `test/`, `apps/` and `.claude/scripts` finds nothing.
  - The label "Suite mark: covers (pipeline runs)" appears only in `render.mjs:629`, `test/bootstrap-project.test.mjs:2130` and the root `AGENTS.md:110`.
  - Every `e2ePaths` file has a matching `unitPaths` entry in Affected files. This mirrors commit 5363cff (smart-re-runs).
- **Allow rules for How to verify.** `.claude/settings.json` has `Bash(node --test*)` (line 38), `Bash(grep *)` (line 25), `Bash(node .claude/scripts/changelog-validate.mjs*)` (line 46) and `Bash(node .claude/scripts/check-slot.mjs *)` (line 36). No deny rule matches. Every grep line can fail (exit 1 with no match).
- **No contradictions.** Goal, Contracts, Decisions, Steps 2/5/9, Tests and Harness constraints agree. This covers the exit codes, the order Suite result → Covers → Suite cut, the Fix round exclusion, `n` versus the ignored paths, and the bad base.

### Blocking issues

None.

### Non-blocking concerns

- [Edge / docs] **A pattern that names `changelog.d/` means the suite never skips.**
  - Evidence: step 2 computes `extra` against the merge base, not against the mark. Step 10 adds a `changelog.d/` release note in every run.
  - Result: a project whose `unitPaths` names `changelog.d/` gets `covers full` exit 1 in every run that has a release note. With a mark, the note added before the green run still counts. This is safe, but the checklist row in step 9 says only "counts there too".
  - Suggestion: add "(every run adds a release note, so such a pattern makes every run covered: safe, but it never skips)". The same row already has a note of this kind for the lockfile.
- [Edge] **A Scoped gate fallback that failed, then a Covers skip.**
  - Evidence: `skill-auto-pipeline/SKILL.md:152` says "after a fix, the gate runs again from item 1". Line 176 defines the **Fix round** as "a failed Final run".
  - Gap: it is not clear whether a failed full run in a Scoped gate fallback (for example the test step) is a "Fix round". If it is not, then after the fix the gate falls back again, and Covers can skip. The Final run then also skips, with no mark.
  - Why it matters: a full run can fail for a change that Covers calls "not covered" only when the base is red or the `unitPaths` list is wrong. In that case the PR shows `skipped — not covered` while the Timeline holds a failed full run.
  - Suggestion: in step 5, say that the Covers bullet also does not run after a failed full run of a Scoped gate fallback. Or name it as a known limit in Harness constraints.
- [Scope / Open items] **Step 12 does not list the root `AGENTS.md`.**
  - Evidence: step 12 names "This repo's own `.claude/scripts/` and `.claude/skills/` copies". The root `AGENTS.md:110` also holds the old row label "Suite mark: covers (pipeline runs)", which changes only with this repo's bootstrap upgrade.
  - Suggestion: add `AGENTS.md`/`README.md` Commands rows to that Open point. No test reads the root `AGENTS.md` row, so nothing breaks before the upgrade.
- [Clarity] **The Timeline line for exit 2.**
  - Evidence: the line `<gate>: covers full exit <code> — <its output>` takes the output of the command. For exit 2, `covers full` writes its message to stderr (Contracts; the same as `covers e2e` at suite-mark.mjs:576-578).
  - Suggestion: write "its output (stdout or stderr)". Without it, the exit-2 line can end with an empty reason.

### Edge cases the plan should address

- A project whose `unitPaths` names `changelog.d/`: every run is covered (see above). The checklist row should say so.
- A failed full run in a Scoped gate fallback, followed by a fix: Covers can skip there and in the Final run. Exclude this case, or document it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no endpoint; the CLI exit 0/1/2 and usage cases are covered)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 9, add this to the checklist row for `pipeline.unitPaths`: a pattern that names `changelog.d/` makes every run covered, because every run adds a release note and the ignored paths are compared against the merge base, also with a mark. This is safe, but the suite never skips. (evidence: plan step 2 `extra` from `changedPaths(root, mb)`; step 10 adds a changelog.d note)
2. In step 5, say whether the Covers bullet runs after a failed full run of a Scoped gate fallback. Recommended: it does not; treat that retry like the Fix round. Otherwise, name it as a known limit in Harness constraints. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:152 "after a fix, the gate runs again from item 1", :176 Fix round is "a failed Final run")
3. In step 12, add the root AGENTS.md/README.md Commands rows (the "Suite mark: covers" label and the new "covers full" row) to this repo's bootstrap-upgrade Open point. (evidence: AGENTS.md:110)
4. In step 5, write the Timeline line as `<gate>: covers full exit <code> — <its output (stdout or stderr)>`, because exit 2 writes its message to stderr. (evidence: suite-mark.mjs:576-578)

ADD THESE EDGE CASES:
- A unitPaths pattern that names changelog.d/: every run with a release note is covered.
- A failed full run in a Scoped gate fallback, then a fix: Covers must not hide the earlier failure.

Do not change anything the validation did not flag.
```

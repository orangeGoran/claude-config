**Validation round:** 1

## Plan validation: 20261210-102505-compaction-defects.md

**Verdict:** APPROVE WITH CHANGES

The design is sound. The root cause of defect 4 is right, and the references mostly match the code. Four blocking defects must be fixed before the plan runs: the plan names a client in a public file, the bash in step 8 breaks under `set -u`, `new_cut_line()` behaves wrongly when the copy file is missing, and one "How to verify" command has no allow rule. All four have small fixes.

### Blocking issues

- [Public repo: no private data] The plan names the client's web repo. Line 50 says "Read-only look at the web repo (`<client>-solver-web`, main checkout)". The plan's own Hard rules line 80 says "The web run is named only by its slug". The files under `.plans/` are committed to the public repo (`git grep` finds the same client name in older tracked validation files, which shows that these files are published). — `.plans/20261210-102505-compaction-defects.md:50` — This breaks the hard rule "files hold no client names". — Fix: replace the repo name with "the web repo" and keep only the run slug.

- [Wiring / set -euo pipefail] Step 8 adds `[ -z "$cuts_before" ] || rm -f "$cuts_before"` as the first use in the loop. But `start_session()` declares `local log_offset="" start_mark="" cuts_before` (`auto-pipeline.sh:833`). `start_mark` gets `""` for this reason, and `cuts_before` gets no value. The script runs with `set -euo pipefail` (`auto-pipeline.sh:40`), and the background block inherits it. In bash 4 and 5, `local x` with no value leaves `x` unset, so the first pass stops with "cuts_before: unbound variable" and no session starts. I reasoned this from bash semantics and did not run it; the chain tests would prove it. — Fix: in step 8, also change the declaration to `cuts_before=""`, or say "declare `cuts_before=""` on line 833".

- [Step correctness / wrong test expectation] Step 7 says that for `new_cut_line()`, "a missing or empty copy file → every cut line counts as new". The step's command is `cut_lines "$1" | grep -vxF -f "$2" 2>/dev/null | tail -n 1 || true`. An empty copy works: with `/usr/bin/grep` (BSD grep 2.6.0-FreeBSD), `grep -vxF -f /dev/null <file>` printed every line, and GNU grep does the same. A missing copy fails: `/usr/bin/grep -vxF -f <missing> <file>` exits 2 with "No such file or directory" and prints nothing. The `2>/dev/null` hides the error, so the result is empty, not "the last cut line". Test (d) in **Tests** ("`new_cut_line` with a missing copy file prints the last cut line") would therefore fail. — `.plans/20261210-102505-compaction-defects.md:152,184` — Fix: in `new_cut_line()`, use `/dev/null` when `$2` is not a readable file (for example `local copy="$2"; [ -f "$copy" ] || copy=/dev/null`), and keep test (d).

- [How to verify / allow rules] `bash -n skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` (plan line 217) has no allow rule. `.claude/settings.json` `permissions.allow` has no `Bash(bash -n*)` (only `Bash(bash .claude/scripts/workflow-complete-step.sh*)`, line 45). `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:71`) has none either, and neither do the fixed rules of `write_run_settings()` (`git add/commit/restore/mv/rev-parse/hash-object`, `mkdir`). A headless run stops as BLOCKED when it reaches this command. — Fix: delete that line. The existing node test "…and the script parses" (`test/bootstrap-project.test.mjs:4697`) already parses the rendered script, and plan line 188 relies on it.

### Non-blocking concerns

- [Breaking changes / tests] An existing assert breaks and the plan does not list it. `test/bootstrap-project.test.mjs:1926` (test "the pipeline applies the policy first, only with the decision-sheet module", line 1917) asserts the text `'write the \`--out\` file empty with the Write tool each time before you follow the sheet'`, which step 6 removes. The test name does not match the step 11 `--test-name-pattern` ("decision-sheet" has a hyphen), so only the full suite finds it. — Suggestion: name this test under Affected files and Tests, and replace the assert with the new `decision sheet: start` sentence.

- [Breaking changes / tests] The existing assert `test/compact-hooks.test.mjs:339` (`offWindow`/`offFresh` have no `hooks`) fails as soon as the guard is added. Plan line 170 describes the new state ("hooks has only PreToolUse") but does not say that this line must change. — Suggestion: say "replace the assert at line 339".

- [Root-cause facts, defect 4] The plan says (lines 22 and 53) that the older `Document starts` cut line was "launcher-appended", and that "the model writes its Timeline lines with `run-report.mjs timeline`". The launcher writes no cut line: `grep "handoff: written"` in the template finds only comments and the two readers (`auto-pipeline.sh:575-608,803`). The skill writes them (`skill-auto-pipeline/SKILL.md:86-95`). In the web run, the test and verify sessions wrote their lines (web report lines 101-116, cut lines 105 and 116) with an Edit/Write tool: the run log has the structured patch `"+- 18:47:50 — browser test: …","+- 18:47:55 — Test done: status TESTED"`. They appended the lines at the end of the file, after the hook lines of lines 95-100. The conclusion stays right (file order ≠ time order; `tail -n 1` took line 116 `Document starts` while the status was `DOCUMENTED`; line 50 is the suite cut; line 223 is "headless session exited"), and the fix does not depend on who wrote the line. — Suggestion: correct the two sentences. Consider extending the new **Report protocol** bullet to "write every Timeline line with `run-report.mjs timeline`".

- [Freshness check of defect 2] Step 6 checks for "a `decision sheet: written` line after the newest `decision sheet: start` line" only inside the `## Timeline` section. The web run shows that a model sometimes appends Timeline lines at the end of the file with the Edit tool. A `start` line written that way is not seen, and an older `written` line passes the check. — Suggestion: compare the newest `start` and `written` lines in the whole file. Alternatively, let `run-report.mjs sheet` also write the `start` line (for example a `--begin` call), so that one script writes both lines into the same place.

- [Example inaccuracy] Example step 3 says "the sheet check of item 5 fails until a `written` line follows the newest `start` line, so the session builds the sheet again". But `skill-auto-pipeline/SKILL.md:294` says that a failed sheet check writes `decision sheet: failed`, sets `BLOCKED: decision sheet (…)` and ends the session. — Suggestion: describe the real path. After a compaction, the session continues the sheet. Only a run that reaches the check without a `written` line becomes BLOCKED, and a resume builds the sheet again.

- [Write tool on an existing .tmp] The Claude Code Write tool refuses to overwrite an existing file that the session has not read. Step 5 keeps `<out>.tmp` after an exit 2 ("the temp file stays for the next try"). A retry, or a new session after a compaction, then hits "read it first". — Suggestion: add to the Step 5 text "When `<out>.tmp` exists, read it first, then write it". Alternatively, `sheet` deletes the `.tmp` file on a failed check (the reason is printed).

- [Tests that pass without the fix] Several `run-report.mjs sheet` refusal tests (no `.tmp` → exit 2; `--from` not `<out>.tmp`; `--out` outside the folders; a symlink) also pass before step 4, because an unknown command already exits 2 (`run-report.mjs:647`, `main()` returns 2). — Suggestion: also assert the stderr reason of each case (for example `/--from must be <--out>.tmp/`, `/the sheet is not complete/`).

- [Identical cut lines] `grep -vxF` compares lines as a set, not a multiset. A new cut line with the same text as an older one (the same second, the same phase) counts as "not new". Real runs rarely do this. The chain-test fake writes `date +%H:%M:%S` lines in quick succession, but I checked the existing cases (`bootstrap-project.test.mjs:4535,4957-4972`), and each one expects "no next phase" in that case, so they keep passing. — Suggestion: name this limit in the doc comment of `new_cut_line()`, or count occurrences (for example with `awk`) as the guard does.

- [Guard cost] Step 3 runs `checkReport()` (which runs two `git` commands through `repoRunDirs()`, `run-report.mjs:708-721`) before the path compare. That happens on every Edit, MultiEdit and Write of the session and its subagents, mostly for source files. — Suggestion: compare `realpathSync(file_path)` with `realpathSync(report)` first, and run `checkReport()` only on a match.

- [Guard simulation] `guardEdit()` builds the new text from `old_string` and `new_string`. Do not use `String.prototype.replace` with a string argument, because `$&`, `$'` and `$$` in `new_string` change the result. Use `indexOf` and `slice` (or `split`/`join` for `replace_all`). — Suggestion: say so in step 2, and add one self-test with `$&` in `new_string`.

- [Guard reason text] A Write based on a stale read drops the lines that the hooks or the launcher appended after the read. The guard then refuses it, which is correct, but the reason text only says to use `run-report.mjs timeline`. — Suggestion: add "Read the report again before you edit it."

- [MultiEdit] The project's own `PostToolUse` matcher is `Edit|Write|NotebookEdit` (`.claude/settings.json:83`), with no MultiEdit. Keeping `MultiEdit` in the matcher is harmless. — No change needed. Note in the plan that a missing tool name in the matcher only means that no hook runs for it.

- [Contracts wording] Step 10 says "In the `Edit` list, add the two Timeline lines". `references/contracts.md` **Run report** (lines 46-67) has no "Edit list". — Suggestion: name the bullet (for example a new bullet after line 64, or the fresh-sessions bullet at line 62). Also update the "Path rule" bullet of **Run report lines** (line 96: "`--report` is an existing…"), because `sheet` makes `--report` optional.

- [Estimates vs measurements] "one run's Timeline had 21 compaction entries for 16 compactions of the main session" (line 12) gives no command or run that measured it. — Suggestion: name the run and the count command (for example `grep -c "compaction inside a step: session"` against the `compact_boundary` count in the log).

- [Hook facts, not verified] I cannot verify from the repo that `agent_id` is in the input of a subagent's `PreCompact` and `SessionStart` hooks, because no copy of the hook docs is in the repo. The PreToolUse deny JSON shape (`hookSpecificOutput.hookEventName/permissionDecision/permissionDecisionReason`, exit 0) matches the documented shape as I know it. The plan already lists the real check as an Open point in step 12 and under Harness constraints, so this is acceptable.

### Edge cases the plan should address

- The copy file is missing (mktemp failed or the file was deleted) → `new_cut_line()` must treat it as empty (blocking item 3).
- The first loop pass with an unset `cuts_before` under `set -u` (blocking item 2).
- A model that appends `decision sheet: start` with the Edit tool at the end of the file → the freshness check must still see it.
- A leftover `<out>.tmp` from an earlier failed try → the Write tool needs a Read first.
- A user-given `--out` outside `.plans/auto-runs` and `.plans/.decision-sheets` in an interactive `/decision-sheet` call → `sheet` refuses it. The Step 5 text must say which folders are allowed, or the interactive sheet cannot be written.
- Two cut lines with identical text (the same second) → a set compare counts the second line as not new.
- A report Write that is based on a stale read (a hook line was appended after the Read) → the guard refuses it. The reason must tell the model to read the report again.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (minor misstatements: "launcher-appended" cut line, the "Edit list" of contracts.md)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): missing the existing asserts `test/bootstrap-project.test.mjs:1926` and `test/compact-hooks.test.mjs:339`
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: no HTTP API (N/A)
- [x] Restart after dashboard changes respected (no apps/dashboard file changes)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected: client repo name at plan line 50
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; internal contracts in references/contracts.md)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `bash -n …` has no allow rule

```
Update the plan at .plans/20261210-102505-compaction-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the client repo name from Context "Defect 4" and write "the web repo" with the run slug only. (evidence: .plans/20261210-102505-compaction-defects.md:50; hard rule "Public repo: no private data")
2. In step 8, also change the declaration in start_session() to cuts_before="" (today `local log_offset="" start_mark="" cuts_before`), so that the first `[ -z "$cuts_before" ]` does not stop the block under set -u. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:833 and :40)
3. In step 7, make new_cut_line() use /dev/null when the copy file does not exist. `grep -vxF -f <missing file>` exits 2 and prints nothing, so a missing copy now gives an empty result, not the last cut line. Keep test (d). (evidence: /usr/bin/grep -vxF -f <missing> exits 2; an empty file prints every line)
4. Delete `bash -n skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` from How to verify: it has no allow rule in .claude/settings.json, RUN_EXTRA_ALLOW or write_run_settings(). The existing node test "…and the script parses" covers it. (evidence: .claude/settings.json:4-51; .claude/scripts/auto-pipeline.sh:71; test/bootstrap-project.test.mjs:4697)

SHOULD FIX:
1. List the existing assert that step 6 breaks: test "the pipeline applies the policy first, only with the decision-sheet module" asserts 'write the `--out` file empty with the Write tool each time before you follow the sheet'. Replace it with the new sentence, under Affected files and Tests. (evidence: test/bootstrap-project.test.mjs:1917-1926)
2. Say that the assert at test/compact-hooks.test.mjs:339 (no `hooks` with the window off) changes to "hooks has only PreToolUse". (evidence: test/compact-hooks.test.mjs:336-339)
3. Correct the root-cause text. The launcher writes no cut line. In the web run, the test and verify sessions appended their Timeline lines (also the Verify/Document cut lines) at the end of the file with an Edit/Write tool, not with run-report.mjs timeline. Extend the new Report protocol bullet: write every Timeline line with run-report.mjs timeline. (evidence: auto-pipeline.sh has no echo of "handoff: written"; the web run log has the patch "+- 18:47:55 — Test done: status TESTED")
4. Make the decision-sheet freshness check read the whole file (the newest `decision sheet: start` and `decision sheet: written` lines in file order), or let run-report.mjs write both lines. A `start` line appended outside ## Timeline must not let an old `written` line pass.
5. Fix example step 3. A failed sheet check sets BLOCKED and ends the session; it does not "build the sheet again" in the same session. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:294)
6. In the step 5 text, say: when <out>.tmp exists, read it first (the Write tool refuses to overwrite an unread file). Alternatively, let `sheet` delete the .tmp file on a failed check.
7. In the run-report.test.mjs refusal cases, also assert the stderr reason, so that each case fails before step 4 (an unknown command already exits 2). (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:647)
8. In the guard (step 3), compare the real paths before checkReport(), so that an edit of a source file runs no git command. (evidence: run-report.mjs:708-721)
9. In guardEdit() (step 2), apply old_string/new_string with indexOf/slice, not String.replace with a string (`$&`, `$'`, `$$`). Add one self-test with `$&` in new_string.
10. Add "Read the report again before you edit it." to the deny reason.
11. In step 10, name the real bullet of references/contracts.md **Run report** (there is no "Edit list"), and update the Path rule bullet of **Run report lines** (line 96), because `sheet` makes --report optional.
12. Name the run and the command that measured "21 compaction entries for 16 compactions" (Goal item 1).

ADD THESE EDGE CASES:
- The copy file of cut lines is missing → every cut line counts as new.
- Two cut lines with identical text (the same second) → a set compare counts the second one as not new; document it or count occurrences.
- A `decision sheet: start` line appended by the Edit tool outside ## Timeline.
- A leftover <out>.tmp from an earlier try (the Write tool needs a Read first).
- An interactive /decision-sheet with a user --out outside .plans/auto-runs and .plans/.decision-sheets → `sheet` refuses it; say so in Step 5.
- A report Write based on a stale read (a hook line was appended after the Read) → the guard refuses it; the reason says to read again.

Do not change anything the validation did not flag.
```

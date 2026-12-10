**Validation round:** 2

## Plan validation: 20261210-102505-compaction-defects.md

**Verdict:** APPROVE WITH CHANGES

The round 1 edits hold up against the code. I found nothing blocking. Six small points remain: weak "no output" asserts, one test sub-block that the plan does not name, one missing shared-file note, test names that must match the name pattern, a slightly too broad decision bullet, and a `check-slot` note.

### Blocking issues

None.

### Verified (round 1 edits)

- **Step 7 awk, macOS.** The system awk (`awk version 20200816`, BWK) gives `FILENAME` = `-` for the stdin operand and `ARGV[1]` = the copy path. Command: `awk 'BEGIN{print ARGV[1]} END{print FILENAME}' /dev/null -` printed `argv1=[/dev/null]` and `end FILENAME=[-]`. So `FILENAME == ARGV[1]` is false for the report lines, also with an empty copy file.
- **Multiset logic.** I ran the exact program from step 7 with two files in place of the pipe. The same file as copy and input printed `NONE`. `/dev/null` as copy printed the last line of the input. Both match the plan's tests (f) and (d).
- **gawk / mawk.** Not verified live: neither is installed (`ls /opt/homebrew/bin/gawk /opt/homebrew/bin/mawk /usr/local/bin/gawk` → no such file). In both, `FILENAME` for the `-` operand is `-` or the empty string. Neither value can equal the copy path in `ARGV[1]`, which is never empty because a missing copy becomes `/dev/null`. So the compare is safe. Proof would be one run of test (d) on Linux CI.
- **Step 7, `/dev/null` fallback.** `[ -f "$copy" ] || copy=/dev/null` also covers an empty `$2`. `cut_lines` returns 0 (`|| true`), so `pipefail` does not trip.
- **Step 8, `cuts_before=""`.** `auto-pipeline.sh:833` declares `local log_offset="" start_mark="" cuts_before` with no value. The new `[ -z "$cuts_before" ] || rm -f …` reads the variable before the first assignment, so without `=""` the background block would stop under `set -euo pipefail` (line 40). The fix is correct. The chain tests prove it: `chainSetup().run()` waits for `COMPACTION_LINE` (`test/bootstrap-project.test.mjs:4446-4448`), and a block that stops never writes that line.
- **Step 8, `suite_cut_unfollowed`.** The "stop at verify" test (`test/bootstrap-project.test.mjs:5049-5059`) and `one suite cut per chain` (`:4957-4964`) keep their results. For 4961: the re-entry session writes a second suite cut, maybe in the same second as the first. The copy taken before that session holds the first cut, so the multiset compare counts the second one as new (F4 of round 1 was needed for exactly this). The result is ENDED, as the test asserts.
- **Step 4, `sheet`.** I read `parseArgs()` (`run-report.mjs:644-701`, the `--report is missing` check at :670), `checkReport()` (:729), `checkOut()` (:744), `writeAtomic()` (:764) and `main()` (:783). The sheet shape has exactly one start marker and one end marker (`decision-sheet/SKILL.md:136,200`), so the "exactly one" rule of `checkSheet()` fits the file. (`MARK_START_2` exists only in the PR body.)
- **Step 4, read-only folder test.** `chmodSync(runs, 0o555)` keeps `checkReport()` working, because it only uses `lstat`, `realpath` and read. `writeAtomic()` then fails on `writeFileSync(tmp, …, {flag:'wx'})` with EACCES, which is a plain Error, not a CallError. Step 4 asks for a separate "renamed, but the Timeline line failed" exit, so the implementer must wrap only the `addTimeline` write in its own try. The plan says this.
- **Changed existing asserts.** Both exist as the plan quotes them. The old sentence is at `test/bootstrap-project.test.mjs:1926`. The no-hooks assert is at `test/compact-hooks.test.mjs:339` (`offWindow`, `offFresh`, `noSlug`). The guard wiring fits `write_run_settings()` (`auto-pipeline.sh:319-341`).
- **How to verify, allow rules.** All 7 commands match an allow rule in `.claude/settings.json`: `Bash(node --test*)` (:38), `Bash(node .claude/scripts/changelog-validate.mjs*)` (:46) and `Bash(node .claude/scripts/check-slot.mjs *)` (:36, and in `RUN_EXTRA_ALLOW`). No deny rule matches (:52-67). All named files exist. The template self-tests have no `@@` placeholders, so they run in place.
- **Breaking changes.** `grep -rln "handoff_cuts\|next_fresh_phase\|suite_cut_unfollowed"` finds code only in the two `auto-pipeline.sh` copies and `test/bootstrap-project.test.mjs`. The other hits are plan and report files.
- **Private data.** No client name, private path or secret. The test data is made up.

### Non-blocking concerns

- [Tests that pass without the fix] Today `guard` is an unknown command: `run()` returns `stdout: ''` with the error on stderr (`compact-hooks.mjs:334`). So every "Guard allows … → no output" case in **Tests** (Edit of `## Implementation`, Write with every line, the handoff file, `Read`, bad stdin) passes before step 3 exists. — Suggestion: in each allow case, also assert that stderr is empty (or that the exit is 0 and stderr has no `unknown command`).
- [Test sub-block not named] The `next_fresh_phase … alone` test has a second helper list `['report_status', 'report_mode', 'handoff_cuts', 'phase_rank', 'next_fresh_phase']` (`test/bootstrap-project.test.mjs:4604`), and a `cuts()` block (:4683-4694) that tests `handoff_cuts` counts. One of its asserts checks a cut line with other text before the cut text (:4692). The plan names only `CHAIN_FNS` and new asserts (c) to (f). — Suggestion: say that both places switch to `cut_lines` and `new_cut_line`, and keep the "other text before the cut text" case as a `cut_lines` assert.
- [Shared files] `.plans/20261209-132846-ship-by-script.md:30,148` (#113) also edits `skill-auto-pipeline/SKILL.md` item 5 (it adds `ship.mjs case` sentences to items 5.1 to 5.5). This plan's **Shared files** bullet (line 63) names #113 only for `write_run_settings()` and `run_commands()`. — Suggestion: add item 5 to the #113 bullet. Its edits are in other sentences than this plan's sheet-check sentence, so git or `/merge-parent` can merge them.
- [How to verify] The test-name pattern of step 11 (`fresh sessions|next_fresh_phase|suite cut|…`) runs only the tests whose names match it. The plan does not name the new chain test (the web shape) or the new item 5 text test. — Suggestion: give them names that hold `fresh sessions` or `suite cut`, and `decision sheet`, or say that they are asserts inside the tests that the plan names.
- [Decision text] The decision bullet "`sheet` keeps every `--out` path that `/decision-sheet` accepts today" is a little too broad. `parseArgs()` refuses a value that holds `|`, `'`, a backtick or `$` (`run-report.mjs:61,659`), so a `--out` with such a character now fails, and it did not fail before. — Suggestion: name this exception in the decision bullet and in the contracts.md text of step 10. With the default path `.plans/.decision-sheets/<branch>.md`, this happens only for a branch name with one of these characters.
- [Behaviour change, no risk found] `--out` is no longer emptied, so on a rebuild `/decision-sheet` reads the earlier model-written sheet as "the old sheet" (`decision-sheet/SKILL.md:52`: "else the `--out` file when it exists"). The shape writes every Decided by policy line ticked (`decision-sheet/SKILL.md:170-172`), so the old file cannot look like an owner untick, and the sentence that step 6 keeps ("before a PR exists, the file has no tick of the owner") stays true. — Suggestion: optionally add half a sentence about this to step 6.
- [Commands] `node .claude/scripts/check-slot.mjs full` can wait for a free slot. AGENTS.md (**Commands**, the paragraph after the table) says to start it in the background (`run_in_background: true`, `timeout: 7200000`). — Suggestion: add that note in How to verify.
- [awk operand] Every awk reads an operand of the form `name=value` as a variable assignment. The copy path comes from `mktemp` (for example `/var/folders/…/T/tmp.XXXX`), so this happens only when `TMPDIR` holds `=`. This is negligible, and no change is needed.

### Edge cases the plan should address

- A `guard` allow case that today's code also passes (see above). Without a stderr assert, a typo in the command name in `write_run_settings()` (for example `gaurd`) would still pass every allow test. Only the deny tests and the settings test would catch it.
- `sheet` with a `--out` whose `<out>.tmp` is a symlink. Step 4 already checks both paths for symlinks, but **Tests** covers only "`<out>` is a symlink". Add a `<out>.tmp` symlink case.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (N/A: no HTTP API)
- [x] Restart after dashboard changes respected (no file of `apps/dashboard/` changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261210-102505-compaction-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Tests, "Guard allows": assert that stderr is empty in each allow case (today `guard` is an unknown command with empty stdout, so a stdout-only assert passes without the fix) (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:334).
2. In Tests, the `next_fresh_phase … alone` bullet: say that the helper list at line 4604 and the `cuts()` block at lines 4683-4694 move from `handoff_cuts` to `cut_lines` / `new_cut_line`, and keep the "other text before the cut text" case as a `cut_lines` assert (evidence: test/bootstrap-project.test.mjs:4604, :4683-4694).
3. In Context, "Shared files with other plans": add to the #113 bullet that it also edits skill-auto-pipeline item 5 (items 5.1 to 5.5) (evidence: .plans/20261209-132846-ship-by-script.md:30, :148).
4. Name the new chain test (web shape) and the new rendered-text asserts so that the `--test-name-pattern` of step 11 and How to verify selects them (for example a name that starts with "fresh sessions:" or "suite cut:") (evidence: plan step 11, How to verify line 3).
5. In the decision bullet "sheet keeps every --out path" and in step 10, name the exception: parseArgs refuses a value with | ' ` or $ (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:61, :659).
6. In How to verify, note that `node .claude/scripts/check-slot.mjs full` runs in the background (it can wait for a slot) (evidence: AGENTS.md, Commands, the paragraph after the table).

ADD THESE EDGE CASES:
- `sheet` with `<out>.tmp` as a symlink → exit 2, `<out>` unchanged.

Do not change anything the validation did not flag.
```

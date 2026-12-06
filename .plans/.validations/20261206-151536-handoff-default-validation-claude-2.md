**Validation round:** 2

## Plan validation: 20261206-151536-handoff-default.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 fixes hold. The cut signal (a larger count of `— handoff: written; ` lines plus the handoff file), the forward-only list, `fresh_args()`, `${6:-}` and the Verify-mode rewrite all match the code, and they work in macOS bash 3.2. Nothing blocks. Five gaps will make the implementer stop or will give a test that cannot fail. Under `set -e`, a `grep -c` with no match ends the background block. `fresh_args` and the env variable need `:-` under `set -u`. One forward-only sub-test cannot fail because the 3-pass cap already stops it. The chain tests lose `sleepMs` and have no end signal to wait for. The kept tests and the fakes need small precisions.

### Blocking issues
None.

### Non-blocking concerns
- [Edge case / set -e] Step 4 sets `cuts_before` to "the count of `— handoff: written; ` lines in the report", and Step 3 says only that `next_fresh_phase` treats no match as 0. The background block of `start_session()` runs under `set -euo pipefail` (`auto-pipeline.sh:40`; the subshell and the `{ … } &` block inherit errexit). On the first pass the report has no such line. `cuts_before="$(grep -c '— handoff: written; ' "$3")"` then exits with status 1, so the block stops before `claude` starts. The existing code guards each failing command for this reason (`|| rc=$?` at `auto-pipeline.sh:637`, `|| true` at `:648`, `:652`). The "chain, mode pr" test would catch it (zero prompts), but the step must say how. Fix: add one helper, for example `handoff_cuts() { grep -c -- '— handoff: written; ' "$1" 2>/dev/null || true; }`. It prints `0` and returns 0 on no match. Use it in both `next_fresh_phase` and `start_session`, and add it to Wiring and to the `fns` list of the tests.
- [Edge case / set -u] Step 3 `fresh_args() { # $1 = handoff file, $2 = "resume" on a resume`: the launch calls it with one argument (Step 5), and `AUTO_PIPELINE_FRESH_SESSIONS` is normally unset. Under `set -u` (`auto-pipeline.sh:40`, and `pipelineBash()` at `test/bootstrap-project.test.mjs:122`), a bare `$2` or `$AUTO_PIPELINE_FRESH_SESSIONS` stops the launch. Step 4 already makes this point for `${6:-}`. Fix: write `${2:-}` and `${AUTO_PIPELINE_FRESH_SESSIONS:-1}`, as `COMPACT_MIN_TOKENS="${AUTO_PIPELINE_COMPACT_MIN_TOKENS:-150000}"` does (`auto-pipeline.sh:515`), and initialize `started=""` before the loop.
- [Tests that cannot fail] "forward only", second case (`Tests`, plan line 150): "a fake that ends the document session at VERIFIED with a new cut line → no fourth prompt". Pass 3 is the last pass of the loop (Step 4, "at most 3 sessions"), so the cap stops a fourth prompt even when the `document`-not-in-`$4` rule is missing. "Never `verify` after `document`" is also not tested in the chain. Fix: start the chain at the second cut, so that the first prompt of the fake sets `VERIFIED`, writes the file and adds a cut line, as a resume after Verify does. The document session then ends at `TESTED` with a new cut line in one sub-case, and at `VERIFIED` with a new cut line in the other. Expect exactly two prompts in both. Without the rule, a third prompt (`--start-at=verify` or a second `--start-at=document`) starts.
- [Tests / harness] Step 11 deletes the block from `// ---- handoff pilot` (`test/bootstrap-project.test.mjs:3921`). That block holds `sleepMs` (`:3923`, the only definition in the file) and `pilotReport` (`:3924`). The chain tests run `start_session`, which returns at once and runs the chain in the background (`auto-pipeline.sh:653`). Each test must wait for the end of the chain, and the plan does not say how. Also, `COMPACT_MIN_TOKENS` is set at `auto-pipeline.sh:515`, outside the CONFIG slice that `pipelineBash()` takes (`test:120`). A chain test that does not set it stops with "unbound variable" in `compact_session` after the last session (the pilot test sets `COMPACT_MIN_TOKENS=1` at `test:3994` for this reason). Fix: keep `sleepMs` above the new tests. Each chain test sets `COMPACT_MIN_TOKENS` (0 gives `compaction skipped: turned off`). Each test polls for the one compaction line, as `test:3997` does, then asserts that there is exactly one compaction line.
- [Tests / flake] The "chain, mode pr" assertion "one `pipeline session started` line". That line is appended by the caller after the block is backgrounded (`auto-pipeline.sh:654`). A fake `claude` that returns at once and rewrites the report with `sed -i` (as the pilot fake does at `test:3990`) can replace the file between the open and the append, and the line is then lost. Fix: make the fake wait until the report has `pipeline session started` before it edits, or drop that assertion and keep the two `fresh session for … started` lines.
- [Tests / fake precision] The fake must write the cut line in the Timeline format of the skill, `- HH:MM:SS — handoff: written; …` (`skill-auto-pipeline/SKILL.md:96`). The count looks for `— handoff: written; ` with the em dash. A fake that writes a bare `handoff: written; …` makes every chain test fail for the wrong reason. Write it out in the Tests section.
- [Tests isolation] "early exit": the fake leaves `RUNNING` in the verify session. When it also writes no cut line, the test passes without the status check too, because the count does not grow. Make the verify-session fake add a cut line and keep the file, but leave `RUNNING`. Then only the status rule stops the third prompt.
- [Step precision] Step 4 says that each pass takes its own `log_offset`, `start_mark` and `cuts_before`, but it does not say to reset `rc=0` (`auto-pipeline.sh:617` sets it once). Without the reset, the `exit code` that `mark_ended_if_unfinished` writes (`:196`) can be the code of an earlier session. Add "`rc=0`" to the per-pass list.
- [Scope sweep after plan 2] The "pilot parts gone" test checks four rendered files. Plan 2 also writes pilot text in its own Decisions (`.plans/20261205-220702-smart-re-runs.md:40`, `:80`, "the template must stay valid JS for `test/handoff-pilot.test.mjs`"). When plan 2's run puts a comment of that kind into `suite-mark.mjs` or another template, no test of this plan finds it. Add to Step 9 a check of the templates after plan 2's merge: `grep -rIil pilot skills/bootstrap-project` must list no file.
- [Step 7 wording] `skill-auto-pipeline/SKILL.md:57` also says "(see **Handoff pilot** below; a run without them behaves as written here)". Step 7 changes the option list but does not name this cross-reference. Say that it becomes "see **Fresh sessions** below".

### Edge cases the plan should address
- The first pass of every chain has zero cut lines. The count must survive a grep with no match under `set -e` (first item above).
- A resume after a run that ended at `VERIFIED` (mode `pr`): the chain then has only `document` left. This is also the only chain that can test "never verify after document" within the 3-pass cap.
- The launcher process dies between two sessions (a reboot, a closed terminal). The status stays `TESTED`, with no `ENDED` mark. A later Resume continues with `--fresh-sessions --handoff`. The plan covers this implicitly (Step 6), but no test or Open point names it. One sentence under Decisions is enough.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`start_session`, `compact_session`, `run_session_id`, `context_tokens`, `mark_ended_if_unfinished`, `write_run_settings` `$5`, the `--cleanup` comment at `:762`, the `--status` skip at `:699`, the `usage()` range `2,39p` at `:113`, `reportPhase()`/`reportStartedAt()` in `apps/dashboard/server.mjs:483-514`, lesson 28, the contracts.md compaction bullet at `:61`, the AGENTS.md Commands row, the roadmap "Three plans" line at `docs/roadmap.md:37`, skill-5-ship `:74` and `:166-168`, skill-3-test `:129`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `handoff-pilot` only in AGENTS.md, the script, its test and four templates; `.claude/` of this repo has no pilot text)
- [x] Wiring & registration matches the code (add the count helper when it is added)
- [x] Scope stays inside the goal; no open decision is taken silently (the Codex-handoff test stays open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no file under `apps/dashboard/`)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (fixtures `acme-api`, made-up slugs)
- [x] Global rules affect every project respected (templates only; opt-out variable)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: present, but one sub-test cannot fail, and the wait and `COMPACT_MIN_TOKENS` setup is missing (concerns above)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail (`.claude/scripts/changelog-validate.mjs` exists; `npm test` in package.json; both greps fail before the change)

Round-1 focus checks:
- Cut signal: matches the Timeline format `- HH:MM:SS — <line>` (`SKILL.md:96`). `reportPhase()` reads `Verify starts` / `Document starts` (`server.mjs:510`). `fresh session for verify started` does not match that regex (lower case, and "started", not "starts"). Correct.
- Compaction test fakes: `compact_session` takes the id from the log after the last pass's offset (`run_session_id`, `:545-560`; the fake's `init` line goes to the log through `>> "$4"`). It needs `$HOME/.claude/projects/<wt with non-alphanumerics as ->/<id>.jsonl` (`session_dir`, `:540`) with an assistant line that has `message.usage` and no `isSidechain: true` (`context_tokens`, `:564-571`). The plan's fake gives all three. The fake must skip its chain behaviour for a `/compact …` prompt (as `test:3988` does).
- bash 3.2: no associative arrays, `mapfile` or `${x,,}`. `${6:-}`, `case " $4 " in *" verify "*`, `$(( ))` and `[ -f ]` are fine.
- Kept tests: the cleanup check (`test:3971-3974`) and the status test (`test:4154-4169`) can be kept with a plain report. Neither needs `pilotReport`.

Commands that touched a service or the database: none.

```
Update the plan at .plans/20261206-151536-handoff-default.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Steps 3 and 4, count the cut lines with one helper that never fails under set -e, for example `handoff_cuts() { grep -c -- '— handoff: written; ' "$1" 2>/dev/null || true; }`. Use it for `cuts_before` and inside `next_fresh_phase`. Add it to Wiring & registration and to the test `fns` lists (evidence: auto-pipeline.sh:40 `set -euo pipefail`; :637 and :648 guard every failing command in the background block).
2. In Step 3, read `${2:-}` and `${AUTO_PIPELINE_FRESH_SESSIONS:-1}` in `fresh_args()`. In Step 4, set `started=""` and `rc=0` before each pass (evidence: auto-pipeline.sh:40, :515, :617; test/bootstrap-project.test.mjs:122 runs with set -u).
3. Replace the second "forward only" case with one that can fail inside the 3-pass cap: the first prompt sets VERIFIED with a file and a new cut line; the document session ends at TESTED (one sub-case) or at VERIFIED (other sub-case), each with a new cut line. Expect exactly two prompts (evidence: plan Tests "forward only"; Step 4 "at most 3 sessions").
4. In Step 11 and Tests, keep `sleepMs` (test/bootstrap-project.test.mjs:3923, the only definition, inside the deleted block). Each chain test sets `COMPACT_MIN_TOKENS` (it is outside the pipelineBash CONFIG slice, auto-pipeline.sh:515, test:120), polls for the single compaction line as test:3997 does, then asserts that there is exactly one.
5. In the chain fake, write the cut line as `- HH:MM:SS — handoff: written; …` (evidence: SKILL.md:96 Timeline format; the count looks for the em dash). Either make the fake wait for `pipeline session started` before it edits the report, or drop the "one pipeline session started line" assertion (evidence: auto-pipeline.sh:654 appends after the block starts; the fake's sed -i can replace the file at the same time).
6. In the "early exit" test, make the verify-session fake add a new cut line and keep the handoff file but leave RUNNING, so that only the status rule stops the third prompt.
7. In Step 9, after reading plan 2's merged text, run `grep -rIil pilot skills/bootstrap-project` and remove each hit (evidence: .plans/20261205-220702-smart-re-runs.md:40, :80 mention the pilot; the "pilot parts gone" test checks only four files).
8. In Step 7, also change "(see **Handoff pilot** below; …)" in the Step 0 parse sentence to "see **Fresh sessions** below" (evidence: skill-auto-pipeline/SKILL.md:57).

ADD THESE EDGE CASES:
- The first pass has zero cut lines: the count must return 0 under set -e.
- A resume after VERIFIED in mode pr: the chain has only `document` left; use this case for the forward-only test.
- The launcher dies between two sessions: the status stays TESTED with no ENDED mark; a Resume continues with --fresh-sessions --handoff.

Do not change anything the validation did not flag.
```

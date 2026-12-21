**Validation round:** 2

## Plan validation: 20261221-092950-replay-round.md

**Verdict:** NEEDS REWORK

One blocking issue: the replay folder is shared by every run of one project and account, so a run can replay the scripts of another plan. The fix is small (a folder per plan slug). The other findings are should-fix items. The round 1 rewrite is mostly correct: the named symbols, sections and quoted sentences exist, and the env, session and stderr formats match `run.mjs` and `lib.mjs`.

### Blocking issues

- [Edge cases / wrong data] The replay set goes to `<QA_DIR>/replay/` (Decisions line 28, step 7 `--to <QA_DIR>/replay`, step 4). By default `QA_DIR` is `$TMPDIR/browser-qa/<project>/<account>`, the same folder for every run of that project and account — `skills/browser-usability-test/scripts/lib.mjs:52-54`. Nothing in the templates sets `QA_DIR` per run: `grep "QA_DIR="` finds no match in `skills/bootstrap-project/templates`, and `SKILL.md:46` only suggests a scratchpad folder. — Why it breaks: plan A packs, then plan B (same project and account, in parallel or later) packs into the same folder. Plan A's round 2, its finish rerun (step 10) or a PR follow-up (step 11) then runs `replay.json` of plan B. items.json ids are short strings (`"1"`, `"2"`, compare.mjs:27), so B's step with `finding: "1"` decides A's finding 1. `--items --retest` then writes a wrong `result`/`afterText` into A's items.json, and in finish B's `still failing`/`new failure` lines become wrong Needs you items on PR A. — Fix: pack into a folder per run, `--to <QA_DIR>/replay/<plan slug>` (the brief already knows the slug from `QA_RUN_SLUG=<plan slug>`, skill-3-test SKILL.md:143). Optionally store `runSlug` in `replay.json` and have `run` refuse a list whose `runSlug` differs from `QA_RUN_SLUG` when both are set. Update steps 4, 7, 8 and the test strings (`--to <QA_DIR>/replay`).

### Non-blocking concerns

- [Edge cases / env] Step 2 deletes `QA_EMAIL`, `QA_PASSWORD` and `QA_2FA` only when `account` is null. `pickAccount()` picks `QA_EMAIL` + `QA_PASSWORD` before `QA_ACCOUNT` (`skills/browser-usability-test/scripts/profile.mjs:308-323`). So an entry with `account: "ana"` runs as the `QA_EMAIL` account when the caller's env has those variables, and it reuses or overwrites ana's `session-state.json`. — Always delete `QA_EMAIL`, `QA_PASSWORD` and `QA_2FA` from the child env. Set `QA_ACCOUNT` only when `account` is a string. Extend the env test: a string-account entry, with `QA_EMAIL` set in the parent env, sees no `QA_EMAIL`.
- [Consistency] Decision line 34 says the finish agent round runs for `broken`, `no replay` and `log` lines and for the `incomplete` items. Step 10 starts the agent only for a `broken` line or an `incomplete` line, and makes each `log` line a new finding. — Make one rule. Step 10 is the better one, because finish has no `--retest`, so it has no `no replay` lines. Change Decision 34 to match it.
- [Consistency] The role of a `log` line is not clear. Step 8 makes it a new finding ("add it to items.json, and item 4 applies") and also a reason for a repair round. The agent's repair-round text (step 7) says "fix only its broken step (a selector, a wait, test data)", but a `log` line has no broken step. — Choose one. Recommended: a `log` line is a finding (the caller reads the log file that the new `log:` line names after `→`). The repair round runs only for `broken` and `no replay` lines and for screens with no replay entry.
- [Edge cases] Finish (step 10) runs with no `--retest`, so the steps of findings that stayed open after round 2 also print `still failing` lines. Step 10 makes "each `still failing` … line a new finding", so a known open finding becomes a second Needs you item. — Only a `still failing` line of a finding that the report marks fixed is new (a regression from the merge). A `still failing` line of an open finding is already listed.
- [Edge cases / log] A script can call `launch()`/`close()` more than once (for example 1440 px and 390 px in one script, a rule of SKILL.md section 3). Then stderr has more than one `log:` line, and `close()` can also print `log: not saved (…)` (lib.mjs:243-245). The plan stores "its `log:` line" (one) and passes one `logLine` to `classify()`. — Define the rule: sum the counts of all `log:` lines of a run, both in the stored `log` and in the new run. Add a `classify()`/`logCounts()` test with two lines.
- [Design gap] In a repair round the agent fixes a broken script, runs it once and packs again (step 7). No step says who decides the findings of those repaired steps (`not decided` before). — Either the agent reports each finding of a repaired script as fixed or still failing, or the caller runs `replay.mjs run … --retest <those ids>` once more after the repack (no AI). Write one of the two in step 7 or step 8.
- [Edge cases] Step 8 adds a `new failure`/`log` side effect to items.json with a new id, but no replay step names that id. So "one more replay" after the last fix (step 8, second bullet) always prints `no replay <id>`, and a fixed side effect is never retested. — Say this in step 8 (the side effect stays `fixed, not retested`), or let the caller pass the step name (for example `--retest-step <script>›<step>`). It is not blocking: the result is the same as today.
- [Timeouts] Step 8 gives the Bash `timeout: 600000`. Steps 10 and 11 and the SKILL.md section 8 text (step 4) only say "as in Step 2.5 item 5" or give no timeout. With the default 2-minute Bash timeout, a 540 s budget is stopped with no summary line, and the caller falls back to an agent round. That wastes the run but gives no wrong data. — Write "foreground, Bash `timeout: 600000`" in steps 4, 10 and 11.
- [Implementation detail] `allowedRoot(path)` uses `realpathSync`. For `pack --to <new folder>` the folder does not exist yet, so `realpathSync` throws. Making the folder before the check would create a folder outside the roots. — Say that the check uses the real path of the nearest existing parent folder, or makes the folder only after the check. The pack test "copies the scripts" should pack into a folder that does not exist yet.
- [Order] `run` with a bad items.json exits 2 (step 2, Tests). The plan does not say when items.json is read. When it is read only after the scripts ran, a bad file wastes up to 540 s and then gives "no replay set". — Read and check `--items` before the first script starts.
- [Accuracy] Decision line 28 says `QA_DIR` "already holds … items.json". SKILL.md:138 says "Write `items.json` in the scratchpad". The decision still works, but the reason given for it is wrong. — Fix the sentence.
- [Template text] The test string `remove the earlier replay line` (Tests, phase-implement-test) only matches when step 9 uses exactly those words. Today the resume sentence is "first remove the earlier `browser test incomplete:` … lines and the earlier `incomplete: …` line" (phase-implement-test.md:15). An implementer who appends "and the earlier replay line" breaks the check. — Give the exact words in step 9.
- [Template text] Step 10 passes `--items <items.json>` with no `--retest`. Step 2 uses `--items` only together with `--retest`, so in finish `--items` does nothing. — Drop `--items` from step 10, or say what it does there.
- [Template text] The agent's `## Input` list (browser-tester.md:21) is not updated for the repair round (the replay lines, `result.json`, the replay path). — Add one Input bullet, so the agent text matches the brief of step 8.
- [Replay line] Round 1 and a repair round can each report a replay line (a path, or `none (<reason>)` after a failed repack). Step 8 (Step 4 bullets) and step 9 do not say which line goes to the summary and the run report. — Say "the replay line of the last round that packed".

### Edge cases the plan should address

- Parallel or later runs of one project and account share the default `QA_DIR`: covered by the blocking fix.
- A caller env with `QA_EMAIL`/`QA_PASSWORD` set: the wrong account and session for a string-account entry.
- A script with two `launch()` calls, or a `log: not saved (…)` line: which counts to compare.
- A known open finding replayed in finish: not a new finding.
- SIGKILL of the run.mjs child can leave a Chromium process behind. Playwright usually closes Chromium on SIGTERM, but a kill after 5 s skips that. Name it in the header comment, or accept it.
- A flow script from `flows/` with a relative import makes the whole pack fail. The agent then reports `replay: none`, and every later round falls back to the agent. Consider leaving out (and reporting) only the bad entry, not the whole list.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (run.mjs roots and argv splice; `step()` format `ok` + 3 spaces / `FAIL `; `close()` log line with `→ <file>`; `STATE_FILE`; `logLine()`; profile.mjs main guard; SKILL.md section 3 paragraph and section 8 item 2; Step 2.5 items 3 and 5 and the quoted "A finding fixed after the last round …" sentence; Step 4 bullets; phase-implement-test, phase-fast, skill-6-finish item 6 and follow-ups quoted sentences; the three named tests; auto-pipeline.sh rule 10)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `fixed, not retested` in skill-5-ship and decision-sheet keeps its meaning)
- [x] Wiring & registration matches the code (render.mjs:833-835 and RUN_EXTRA_ALLOW cover `node $HOME/…/scripts/*` and `QA_*=* node $HOME/…/scripts/*`; lib.mjs re-export without a cycle)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (not applicable: no endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (child handle)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node .claude/scripts/check-slot.mjs *` in RUN_EXTRA_ALLOW of `.claude/scripts/auto-pipeline.sh:83`; no deny rule matches)
- [x] Release note step present (step 13)
- [ ] Edge cases: shared replay folder (blocking), env precedence, multiple log lines

Each test fails without the feature: the replay tests import `replay.mjs` (missing today), and each new template string is absent from today's templates (checked against browser-tester.md, skill-3-test Step 2.5, phase-implement-test.md:15, phase-fast.md:18, skill-6-finish item 6, follow-ups.md:10).

```
Update the plan at .plans/20261221-092950-replay-round.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Pack the replay set into a folder per run, not into the shared <QA_DIR>/replay: use --to <QA_DIR>/replay/<plan slug> (the slug of QA_RUN_SLUG). The default QA_DIR ($TMPDIR/browser-qa/<project>/<account>) is the same for every run of a project and account, so another plan's replay.json would decide this plan's findings (ids such as "1" collide). Optionally store runSlug in replay.json and refuse a mismatch with QA_RUN_SLUG. Update Decisions line 28, steps 4, 7 and 8, and the test string `--to <QA_DIR>/replay`. (evidence: skills/browser-usability-test/scripts/lib.mjs:52-54; no QA_DIR= in skills/bootstrap-project/templates; compare.mjs:27)

SHOULD FIX:
1. In step 2, always delete QA_EMAIL, QA_PASSWORD and QA_2FA from the child env, and set QA_ACCOUNT only for a string account. Extend the env test to a string-account entry with QA_EMAIL in the parent env. (evidence: profile.mjs:308-323, QA_EMAIL wins over QA_ACCOUNT)
2. Make Decision line 34 match step 10: in finish, the agent runs only for a broken line or an incomplete line, and a log line is a new finding. (evidence: plan lines 34 and 121)
3. Give the log line one role: a finding (the caller reads the log file named after the arrow), not a repair-round trigger. Or say what a repair-round agent does with a log line. (evidence: plan steps 7 and 8)
4. In step 10, count only a still-failing line of a finding that the report marks fixed as a new finding. A still-failing line of a finding that is already open is not new. (evidence: plan step 10; finish runs with no --retest)
5. Define the log comparison for a script with several log: lines (two launch() calls) and for a "log: not saved" line: sum the counts. Add a test. (evidence: lib.mjs:243-245)
6. Say who decides the findings of a script that a repair round fixed: the agent reports them, or the caller runs replay once more with --retest of those ids. (evidence: plan step 7)
7. Write "foreground, Bash timeout: 600000" in steps 4, 10 and 11, not only in step 8.
8. In allowedRoot/pack, check a --to folder that does not exist yet by the real path of its nearest existing parent, and make the folder only after the check. Pack into a new folder in the test.
9. Read and check --items before the first script runs.
10. Fix Decision line 28: items.json lives in the scratchpad, not in QA_DIR. (evidence: skills/browser-usability-test/SKILL.md:138)
11. Give the exact words of the step 9 resume sentence, so that the test string "remove the earlier replay line" matches. (evidence: phase-implement-test.md:15)
12. Drop --items from step 10 (it does nothing without --retest), or say what it does there.
13. Add a repair-round bullet to the ## Input list of browser-tester.md. (evidence: templates/core/dot-claude/agents/browser-tester.md:21)
14. Say which replay line the summary and the run report keep: the line of the last round that packed.

ADD THESE EDGE CASES:
- A side effect (new failure or log) has no finding id on any step, so the final replay cannot retest it: it stays "fixed, not retested".
- A SIGKILL of the run.mjs child can leave a Chromium process behind.
- A flow script with a relative import fails the whole pack: consider leaving out only that entry.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

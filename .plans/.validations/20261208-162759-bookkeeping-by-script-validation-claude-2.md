**Validation round:** 2

## Plan validation: 20261208-162759-bookkeeping-by-script.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes F1 to F17 landed in Contracts, Decisions, Steps and Breaking changes. Plan 1 (`.plans/20261208-162824-fresh-session-every-step.md`, lines 35 and 55) confirms the file split: this plan does not touch `auto-pipeline.sh`, `skill-auto-pipeline/SKILL.md` or `test/bootstrap-project.test.mjs`. Every sentence that `test/bootstrap-project.test.mjs` asserts (lines 2411-2438 and 4095-4104) stays, as Breaking changes says. Four items are still blocking: two round 1 fixes did not reach the Tests section, one Part 1 result path has no writer, and the exit-0 `pr-body` path keeps several stale body sections.

### Blocking issues

- [Consistency, round 1 F8 not propagated] Tests line 167 still uses the old `=` form: `--row 'Test (full)=reused (suite-mark)'`. Contracts line 70 splits at the first `|` (`--row '<check>|<result>'`), and Tests lines 170-171 use `|`. Evidence: plan lines 70 and 167. Why it breaks: by the contract, a test written from line 167 adds a new row named `Test (full)=reused (suite-mark)` (no `|`, so there is no result cell) and does not change the cell. Either the test is wrong or the contract is wrong. Fix: change line 167 to `--row 'Test (full)|reused (suite-mark)'`. Also add the case of a value with no `|` (exit 2).
- [Consistency, round 1 F9 not propagated] Tests line 166 says that a live body with no defects block "gets it once before `Checks:`". Contracts line 66 says "added once at the end of the body, as `skill-auto-pipeline` item 7.5.6 does". Evidence: plan lines 66 and 166, and `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:385` ("or added once at the end"). Why it breaks: the self-test asserts a placement that the contract forbids. Fix: change line 166 to "at the end of the body".
- [Lost result] Part 1 item 5 (the oscillation guard) writes `needs you (the review loop oscillates)`. Today that line reaches `## Finish` only through item 10 ("Write each result under `## Finish`"). The plan rewrites item 10 to "the results are in `## Finish` already (item 6)", but item 6 writes only the results after a fix (passed, or undone). Nothing writes the item 5 result. Evidence: `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:64` and `:71`; plan Step 4 bullets "Part 1 item 6" and "Part 1 items 10 and 11" (lines 138 and 140). Why it breaks: the oscillation is a "Needs you" item (Rules, `SKILL.md:20`). When its `## Finish` line is missing, the sheet rebuild and the owner do not see it. Fix: in Step 4, add a Part 1 item 5 bullet: `finish --line '- <id>: needs you (the review loop oscillates)'`. Or make item 10 say: "write each result that is not in `## Finish` yet with `finish --line`". Add `5` to the Part 1 item list in Affected files, and add a test that checks this line.
- [Stale PR body on exit 0] Today Part 4 item 3 writes the whole body again "with `skill-5-ship` Step 5" (`skill-6-finish/SKILL.md:122`). On exit 0, `pr-body` changes only the sheet parts, the ticks, the defects block, `### Changes`, Findings, After merge, the given `--row`s and `Checks:`. "Every other line of the live body … stays as it is" (plan line 72). After exit 0, the skill tells the model to fix only the Evidence links (plan line 145). These sections then stay stale:
  - `### Merge conflicts resolved`: a Part 3 merge with conflicts records each resolved file "for the PR body" (`skill-5-ship/SKILL.md:120`; the section template is at `:317-318`).
  - `## Architecture`: the tree from `git diff --name-status`; a new test file of Part 1 test-review is missing (`skill-5-ship/SKILL.md:280`).
  - `### Code review` and `### Test review`: finish runs test-review again. The real finish body updated Code review to "Deferred: F4 (fixed in the finish step, 263c248)" (`.plans/auto-runs/20261207-123013-run-slot-wait-and-hold-pr-body.md:138`).
  - The changelog Summary: "Each step that writes this body again (the finish step, …) copies the entry again" (`skill-5-ship/SKILL.md:337`).

  Why it breaks: the reviewer sees a body that does not match the pushed tree. Most important, the conflict resolutions of the finish merge are not shown. Fix: in Step 4 Part 4 item 3, extend the exit-0 list "then do only the part of the list below that the script does not do". When `finish part 3: merged <hash> (<n> commits)` resolved conflicts, add the resolved files under `### Merge conflicts resolved`. When Part 1 or Part 4 committed, write `## Architecture` again. When test-review ran in Part 1, write `### Test review` again. Update `### Code review` for the fixed deferred findings. Copy the changelog entry again when the branch changed it. Alternative: make `pr-body` fall back (exit 1) when Part 3 resolved conflicts. Add `Deviations`/Decisions lines that name what the script keeps from the live body and why.

### Non-blocking concerns

- [Checks rule ambiguity] Contracts line 71 says which rows and lines count as failed or skipped. It does not say what counts as passed: is a `✅` line passed, or only table rows? It also does not say how a check that is both a row and a `✅ Local gates` line counts. In the real body, `Checks: 4 passed, 2 skipped: Lint, Type check (not available yet)` counts only table rows (`…-pr-body.md:113`, `:128-135`). The name of a row is "its first cell without backticks", so a skipped row can give a long name (for example `Test (full) node .claude/scripts/check-slot.mjs full (final tree, 263c248)`). Also, `fail` is lower case in the contract, but `skill-5-ship/SKILL.md:293` says "A Fail row". Suggestion: say "passed = the rows that are not failed or skipped; `✅`/`ℹ️` lines do not count", say that the name is the cell text before the first backtick, trimmed, and say that the match is not case sensitive.
- [Affected files vs Steps] Affected files line 95 names "Step 0 item 5" and leaves out Part 1 item 8 and Part 3 item 6. Step 4 changes Step 0 item 4 (line 141), Part 1 item 8 (line 139) and Part 3 item 6 (line 143). Step 0 item 5 is covered only by the Rules bullet. Suggestion: make the list match the Steps.
- [Template conditionals] Part 2 item 1 has `@@IF HAS_TICKETS@@` and `@@IFNOT HAS_TICKETS@@` branches, and Part 3 item 6 is inside `@@IF HAS_BROWSER_TEST@@`/`@@IF HAS_TICKETS@@` (`skill-6-finish/SKILL.md:79-94`, `:110-115`). The new `finish --line`/`--bar` text must go into both Part 2 branches, or after the `@@END@@` on line 95. Suggestion: say this in Step 4. The render test can check a no-tickets render too.
- [Path step numbering] The path-step rule (plan line 64) replaces the last item of the new list with the last live item. When the two lists have different lengths, the live number (for example `3.`) lands after `1.`. Suggestion: keep the new item's number and take only the text after `<n>. `. Also, a `release coupling` line that `pr-body` adds under `## After merge` does not reach this path step.
- [`finish --line` on a q line] On a resume, `--line '- q1: <text> | open'` replaces an existing `- q1: <text> | <url>` line with `open` (plan line 59: replace by key). The comment rule stops a second post, but the URL is lost from `## Finish` until the comment rule finds it again. Suggestion: `--line` keeps the part after ` | ` when the existing line has one and the new value is `open` (the same idea as the "keeps that hash" rule). Or say that Part 2 calls `--line` only when no line with that item text exists.
- [Quoted `|` in an allowed command] `--row '<check>|<result>'` and `--line '- q1: x | open'` hold a `|` inside single quotes. Not verified: that the headless compound-command check reads a quoted `|` as text, not as a pipe. The self-test cannot prove it. Suggestion: one manual check before the merge, or use a separator that is not a shell character (for example `--row-check`/`--row-result`, or `--bar`'s `=` form).
- [Imports] `suite-mark.mjs` also imports `node:url` (`fileURLToPath`) for its CLI guard (`suite-mark.mjs:49`, `:605`). The Hard rules list (plan line 46) leaves it out. It is a built-in, so there is no rule problem. Add it to the list for accuracy.
- [Measurement plausibility] The run logs and the session ids exist (`grep -c 2afc8c1f` gives 649 lines, `grep -c 0e0f3870` gives 327). The whole-run `"command":"git hash-object` line counts are 14 and 10, so the per-session counts of 5 and 2 are plausible. The Edit counts were not verified, because this review does not run `run-usage.mjs`. The After bullet "`git hash-object` drops to 0 in finish" is too strong: Part 1 item 6 (the undo check), the Step 0 resume checks and the test-review revert checks (`render.mjs:653`) still call it. Suggestion: write "drops to the undo and revert checks only". This is measurement text only, not a scope change.

### Edge cases the plan should address

- `--row` with no `|` in its value: exit 2, or a row with an empty result. Today this is undefined.
- A D line whose one-line text holds ` — ` (the defect format splits on it). Say how `defectLines()` finds the target, the one line and the ticket (first and last ` — `).
- The new sheet has `Needs you: none.` and no path list, but the live body has a list. Line 64 says "No list in either → no change". It does not cover "list only in the live body".
- `pr-body` on a resume after `gh pr edit` succeeded but before `finish part 4: done`: the live body is the script's own output. Idempotency is claimed in line 55; add one test that runs `pr-body` on its own output with no change.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; Affected files item lists do not match the Steps)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `test/bootstrap-project.test.mjs` asserts at 2411-2438, 4095-4104, 2989-2999; dashboard regex `apps/dashboard/server.mjs:512`)
- [x] Wiring & registration matches the code (`render.mjs:496-498`, `:622-631`, `:661-663`, `:695-697`; `auto-pipeline.sh:70` `@@RUN_EXTRA_ALLOW_BASH@@`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (two test bullets contradict Contracts; no test for the item 5 result)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json`: `Bash(node --test*)` line 37, `Bash(grep *)` line 25, `Bash(node .claude/scripts/changelog-validate.mjs*)` line 45, `Bash(node .claude/scripts/check-slot.mjs *)` line 35; no deny rule matches)

```
Update the plan at .plans/20261208-162759-bookkeeping-by-script.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Tests, change `--row 'Test (full)=reused (suite-mark)'` to `--row 'Test (full)|reused (suite-mark)'` and add a case: a --row value with no `|` gives exit 2 (evidence: plan lines 70 and 167).
2. In Tests, change "a live body with no block gets it once before `Checks:`" to "gets it once at the end of the body" (evidence: plan line 66, skill-auto-pipeline/SKILL.md:385).
3. Give the Part 1 item 5 oscillation result a writer: add a Step 4 bullet "Part 1 item 5: `finish --line '- <id>: needs you (the review loop oscillates)'`" (or make item 10 write every result that is not in `## Finish` yet), add item 5 to Affected files, and add a test that checks it (evidence: skill-6-finish/SKILL.md:64 and :71; plan lines 138, 140).
4. Say what happens on the pr-body exit-0 path to the sections that the script keeps from the live body: `### Merge conflicts resolved` (after a Part 3 merge with conflicts), `## Architecture` (after a Part 1 or Part 4 commit), `### Test review` and `### Code review` (after Part 1), and the changelog Summary. Either extend the Part 4 item 3 exit-0 list in Step 4 so that the model updates them in the written file, or make pr-body fall back when Part 3 resolved conflicts. Add a Decisions line that says which sections the script keeps as they are and why (evidence: skill-6-finish/SKILL.md:122; skill-5-ship/SKILL.md:120, :280, :317, :337; plan lines 72, 145).

SHOULD FIX:
1. Make the Checks rule exact: passed = the Verification rows that are not failed or skipped; ✅ and ℹ️ lines do not count; the name of a row is its first cell up to the first backtick, trimmed; `fail` matches in any case (evidence: plan line 71; skill-5-ship/SKILL.md:293; the real body .plans/auto-runs/20261207-123013-run-slot-wait-and-hold-pr-body.md:113, 128-135).
2. Make the Affected files item lists match Step 4: Step 0 item 4 (and 5), Part 1 items 5 and 8, Part 3 item 6 (evidence: plan lines 95, 139, 141, 143).
3. In Step 4, say that the Part 2 item 1 text goes into both the HAS_TICKETS and the IFNOT HAS_TICKETS branches (or after the @@END@@), and that the Part 3 item 6 text stays inside its conditionals (evidence: skill-6-finish/SKILL.md:79-95, :110-115).
4. Path step: keep the number of the new last item and take only the text after `<n>. ` from the live item (evidence: plan line 64).
5. `finish --line` for a key whose line has a ` | <value>` other than `open`: keep that value when the new line ends with `| open`, or say that Part 2 calls --line only for a new item text (evidence: plan lines 59, 142).
6. Add a note that a `|` inside single quotes in `--row` and `--line` needs one manual headless check, or use a separator that is not a shell character (evidence: plan lines 70, 142).
7. Add `node:url` to the Hard rules list of built-ins (evidence: suite-mark.mjs:49, :605).
8. In `## Measurement` After, change "`git hash-object` drops to 0 in finish" to "drops to the undo, resume and revert checks only" (evidence: skill-6-finish/SKILL.md:44, :65; render.mjs:653).

ADD THESE EDGE CASES:
- --row with no `|` → exit 2.
- A D line whose one-line text holds ` — `: defectLines() splits at the first and the last ` — `.
- A live part 1 with a path list and a new sheet with `Needs you: none.`: no change and no leftover list.
- pr-body run on its own output (a resume after `gh pr edit` succeeded) gives the same body.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261208-162759-bookkeeping-by-script-validation-claude-2.md

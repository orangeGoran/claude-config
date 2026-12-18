**Validation round:** 3

## Plan validation: 20261218-114831-ab-measurement-fixes.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the code in almost every reference: `planSession()`, `findPlanSession()`, `windowUsage()`, `rollouts()`, `sideAMetrics()`, `leakNeedles()`, `leakScan()`, `buildMetrics()`, `runB()`, `statusLines()`, `ticketRow()`, `missingParts()`, `stopRule()`, `summaryOf()`, `timeTable()`, the cited test asserts, `GAP_CAP_MS` (not exported, `.claude/scripts/run-usage.mjs:38`) and the `docs/ab-test.md` sections. The round 1 and round 2 fixes are consistent across Goal, Decisions, Contracts, Breaking changes, Steps and Tests. One rule of the active-minute math still gives wrong minutes for the case that the plan itself names (a Codex step between two Claude sessions).

### Blocking issues

- [Discrepancy / wrong data] A Codex rollout span almost never "covers" a gap, so a Codex step between two Claude sessions is still capped at 10 min. Step 1 (`activeMinutes()`): "a gap counts in full when one span covers it, else `Math.min(gap, capMs)`". Step 8 adds each run rollout only as a span ("plus one open span per Codex rollout of the run"), not as points. The gaps are between log points. A rollout that the script starts after the last log line of session 1 and that ends before the first line of session 2 lies inside the gap and does not cover it, so the gap gives 10 min, not the Codex time. This contradicts the decision "a Codex step that the script runs between two Claude sessions is work too" (plan line 36). The step 9 test ("the gap is covered by a Codex rollout of the run with only a first and a last line (40 min apart): it counts in full") can pass with a fixture whose rollout starts before the last log point and ends after the next one, while real data fails. Decision line 37 says `split.run.wallMin` uses "log lines and run rollouts" as time points, but step 8 says "`split.run.wallMin` first to last point" and does not add the rollout ends as points. Evidence: plan lines 36, 37, 110, 117, 118; `apps/ab-test/side-a.mjs:336` (the rollouts of the run are read apart from the log). Tool spans do not have this problem, because their ends are log lines and so points. — Fix: in step 1 and step 8, add the `from` and `to` of each span as points too (or count the covered part of a gap in full and only the uncovered part capped). In step 9, build the fixture with the rollout fully inside the gap: the last log line at T, the rollout from T+5 s to T+40 min, the next log line at T+40 min+10 s. Expected: about 40 min counted.

### Non-blocking concerns

- [Edge case / wrong data risk] Real `system` `init` lines have no `timestamp`, so the end of a span "cut at the next `system` `init` line" has no time. Measured: `grep -c '^{"type":"system","subtype":"init".*"timestamp"'` on `.plans/auto-runs/20261215-143707-test-workers-lost-first-job.log` gives 0 of 6 init lines; on `~/.cache/claude-ab-test/344/runs/b-1/log.jsonl` 0 system lines have a timestamp. The #316 resume is exactly this shape: the last event is at 17:30:21 (log line 949), the init comes at line 955, and the next event is at 21:29:33. If the implementer ends a cut span at the next line that has a timestamp, the 239 min pause counts in full again. — Say in step 1 that a cut span ends at the last timestamp before the init line. In the `logActivity()` unit test, give the init line no timestamp (the real shape).
- [Breaking change not listed] Step 8 needs the last line timestamp of each run rollout. `rollouts()` gives only `{ file, cwd, startMs, prompt, tokens }` (`apps/ab-test/side-a.mjs:134`). If a new key `endMs` goes into its result, the test `rollouts gives the file, cwd, start, prompt and tokens …` breaks, because it uses `deepEqual` on the exact shape (`apps/ab-test/test/side-a.test.mjs:76-79`). Also, "last line" and "latest timestamp" differ: `fakeRollout()` writes the `token_count` line (startMs + 1 s) after the command lines (`apps/ab-test/test/ab-helpers.mjs:328-331`). — Say where the end time comes from (a new `endMs` = the largest line timestamp, or a second read of the file). If `rollouts()` changes, list it under Breaking changes and update that test in step 9.
- [Wrong data on re-run] The hand verification re-runs `side-a` for #316 and #311. `writeSideA()` keeps only `quality` from the old metrics (`apps/ab-test/side-a.mjs:403`). So the test-time split (`tests`) is measured again from the background output files in `/tmp`. `docs/ab-test.md:102` and `:144` say that a restart removes these files and that more calls become `unsplit`. A re-run after a Mac restart can replace a good round 1 test split with a worse one, and nothing tells the owner. — Keep the old `tests` when the old metrics have it and the new split has more unsplit calls, or add a note. At least, write the risk into the hand-check text and into `docs/ab-test.md` Side A.
- [Ambiguity] `planningOf(row)` gives "null when A or its plan data is missing" (step 12). Real A metrics can have `split.plan.claude.total` but `split.plan.claude.cost` null: `planCost` is null when the run cost is not finite (`apps/ab-test/side-a.mjs:352`). If `planningOf()` returns null then, B gets no planning tokens, and the ratio becomes unfair again (the fault that this plan fixes). `missingParts()` needs only the token total (`apps/ab-test/report.mjs:80`). — Add the planning per field: tokens when `split.plan.claude.total` is finite, cost only when finite (else the cost cell shows `n/a`), minutes when finite.
- [Consistency] "rewrites only `activeMin` and `leak`" (decision line 42, Unit tests line 135) conflicts with `leakBefore`, which `rescanRun()` also writes (step 5). A test that checks "only these 2 keys changed" fails on `leakBefore`. — Write "rewrites only `activeMin` and `leak`, and adds `leakBefore` on the first rescan".
- [Docs gap] `rescan` takes `--target` (step 10, OPTIONS), but the `--target` lists in `USAGE` (`apps/ab-test/ab.mjs:51`) and `docs/ab-test.md:31` name only `prepare`, `run-b`, `side-a`, `judge`, `status` and `cleanup`. — Add `rescan` to both lists in steps 10 and 14.
- [Report detail] `timeTable()` gets a Paused min column (step 12), but its "not run" row uses `colspan="12"` (`apps/ab-test/report.mjs:210`), and its text says "The plan minutes include the owner's think time in the planning chat" (`report.mjs:220`, asserted at `apps/ab-test/test/report.test.mjs:142`). With the 10 min cap, the plan minutes no longer hold the full think time. — Change the colspan to 13. Change the sentence (for example "up to 10 min per pause") and its assert.
- [Parent plan text] The parent decision "How the hidden tests stay hidden" still says that the metrics scan for `../..` (`.plans/20261216-113912-pipeline-ab-test-parent.md:20`). Item 5 of Experiment 2 already describes the new rule. — Optionally update that sentence, or name the parent plan in Affected files.
- [Hand check coverage] The hand list re-measures A only for #316 and #311, and B only for #344 and #316. `report --round 1` then mixes old A metrics (no `activeMin`; `split.plan.min` is the old wall window of one session) with new ones. So the Minutes row and the planning added to B follow two rules. — Run `side-a` and `rescan` for all 6 round 1 tickets before `report --round 1` (the side-a slugs are in `apps/ab-test/tickets.json`).
- [Wiring table] `rescanRun()` also needs `scanLog` and `leakScan` from `metrics.mjs` and `defaultRun` from `sandbox.mjs`. `side-b.mjs` imports none of them today (`apps/ab-test/side-b.mjs:9-11`). They are existing exports, so this is only a completeness point for the table.
- [Step size] Steps 3 and 7 each hold a full algorithm (the folder tracker with heredoc, `-c`, `grep` and `cd` rules; the multi-transcript windows with a shared `seen` set and rollouts per window). Each is longer than 2 to 5 minutes. Consider a split (3a tokenizer and folder tracker, 3b leakScan wiring; 7a writer discovery and windows, 7b usage, rollouts and activity).

### Edge cases the plan should address

- Planning windows of 2 writer transcripts that overlap in time (a lead chat validates while the plan chat is still open): step 7 sums `activeMin` per window, and step 8 sums `to − from` per window for `wallMin`, so the same minutes count twice. Say "sum" (machine effort) or "union" (elapsed), and test it.
- `rescan` with no `--n` and a B run that has `log.jsonl` but no `metrics.json` (a run whose metrics failed: `metrics-error.txt`, `apps/ab-test/side-b.mjs:257`): `rescanRun()` throws. The exit code and whether the loop goes on to the next run are not stated (only the `--n` case is).
- Quoted text that is not a path in a command that the scan does not skip: `echo "import '../../x.mjs'" > a.mjs`, `printf`, `sed -i 's#../../old#../new#' f`, `git grep '../../x'`. After the split at quotes, these give `..` tokens that resolve outside the tree from the tree root. This is a false alarm of the same kind as #316. Add them to the no-hit list, or say that they are an accepted false alarm.
- A gap partly covered by a span (a tool call or rollout that starts or ends inside the gap): with the "covers" rule as written, the covered part is lost. The fix of the blocking item handles it, but a unit case would show it.
- A `grep -e <pattern> <path>` or `grep -f` form: "the first argument after the options" is the path when the pattern comes with `-e`. Say that the value of `-e` is the search text.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `rollouts()` result shape if it gets an end time (side-a.test.mjs:76)
- [x] Wiring & registration matches the code (declared, exported, imported, registered); minor import gaps noted
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (CLI, no HTTP API); rescan exit codes are covered
- [x] Restart after dashboard changes respected (no file of `apps/dashboard/` changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (root `CLAUDE.md` is the global file; `AGENTS.md` is project only)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`; no deny rule matches; the hand commands are owner-run after the merge)

```
Update the plan at .plans/20261218-114831-ab-measurement-fixes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make a Codex rollout between two Claude sessions count as work. In step 1 (activeMinutes) and step 8 (sideAMetrics), add the from and to of each open span as time points too (or count the covered part of a gap in full and only the uncovered part up to 10 min). Today's text adds a run rollout only as a span, and a span that lies inside a gap never "covers" it, so the gap is capped at 10 min. In step 9, build the fixture with the rollout fully inside the gap (last log line at T, rollout T+5 s to T+40 min, next log line at T+40 min+10 s) and expect about 40 min. Align decision line 37 ("log lines and run rollouts") with step 8. (evidence: plan lines 36, 37, 110, 117, 118; apps/ab-test/side-a.mjs:336)

SHOULD FIX:
1. Say in step 1 that a span cut at a system init line ends at the last timestamp before that init line. Real init lines have no timestamp (0 of 6 in .plans/auto-runs/20261215-143707-test-workers-lost-first-job.log). Give the init line no timestamp in the logActivity unit test. (evidence: that log, lines 949-956)
2. Say where the end time of a rollout comes from (a new endMs = the largest line timestamp, or a second read of the file). If rollouts() gets a new key, list it under Breaking changes and update the deepEqual test. (evidence: apps/ab-test/side-a.mjs:134; apps/ab-test/test/side-a.test.mjs:76-79; apps/ab-test/test/ab-helpers.mjs:328-331)
3. Protect the round 1 test-time split when side-a runs again: keep the old `tests` when the new split has more unsplit calls (or add a note), and write the /tmp risk into the hand check and docs/ab-test.md Side A. (evidence: apps/ab-test/side-a.mjs:403; docs/ab-test.md:102, :144)
4. In step 12, add the planning per field: tokens when split.plan.claude.total is finite, cost only when finite, minutes when finite. Do not return null for the whole planning when only the cost is missing. (evidence: apps/ab-test/side-a.mjs:352; apps/ab-test/report.mjs:80)
5. Change "rewrites only activeMin and leak" to "rewrites only activeMin and leak, and adds leakBefore on the first rescan" in the decision and in the Unit tests. (evidence: plan lines 42, 114, 135)
6. Add rescan to the --target lists of USAGE and docs/ab-test.md Commands. (evidence: apps/ab-test/ab.mjs:51; docs/ab-test.md:31)
7. In step 12, change the timeTable "not run" colspan from 12 to 13, and change the "think time" sentence and its assert. (evidence: apps/ab-test/report.mjs:210, :220; apps/ab-test/test/report.test.mjs:142)
8. In the hand check, run side-a and rescan for all 6 round 1 tickets before report --round 1, so the report does not mix the old and the new rule. (evidence: plan lines 170-178; apps/ab-test/tickets.json)

ADD THESE EDGE CASES:
- Planning windows of 2 transcripts that overlap in time: say whether their minutes are summed or merged, and test it.
- rescan with no --n and a run with log.jsonl but no metrics.json: give the exit code, and say whether the loop goes on.
- echo, printf, sed and git grep text with ../ (a relative import in quotes): no hit, or an accepted false alarm.
- A gap that a span covers only in part.
- grep -e <pattern> <path>: the value of -e is the search text, and the next argument is a path.

Do not change anything the validation did not flag.
```

.plans/.validations/20261218-114831-ab-measurement-fixes-validation-claude-3.md

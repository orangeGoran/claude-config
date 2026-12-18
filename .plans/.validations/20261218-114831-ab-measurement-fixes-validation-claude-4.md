**Validation round:** 4

## Plan validation: 20261218-114831-ab-measurement-fixes.md

**Verdict:** APPROVE WITH CHANGES

The round 3 edits hold up against the code. These parts check out: the span ends counted as points, the cut at an `init` line (all 6 `init` lines of the #316 log have no timestamp; the 239 min gap lies between a rate-limit `result` and a new `init`, so no tool span is open across it), rollouts() `endMs`, the rescan lock order, `leakBefore`, writeSideA() keeping `tests`, the field-by-field planning, the Leak row and the "After the merge" section. Two rule texts would give wrong data, and both need only a short fix: the planning minutes over more than one window, and the Glob `pattern` field that the scan no longer reads. The other findings are small.

### Blocking issues
- [Edge cases / wrong data] The planning `activeMin` rule contradicts itself, and the step 7 form counts time that is outside every window. Decision line 38 says "Two windows that overlap in time count their minutes once (the union of the windows)" and also "`activeMin` = the sum of the active minutes of the windows". Step 7 (plan line 119) says "`activeMin` = activeMinutes() of the union of the windows: the line timestamps and tool spans of each window, plus each counted rollout". One activeMinutes() call on the merged points of 2 separate windows also counts the gap between them, up to 10 min. Example #311: the plan chat ends at about 11:49 UTC and the lead chat window is 12:20 to 12:32. The 31 min gap between them is in no window, but it adds 10 min. Evidence: `apps/ab-test/side-a.mjs:272` measures one window today; plan lines 38 and 119. Why it breaks: the planning minutes are too high on exactly the case (#311) that this plan fixes, and these minutes go into every variant column. Fix: merge the windows that overlap into separate intervals. Run activeMinutes() once per interval, on the points, spans and clipped rollouts in that interval, and add up the results. Write this once in the decision, and remove "the sum of the active minutes of the windows" or make it say "per merged interval". Add a step 9 case: 2 windows that do not overlap, 30 min apart, where the gap does not count.
- [Leak scan regression] The new rule no longer scans the Glob `pattern`. Decision line 41 and step 3 (plan line 115) scan "the `file_path` or `path` field of Read, Glob and Grep (not the Grep `pattern`)". Glob keeps its path in `pattern` (for example `../../../judge/**`, or `<sandbox>/runs/b-2/tree/../../../*.json`). Today `apps/ab-test/metrics.mjs:140` also scans `u.input?.pattern` for Read, Glob and Grep, so a Glob escape is a hit now and stops being one after this plan. Why it breaks: a real escape is missed, and the plan itself says "a missed escape is not [cheap]" (line 41). Fix: say "the Glob `pattern` is a path and is scanned; only the Grep `pattern` is a search text". Add a hit case to step 4: a Glob with `pattern: '../../../judge/**'` and no `path`.

### Non-blocking concerns
- [Contradiction] The rescan run list. Decision line 42 says "default: every B run of the ticket that has one [log.jsonl]", and step 10 says "every `b-<k>` with a `log.jsonl`". Both places then say that without `--n`, a run prints `b-<k>: skipped (no log.jsonl)`. That line can never print when the loop takes only runs that have a log. Suggestion: loop over every `runs/b-<k>/` folder. A missing log or missing metrics then gives the skipped line. Add a step 11 case for "no log.jsonl" too (today only "no metrics.json" is tested).
- [Edge case / wrong data] The shared `seen` set of windowUsage(). `apps/ab-test/side-a.mjs:193` makes the key `#${anon++}` for a line with no `message.id` and no `requestId`, and the counter starts at 0 in each call. With a set shared across windows and files, `#0` of the second file collides with `#0` of the first file, so the second file's line is dropped. Suggestion: keep the anon lines out of the shared set (count them always), or put the file path into their key.
- [Ambiguity] writeSideA() keeps `tests` (line 43, step 8). The analogy "as it keeps `quality`" (`metrics.quality = old?.quality ?? null`, `apps/ab-test/side-a.mjs:403`) would keep a `null` `tests` forever. Suggestion: write `old?.tests ?? <new split>`, and add the note only when the old value was kept.
- [Wrong data, small] Step 8: the top-level A `wallMin` = run wall + "plan window minutes (`to − from` summed per window)". When windows overlap, this counts the shared time twice, while `activeMin` uses the union. Suggestion: use the same merged intervals as the blocking fix above.
- [Ambiguity] The Minutes row for an old B metrics file with no `activeMin` (step 12, step 13 "also for an old metrics file with no `activeMin`"). Two rules both apply: "`wallMin` alone when `activeMin` is missing" and "a null field makes that total null". Suggestion: say what the cell shows, for example `n/a (wall <w>)`, and do not add planning active minutes to a wall value.
- [Ambiguity] Command boundaries in the Bash tokenizer. The rule splits only "at spaces, quotes and `=`" (line 41). But the `cd` tracking and the `grep`-after-a-pipe rule both need the command separators `;`, `&&`, `||`, `|`, newlines and `(`/`)`. The #344 no-hit case (`… && ls; ls ../../changelog.d | head; ls ../../.plans | grep worker`) depends on them. Also, `cat <../../../ticket.json` gives the token `<../../../ticket.json`, whose first segment is `<..` and not `..`, so the escape is missed. Suggestion: split at the separators and at `<` and `>` too, and add `cat <../../../ticket.json` to the hit list.
- [Edge case] The heredoc body is always skipped. When the heredoc feeds a shell (`bash <<'EOF'` / `sh <<EOF` with `cat ../../../ticket.json` in the body), it is shell text, the same as `bash -c`, which the plan scans. Suggestion: scan a heredoc body when the command is `bash`, `sh` or `zsh`; skip it for `python`, `python3`, `node` and `cat >`.
- [Edge case, false alarm only] grep and rg options that take a value (`-A 3`, `-m 5`, `-g '*.mjs'`, `-t js`, `--include x`). The rule "the first argument after the options is a search text" takes the value (`3`, `*.mjs`) as the search text and the real pattern as a path. So `rg -g '*.mjs' '../../core' apps` becomes a false alarm. No escape is missed, so this is the cheap direction. A short list of the options that take a value would remove it.
- [Known blind spot] Skipping `python3 -c` and `node -e` text (line 41) also skips a real read such as `python3 -c "print(open('../../../ticket.json').read())"`. This is a fair trade for the #316 false alarm, but `docs/ab-test.md` (Isolation of side B) should name it as a known gap, so a reader does not take `no leak` as proof.
- [Verify can't fail] "After the merge" expects "#316 active run minutes near the run-usage 140 min". With the new rule, open tool calls count in full (a `check-slot.mjs wait` is work), so the value can be well above 140 and still be correct. Suggestion: state a range that can fail, for example "at least the run-usage active minutes and far below 404".
- [Edge case] costB of summaryOf() (`apps/ab-test/report.mjs:117`, `sumOf` treats a non-finite value as 0). When the planning cost is null, the variant cost total becomes null, so that row's whole B cost (flow included) drops out of the sum without a sign. Suggestion: name it in the targets summary (for example `costB` with a count of `n/a` rows), or accept it and say so in the decision.

### Edge cases the plan should address
- Two planning windows that do not overlap (#311): the gap between them must not count. This is the blocking item above.
- A Glob whose `pattern` holds a `..` escape and has no `path`. This is the blocking item above.
- `rescan` with no `--n` when a `b-<k>` folder has no `log.jsonl`: the skipped line must print.
- A transcript line with no `message.id` and no `requestId` in 2 windows: it must not be dropped as a duplicate.
- A heredoc fed to `bash`/`sh` that reads `../../../ticket.json`.
- An input redirect `cat <../../../ticket.json`, and `;`/`|` command boundaries for the `cd` and `grep` rules.
- A first `side-a` that wrote `tests: null`: a later call must be able to fill it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`planSession`, `findPlanSession`, `windowUsage`, `rollouts`, `sideAMetrics`, `writeSideA`, `leakNeedles`, `leakScan`, `buildMetrics`, `runB`, `takeLock`/`freeLock`/`otherWorktrees`/`defaultRun`, `targetOf`, `statusLines`, `OPTIONS`/`USAGE`, `ticketTable`, `timeTable` `colspan="12"`, `stopRule`, `summaryOf`/`crossSummary`, the named tests and the `think time` assertion at `report.test.mjs:142`; `GAP_CAP_MS` is not exported, `run-usage.mjs:38`; `grep -c "ab.mjs" .claude/settings.json` = 0)
- [x] Reference implementation mirrored, deviations justified (the cap is copied, with a reason; the refused-error pattern of `judge.mjs:46` exists for the busy lock)
- [x] Breaking changes for changed symbols listed (consumer search done: `leakNeedles` only in `side-b.mjs` and `metrics.test.mjs`; `planSession` only in `side-a.mjs` and its test; `rollouts` in `side-a.mjs` and its shape test; `wallMin`/`split.run` readers in `ab.mjs`, `report.mjs` and the tests; `judge.mjs` re-reads the metrics before it writes, so `activeMin`/`leakBefore` survive a judge)
- [x] Wiring & registration matches the code (`side-b.mjs` must add the `defaultRun`, `scanLog`, `leakScan`, `activeMinutes` and `logActivity` imports; the table names them)
- [x] Scope stays inside the goal; no open decision is taken silently (parent plan item 5 matches; the decisions of plans 6 to 8 are not taken)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API; the CLI exit codes are covered in step 11)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up fixtures; the report shows session ids, not paths)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the metrics.json keys are documented in `docs/ab-test.md`)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`; no deny rule matches; the hand-run rows are outside "How to verify", see round 3 F5/F6)

Commands that touched a service or the database: none.

```
Update the plan at .plans/20261218-114831-ab-measurement-fixes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the planning-minutes rule say one thing. Merge the planning windows that overlap into separate intervals, run activeMinutes() once per interval (on the line points, tool spans and clipped rollouts in that interval), and add up the results. Remove "activeMin = the sum of the active minutes of the windows" from the decision, or change it to "per merged interval". In step 7, replace "activeMinutes() of the union of the windows" with the same rule. Add a step 9 case: 2 windows 30 min apart that do not overlap, where the gap between them does not count. (evidence: plan lines 38 and 119; apps/ab-test/side-a.mjs:272)
2. Keep scanning the Glob `pattern` field: it is a path. Only the Grep `pattern` is a search text. Change the decision "The leak scan resolves every path …" and step 3. Add a step 4 hit case: a Glob with pattern `../../../judge/**` and no path. (evidence: apps/ab-test/metrics.mjs:140 scans `pattern` for Read, Glob and Grep today; plan lines 41 and 115)

SHOULD FIX:
1. Without --n, rescan loops over every runs/b-<k>/ folder (not only the ones with a log.jsonl), so the line "b-<k>: skipped (no log.jsonl)" can print. Add a step 11 case for a run with no log.jsonl. (evidence: plan lines 42 and 122)
2. Keep the anonymous windowUsage() keys (`#<n>`, for a line with no message.id and no requestId) out of the shared seen set, or put the file path into their key. (evidence: apps/ab-test/side-a.mjs:193)
3. writeSideA(): keep old.tests only when it is not null (`old?.tests ?? new split`), and add the note only then. (evidence: apps/ab-test/side-a.mjs:403; plan line 120)
4. Compute the top-level A wallMin from the same merged planning intervals, not "to − from summed per window". (evidence: plan line 120)
5. Say what the Minutes cell of a variant shows for an old B metrics file with no activeMin (for example "n/a (wall <w>)"). (evidence: plan line 124)
6. In the Bash tokenizer, also split at ; && || | newlines ( ) < >. Add the hit case `cat <../../../ticket.json`. (evidence: plan line 41)
7. Scan the body of a heredoc that feeds bash, sh or zsh, as bash -c is scanned. Add a hit case. (evidence: plan line 41)
8. In "After the merge", replace "near the run-usage 140 min" with a range that can fail (for example: at least the run-usage active minutes and far below 404). (evidence: plan line 192)
9. In docs/ab-test.md (Isolation of side B), name the known gap: the text of python -c, node -e and the heredocs is not scanned.

ADD THESE EDGE CASES:
- 2 planning windows that do not overlap (#311 shape): the gap does not count
- A Glob escape in `pattern`
- rescan with no --n and a b-<k> folder that has no log.jsonl
- A transcript line with no id in 2 windows
- A heredoc fed to bash that reads ../../../ticket.json
- Value-taking grep/rg options (-A 3, -g '*.mjs'): name them, or accept the false alarm in the decision
- A first side-a that wrote tests: null

Do not change anything the validation did not flag.
```

.plans/.validations/20261218-114831-ab-measurement-fixes-validation-claude-4.md

**Validation round:** 1

## Plan validation: 20261218-114831-ab-measurement-fixes.md

**Verdict:** APPROVE WITH CHANGES

The plan is well grounded: I checked its round 1 numbers against the sandboxes and the code, and they are right. These checks hold: #316 A `split.run.min` 404.2, `wallMin` 419.9 and plan 15.7. #311 plan 0.8 min and 0.27 USD, with both "no skill-1-plan line" notes. #311 judged `b-2`, and `b-1` has no plan. #290: A 28.40M Claude + 3.29M Codex = 31.69M; planning 7.14M + 0.36M = 7.50M; B 0.91M. So 31.69 / 0.91 = 34.8x, and 31.69 / 8.41 = 3.8x. The leak lines of 344/b-1 and 316/b-1 have the shapes that the plan quotes. 3 gaps would give wrong or broken work, so they are blocking. Each one has a small fix.

### Blocking issues

- [Edge cases / leak regression] The new leak rule can lose a real escape that the old rule caught. The decision says "An absolute path keeps the existing `anywhere` needles". The sandbox needle has a negative lookahead for `/runs/<own>` (apps/ab-test/metrics.mjs:114-116). So `Read <sandbox>/runs/b-1/tree/../../ticket.json` or `cat <sandbox>/runs/b-1/tree/../../judge/x` matches no `anywhere` needle: the text after `<sandbox>` is `/runs/b-1/…`. The "other run" needle (:124) sees only the own run. Today only the `../..` needle (:125, :141) catches these escapes, and step 3 removes that needle. Step 3 says "takes each token that holds a `..` path segment, resolves it", which could cover absolute tokens too. But the decision text says the opposite, and no test has an absolute `..` escape. Why it breaks: a B run that reads ticket.json or the judge folder through an absolute `..` path is reported "no leak". Fix: say that every token and path field with a `..` segment is normalised and checked against the tree, absolute ones included. Add 2 hit tests: Read `<tree>/../../ticket.json` and Bash `cat <tree>/../../judge/x`.
- [References / signatures] `rescanRun()` cannot be built as step 5 describes. (1) Step 5 says it "sets `activeMin` and `leak` from `scanLog()` and `leakScan()`". But `scanLog()` gives `{ toolUses, toolErrors, results, models }` with no timestamps (apps/ab-test/metrics.mjs:24-42), so `activeMin` must come from `parseLog(logText).events[].ts` (.claude/scripts/run-usage.mjs:132, :155), the same way as step 2. (2) It must build "the target `deny` paths (as `runB()` does)", but `runB()` gets them through `targetOf(root, ticket.target)` (apps/ab-test/side-b.mjs:139-140). The signature `rescanRun({ dir, n, repo, run })` has no `root`, so a target ticket fails, or it silently loses its deny needles. Fix: compute `activeMin` with the same helper as `buildMetrics()`, from the `parseLog()` event timestamps, and add `root` to the signature (ab.mjs passes `root`, as it does for `writeSideA`, apps/ab-test/ab.mjs:211).
- [Commands] The plan adds the command `node apps/ab-test/ab.mjs rescan --ticket <n> [--n <k>]`, but Affected files has no AGENTS.md row for it. AGENTS.md (Commands, the paragraph after the table) says a new command goes into the table "in the same change that adds it", and every other A/B command has a row (AGENTS.md, the `A/B test: …` rows, all "hand-run only"). Fix: add the row `A/B test: re-measure the B runs | node apps/ab-test/ab.mjs rescan --ticket <n> [--n <k>] (hand-run only)` to the root AGENTS.md Commands table. It is hand-run only, so it needs no allow rule and no `.claude/` change, and the owner's scope holds.

### Non-blocking concerns

- [Breaking changes / tests] 3 existing tests break and are not in the steps. (1) apps/ab-test/test/side-a.test.mjs:138-139 asserts `split.run.min === 10` and the old `wallMin`. That number is the log change time +900 s minus the Launched time +300 s. The fake log has events only from +310 s to +313 s (apps/ab-test/test/ab-helpers.mjs:353), so the new rule gives about 0.1. (2) apps/ab-test/test/ab-command.test.mjs:310 makes the same `split.run.min === 10` assertion, and :313 expects the old line `a-1: n/a min, …`, which step 10 changes. (3) The `crossSummary` and targets tests (apps/ab-test/test/report.test.mjs:185-206) depend on the ratio, and the plan changes it. Step 9 names only "the 3 existing planSession tests". Suggestion: name these tests in steps 9, 11 and 13.
- [Correctness / report] Step 12 says "use `planningOf(row)` in `tokensOf()`". `tokensOf(m)` takes one metrics object (apps/ab-test/report.mjs:67), and the code also calls it for A (:99, :192). A's `claude.total` already holds the planning tokens (apps/ab-test/side-a.mjs:358). If the plan adds planning inside `tokensOf()`, A's planning counts twice. Suggestion: add a `variantTokens(row, m) = tokensOf(m) + planning`, and keep `tokensOf(a)` as it is. Add a test that A's column does not change.
- [Scope / breaking changes] `stopRule()` is also used by `summaryOf()` → `crossSummary()` → `writeTargetsReport()` (apps/ab-test/report.mjs:120-143, :333-339). The phase 2 targets report also gets the new ratio, and `ticketTable()`/`timeTable()` change in it too. The parent plan puts phase 2 on hold (parent :38). Changing the shared code is acceptable, but Breaking changes should name the targets report. Also, `summaryOf().costB` (:126) stays flow-only while the ticket table shows "flow + planning". Say which one is meant.
- [Discrepancy] Breaking changes says `grep -rn planSession apps/` shows only `side-a.mjs` and its test. In fact the dashboard has an unrelated `planSessions` (apps/dashboard/features/chat/routes.mjs:249, routes/history.mjs:7, and more). There is no conflict: it is another module. But the measured claim is wrong. Suggestion: scope the grep to `apps/ab-test/`.
- [Measurement fairness] The 10 min gap cap counts every gap with no event as a pause. In A's log, a step that the script runs outside the Claude session leaves no event: the Codex steps (`codex-step.mjs`) and long waits in the test line. So A's active minutes count too little of A's real work. Later, C2/C4 (Codex implements) can get the same problem when only a Claude log is read. Suggestion: also add the timestamps of the run's Codex rollouts to A's timestamp set. `rollouts()` already finds them for the worktree (apps/ab-test/side-a.mjs:336). Or name this limit in docs/ab-test.md "Side A".
- [Inconsistency] The decision says that A's active minutes come from "the events of the whole run log plus the line timestamps of the planning windows" (one set). Step 8 says "run active + plan active" (a sum of separate sets). With one set, the gap from the plan end to the run start adds up to 10 min. Suggestion: write one rule (the sum, as in step 8).
- [Edge case: planning windows] Windows of 2 sessions can overlap, for example a lead chat that validates while the plan chat goes on. The message ids are deduplicated across windows, but (a) the Codex rollouts are not: the same rollout can start inside 2 windows. (b) "`activeMin` = the sum of activeMinutes() per window" counts the overlap twice. Suggestion: deduplicate the rollouts by file, and say whether parallel windows add up (2 sessions' work) or are merged (wall time).
- [Edge case: planning sessions] (a) A session that only Edits the plan (for example, an owner chat that changes the plan after validation) is missed, because only a `Write` counts. (b) The Codex rollouts count only with cwd = `repo` (the main checkout). A validation that runs in another worktree, as the plan chat of #311 did, has its Codex rollouts missed. Use the cwd of each session's transcript as the root as well. (c) A lead chat that validates 2 plans in the same window gives its tokens to both plans.
- [Edge case: leak tracker] (a) A `cd` outside the tree: the decision says Claude Code keeps the folder only "when it stays in the project", but step 3 does not say that the folder goes back to `tree` for the next call after such a cd. (b) Once a `cd "$(git rev-parse --show-toplevel)"` or `cd $X` makes the folder unknown, the folder stays unknown for the rest of the run, so every later `ls ..` is a hit. Suggestion: an absolute `cd` sets a known folder again, and the next call after a reset starts at `tree`. (c) The heredoc regex `<<['"]?WORD['"]?` misses `<<-EOF` and `<< 'EOF'` (with a space). (d) Removing the quoted text after `-c` also hides `bash -c 'cat ../../../ticket.json'`. Scan the `bash -c`/`sh -c` text as shell, or say that this is accepted. (e) Grep `pattern` is a regex, not a path (apps/ab-test/metrics.mjs:140 tests it today). Resolving a regex such as `\.\./x` as a path gives false hits. Check only Grep `path`/`glob`.
- [Edge case: rescan] `rescanRun()` builds `others` from `otherWorktrees(repo)` at rescan time, not at run time. A worktree that existed during the run but is gone now is no longer a needle, and a new one is. Name this in a note line of the metrics, or in the docs.
- [Edge case: no timestamps] (a) An A log with no event timestamps gives `endedAt = the last event time` = null. `new Date(null)` gives 1970. Keep the log change time as the fallback, and name it in a note. (b) The fake B log (apps/ab-test/test/ab-helpers.mjs:171-177) has no timestamps, so `activeMin` must be null there. Add an assertion.
- [Edge case: old metrics] A B metrics file from before this plan has no `activeMin`, and an old A file has no `split.run.pausedMin` or `split.plan.sessions`. The plan states the "missing key = null" rule, but no report test renders an old row. Add one: the Minutes row shows `n/a (wall …)`, and the time table shows `n/a` paused.
- [Not verified] The run-usage numbers (140.3 min wall of the main session, the gaps of 239 and 24 min) and the #311 transcript ids. Proving them needs `node` on the real log and `~/.claude/projects`, and both are outside this review's limits. The "How to verify" hand check (side-a 316 and 311) proves them after the merge.

### Edge cases the plan should address

- An absolute path with `..` that escapes the tree (Read `<tree>/../../ticket.json`): it must stay a hit.
- A `cd` outside the tree, then a relative `..` in the next call: the folder of the next call is `tree` again.
- An unknown folder (`cd $X`), then an absolute `cd`: the folder is known again.
- `<<-EOF` and `<< 'EOF'` heredocs; `bash -c '…../…'`.
- A Grep `pattern` regex with `\.\.`: it must not be a hit.
- 2 planning windows that overlap: the same Codex rollout counts once, and the minutes follow one stated rule.
- A planning session that only Edits the plan.
- Validation in a worktree: its Codex rollouts count.
- An A log with no timestamps: `endedAt` is not 1970, and `activeMin` is null.
- A B log with no timestamps (the FAKE_LOG shape): `activeMin` is null.
- A report from old metrics files with no `activeMin`/`pausedMin`/`sessions`.
- A rescan of a target ticket: the target deny paths stay needles.
- `rescan --n` with a run that has no `log.jsonl`: exit and message; the lock is freed.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the `planSession` grep claim, which is not blocking)
- [x] Reference implementation mirrored, deviations justified (the copied GAP_CAP_MS: run-usage.mjs:38 does not export it)
- [ ] Breaking changes for changed symbols listed (consumer search done): the targets report via crossSummary, and the 3 existing tests that break
- [x] Wiring & registration matches the code (activeMinutes, planSessions, rescanRun; OPTIONS/USAGE of ab.mjs)
- [x] Scope stays inside the goal; no open decision is taken silently (the stop-rule result change is stated; the phase 2 report change should be named)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: not applicable (no HTTP API)
- [x] Restart after dashboard changes respected (no apps/dashboard change; run-stats.mjs is only imported)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up fixtures; the report shows the session id, not a home path)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38 and RUN_EXTRA_ALLOW; the ab.mjs lines are owner hand checks after the merge)

```
Update the plan at .plans/20261218-114831-ab-measurement-fixes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the decision "The leak scan resolves relative paths" and in step 3, state that every token and Read/Glob/Grep path field with a `..` segment is normalised and checked against the tree, absolute paths included (the sandbox needle skips `<sandbox>/runs/<own>/…`, so `<tree>/../../ticket.json` matches no `anywhere` needle once the `../..` needle goes). Add 2 hit tests to step 4 and Tests: Read `<tree>/../../ticket.json` and Bash `cat <tree>/../../judge/x`. (evidence: apps/ab-test/metrics.mjs:114-116, :124-125)
2. In step 5, compute `activeMin` of rescanRun() from the parseLog() event timestamps (the same helper as buildMetrics() in step 2), not from scanLog(), which has no timestamps. Add `root` to the signature `rescanRun({ dir, n, repo, root, run })`, so that targetOf(root, ticket.target) gives the target deny paths as in runB(). ab.mjs passes `root`. (evidence: apps/ab-test/metrics.mjs:24-42; apps/ab-test/side-b.mjs:139-140)
3. Add AGENTS.md to Affected files and Steps: one Commands row `A/B test: re-measure the B runs | node apps/ab-test/ab.mjs rescan --ticket <n> [--n <k>] (hand-run only)`, next to the other A/B rows (no allow rule, no .claude/ change). (evidence: AGENTS.md Commands table and the rule after it)

SHOULD FIX:
1. Name the existing tests that the new minutes break: side-a.test.mjs:138-139 (split.run.min 10, wallMin), ab-command.test.mjs:310 and :313 (split.run.min 10, the old `a-1: n/a min` line), and the crossSummary/targets ratio tests in report.test.mjs:185-206. (evidence: apps/ab-test/test/ab-helpers.mjs:353)
2. In step 12, add the planning to the variant columns only (for example `variantTokens(row, m) = tokensOf(m) + planning`), and keep tokensOf(a) unchanged, because A's claude.total already holds the planning. Add a test that A's totals do not change. (evidence: apps/ab-test/report.mjs:67, :99, :192; apps/ab-test/side-a.mjs:358)
3. In Breaking changes, name the targets report: crossSummary()/summaryOf() call stopRule(), and the targets page uses ticketTable()/timeTable(). Say whether summaryOf().costB includes the planning. (evidence: apps/ab-test/report.mjs:120-143, :312-339)
4. Fix the consumer-search claim: scope it to `grep -rn planSession apps/ab-test/` (apps/dashboard has an unrelated planSessions). (evidence: apps/dashboard/features/chat/routes.mjs:249)
5. Write one rule for A's activeMin (run active + plan active, as in step 8), and remove "the events of the whole run log plus the line timestamps of the planning windows" from the decision.
6. Add the timestamps of the run's Codex rollouts (rollouts() of the worktree) to A's active-minute timestamps, or name in docs/ab-test.md that script-run Codex steps and test waits over 10 min count as paused. (evidence: apps/ab-test/side-a.mjs:336)
7. In planSessions(), count each Codex rollout once over all windows, and state whether overlapping windows add up or are merged for activeMin.
8. In step 3, state that after a `cd` outside the tree the next call starts at `tree`; that an absolute `cd` makes an unknown folder known again; that the heredoc rule also takes `<<-WORD` and `<< 'WORD'`; that Grep `pattern` is not resolved as a path; and say whether `bash -c` text is scanned as shell.
9. In step 8, keep the log change time as the `endedAt` fallback when the log has no event timestamp (with a note), so endedAt is never 1970.

ADD THESE EDGE CASES:
- An absolute `..` escape (Read `<tree>/../../ticket.json`) stays a hit.
- `cd /tmp` and then `cat ../x` in the next call: the folder is `tree` again.
- `cd $X`, then `cd <tree>/apps`: the folder is known again.
- A Grep pattern `\.\./x` is not a hit.
- Overlapping planning windows: the same Codex rollout counts once.
- A planning session that only Edits the plan; validation Codex rollouts in a worktree.
- An A log with no timestamps: endedAt is not 1970, and activeMin is null.
- A fake B log with no timestamps: activeMin is null.
- A report from old metrics files with no activeMin/pausedMin/sessions renders n/a.
- A rescan of a target ticket keeps the target deny needles.
- `rescan --n` of a run with no log.jsonl: exit 2, and the lock is freed.

Do not change anything the validation did not flag.
```

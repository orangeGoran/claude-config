**Validation round:** 2

## Plan validation: 20261218-114831-ab-measurement-fixes.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan. 3 new problems give wrong data or a test that cannot pass: the report adds planning to a column that had no planning, a Codex step still looks like a pause, and step 8 cuts the test-time window. The rest of the plan matches the code.

### Blocking issues

- [Discrepancy / wrong data] Step 12 adds the ticket's planning to "every variant column", and that includes the ticket-text B column. That column did not start from the plan. — `apps/ab-test/report.mjs:190` (the columns are `[A, B (plan) kind 'plan', B (ticket text) kind 'text']`, and `cell()` and `ratio()` at :191-192 run for every column), `apps/ab-test/report.mjs:52-53` (`bText` = a done B run with no `plan`). Real data: `~/.cache/claude-ab-test/311/runs/b-1/metrics.json` has no `plan` key (grep count 0) and shows as `B b-1 (ticket text)`. The plan's own reason (decision "The planning cost goes the same into every side": "every variant starts from the same validated plan") does not hold for that run. — With the change, the round 1 report adds A's planning to a run that never had a plan, so #311 shows the wrong cost and the wrong ratio. — Fix: in step 12 and the decision, add `planningOf()` only to the columns of a run with a plan (`kind === 'plan'`, `m.plan` not null; later the C1–C4 columns). The ticket-text column keeps its own flow totals. Add a report test with a ticket-text column that stays unchanged.

- [Contradiction / wrong data] The rule makes the Codex rollouts of the run time points only. Step 9 expects "a case where the gap is covered by a Codex rollout of the run: it counts in full". — The decision "Active minutes, one rule for every side" says "the points also include the line timestamps of the Codex rollouts", and its spans are only Claude `tool_use` → `tool_result`. A real Codex step writes a line when it starts and when each command completes (`apps/ab-test/test/ab-helpers.mjs:324-331`: the meta line and the prompt line at `startMs`, then one `item_completed` line per command at `endMs`). So a 30 min Codex test command between two Claude sessions gives 2 points 30 min apart. The cap counts that gap as 10 min. The script runs such a step between Claude sessions (`.claude/scripts/auto-pipeline.sh:1117` "Runs one Codex step of the chain … one codex exec session"), and the Claude log has no open call over it. — A's active minutes stay too low, which is the fault this plan sets out to fix (decision reason: "a long test or Codex step is work and must not look like a pause"). The step 9 test cannot pass with a fixture that has sparse rollout lines, and a dense fixture would hide the gap. — Fix: in the decision and in step 8, make each run rollout also an open span (its first line timestamp to its last), next to its points. Use the same rule for the planning windows of step 7. Step 9 then tests a rollout with 2 lines 4 h apart that covers the gap.

- [Breaking change not listed] Step 8 moves the end of the run's `rollouts()` call from the log change time to the last log timestamp. That same call gives the Codex test calls of `tests` (`apps/ab-test/side-a.mjs:335-341`: `to: logMtimeMs`, `slackMs: RUN_SLACK_MS` = 60 s). — In the existing fixture, the Codex run rollout starts at +600 s (`apps/ab-test/test/side-a.test.mjs:61-64`) and the fake log has timestamps +310 s to +313 s (`fakeRun()` at `ab-helpers.mjs:353`: `firstMs + i * 1000` for 4 lines). The new window [+300 s, +313 s] ± 60 s leaves that rollout out. Then `m.tests.runSec` 80 + 40 and `m.tests.calls` 2 (`side-a.test.mjs:142-143`) fail. Step 9 updates only `m.split.run.min`. — The run changes a measured metric (the Codex test time) without saying so, and the existing test breaks in a way that the plan does not foresee. — Fix: keep `to: logMtimeMs` for the rollout search (the test-time split stays the same). Take the rollouts found in that window as run activity (points and spans, see the item above). Or say in Breaking changes that the test time changes, and update `side-a.test.mjs:140-143` in step 9.

### Non-blocking concerns

- [Breaking changes] Step 10 changes the `status` line to `active <m> min (wall <w>)`. Step 11 and Breaking changes name only the `a-1:` match. The status match `/^9001 {2}b 1 {2}done {2}wall .* tokens 460 .../m` at `apps/ab-test/test/ab-command.test.mjs:88` breaks too, because `done  wall` is no longer next to each other. — Add it to step 11 and to Breaking changes.
- [Consistency of round 1 fixes] The decision "`activeMin` is a new top-level key" says `split.plan` gets `sessions` (a list of `{ file, from, to, notes }`). Contracts, Hard rules and step 8 say `{ sessionId, from, to, notes }` with no file path. — Change the decision text to `sessionId`.
- [Breaking changes] `findPlanSession()` is exported and tested (`apps/ab-test/test/side-a.test.mjs:7` import, the test at :82-95). The plan does not say if it stays, gets replaced or gets removed. If it is removed, the import at :7 fails. — Say what happens to it in step 7 and in Breaking changes.
- [Scope consistency] `summaryOf()` sums `costB` from `r.b?.claude?.cost` alone (`apps/ab-test/report.mjs:126`), so the targets summary table would show B's cost without planning. Its ratio, which comes from `stopRule()`, would include planning. — Use `variantTotal()` there too, or say that the targets cost sum stays flow-only (phase 2 is on hold).
- [Fair comparison] A's top-level `activeMin` includes the planning minutes (decision "A's run time …"). B's `activeMin` does not. The Minutes row then compares A's run plus planning with B's flow alone. — Say whether the Minutes row adds the planning minutes to the variant columns (like the tokens) or compares the run minutes (`split.run.activeMin`) with the variant flow.
- [Overlap] `missingParts()` already returns `A Claude total not measured` when `a.split.plan.claude.total` is missing (`apps/ab-test/report.mjs:80`). The new `planning not measured` of step 12 duplicates it for most rows. — Keep one reason, or say which part each one covers (for example the plan Codex tokens).
- [Edge / data loss] `rescanRun()` builds the needles from today's `otherWorktrees(repo, run)` (`apps/ab-test/sandbox.mjs:105`). A worktree that existed during the round 1 run and was removed later no longer has a needle, so a real hit on it disappears on rescan. — Keep the old `leak.lines` that the `../..` needle did not cause, or say this limit in docs/ab-test.md and in the `rescan` output.
- [Unspecified] Step 10 does not give the exit code for `rescan --n <k>` when `b-<k>` has no `log.jsonl` or no `metrics.json` (`rescanRun()` throws). — Say 2, the same as a missing sandbox, and test it.
- [Scope, for the owner] `docs/roadmap.md` and `changelog.d/…yaml` are outside "only apps/ab-test/, its docs and tests". The repo rules require both (`AGENTS.md`: "Every PR adds one"; roadmap links each parent plan), and they are harmless. — Name them next to the `AGENTS.md` row in the decision "`rescan` gets a row …", so the owner sees all 3 exceptions together.
- [Estimates] The header says `R1 size: 13 files`, but Affected files lists 14. — Run `node .claude/scripts/lane-check.mjs plan <plan>` again after the edits and copy its count.

### Edge cases the plan should address

- A tool call whose `tool_result` only comes after a resume (the session was stopped during the call, and `--resume` writes the result later). Its span would cover the whole pause and count it as work. Close the open spans at a `result` line or at a new `init` line. Not verified on the #316 log (it needs a parse of the log). The hand check "#316 active near 140, not 404" would show it.
- Path tokens joined to an option with `=` or in quotes (`--file=../../x`, `"../../x"`). Without a split at `=`, `path.resolve(tree, '--file=../../x')` gives a path inside the tree, and a real escape is missed.
- A Bash search text with `..` (`grep -rn "'../../core" apps`, `rg '\.\./\.\.'`). The plan skips the Grep tool `pattern`, but in a Bash grep or rg the pattern is a token with a `..` segment that resolves outside the tree, so it gives a false alarm (the round 1 fault).
- An absolute path with `..` outside the tree that is harmless (`/usr/local/bin/../lib/node_modules`). By the rule it is a hit. Limit the absolute `..` hits to paths that resolve into the sandbox, the main checkout or another worktree, or accept and document it.
- A call that hits an `anywhere` needle and a `..` path at the same time: one line or two? `metrics.test.mjs:71` asserts an exact line count.
- "The last typed user line" before the first plan Write can be a background task notification or a command output string (a user line with string content). Then the window starts too late. Say which user lines count.
- The lead chat that ran the validation of #311 can run unrelated subagents in the same window. They count as planning. Say this limit in docs/ab-test.md ("Side A").

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`planSession`, `findPlanSession`, `windowUsage`, `rollouts`, `leakNeedles`, `leakScan`, `buildMetrics`, `runB`, `otherWorktrees`, `takeLock`/`freeLock`, `targetOf`, `statusLines`, `OPTIONS`, `ticketRow`, `stopRule`, `missingParts`, `timeTable`, `summaryOf`/`crossSummary`; docs sections; `GAP_CAP_MS` not exported; #311 judged `b-2`, confirmed in `runs/a-1/metrics.json`)
- [ ] Reference implementation mirrored, deviations justified (the rollout points vs the "work" reason, see blocking item 2)
- [ ] Breaking changes for changed symbols listed (consumer search done: missing the status regex at `ab-command.test.mjs:88`, `findPlanSession`, and the test-time window)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap and changelog: note above)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API; CLI exit codes covered, except `rescan --n` with no log)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (one stale `file` key in a decision, see above)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38`; the hand checks are for the owner after the merge)

```
Update the plan at .plans/20261218-114831-ab-measurement-fixes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add the ticket's planning only to the columns of a run with a plan (kind 'plan', m.plan not null; later C1-C4). The ticket-text B column (bText) keeps its own flow totals and ratio. Change the decision "The planning cost goes the same into every side" and step 12, and add a report test with a ticket-text column that stays unchanged. (evidence: apps/ab-test/report.mjs:52-53, :190-192; ~/.cache/claude-ab-test/311/runs/b-1/metrics.json has no plan key)
2. Make each Codex rollout of the run an open span (first line timestamp to last line timestamp) as well as points, in the decision "Active minutes" and in step 8. Use the same rule for the planning windows of step 7. In step 9, make the "gap covered by a Codex rollout" fixture a rollout with 2 lines 4 h apart. (evidence: apps/ab-test/test/ab-helpers.mjs:324-331; .claude/scripts/auto-pipeline.sh:1117)
3. Keep the rollout search of the run at `to: logMtimeMs` (the Codex test calls of `tests` stay the same), and use the rollouts found there as run activity. Or list the test-time change in Breaking changes and update side-a.test.mjs:140-143 in step 9. (evidence: apps/ab-test/side-a.mjs:335-341; apps/ab-test/test/side-a.test.mjs:61-64, :142-143; ab-helpers.mjs:353)

SHOULD FIX:
1. Add the status regex at apps/ab-test/test/ab-command.test.mjs:88 (`done {2}wall`) to step 11 and to Breaking changes.
2. Change `{ file, from, to, notes }` to `{ sessionId, from, to, notes }` in the decision "`activeMin` is a new top-level key". (evidence: plan Contracts and step 8)
3. Say whether findPlanSession() stays, gets replaced or gets removed, and update its test and the import. (evidence: apps/ab-test/test/side-a.test.mjs:7, :82-95)
4. Use variantTotal() for costB in summaryOf(), or say that the targets cost sum stays flow-only. (evidence: apps/ab-test/report.mjs:126)
5. Say whether the Minutes row adds the planning minutes to the variant columns, or compares A's run minutes with the variant flow minutes.
6. Merge `planning not measured` with the existing `A Claude total not measured`, or say what each one covers. (evidence: apps/ab-test/report.mjs:80)
7. Say how rescan handles worktrees that are gone since the run (keep the old non-`../..` leak lines, or document the limit). (evidence: apps/ab-test/sandbox.mjs:105)
8. Give the exit code (2) of `rescan --n <k>` for a run with no log.jsonl or no metrics.json, and test it.
9. Name docs/roadmap.md and the changelog.d entry next to the AGENTS.md row as the scope exceptions that the repo rules require.
10. Run the lane check again and correct `R1 size: 13 files` (Affected files lists 14).

ADD THESE EDGE CASES:
- A tool call whose tool_result comes only after a resume: close the open spans at a result line or a new init line, so a pause never counts as a span.
- Path tokens after `=` or in quotes (`--file=../../x`): split them before the resolve.
- A Bash grep or rg search text with `..` segments: say whether it is skipped (like the Grep tool pattern) or stays a hit.
- An absolute `..` path outside the tree that is harmless (`/usr/local/bin/../lib`): limit the hit to the sandbox, the checkout and the worktrees, or document it.
- A call that hits an anywhere needle and a `..` path: one line or two.
- "The last typed user line": leave out task notifications and command output strings.
- The lead chat window can hold unrelated subagent work: document the limit.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261218-114831-ab-measurement-fixes-validation-claude-2.md

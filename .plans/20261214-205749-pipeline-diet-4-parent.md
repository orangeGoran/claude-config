> **Master plan.** This file holds no implementation steps. Only child plans can run.

# Pipeline diet 4 — fewer tokens per completed PR

## Goal

Bring the average Claude use of a full "to PR" run below 50M tokens, including cache reads and work after the PR opens. Keep the tests, independent reviews, deferred fixes and checks that apply to each run.

## Owner decisions (2026-12-14)

- Count cache reads in full against the weekly budget of about 6.5B tokens.
- Plan the work around the cost of the whole run. The owner asked for a comparison with runs below 50M. The target is a working goal. It does not stop a run.

## Baseline

Five completed runs used 522,542,834 Claude tokens. Cache reads account for 497,848,582 tokens (95.3%). The sample used 8.04% of the weekly budget. The owner selected these runs for high use, so the average describes this sample only.

| Stage | Mean tokens per run |
| --- | ---: |
| Implement | 32.38M |
| Test | 13.78M |
| Verify | 36.65M |
| Ship | 9.12M |
| Finish | 12.57M |
| Whole run | 104.51M |

The logs contain 4,377 distinct assistant message IDs across the five runs and 76 compactions. A separate completed run used 46.8M tokens with 415 message IDs. The first request of a main session used about 46k input tokens in the five runs. The logs alone do not show how much of that input can be removed.

Implement and Verify account for 66% of the total. Finish ranges from 3.73M to 22.66M. Some Finish sessions change code and run tests. Separate that work from report and PR updates when estimating savings.

## Measurement

`run-usage.mjs` shows Finish as its own `finish` row; it starts at the Read of `.claude/skills/skill-6-finish/SKILL.md`. Use the incremental model usage of each result in the run log. Count input, cache writes, cache reads and output once across all sessions and resumes. The result includes subagents. Use transcripts for attribution only. Report missing results, incomplete runs and differences between the stage totals and the run total. Show Codex use separately.

Use `node .claude/scripts/run-usage.mjs <run .log> --start` for the first requests and `node .claude/scripts/run-usage.mjs <run .log> --top` for the stage tables and repeated inputs. Treat carried tokens as estimates. A tool call can share a request with other calls. Removing a call may save no requests.

Compare ordinary runs before and after each change. Follow the [Pipeline diet 3](20261208-161147-pipeline-diet-3-parent.md) comparison method with about 12 runs per group where available. Match project, plan size, scope, engines and required checks. Record template versions, review rounds, retries and deferred fixes. Report the mean, median, range, completion rate and evidence that required checks ran. Include the cost of failed attempts in the comparison. Keep raw logs and project details out of the public repo.

## Child plans in proposed order

Each child names this file in its `- **Parent**:` line. Write one child at a time. Use the findings of child 1 to rank the remaining work and drop items that duplicate existing work.

1. **Read-only investigation** — not written yet. Check which Pipeline diet 3 changes each sample run used, including the [compaction and skill list plan](20261214-122554-compaction-restore-and-skill-list.md). Compare the five runs with ordinary runs below and above 50M. Separate first requests, repeated reads, compaction recovery, review agents, waits and report updates. Rank avoidable requests and persistent input by estimated savings, uncertainty and risk. Mark unknown input sources explicitly.
2. **Session context** — not written yet. Identify which instructions, tools and skills each stage needs after the existing start and restore changes. Measure the effect on later requests and on recovery after compaction.
3. **Repeated operations** — not written yet. Find searches, Git checks and report updates that existing helpers can combine. Keep permission checks and individual errors visible.
4. **Handoffs** — not written yet. Check which facts the next stage has to find again. Extend the existing handoff only where it saves reads. Reviewers retain access to source and verify claims independently.
5. **Test execution** — not written yet. Measure requests to start tests, wait and collect results. Keep the test line, suite marks and [test workers](20261213-231135-test-workers-parent.md) compatible. Measure time and tokens separately.
6. **Verification** — not written yet. Measure repeated discovery across reviewers and rounds. Evaluate shared change lists and deterministic checks while preserving independent review and regression checks.
7. **Ship and Finish** — not written yet. Measure work left after the existing ship and report scripts. Separate fixes, retests and issue handling from repeated PR updates. Keep the current decision policy and push permissions. Evidence from one sample run (2026-12-15, finish session about 22M tokens, ship session about 7M): the finish session made about 184 calls at 100–165k context each, with 71k output tokens. Candidates, with the estimated saving per finish session of that run:
   - Run the finish bookkeeping (PO sub-issues, follow-up tickets, board items, report lines, PR body) in a subagent with a short brief, so each call carries about 40k context instead of 100–165k. About 70 calls, about 7M tokens.
   - Give the browser retest a ready command that starts the new code on a port with an API proxy (project profile or a browser-usability-test script). About 20 calls searched old transcripts for it, and one restart fixed a CORS failure. About 2.5M tokens, only for runs that retest.
   - Write the PR body once: item 7.5.6 of `phase-ship-finish.md` rewrote it by hand (9k output tokens), and Part 4 then rebuilt it with the script and 8 hand edits. About 1M tokens.
   - Run the type check and the full lint once: Part 1 item 8 and Part 3 both ran them, also when the base merge brought no commits. About 0.5M tokens.
   - Fix the deferred findings in verify (open decision below). The work stays; only the start and the reload of the fresh session are saved. About 1.5–3M tokens.
   - Together about 10–13M of the 22M of that finish session. At about 100 runs per week, 5M tokens per run is about 0.5B tokens per week. Measure on ordinary runs before ranking.
8. **Dashboard usage warnings** — not written yet. Evaluate stage and run estimates against final totals. Show when usage is incomplete. Keep thresholds open until representative data is available.
9. **Whole-run comparison** — not written yet. Compare matched runs against the baseline and the 50M goal. Report any work that moved to another stage, engine or follow-up. Count each saving once.

## Open decisions

- Which changes justify a pilot after the investigation, and which project should try them first?
- Should the dashboard warn per stage, per run or both? What thresholds fit ordinary runs?
- Should any deferred fixes move before Ship? Keep the current order until the owner decides.

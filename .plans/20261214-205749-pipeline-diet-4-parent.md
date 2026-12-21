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

## Owner decisions (2026-12-20)

- **1A: a cheaper Claude reviewer, tried in a pilot sprint.** The Claude reviewer already runs in its own subagent; it is expensive because it collects the change itself (api #485: 66 requests, 61 Bash calls, context up to 162k, 7.7M). In the pilot, it gets the plan, the patch and the changed files at the start, with read-only tools, like the A/B harness reviewer (api #383: 5 requests, 0.31M). The run report counts findings per run against the baseline of the review analysis (7.4 per run). Both reviewers stay. The pilot is a per-sprint value of the `code-review` step (`apps/dashboard/engines.mjs:85-104`).
- **Levers B (smaller session start) and C (the launcher waits for tests) go into execution** (owner, 2026-12-19 and 2026-12-20). Lever D (repeated reads) is dropped. Levers E (Finish bookkeeping) and F (web browser test) wait: E saves about 1–2M; F needs a web run after the 2026-12-19 upgrade first.

## Owner request (2026-12-19)

Halve the Claude tokens of a run in claude-config, acme-api and acme-web. Mechanical work (tests, checks, waits, bookkeeping) must add few tokens. The A/B test may stop; the goal is fewer tokens.

## Findings (2026-12-19, api and web runs)

Source: `node .claude/scripts/run-usage.mjs <run .log>` (and `--top`, `--start`) on the api and web run logs, plus the transcripts of their sessions and subagents. Raw logs stay outside the repo.

- **Recent runs cost 40–55M; older web runs cost 96–142M.** api #464 40.5M, api #467 55.0M, api #485 42.5M (no finish yet), web #1239 39.1M; web #1127 142M, web #472 125M, web #1152 112M (all 2026-12-11).
- **Verify is the biggest stage: about 19M of a 40–55M api run (about 42%).** In api #485: main verify session 10.8M, the `/code-review high --fix` subagent 7.7M (66 requests), the audit subagents 0.07–0.42M each.
- **One `/code-review high` round costs 1.7–12.4M** (api #467 4.1M, api #464 4.4M, web #1239 1.7M, web #1127 9.5M and 12.4M). One read-only review of the A/B harness (plan + patch + code, `apps/ab-test/variants.mjs` REVIEW_PROMPT) cost 0.3–0.56M on api #383.
- **Each session starts with a fixed prefix of 47k tokens, and each request carries it again.** In api #485 that is about 40% of all main-session tokens (292 requests, 33.5M context). The headless session loads 25 tools (Cron, Worktree, PushNotification, RemoteTrigger, SavePlugin, ScheduleWakeup, Workflow, WebSearch, ListAgents, SendMessage and more that a run never uses) and 53 skills (docx, pptx, widgets, dataviz and more). Source: the `init` line of the run log.
- **The model still waits for tests.** In api #485, 50 Bash calls were `check-slot.mjs wait`, `sleep` or `suite-mark.mjs` calls, and their requests carried 6.6M of 33.5M (about 20%). The calls had errors (check-slot 10 of 62, suite-mark 5 of 15).
- **The same inputs come back.** In api #485 the plan file was read 4 times (32k, 961k carried, 13% of the carried tool output), and the prompt `(Reload of /skill-4-verify: nothing was run…)` (12.6k) came twice in one verify session (730k carried).
- **The web browser test costs 7–16M per run** (web #1239 one round 7.6M; web #1127 10.5M + 5.2M).
- **The A/B test of api #383 (judge v3):** A and B 155/155, C3 154, C4 152–153. A cost 47.5M Claude + 1.1M Codex; C3 about 4.1M. The gap between C3/C4 and A came from plan gaps that a reviewer found or missed; A's 2 review rounds found more (for example a measured slow case). Fewer reviews cost quality; cheaper reviews may not.

### Estimated savings per api run of about 46M (to be measured by each child)

| Lever | Saving | Risk |
| --- | --- | --- |
| Code review on the Codex engine (`AUTO_PIPELINE_ENGINE_CODE_REVIEW=codex`, exists today) | 5–10M | One review provider for the bug hunt; Codex tokens are not counted (owner 2026-12-09) |
| Smaller session start (drop unused tools and skills in headless runs) | 4–7M | A tool or skill that a step needs is gone; measure first |
| The launcher waits for tests, not the model | 4–6M | The test line and suite marks must stay compatible |
| No repeated plan reads and skill reloads | 1–2M | Low |
| Web only: browser test with a ready start command and one round by default | 3–6M | Fewer UI findings |
| Finish bookkeeping in a short-brief subagent (item 7) | 2–7M | Low |

Together about 40–55% of an api run. Halving needs the code-review engine change; without it the estimate is about 25–35%.

### Checks of 2026-12-20 (replace the estimates above where they differ)

- **Session start, measured.** Three `claude -p` probes in the api checkout with `--strict-mcp-config` (first-turn input of a one-word answer): 45.2k as today; 39.0k with `--disallowedTools` for 18 tools that no run uses (−6.2k); 40.9k with no skill list (`--disable-slash-commands`, −4.3k; a run needs the Skill tool, so the real cut is a shorter list, not none). The lean start of `auto-pipeline.sh` (`write_run_settings`, `lean_start`) turns off only the user skills in `~/.claude/skills/`; every session of api #485 still had 25 tools and 53 skills (6 `init` lines of the run log). The rule files: `~/.claude/CLAUDE.md` 7.8 KB (chat rules, about 2k tokens), api `AGENTS.md` 29 KB (about 7k), web `AGENTS.md` 32 KB (about 8k). Realistic cut: about 12k of 45k → about 3–4M per api run (not 4–7M).
- **The launcher gate reached api and web** (bootstrap upgrade 2026-12-19; `codex-step.mjs gate` in both). In the only run since (api #485), the Codex Test step fell back to Claude after 1 second with `sandbox:` for 5 e2e files (report lines 124–125), so Claude ran them and waited itself (16 wait calls, 2.2M). The Codex test review also fell back (`sandbox: test line wait`, report line 48). The Verify session waited 23 times (2.9M) for re-tests after fixes. No web run since the upgrade (newest web log: 2026-12-11).
- **The Codex Test step almost always falls back in api.** 18 api reports have `codex test: started`; 17 have a `test engine: codex → claude` line (tests failing 6, sandbox 3, tests incomplete 3, no scoped run 2, other 3; `grep` on `acme-api/.plans/auto-runs/*.md`). So a run pays the Codex step and then a full Claude Test session (api #485: 6.1M). web has no Codex Test step (0 reports). `check-slot.mjs wait` already blocks 540 s per call (`CHECK_SLOT_WAIT_MS`), so the wait calls are mostly one start and one wait per test run, not polling.
- **Owner (2026-12-20): levers B and C, and the build of the lever A pilot, are built directly in normal chats, in parallel, with no child plan file.** The second one to merge takes main first. The pilot then runs in one sprint with the new `code-review` value.
- **Built (2026-12-20, on main):** lever C `25b58776` (the launcher gate runs the sandbox and failed files itself); lever B `ddc8ff92` + `91a4547c` (lean start: 25 → 10 tools, 53 → 19 skills, no `~/.claude/CLAUDE.md`; probe 39.4k → 25.3k first request); lever A pilot `ddc8ff92` (launcher option) + `65b8160c` (engine value `claude-lean`, shown as "Both, lean Claude"; `lean-reviewer` agent; `review-patch.mjs`). Next: the bootstrap upgrade of api and web, a claude-config sprint with "Both, lean Claude", then a comparison of about 10 runs per repo (tokens, active minutes, findings per run) against the baselines of this file.
- **Recheck of 2026-12-22 (runs of 2026-12-20 and 2026-12-21, `run-usage.mjs` per log; finished full runs only, fast-lane runs left out).** Every session starts with 10 tools (the lean start reached all three repos). Mean tokens per run, lean reviewer against today's reviewer: claude-config 35.3M (5 runs) against 45.0M (5); api 50.0M (9) against 45.4M (5); web 56.6M (4 feature runs) against 65.8M (4). Verify per run: claude-config 15.0M against 22.1M, api 19.4M against 18.5M, web 11.6M against 17.2M. One lean reviewer round costs 1.1–1.9M (15–24 requests, context up to 116k) against 4–12M before. In api the rest of the Verify session stays big (run `20261220-103134-systemic-cause-label-in-report-1266`: 34.8 min, 2 compactions, `verify › setup` 13.9M, 3 Explore audit subagents 0.75–1.41M). Claude findings per run (the `Round N, Claude` lines): lean 17 in 12 runs (1.4), today's reviewer 37 in 13 runs (2.8); per repo claude-config 4.0 against 6.5, api 1.0 against 1.0, web 0.8 against 1.5. The web Test step is now the biggest web item: 12–28M, of which one run had two browser-tester rounds of 9.4M and 8.7M. Active minutes of the api lean runs were 151–229 on 2026-12-20, when about 40 runs ran in two days (cause not checked).
- **claude-config runs (the 10 newest, 2026-12-18 and 2026-12-19, `run-usage.mjs` per log):** 665M tokens and 433 USD in total; mean 66M per run (range 34–122M). Verify 342M (51%); its `verify › code-review` row 249M (37% of all, 8.5–61.4M per run). Implement 155M (23%), Finish 82M (12%, 1.9–17.5M), Ship 42M, Test 27M (1.7–4.3M per run; the test-stage fixes work here). Example: run `20261219-162943-ab-judge3-leak-start-folders` (122M): the code-review row 61.4M for 2 rounds; 6 `/code-review high` subagents of 4.5–8.0M each (42–78 requests, context up to 169k); Claude fixed 3 findings (F1, F2, F5), Codex fixed 3 (F3, F4, F6). Levers A, B and C change the claude-config copy too; the lever A pilot gives the biggest saving in claude-config.
- **The skill reload is a compaction effect.** The `(Reload of /skill-4-verify …)` text came right after the 2 compactions of the Verify session (transcript lines 512 and 1015). No separate fix; fewer compactions cut it.
- **Finish bookkeeping is about a third of Finish.** api #467 Finish: 2.3M + 8.5M (80 requests). Of its 126 tool calls: report lines and report or PR-body edits 27, `gh pr`/`gh issue` 5, git 24; code and test edits 19, tests and checks 22. A short-brief subagent saves about 1–2M on such a run (not 2–7M).

### Claude review against Codex review (2026-12-20, 324 run reports of 2026-11-22 to 2026-12-19)

A read-only analysis of the `## Code review` sections of api (63), web (103) and claude-config (158) runs; 181 runs alternate Claude R1 → Codex R1 → Claude R2 → Codex R2.

- Claude: 2,408 findings (7.4 per run), 1,465 fixed, 62 invalid (2.6%). Codex: 546 findings (1.7 per run), 291 fixed, 125 invalid (23%).
- Codex found 109 behaviour bugs after Claude R1 had reviewed (in 70 of 181 runs, 39%); example: a repository query with no tenant filter (api `20261211-214051-cause-check-at-confirm-d4-fs2-1126.md:338`, F14).
- Claude R2 found 159 behaviour bugs after Codex R1 had read the code (in 80 of 181 runs, 44%).
- No run had Codex as the only code reviewer (0 runs; the 2 text hits are examples in a decision sheet). Codex was off or incomplete in at least one round of 75 of 324 runs (23%).
- Cost: the Claude `verify › code-review` row has a median of about 9.6M tokens (14 logs; it also holds fixes, re-tests and the Codex wait); one Codex review has a median of about 0.25M.
- Not measurable from the reports: severity (97% of findings have no severity word), what Codex alone would find, escapes into later tickets.
- **Result:** dropping either reviewer loses real bugs. Lever A changes from "Codex engine" to "a cheaper Claude review": the A/B harness reviewer (plan + patch + code, read-only, fresh session) cost 0.3–0.56M per review on api #383.

## Child plans in proposed order

Order of 2026-12-20 (replaces the order below where they differ): A. a cheaper Claude reviewer (pilot sprint) — not written yet; B. smaller session start — not written yet; C. the launcher waits for tests in api and web (check first whether the bootstrap upgrade already brought `.plans/done/20261218-142752-test-stage-scope-and-gate.md` to them) — not written yet; D. no repeated plan reads and skill reloads — not written yet; E. item 7 (Ship and Finish); F. web browser test — split in [.plans/20261220-130143-browser-test-diet-parent.md](20261220-130143-browser-test-diet-parent.md) (plan 1, the lean browser tester, is written); G. item 9 (whole-run comparison).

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

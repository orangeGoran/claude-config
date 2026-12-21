# Plan: Pipeline diet 3 (tokens per run back below the November level) — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

An unattended "to PR" run uses fewer tokens than in the second half of November (about 94M per run), and keeps every step that it has today (finish, the fixed deferred findings, the browser test). Today a run uses about 120M.

## Findings (2026-12-08)

Data: the insights run log (`~/.claude/pipeline-dashboard/insights.jsonl`) and the stream-json logs (`.plans/auto-runs/<slug>.log`) of the API and web repos; only runs that opened a PR. Tokens = input + cache write + cache read + output of the main sessions (`.claude/scripts/run-usage.mjs`, the rows of each session summed); about 97% of them are cache reads. Model: Opus in every run, so the model is not a cause.

### Tokens per run, three periods

| Period | Runs | Tokens per run (average) | Cost per run (average) |
| --- | ---: | ---: | ---: |
| Nov 16–29 | 119 | 94M | $33 |
| Dec 2–6 | 30 | 149M (+58%) | $45 |
| Dec 7 12:00 – Dec 8 (handoff default) | 13 | 120M (+28% against Nov, −19% against Dec 2–6) | $37 |

Median per week: 87M (weeks of Nov 16 and Nov 23), 135M (Nov 30), 119M (Dec 7). Turns per run: about 380 → 470. Average context per turn: 225k → 257k. Output tokens per run: 250k → 350k.

The plans did not get bigger: median plan file 38–53 KB in every week. Tokens per KB of plan: 1.7–2.0 (Nov 16–29) → 2.9–3.2 (Nov 30 and later).

### Tokens per step (average per run)

| Step (run-usage row) | Nov 16–29 | Dec 2–6 | Handoff |
| --- | ---: | ---: | ---: |
| implement | 18.6M | 22.5M | 24.5M |
| test | 15.9M | 29.2M | 20.0M |
| verify › code-review | 8.3M | 11.8M | 13.0M |
| verify › test-review | 19.3M | 24.4M | 15.9M |
| ship (includes finish) | 18.1M | 48.3M | 34.3M |
| unattributed | 12.5M | 11.1M | 9.9M |
| total | 94M | 149M | 120M |

### Causes

1. **The handoff worked; new work took its saving.** The pilot measured −50% on verify + ship only, which were about half of a run; for the whole run that is at most about −25%. The handoff default took the run from 149M to 120M (about −29M), and verify + ship together dropped about 25%. In the same days, the steps below added about the same amount.
2. **skill-6-finish (added 2026-12-02): about +12M per run.** Work after `gh pr create`: 1.8M and 4 turns per run in November; 17.0M and 32 turns (Dec 2–6); 13.6M and 41 turns (handoff). In Dec 2–6 it ran at the end of one session of 800–950k context (example: a web run with 5 tickets, 266M tokens: browser test round 3 used 36M at 786–881k context, finish used 38M at 882–966k context). The handoff moved it into the ship session (average 331k context per turn).
3. **About half of the finish tokens are bookkeeping.** After the PR opens, per run (handoff runs): edits of the run report and the PR body files (Timeline lines, `finish part …` lines with hashes) 5.0M in 12 turns; GitHub (PR body, comments, tickets) 2.1M in 5 turns; fixes of deferred findings (edits + reading code) 3.6M in 12 turns; tests 2.0M in 6 turns; other 3.6M in 10 turns. Each small report edit is a full model turn that reads the whole session again: one Timeline line costs about 0.4M tokens.
4. **Wake-ups after a background test: about +10M per run.** Since the full suite runs in the background (2026-11-30, check slots 2026-12-07), the session ends its turn while the suite runs and is resumed 2–3 times per run; each resume reads the whole session again (480–700k) to read one test result. November: 0.2M per run. Example: an API run of 2026-12-08, 158M: the implement + test session grew from 62k to 706k context (79M alone), then 2 resumes at 706k used 7.8M for 11 turns. The cache stays warm (the first turn of a resume writes about 1k), so this is read volume, not cache misses.
5. **The implement + test session is the biggest single cost.** It still holds the implement step, the test step and the browser-test fix rounds in one session, and it reaches 500–700k context (85M in a web run of 2026-12-07, 374 turns). The browser test itself runs in a Sonnet subagent and was 1 round in the runs of 2026-12-08; the Opus cost is the fixes and the round control in the big session. Not measured on its own.
6. **Plan 5 of Pipeline diet 2 (one full unit-suite run per run, merge only on conflict) reached the API and web repos on 2026-12-07 at about 21:00.** Only the 5 runs of 2026-12-08 have it (119M, 35M, 173M, 158M, 100M); too few to measure its effect.

### Context size is the main lever

Tokens per run are about turns × context per turn. Handoff runs (13 runs, 453 turns per run), turns by the context they read:

| Context per turn | Turns per run | Tokens per run |
| --- | ---: | ---: |
| under 100k | 57 | 3.9M |
| 100–200k | 168 | 24.9M |
| 200–300k | 93 | 22.9M |
| 300–500k | 76 | 29.0M |
| 500k and more | 59 | 38.4M |

The 135 turns above 300k (30% of the turns) use 67M (57%) of the tokens. If no turn read more than a cap, with the same turns: cap 300k → 92M, 200k → 74M, 150k → 61M, 100k → 43M per run. This is an upper bound of the saving: it leaves out the cost of the summaries and of the files that a fresh session reads again.

History (average per run, by week): Oct 26 79M, Nov 2 54M, Nov 9 92M, Nov 16 100M, Nov 23 92M, Nov 30 136M, Dec 7 113M.

### Estimates (not measured)

- Bookkeeping by a script (cause 3): −5 to −7M per run.
- Finish in a fresh session from the handoff file (cause 2): −6 to −8M per run.
- No resume into a big session after a background test (cause 4): about −10M per run.
- Together about 85–95M per run. A pilot like the handoff pilot (`.plans/done/20261204-001650-handoff-pilot.md`) checks the numbers.

## Findings (2026-12-09)

- `~/.claude/settings.json` (the owner's dotfiles, since 2026-12-03) sets `modelSettings.<model>.autoCompactWindow = 1000000` for every model. Without it, Claude Code 2.1.337 compacts a 1M model at about 400k.
- The pipeline logs have only 5 automatic compactions in total. The other 183 are the manual compaction at the end of a run. So no run session compacts while it works, and sessions reach 500–970k.
- The env var `CLAUDE_CODE_AUTO_COMPACT_WINDOW` (a token count, at least 100000) beats the settings key and works in `claude -p` (docs: https://code.claude.com/docs/en/model-config.md#set-the-auto-compact-window).
- Hooks (docs: https://code.claude.com/docs/en/hooks.md): `PreCompact` (matcher `auto`; its stdout becomes the summary instructions, max 10,000 characters) and `SessionStart` with matcher `compact` (its stdout or `additionalContext` is added after the compaction).
- Estimate: B (a fresh session at every step, today 120M per run) + compaction at 200k inside a step = about 74M per run (65–85M), about −50% against Dec 2–6 (149M). The pilot measured A (compacted session) −45.6% and B −49.7% on verify + ship, so A adds its saving mainly where B does not reach: the implement + test session, the wake-ups, long reviews.

## Findings of the token and ETA audit (2026-12-09)

- Source: a Codex audit of 234 draft-PR runs since 2026-11-01 (the owner's local audit file, not in the repo). Median 87.2M tokens and 68.9 min per run; p75 124.6M and 97.3 min. 98.2% of the tokens are cache reads.
- The first run with a fresh session at every step: 95.4M, 104 min, 6 sessions, peak context 280k (plan 39 KB, 13 files). 2.4M tokens per plan KB, against 2.9–3.2 (Dec) and 1.7–2.0 (Nov). One run: no proof yet.
- Finish is now the most expensive session in that run: 25.8M (27%). It ran a second full suite and woke once at about 200k.
- ETA: the worst runs were blocked, not slow. 13 runs had more than 30 min between elapsed time and worked time; the worst lost 5–15 hours (a permission prompt waited 925 min; a session ended with status RUNNING and resumed 13 hours later).
- Cost predictors (rank correlation with tokens): plan KB 0.66, PR lines 0.64, changed files 0.62, ticket count 0.15. Split plans by size, not by ticket count.
- Repeated work: 17% of file reads repeat the same file and range in a run (the run report was read 8 times in one run). 78 runs ran Codex more than once; round 2 often found nothing new, once it found a real race.
- Measurement: 2 API + 2 web runs is a smoke test only. A fair comparison needs about 12 ordinary runs per arm, matched by plan KB, planned files and browser scope.
- Target (estimate): 65–85M and 55–75 min per ordinary single-ticket run, through finish.

## Findings: Claude use and Codex (2026-12-09)

- All Claude sessions of the last 7 days (`~/.claude/projects` transcripts, tokens weighted as in `run-usage.mjs`): pipeline runs about 68%, the owner's own sessions (VS Code, terminal) about 21%, lead chats about 7%, the conductor about 3%, the other dashboard chats about 1%.
- Pipeline cost per step, same 7 days (insights run log): ship 24%, test 19%, implement 16%, verify › test-review 15%, unattributed 12%, verify › code-review 10%. `unattributed` is subagent work that `run-usage.mjs` cannot match to its step, not chat work.
- Codex runs only the two review skills, next to Claude, so it takes no work away. It reads `AGENTS.md` and runs `SKILL.md` skills from `.codex/skills/`; it does not have Agent subagents, `/code-review`, the Claude hooks or the allow list.
- A read-only `codex exec` test on the real conductor intro, a group checklist and two real event batches gave the same decisions as the Claude conductor, in 8–28 s per turn.

## Findings of the compaction check (2026-12-10)

- **(a) Compaction stays on.** Compaction at about 168k (down to about 25k, about 45 s each) is live in the API and web repos since 2026-12-09. A read-only check of 8 runs and 50 automatic compactions found 0 lost work: no redone edits, no contradicted decisions, no forgotten failures, no needless full-suite re-runs; revert checks were always restored. 8 compacted PRs against 4 not compacted (same days): 0 bug-fix commits after the run in both groups, 0 review problems, the same CI failures. Compacted runs left more Needs you questions (0.55 against 0.14 per 10 KB of plan); probably the plan mix, not compaction (a guess; small sample). Verdict: compaction stays on.
- **(b) The 773-turn outlier was plan scope, not compaction.** The run (web, two tickets in one plan, +4,875 lines in 52 files, a 2,263-line file rewritten): tokens follow turns, a compaction comes about every 50 turns in every run, and about 8% of its turns came from compaction (re-reads, one decision sheet wiped mid-write).
- **(c) Already fixed (owner commit 3990b9f):** `compact-hooks.mjs` now reads range Step lines (`Step 1-5: done`).
- **(d) A fresh session starts at about 64k tokens before any work** (web, measured): system and tools 14k, the whole skill-auto-pipeline `SKILL.md` (52 KB, about 14k) in every session, the project `AGENTS.md` (33 KB, about 9k), a list of 57 skills, the global `CLAUDE.md` (about 2k), sometimes the claude.ai Docs connector. This start is carried in every turn: 15–20k less = about 7–9M less per run (estimate).

## Measurement

- Every measurement of this parent plan and its child plans uses `node .claude/scripts/run-usage.mjs <run .log> --top [N]` for each run. After the step table, `--top` prints what filled the context of the main sessions: carried tokens (tokens × the turns after the read), grouped by file, skill and command, and the totals per tool with the failed calls.
- The report of a measurement shows the step table and the `--top` list of each run next to each other, so a saving (or a new cost) can be traced to a step and to a file, skill or command.
- The measurement ticket (orangeGoran/claude-config#101) measures two variants: B only (plans 1 and 2, compaction at 200k off) and B + A (plans 1, 2 and 3, compaction at 200k on). `AUTO_PIPELINE_FRESH_SESSIONS=0` turns B and A off together; `AUTO_PIPELINE_COMPACT_WINDOW=0` (plan 3) turns only A off, so B only runs on the same code. The Timeline line `compaction window: …` of each run says which variant it was.
- #101 (2 API + 2 web runs) is a smoke test only: it shows that the runs work and gives a first number, not a proof of the saving. A fair comparison needs about 12 ordinary runs per arm (B only, B + A), matched by plan KB, planned files and browser scope (**Findings of the token and ETA audit (2026-12-09)**).

## Decisions taken by the owner

- 2026-12-08, in chat, 1A: the target is 60–75M per run. Every step runs in a fresh session with a handoff file, so no session grows past about 150–200k. Two plans that run at the same time: plan 1 (a fresh session at every step, finish included, + no wake-ups; all change the session logic of `auto-pipeline.sh`) and plan 2 (bookkeeping by script). The measurement waits until both are merged.
- 2026-12-09, in chat: add A (compaction inside a step). `auto-pipeline.sh` starts each session with `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000` (pipeline runs only; the owner's chats keep 1M; the owner's settings file is not changed). A `PreCompact` hook prints what the summary keeps (plan step number, files changed, decisions and their reasons, open test failures). A `SessionStart` hook (matcher `compact`) adds the plan path, the run report path, the last `Step N:` line of the report and the handoff file. A test checks that the session id stays the same after an automatic compaction (`auto-pipeline.sh` resumes by id) and that a compaction in the middle of a plan step loses no work. The same switch (`AUTO_PIPELINE_FRESH_SESSIONS`) turns B and A off. The measurement compares B only against B + A.

- 2026-12-09, 3A (plan 9): `ship.mjs` does not push or open the PR; the model keeps `git push` and `gh pr create` under today's exact push rule of the run.

- 2026-12-09, in chat: Codex takes work from Claude, step by step, with one switch per step between Codex and Claude. Plans 8–11 come into this parent plan, and plans 8–10 go into sprint `pipeline-diet-3`.

## Plans

1. **A fresh session at every step + no wake-ups** — `.plans/done/20261208-162824-fresh-session-every-step.md`, built (ticket orangeGoran/claude-config#96). Implement, test, verify, ship and finish each start in a fresh session with a handoff file, like verify and ship today (`.plans/done/20261206-151536-handoff-default.md`); the browser-test fix rounds run in the test session, and skill-6-finish starts with `--start-at` and the handoff file. `auto-pipeline.sh` runs the full suite between two sessions, and the next session reads only a short result file, so no session is resumed to read one test result. Keeps the current path behind a switch. Ends with a measurement on 2 API + 2 web runs against the numbers above, after plan 2 is merged too. Bar: at least −25% tokens per run, and no new test failures or missed findings.
2. **Bookkeeping by script** — `.plans/done/20261208-162759-bookkeeping-by-script.md`, built (ticket orangeGoran/claude-config#97). One command writes the Timeline lines (and the `finish part …` lines with their hashes) of a step at once; one command builds the PR body from the run report. The model makes 1–2 calls in place of about 15 turns. Shares no files with plan 1 (a new script and the finish and ship skill texts, not the session logic of `auto-pipeline.sh`), so it runs at the same time as plan 1, with no `Waits for` line.
3. **Compaction at 200k inside a step** — `.plans/20261209-024005-compaction-inside-a-step.md` (ticket orangeGoran/claude-config#102). `auto-pipeline.sh` starts each session with `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000`; a `PreCompact` hook gives the summary instructions and a `SessionStart` hook (matcher `compact`) adds the plan path, the run report path, the last `Step N:` line and the handoff file after the compaction. `AUTO_PIPELINE_FRESH_SESSIONS=0` turns it off with B. Saves mainly where B does not reach: the implement + test session, the wake-ups, long reviews.

Sprint pipeline-diet-3b (from the token and ETA audit). Items 4–7 share no files and have no `Waits for` line, unless a lead chat finds a real shared file. Their plan files and tickets come from other lead chats.

4. **Finish without a wake-up or a second full suite** — not written yet. The finish suite runs between sessions with a short result file, like plan 1 does for ship; a green full run is reused when the tested files did not change (`suite-mark.mjs check`).
5. **A BLOCKED run state** — `.plans/20261209-030144-blocked-run-state.md`. A run that waits for a permission, a prompt or a lost session gets the status `BLOCKED` with its reason, and the owner gets a message at once.
6. **A plan-size check in `/skill-1-plan`** — `.plans/20261209-030705-plan-size-check.md` (ticket orangeGoran/claude-config#105). Above about 40 KB or about 40 planned files, the skill proposes a split by size, not by ticket count.
7. **Codex round 2 only after a behaviour change** — dropped by the owner 2026-12-09: Codex always runs; Codex tokens are no problem. (The audit line about Codex round 2 stays a finding only.)

Codex takes work from Claude (**Findings: Claude use and Codex (2026-12-09)**). Plans 8–10 are in sprint `pipeline-diet-3`, in the order 10, 8, 9; plan 11 is later and in no sprint.

8. **Codex or Claude per pipeline step** — parent plan `.plans/done/20261209-132913-codex-per-step-parent.md` (ticket orangeGoran/claude-config#112); its child plans: 8a `.plans/20261209-132913-codex-review-steps.md`, and 8b, which has no plan file yet (that parent lists it). One engine switch per step (implement, test, verify › code-review, verify › test-review); `auto-pipeline.sh` runs `claude -p` or `codex exec` with a Codex skill in `.codex/skills/` that follows the Claude skill text with a list of replacements. The checks of the Claude hooks run in `auto-pipeline.sh` after a Codex step. A step falls back to Claude when Codex is missing or near its limit. Every switch is `claude` by default, so the #101 measurement runs stay Claude-only. Same change in the templates.
9. **The fixed git and gh work of ship by script** — `.plans/20261209-132846-ship-by-script.md` (ticket orangeGoran/claude-config#113). Measures the ship row after #96 and #97 first, then one script does the fixed turns (merge check, tree mark, "which case" rules, staging, commit); the model keeps the judgement parts, and the push and `gh pr create` (owner, 3A, 2026-12-09: the model keeps them under today's push rule). Waits for plan 10 merged (the step table must be right to measure ship).
10. **The unattributed cost to its step** — `.plans/20261209-132816-run-usage-subagent-attribution.md` (ticket orangeGoran/claude-config#111). `run-usage.mjs` adds each subagent transcript to the row of the step that started it; `unattributed` keeps only what has no parent.
11. **Codex engine for the conductor and the lead chats** — not written yet (ticket orangeGoran/claude-config#114). An engine switch in the conductor bar and a Codex adapter in the chat relay; the `dash`-only rule and the lead-guard must hold without Claude hooks. After plan 8.

From the compaction check (**Findings of the compaction check (2026-12-10)**). Owner: items 12, 13 and 15 go in sprint `pipeline-diet-3d`; item 14 starts when item 13 is merged. (The owner request numbered them 16–19.)

12. **A smaller session start** [16] — `.plans/20261210-102315-smaller-session-start.md` (ticket orangeGoran/claude-config#116). Split skill-auto-pipeline into a short core and one file per phase, move the step-specific sections of the rendered project `AGENTS.md` into the skills that need them, and start pipeline sessions without unused connectors and skills.
13. **The big-file rule enforced by a hook** [17] — `.plans/20261210-102246-big-file-read-rule.md` (ticket orangeGoran/claude-config#115).
14. **Big files to split** [18] — ticket orangeGoran/claude-config#129. Item 13 is merged, but its log (`~/.claude/pipeline-dashboard/big-file-reads.jsonl`) has no data yet, so the ranking counts the `Read` calls per file in the 72 run logs of `.plans/auto-runs/` (files over 800 lines; without `apps/dashboard/server.mjs`, `page/app.js` and `page/app.css`, which sprint dashboard-split owns). One plan per file, in this order. Each one moves code or tests unchanged into files of at most about 900 lines; the moved tests keep their titles, so an open plan finds them with `grep`.
    - **14a. `test/bootstrap-project.test.mjs`** (5,486 lines on `main` at 7d44a12; 280 reads in 32 runs) — `.plans/20261210-202513-split-bootstrap-project-tests.md`. 10 new area files of at most 800 lines and `test/bootstrap-project-helpers.mjs`; `collect-run.mjs` tests every `test/bootstrap-project*.test.mjs` file. Owner 1A (2026-12-10): sprint `fast-lane`; waits for #73, #119 and #120 (the fast-lane plans that add tests to the file) merged.
    - **14b. `apps/dashboard/test/dashboard-state.test.mjs`** (7,502 lines; 259 reads in 43 runs) — not written yet. Open decision: `node --test` runs test files in parallel, and `apps/dashboard/AGENTS.md` says "Run the server test files one at a time"; the plan decides how the split files keep that rule (for example `--test-concurrency=1` for the dashboard test files, or one runner file that imports the area files).
    - **14c. `apps/dashboard/test/watcher-tick.test.mjs`** (6,073 lines; 221 reads in 32 runs) — not written yet. The same open decision as 14b; the last test (no project left in the main HOME) must stay the last one.
    - **14d. Template `auto-pipeline.sh`** (1,346 lines; 185 reads in 17 runs) — not written yet. A split into sourced files changes every project's launcher; it waits until items 12 and 15 (which change the same file) are merged.
    - **14e. `apps/dashboard/test/conductor-tick-guard.test.mjs`** (3,466 lines; 131 reads in 22 runs) — not written yet. The same open decision as 14b.
    - **14f. `skills/bootstrap-project/scripts/render.mjs`** (1,656 lines; 123 reads in 26 runs) — not written yet. Code, not tests: a split into modules with the same exports (`collect-run.mjs`, `upgrade-run.mjs` and the tests import them).
    - **14g. One copy of the bootstrap test helpers** — not written yet. `test/compact-hooks.test.mjs`, `test/run-report.test.mjs` and `test/big-file-guard.test.mjs` import `bootstrapRepo()` and `pipelineBash()` from `test/bootstrap-project-helpers.mjs` (after 14a) in place of their copies; their `pipelineBash()` has no empty-HOME rule today, so the plan checks what `write_run_settings` reads.
    - Later, when the log of item 13 has data: rank again from the log (the other files over 800 lines: `test/bootstrap-upgrade-run.test.mjs`, `skills/bootstrap-project/scripts/upgrade-run.mjs`, `apps/dashboard/test/insights.test.mjs`, `skills/browser-usability-test/scripts/lib.mjs`, `apps/dashboard/insights.mjs`, `apps/plans-mac/src/main.swift`, the template `run-report.mjs` and `suite-mark.selftest.mjs`).
15. **Compaction defects** [19] — `.plans/20261210-102505-compaction-defects.md` (ticket orangeGoran/claude-config#117).

From the token check of acme-api run 1126 (2026-12-14): the implement session read the whole plan 20 times after its 17 compactions, and each session start still carries 25.5k characters of skill list. Owner decisions 2026-12-14: 1A (the restore hook prints the plan parts itself), 2A (hide the unused bundled and repo skills in pipeline sessions only).

16. **The plan parts after a compaction, and a shorter skill list** — `.plans/done/20261214-122554-compaction-restore-and-skill-list.md`, built. After a compaction in the Implement phase, the restore hook prints the plan header, the next open step and the section index in place of a whole-plan re-read; lean start hides 8 more skills that no run calls (3 bundled, 5 person-only repo skills; the rest is off since ddc8ff92).

## Later (not a plan yet)

- **Repeated reads inside one step.** A fresh session at every step does not remove this cost. Example: run `20261206-114058-tick-on-demand` of claude-config: the implement session read `apps/dashboard/test/watcher-tick.test.mjs` 22 times, and that file is 49% of all carried input (9.7M of 19.9M). A later plan decides between: (a) the handoff file names the files and line ranges that the next step needs, or (b) a skill rule asks for a Grep with line ranges before a whole-file Read.
- **Wake-ups after the end-to-end suite.** Plan 1 does not cover them. A later plan decides between: (a) a cut between sessions, like plan 1 does for the full unit suite, or (b) a bounded foreground wait: the session waits inside one tool call with a time limit, so it is not resumed to read the result.

## Open decisions

- None yet.

**Validation round:** 1

## Plan validation: 20261204-001650-handoff-pilot.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Discrepancy / measurement] The launcher compacts the paused session before any arm runs, so arm 0 is no longer "today's single long session". — `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:627-632` (after `claude -p` exits, `start_session` always calls `compact_session`, then `vscode-session-copy.mjs`); `:588` (`claude -p "/compact …" --resume "$id"` compacts the same session in place, no fork); `:504` (threshold 150k; the plan's example pause is at 320k). — At the pilot pause (status `BLOCKED: pilot pause before verify`) the session `1111…` gets compacted with the generic follow-up summary. Arm 0 (step 9, `--resume 1111…`) and arm A (step 7, fork of `1111…`) then start from that summary, not from the full history. The baseline is wrong and arm A gets compacted twice. — In step 1, say that `AUTO_PIPELINE_PILOT=1` skips `compact_session` (and the VS Code copy, or say why the copy is harmless) for the pause, and add a test in `test/bootstrap-project.test.mjs` next to the existing compaction test (`test/bootstrap-project.test.mjs:552`). Step 5 must also wait until the launcher's background block has ended before it snapshots.

- [Discrepancy] Step 5 creates the copies from the main checkout's `HEAD`, not from the run's commit. — Plan step 5: `git worktree add --detach <pilot dir>/<arm> HEAD` "in the main repo"; `auto-pipeline.sh:899` creates the run worktree from `$BASE_REF` on `auto/<slug>`. — The main checkout's `HEAD` is the local base branch now, which can be ahead of or behind the commit the run started from. Then the diff against `HEAD` differs, and the faithfulness check fails or, worse, compares the wrong base. — Use `git -C <run worktree> rev-parse HEAD` as the commit of the copies, and store it in `state.json`.

- [Edge case / wrong path] The pilot worktrees live under `~/.claude/`, where a headless run cannot write. — Plan step 5: "The pilot dir is `~/.claude/handoff-pilot/<slug>/`"; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:39` ("Never edit files under `.claude/`, `.vscode/` or `~/.claude/`. A headless run cannot write there (Claude Code protects these folders)"). — Arms A and B have to fix review findings, commit and write `pr-body.md` inside the copy. Every edit would be refused, so both arms stop or behave differently from arm 0. — Put the copies outside protected folders (for example a `handoff-pilot/<slug>/<arm>` folder next to the project's worktrees folder, `auto-pipeline.sh:43-44`), and keep only `state.json`, `measure.json` and the result where the plan wants them (or there too). The plan's own example ("`…/pilot/<slug>/A`") does not match step 5 either.

- [Discrepancy] Arm B fails at the skill preflight. — `skill-auto-pipeline/SKILL.md:61` (`git branch --show-current` starts with `auto/`) and `:62` (clean tree on fresh runs, skipped only with `--resume`); plan step 5 uses `--detach`, plan step 8 starts a fresh `/skill-auto-pipeline … --start-at=verify` on a dirty copy. — A detached HEAD prints no branch, and the copy has the uncommitted work of implement and test, so arm B ends with `FAILED: preflight` before verify. — In step 3, define what `--start-at=verify` does in Step 0: skip the clean-tree check (as `--resume` does), and either give each copy a branch that starts with `auto/` (and say that the dashboard's `auto/<slug>` lookup, `auto-pipeline.sh:116-119`, does not pick it) or let `--start-at` accept the detached copy. Also add the new flags to the argument hint (`SKILL.md:10`) and the Step 0 parse list (`SKILL.md:57`).

- [Wiring] The arm sessions (A, B and arm 0) are started by the pilot script with bare `claude -p`, without the run's permission overlay. — Plan steps 7–9; `auto-pipeline.sh:619-626` (a run needs `--permission-mode acceptEdits`, `--settings <run settings>`, `--allowedTools`, `--disallowedTools`), `:99-106` and `:345-347` ("CLI rules are honored in untrusted worktrees, settings-file allowlists are not"), `:288-323` (`write_run_settings` builds `git -C <worktree>` rules for one worktree path and the pr-mode rules for fetch/merge/push). — Without the same overlay, an arm hits refused commands (extra turns, a `BLOCKED` status) and its token count is not comparable; arm 0 without the pr overlay cannot push or open its PR; the copies are not trusted (`auto-pipeline.sh:915-920`). The plan's "arm settings deny …" (steps 4 and 6) does not say where these settings come from or that the denies go through `--disallowedTools`. — Specify, per arm: the settings file (built with `write_run_settings` for the copy path, with the pr fetch/merge rules but no push or `gh` write rules), the allow and deny lists passed on the command line, the trust entry for the copy, and for arm 0 the real run's pr-mode settings. Prefer a launcher subcommand (for example `auto-pipeline.sh --pilot-arm`) over a hand-built `claude` call, so the script reuses `build_allow_rules` and `deny_args`.

- [Edge case / original guard] Arm A can change the real run's report, handoff file and suite marks, and `check-original` does not see it. — `auto-pipeline.sh:320-321` (every run may `Edit` anything under the main repo's `.plans/auto-runs/`); `suite-mark.mjs:67-69` (marks are `<report dir>/<report base>-suite-<suite>.json`) and `:277-279` (`start` deletes the mark of the `--report` it gets); plan step 6 ("the same three checks as step 5": status, diff hash, untracked list). — Arm A's resumed history holds `--report=<original report>`; a `suite-mark.mjs start full --report <original report>` (a Bash command, not blocked by an `Edit`/`Write` deny) deletes the real run's mark, and a report or handoff update lands in the real run's files. Arm B's verify "updates the same file" (step 2) too. Arm 0 then runs with changed marks and a changed report. — Give each arm its own report path, handoff copy and mark copies (renamed to the arm report's base name, because `markPath` derives the name from the report), name these paths in the arm prompts, and make `check-original` also hash the original report, handoff file and mark files.

- [Public repo: no private data] The plan names a client and its repos, and a real session id prefix. — Plan lines 10, 73 and 91 ("44 client project runs", "G6c (2b461f68)", "ac-api", "ac-web", "47 client project sessions", "the 5 client project pilot runs"); `AGENTS.md` hard rule "files hold no client names". The parent plan line 29 already has "ac-api, 3 ac-web" and the plan's Affected files say it edits that parent item. — The repo is public. — Replace the names with generic words ("the API repo", "the web repo", "the client project", "run A"), in this plan and in parent plan item 3. Keep the client facts in private notes. (`scripts/pipeline-projects.example.json:5-7` also names the client; report it to the owner, it is outside this plan.)

- [Template gaps] The plan has no Contracts, Reference implementation, Wiring & registration, Breaking changes or Browser test section, and its Tests section has no Harness constraints. — Plan sections at lines 6-101. — Wiring (the new flags in the skill hint and Step 0, the `AUTO_PIPELINE_PILOT` variable in the script header `auto-pipeline.sh:2-34`, the status list in `skills/bootstrap-project/references/contracts.md:62`, a new row in the `AGENTS.md` Commands table for `scripts/handoff-pilot.mjs`) and the reference implementation (the compaction and session-id code `auto-pipeline.sh:528-598`, `vscode-session-copy.mjs`, `run-usage.mjs` for token counting) are exactly where the gaps above come from. — Add each section; write "None" with a reason where nothing applies (Browser test: no screen change).

### Non-blocking concerns

- [Offline ship scope] `--offline` does not say what happens to the ship steps that write to GitHub before the push. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:165-191` (Step 4 posts evidence comments on each ticket), `:338-346` (Step 5.5 browser-test gate reads those comments back), `:385-403` (Step 6.5 board). Also the decision sheet runs only in `--stop-after=pr` (`skill-auto-pipeline/SKILL.md:203`). — If arms A/B skip Step 4, 5.5 and the decision sheet while arm 0 does them before its first push, the arms look cheaper for the wrong reason. Define for `--stop-after=ship-offline`: the decision sheet runs; Step 4 writes the comments to a file instead of posting; Step 5.5 checks that file; Step 6 and 6.5 are skipped. Say whether `git fetch origin <base>` (a network read) is allowed.
- [Measurement] The base branch can move between arm A, arm B and arm 0 (they run up to two hours apart). — A merge that brings commits in one arm and "Already up to date" in another changes the ship cost (full suite re-run vs suite-mark reuse, `skill-5-ship/SKILL.md:137`). — Store the fetched base commit in `state.json` and make every arm merge that commit, or record per arm what its merge brought and exclude unequal runs.
- [Measurement] Arm 0 resumes after a pause of an hour or more, with a cold prompt cache; today's run goes on with a warm cache. — Plan example steps 1 and 5 (10:40 → 11:55). — The sum cache read + cache write stays close, but the cost does not. Say in step 11 that the first turn of each arm is a cold cache write, and report cost-weighted numbers next to the token sums.
- [Measurement] Codex tokens are not in the count. — Plan step 11 reads only Claude transcripts; the Context says "Count every token type". — Say that Codex usage is out of the count, or read it from the Codex session files.
- [Snapshot] A tracked file that the run deleted or renamed stays in the copy, because the copy starts from a checkout and `cpSync` only adds files. — Plan step 5. — Delete in the copy every file that the original does not have (outside `.git`), before the faithfulness check. Also `git submodule update --init` checks out the commit that `HEAD` pins, not a submodule commit the run moved: check out the original's submodule commit explicitly.
- [Pilot switch] `AUTO_PIPELINE_PILOT=1` is an environment variable, but step 14 takes "the next eligible runs in launch order", which the dashboard launches. — `apps/dashboard/server.mjs` starts the launcher with the dashboard's environment. — Say how the owner turns the pilot on for one run only (for example a launcher flag or a per-slug file read by the script), so an environment variable on the service does not pause every run of every upgraded project.
- [Dashboard] Arm B runs `/skill-auto-pipeline <same slug>.md` in a copy, so `pipelineLive` shows the paused real run as "running"; arm A and arm 0 (`claude -p --resume`) are not seen at all. — `apps/dashboard/server.mjs:543-550` (pgrep for `skill-auto-pipeline <slug>\.md`). The pause status `BLOCKED: …` shows the run as failed with a Resume button (`server.mjs:450-452`); a Resume during an arm starts a new session in the original worktree and breaks `check-original`. — Say this in the plan and tell the owner not to resume a paused pilot run; consider a distinct slug in arm B's prompt.
- [Session id] Step 1 writes `- **Session**: <id>` to the report, but the id is known only after the session ended (`auto-pipeline.sh:534-549`, read from the log). — Say that the launcher writes it after the session exits, with `run_session_id`.
- [Transcript path] Claude Code uses the real path of the working directory; on macOS `/tmp` is `/private/tmp`. — Plan Tests, "transcript path: `/tmp/x/pilot/A`"; `auto-pipeline.sh:92` uses `pwd -P` for the same reason. — Map the real path, and test a path under `/tmp`. Not verified: whether current Claude Code shortens very long project folder names; check it in the dry pilot.
- [Docs / roadmap] `docs/roadmap.md:37` says the Pipeline diet 2 parent has "Two plans". — Add the roadmap line update to Affected files.
- [Commands] `scripts/handoff-pilot.mjs` is a new command but the plan adds no row to the `AGENTS.md` Commands table and no allow rule. — `AGENTS.md`, Commands ("Add it here … in the same change that adds it").
- [How to verify] The dry pilot "on a claude-config run" cannot run with this change alone: the repo's own `.claude/` copies are older than the templates (`grep -c suite-mark` gives 0 in `.claude/scripts/auto-pipeline.sh` and `.claude/skills/skill-auto-pipeline/SKILL.md`), and a headless run cannot edit `.claude/` (`skill-auto-pipeline/SKILL.md:39`). — Say that the owner first upgrades claude-config's own `.claude/` (bootstrap upgrade), and list it under Open items.
- [Handoff file scope] Step 2 says "The test step writes" the handoff file and "verify updates the same file", without "only with the pilot flags". — Written in every run, it adds tokens to every run, against "It changes no default of the pipeline" (Goal). — Limit it to `--stop-after=test` and `--start-at=verify`/arm runs.
- [Estimates vs measurements] "44 … runs … 378k … 28M … 479k … 31M", "33 of 47 sessions" and the Cost note's "30–60M … 150–300M" have no command that measured them. — Name the command (for example `node .claude/scripts/run-usage.mjs <run .log>` over the listed logs) or mark them as estimates.
- [Codex preflight] Step 10 depends on Open item 1 (the failing command is unknown). — Make step 10 say what it runs until that is known (for example the `codex exec` read of `.codex/skills/validate-implementation`), or mark step 10 as waiting for the open item.
- [Cleanup] Nothing removes the pilot worktrees: they are registered in the project's main repo (`git worktree add`), and `--cleanup <slug>` removes only the run's own worktree (`auto-pipeline.sh:707-731`). — Add a `cleanup` command (`git worktree remove` per arm, by path) and say when it runs.
- [Tests] The tests do not cover the template changes: `AUTO_PIPELINE_PILOT` in `auto-pipeline.sh` (logic, so the hard rule "Tests for logic changes" applies) and the new flags in the two skill templates (the existing pattern renders the templates and checks their text, `test/bootstrap-project.test.mjs:117-127`, `:3301`). — Add these tests. Also a `compare` case where arm 0 has 0 tokens (no division by zero) and a `measure` case where arm 0 never pushes (BLOCKED ship).
- [Decision rule] "within 10%" in step 15 is unclear (10 percentage points of saving, or 10% of the larger saving). — Say which.

### Edge cases the plan should address

- The launcher compacts the paused session (threshold 150k) before the snapshot — the arm 0 baseline is gone.
- A run that deleted or renamed a tracked file, or moved a submodule pointer — the copy is not faithful.
- The base branch moves between the arms — the ship merge differs.
- An arm writes the original report, handoff file or suite marks through a Bash command — the guard does not see it.
- The owner or the dashboard resumes the paused run while an arm runs — the original changes.
- A pilot run that ends in `NEEDS DECISION` or `FAILED: test` before the pause — say that it is not eligible and the next run is taken.
- Arm 0 ship ends `BLOCKED` with no push — the measurement window has no end marker.
- The working directory under `/tmp` (`/private/tmp`) or a long path — the transcript folder name differs.
- A second pilot of another plan while arms run — the load average and the run limit; the arms are not counted by the dashboard.
- Ignored files with secrets (`.env*`) copied into the pilot folder — keep the folder private and remove it in cleanup.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (files and functions exist; `HEAD` of the main repo and the `~/.claude/` pilot path are wrong for the use)
- [ ] Reference implementation mirrored, deviations justified (no section)
- [ ] Breaking changes for changed symbols listed (no section; the changes are additive, consumer search: `auto-pipeline.sh` and the two skills are read by `test/bootstrap-project.test.mjs`, `render.mjs`, `upgrade-run.mjs`)
- [ ] Wiring & registration matches the code (no section; skill hint, Step 0, contracts.md, Commands table missing)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected (opt-in flags)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (no test of the `auto-pipeline.sh` change)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail (the dry pilot needs claude-config's own `.claude/` upgraded first)

```
Update the plan at .plans/20261204-001650-handoff-pilot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Stop the launcher from compacting the paused session: with the pilot on, start_session must skip compact_session (and say what happens to the VS Code copy) after the pilot pause, and the snapshot waits until the launcher's background block ended. Add a test next to the existing compaction test. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:627-632, :588, :504; test/bootstrap-project.test.mjs:552)
2. Create the copies from the run worktree's commit (git -C <run worktree> rev-parse HEAD), not from the main checkout's HEAD, and store it in state.json. (evidence: plan step 5; auto-pipeline.sh:899)
3. Move the arm worktrees out of ~/.claude/ (a headless run cannot write there), and make the example paths match step 5. (evidence: skill-auto-pipeline/SKILL.md:39)
4. Define the Step 0 behaviour of --start-at=verify: skip the clean-tree check and solve the auto/ branch check (an auto/ branch per copy that the dashboard lookup does not pick, or accept the detached copy). Add the new flags to the argument hint and the Step 0 parse list. (evidence: skill-auto-pipeline/SKILL.md:10, :57, :61-62)
5. Specify how each arm session is started with the run's permission overlay: settings from write_run_settings for the copy path (pr fetch/merge rules, no push or gh write rules), --allowedTools and --disallowedTools from build_allow_rules/deny_args, the trust entry, and the real pr-mode settings for arm 0. Prefer a launcher subcommand to a hand-built claude call. (evidence: auto-pipeline.sh:288-323, :345-362, :619-626, :915-920)
6. Give each arm its own report path, handoff copy and suite-mark copies (renamed to the arm report's base name), name them in the arm prompts, and make check-original also hash the original report, handoff file and mark files. (evidence: auto-pipeline.sh:320-321; suite-mark.mjs:67-69, :277-279; plan step 2 and step 6)
7. Remove the client and repo names and the real session id prefix from the plan (lines 10, 73, 91) and from parent plan item 3; use generic words. (evidence: AGENTS.md hard rule "Public repo: no private data"; parent plan line 29)
8. Add the missing sections: Contracts, Reference implementation (auto-pipeline.sh:528-598, vscode-session-copy.mjs, run-usage.mjs), Wiring & registration (skill hint and Step 0, the script header, skills/bootstrap-project/references/contracts.md:62, an AGENTS.md Commands row and allow rule for scripts/handoff-pilot.mjs), Breaking changes, Browser test (None, with the reason), and Harness constraints in Tests.

SHOULD FIX:
1. Define --stop-after=ship-offline step by step: decision sheet runs, skill-5-ship Step 4 writes the ticket comments to a file, Step 5.5 checks that file, Step 6 and 6.5 are skipped; say whether git fetch is allowed. (evidence: skill-5-ship/SKILL.md:165-191, :338-346, :385-403; skill-auto-pipeline/SKILL.md:203)
2. Pin the base commit for the ship merge in state.json and make all arms merge it, or record what each merge brought. (evidence: skill-5-ship/SKILL.md:137)
3. Say that each arm's first turn is a cold cache write, and report cost-weighted numbers next to the token sums.
4. Say that Codex tokens are out of the count, or count them.
5. In the snapshot, delete files that the original does not have, and check out the original's submodule commits explicitly. (evidence: plan step 5)
6. Give a per-run way to turn the pilot on (a launcher flag or a per-slug file), not only an environment variable of the launcher process.
7. Describe the dashboard effects: arm B shows the paused run as running, arm A and arm 0 are invisible, and a Resume during an arm breaks the guard. (evidence: apps/dashboard/server.mjs:543-550, :450-452)
8. Say that the launcher writes the Session line after the session exits, with run_session_id. (evidence: auto-pipeline.sh:534-549)
9. Map the real path (pwd -P) for the transcript folder and test a /tmp path. (evidence: auto-pipeline.sh:92)
10. Add docs/roadmap.md:37 ("Two plans") to Affected files.
11. Add the AGENTS.md Commands row for scripts/handoff-pilot.mjs.
12. Say that the owner upgrades claude-config's own .claude/ before the dry pilot, and list it under Open items. (evidence: .claude/scripts/auto-pipeline.sh and .claude/skills/skill-auto-pipeline/SKILL.md have no suite-mark)
13. Write the handoff file only in pilot runs (--stop-after=test, --start-at=verify). (evidence: plan Goal "changes no default")
14. Name the command that measured the numbers in Goal, step 14 and the Cost note, or mark them as estimates.
15. Make step 10 concrete until Open item 1 is answered, or mark it as waiting.
16. Add a cleanup command that removes the arm worktrees by path. (evidence: auto-pipeline.sh:707-731)
17. Add tests for the auto-pipeline.sh pilot switch and the new skill flags (rendered template text), a compare case with 0 tokens in arm 0, and a measure case where arm 0 never pushes. (evidence: test/bootstrap-project.test.mjs:117-127, :3301)
18. Say what "within 10%" in step 15 means.

ADD THESE EDGE CASES:
- A run that deleted or renamed a tracked file, or moved a submodule pointer.
- The base branch moves between the arms.
- An arm writes the original report, handoff or marks through Bash.
- A Resume of the paused run while an arm runs.
- A pilot run that ends in NEEDS DECISION or FAILED before the pause (take the next run).
- Arm 0 ship ends BLOCKED with no push (window end).
- A working directory under /tmp or a long path.
- A second pilot or other runs during the arms (load, run limit).
- Copied .env files in the pilot folder (private folder, removed in cleanup).

Do not change anything the validation did not flag.
```

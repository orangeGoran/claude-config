**Validation round:** 1

## Plan validation: 20261209-024005-compaction-inside-a-step.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan's design is sound, and most references are correct: `usage()` `2,37p`, `fresh_flag()`/`fresh_args()`, `start_session()` with `export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0`, the preflight call with no slug, `addTimeline()`, `usageRows`, the `CHAIN_FNS`/`fakeClaude()`/`chainSetup()` helpers, and the AGENTS.md.tmpl sentence. Four gaps would break the run or give wrong work. (1) Step 1 needs WebFetch, and a headless run has no allow rule for it. (2) Two existing `write_run_settings` tests break when that function calls `compact_window` and reads `$RUNS_DIR`. (3) `references/checklist.md` is not in the plan, so an upgrade copies the new standard row as a project row. (4) The `SessionStart` (matcher `compact`) hook also fires on the end-of-run manual `/compact`. There it injects "compacted inside a step … continue at the next step" into the session that the owner continues later.

### Blocking issues

1. [Commands / headless allow rule] Step 1 tells the run to read `https://code.claude.com/docs/en/hooks.md` and `model-config.md` and to set `BLOCKED` when a fact differs. No allow rule for `WebFetch` exists: `.claude/settings.json:4-50` has none, this repo's `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:68`) has none, and the fixed overlay rules of `write_run_settings()` (`skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:315-325`) have none. In the headless run the fetch is refused, so step 1 cannot run, or the run stops at the first step. It also means that no step in the run proves the hook facts. Fix: remove the fetch from the run's steps. Put the doc re-check in the plan's validation or in Open points (step 14). Or allow it explicitly (`WebFetch(domain:code.claude.com)` in `RUN_EXTRA_ALLOW`, with the owner's yes) and say what the run does when the fetch is refused (Timeline `hook facts: not re-read (<reason>)`, then continue). (I could not verify the hook facts myself within the review limits. The proof is the docs pages or the first upgraded run.)

2. [Breaking changes / tests] Step 5 makes `write_run_settings()` call `compact_window` and use `<RUNS_DIR>/<slug>.md` when a slug is given. `pipelineBash()` (`test/bootstrap-project.test.mjs:118-123`) loads only the CONFIG block (from `# === CONFIG` to `usage() {`) and the named functions. `RUNS_DIR` (`auto-pipeline.sh:48`) is defined before the CONFIG block, so it is not set under `set -euo pipefail`. Two existing tests call `write_run_settings` with a slug, and `compact_window` is not in their `fns`: `test/bootstrap-project.test.mjs:3616` (fns), `:3622` and `:3635`. Both would fail ("compact_window: command not found" or "RUNS_DIR: unbound variable"), so step 12 ("both pass") fails. The **Breaking changes** and **Affected files** sections do not list these tests. Fix: list the test of `:3614` ("the run overlay: exact push rules of the slug…") under Breaking changes. Add `compact_window` to its `fns` and set `RUNS_DIR` in its body. Or let `write_run_settings` derive the path as `${RUNS_DIR:-$REPO/.plans/auto-runs}`. Also say that the new `write_run_settings` cases in `test/compact-hooks.test.mjs` need their own `pipelineBash()` copy, because `test/bootstrap-project.test.mjs` exports nothing (the same as the `bootstrapRepo()` copy of `test/run-report.test.mjs:20-32`).

3. [Missing affected file / Reference implementation] `skills/bootstrap-project/references/checklist.md` is not in **Affected files**. Plan 2 (the reference) added its script to the core-scripts table (`references/checklist.md:23`). It also named its rows as standard rows that the upgrade never copies (`references/checklist.md:77`: "The two `run-usage` rows, the seven `suite-mark` rows, the `check-slot` row and the two `run-report` rows are standard rows: never copy them"). Without the new row in that list, a `/bootstrap-project --upgrade` reads `| Test compact-hooks.mjs | … |` from a rendered AGENTS.md as a repo-own row and copies it into `stack.extraCommands`. The next render then prints the row twice: once from `usageRows` and once from `extraRows`, see `scripts/render.mjs:622-643`. Fix: add `checklist.md` to Affected files and Steps. Add a row for `compact-hooks.mjs` and `compact-hooks.selftest.mjs` (core: what it writes, only the Timeline line of the report). Add "the `compact-hooks` row" to the standard-row list in line 77.

4. [Edge case: end-of-run manual `/compact`] **Breaking changes** says that the `SessionStart` hook also runs after the end-of-run `/compact` of `compact_session()` and "helps the owner's follow-ups". But the hook text (step 2) says "This session was compacted inside a step … read … the plan step after the last Step line … Do not redo a step". `compact_session()` resumes with the same run settings (`auto-pipeline.sh:689-691`, `--settings "$4"`). So this text goes into the transcript that `vscode-session-copy.mjs` copies (`auto-pipeline.sh:835`), next to `compact_instructions()`, which says "This headless auto-pipeline run has ended" (`auto-pipeline.sh:514`). A later owner turn gets two conflicting instructions, and it can start to "continue at the next step" of a finished run. The `SessionStart` input has only `source: "compact"`, with no manual/auto trigger, so `post` cannot tell the two cases apart. Fix: in `compact_session()`, pass a copy of the settings without the hooks (`jq 'del(.hooks)' "$4" > <tmp>`, then delete the copy). Or export a marker env var only in the compact subshell, which `post` reads to print nothing. Add a test: the `--settings` file that the fake `/compact` call gets has no `hooks` key, or `post` prints nothing with the marker.

### Non-blocking concerns

1. [Step 5: bash quoting in jq] The jq program of `write_run_settings()` is one single-quoted bash string (`auto-pipeline.sh:314-326`). Literal `'` quotes around the paths inside it need `'\''` escapes, which are easy to get wrong. Build the command in jq with `@sh`: `"node " + ($script | @sh) + " pre --report " + ($report | @sh)`. `@sh` adds the single quotes and escapes a `'` in `$REPO` correctly. Add a test with a repo path that holds a space.

2. [Hooks in an untrusted worktree] `references/lessons.md:11` (lesson 5) says that a worktree is untrusted, so settings-file allow rules do not apply there. The plan does not say whether the `hooks` key of a `--settings` file runs in an untrusted worktree under `claude -p`. Step 14 detects a `pre` hook that does not run, because the `compaction inside a step` line is missing. It does not detect a `post` hook that does not run. Suggestion: let `post` also write a Timeline line (`compaction context added: session <id>`), and add that line to the step 14 checks.

3. [Skill text after compaction] The pipeline is driven by the invoked skill text (`skill-auto-pipeline` with `--stop-after`, `--fresh-sessions=all`, `--start-at`, `--handoff`, and the rule "Never end your turn between two phases", `skill-auto-pipeline/SKILL.md:37`). Neither hook asks to keep the exact invocation line or to read the skill files again. Suggestion: `pre` asks the summary to keep the exact `/skill-auto-pipeline …` line and its arguments. `post` adds "Read `.claude/skills/skill-auto-pipeline/SKILL.md` and the SKILL.md of the current phase again before you continue." `post` can take the first user prompt from `transcript_path`.

4. [Compaction outside implement] `Step <n>: done` lines come only from `/skill-2-implement`. A compaction in the test, verify, ship or finish session gets "the plan step after the last Step line", but all plan steps are done at that point. Suggestion: the `post` text names the phase from the `## Status:` line, and says that Step lines are implement steps only.

5. [Step 6: no scoped run] The `Step <n>: done` line is written only "after item 3 (**Scoped run**) passes". When "Test (one file)" is "not available yet" (`skill-2-implement/SKILL.md:36`), no scoped run happens, so no Step line is written. Write the line when the step is done: after a passed scoped run, or after the code when no scoped run exists.

6. [Step 6: argument parsing] Step 0 of `skill-2-implement` reads only "the first argument" (`skill-2-implement/SKILL.md:13`). Add one line there that takes `--report=<path>`, not only the `argument-hint`.

7. [Docs] `references/contracts.md:86` (**Run report lines**) says "`skill-6-finish` and `skill-5-ship` call it unattended". After step 6, `skill-2-implement` calls it too. Add `references/contracts.md` **Run report lines** to step 9. The comment `render.mjs:623` ("the core run-usage, suite-mark, run-report and check-slot scripts") can name compact-hooks too.

8. [Report write path] The `pre` hook writes with `addTimeline()` only. `contracts.md:93` says that each `run-report.mjs` write is a temp file and then a rename, after the path check. Reuse `checkReport()` and `writeAtomic()` (both exported, `run-report.mjs:729`, `:764`), so the hook follows the same path rule and cannot write half a report.

9. [Tests that pass without the feature] The tests "session id across an automatic compaction" (Tests, fresh sessions block, item 2) exercise only existing code (`run_session_id()` `auto-pipeline.sh:539-554`, `context_tokens()` `:654-661`). They pass before the change. The fake writes a second `init` of the same id, so a change from `head -n 1` to `tail -n 1` would not make them fail. Only the offset rule can fail them. Say so in the plan ("regression guard for the owner's decision"). Do not claim that they fail when the last `init` line is taken. Note also that `chainSetup().run()` defaults to `compact = 0` (`test/bootstrap-project.test.mjs:4419`), which writes "compaction skipped: turned off". The case needs `compact: 1` (or any value of 30000 or lower) to get `compacts: ['sess-1']`.

10. [Measurement tool] `run-usage.mjs` starts a compaction segment only at the launcher text `-> compacting session` (`run-usage.mjs:102-106`). The `--top` "carried" count resets "until the session ends or compacts" (`:469`) and does not see an in-session `compact_boundary`. For B + A runs, `--top` then overstates the carried tokens, and the parent's **Measurement** depends on `--top`. Add this to Open points, or to ticket #101, as a known limit.

11. [Parent plan not on main] The parent plan's **Measurement** text about `AUTO_PIPELINE_COMPACT_WINDOW` is an uncommitted change (git status: `M .plans/20261208-161147-pipeline-diet-3-parent.md`). Push it together with this plan. If you do not, the plan's "Decisions taken for the owner" cite a parent text that is not on `main`.

12. [Edge values of `compact_window`] Define the case `AUTO_PIPELINE_COMPACT_WINDOW=` (set but empty: `${…:-200000}` gives the default). Define the exact reason texts for `abc` and `99999`, and which reason wins when `AUTO_PIPELINE_FRESH_SESSIONS=0` and a bad window are both set. The tests of item 6 then have an exact string to match.

### Edge cases the plan should address

- The end-of-run manual `/compact` also triggers `SessionStart` (matcher `compact`). See blocking issue 4.
- The preflight settings file (`auto-pipeline.sh:1089-1091`, no slug): checked. No hooks are written, and `build_allow_rules()` reads only `.permissions` (`:358-364`). This needs no change; say it in a test (no slug, no `hooks` key). The plan already lists that case.
- `--chat-rules` (`auto-pipeline.sh:865-866`) calls `write_run_settings` with a slug in a process whose env can differ. It prints only `.permissions.allow[]`, so it is safe. A test that the printed rules do not change with `hooks` costs one line.
- Resume with another env than the launch (for example a launch with `AUTO_PIPELINE_COMPACT_WINDOW=0` and a resume from the dashboard without it): the variant changes mid-run. The per-launch Timeline line records it, so the measurement must drop or flag such runs.
- `start_session()` runs its block under `set -euo pipefail` in the background (`auto-pipeline.sh:774-837`). `compact_window` must return 0, and its call and the Timeline `echo` must not stop the block, or no session starts. The plan says "returns 0". Add a test with a bad value (`abc`) that still records a prompt.
- Concurrent writes to the report: with `AUTO_PIPELINE_FRESH_SESSIONS=3`, a background suite (suite-mark lines) can write the report while the `pre` hook reads and rewrites it, and one of the two writes is lost. Use an append-safe write or `writeAtomic()` with a re-read.
- A partial upgrade (new `auto-pipeline.sh`, missing `compact-hooks.mjs` in the main checkout): the hook command fails on every compaction. Let `compact_window` (or `write_run_settings`) add the hooks only when `$REPO/.claude/scripts/compact-hooks.mjs` exists, and write the reason in the Timeline line.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; `checklist.md` missing from the list)
- [x] Reference implementation mirrored, deviations justified (except the checklist.md part of plan 2's pattern)
- [ ] Breaking changes for changed symbols listed (consumer search done: tests `:3614-3649` of `test/bootstrap-project.test.mjs` not listed)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no HTTP API: not applicable)
- [x] Restart after dashboard changes respected (no dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (one stale sentence: non-blocking 7)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the How to verify commands do: `Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`; step 1's WebFetch has none)

```
Update the plan at .plans/20261209-024005-compaction-inside-a-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the WebFetch of the two docs pages from step 1 of the run (no allow rule exists for WebFetch in .claude/settings.json, RUN_EXTRA_ALLOW or the write_run_settings overlay). Move the doc re-check to Open points (step 14), or add an explicit WebFetch(domain:code.claude.com) rule with the owner's yes and say what the run does when the fetch is refused. (evidence: .claude/settings.json:4-50, .claude/scripts/auto-pipeline.sh:68, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:315-325)
2. List the existing test "the run overlay: exact push rules of the slug…" under Breaking changes and Affected files: it calls write_run_settings with a slug through pipelineBash, which has neither compact_window nor RUNS_DIR. Add compact_window to its fns and set RUNS_DIR (or let write_run_settings use ${RUNS_DIR:-$REPO/.plans/auto-runs}). Say that test/compact-hooks.test.mjs needs its own pipelineBash() copy. (evidence: test/bootstrap-project.test.mjs:118-123, :3616, :3622, :3635; auto-pipeline.sh:48)
3. Add skills/bootstrap-project/references/checklist.md to Affected files and Steps: a core-scripts row for compact-hooks.mjs and compact-hooks.selftest.mjs, and "the compact-hooks row" in the list of standard rows that an upgrade never copies. (evidence: references/checklist.md:23, :77; scripts/render.mjs:622-643)
4. Keep the SessionStart "compacted inside a step" text out of the end-of-run manual /compact: compact_session passes a settings copy without hooks (jq 'del(.hooks)'), or exports a marker that makes post print nothing. Fix the Breaking changes text, and add a test for it. (evidence: auto-pipeline.sh:514, :689-691, :835)

SHOULD FIX:
1. Build the hook commands with jq @sh ("node " + ($script|@sh) + " pre --report " + ($report|@sh)), not with literal single quotes inside the single-quoted jq program, and test a path with a space. (evidence: auto-pipeline.sh:314-326)
2. Let post write a Timeline line (compaction context added: session <id>), and check it in step 14, because hooks from --settings in an untrusted worktree are not proven. (evidence: references/lessons.md:11)
3. pre keeps the exact /skill-auto-pipeline invocation line and its arguments; post says to read .claude/skills/skill-auto-pipeline/SKILL.md and the current phase's SKILL.md again. (evidence: skill-auto-pipeline/SKILL.md:37)
4. post names the phase from the ## Status: line and says that Step lines are implement steps only.
5. Write the Step <n>: done line also when no scoped run exists ("Test (one file)" not available yet). (evidence: skill-2-implement/SKILL.md:36)
6. Add --report=<path> parsing to Step 0 of skill-2-implement, not only to argument-hint. (evidence: skill-2-implement/SKILL.md:13)
7. Update references/contracts.md **Run report lines** (it names only skill-6-finish and skill-5-ship as callers). (evidence: references/contracts.md:86)
8. In the pre hook, reuse checkReport() and writeAtomic() of run-report.mjs. (evidence: run-report.mjs:729, :764; contracts.md:93)
9. Say that the session-id tests are regression guards that pass today; drop "fails when it takes the last init line"; use compact: 1 (not the default 0) so compacts is ['sess-1']. (evidence: auto-pipeline.sh:539-554; test/bootstrap-project.test.mjs:4419)
10. Add to Open points: run-usage.mjs --top does not reset carried tokens at an in-session compact_boundary, so it overstates B + A runs. (evidence: run-usage.mjs:102-106, :469)
11. Push the changed parent plan (Measurement text) together with this plan.
12. Define the exact off reasons of compact_window (empty value, abc, 99999, FRESH_SESSIONS=0 together with a bad value).

ADD THESE EDGE CASES:
- A resume with another AUTO_PIPELINE_COMPACT_WINDOW than the launch: the variant changes mid-run; the measurement flags it.
- compact_window with a bad value inside the set -euo pipefail background block of start_session still starts the session (test: a prompt is recorded).
- The pre hook and a background suite-mark write to the report at the same time (AUTO_PIPELINE_FRESH_SESSIONS=3).
- A partial upgrade with no compact-hooks.mjs in the main checkout: no hooks are written, and the Timeline line says why.
- --chat-rules output does not change with the hooks key.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261209-024005-compaction-inside-a-step-validation-claude-1.md

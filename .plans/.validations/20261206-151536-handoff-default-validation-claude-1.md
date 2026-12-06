**Validation round:** 1

## Plan validation: 20261206-151536-handoff-default.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan is sound. Every file, function, line and quote it names exists as described, the bash design works under macOS bash 3.2, the chain cannot loop (3-pass cap) and always ends in `mark_ended_if_unfinished`, and the dashboard keeps working (the `Verify starts` / `Document starts` Timeline text even keeps `reportPhase()` right after the fresh session resets the status to `RUNNING`). No blocking issue. Seven should-fix items: one handoff-file sentence still names the removed `before-ship` stop, lesson 28 goes stale, the compaction test needs fake transcripts, the cleanup test of the handoff file is lost with the pilot tests, the optional `$6` needs `${6:-}`, and two doc comments.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / leftover pilot text] Step 8 says "Keep the `--start-at` bullet and the handoff file bullet of the pilot section as they are, without the word 'pilot'". The handoff file bullet ends with "the `before-ship` update rewrites the whole file" — skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:90. `before-ship` is a removed pilot stop name. It does not contain the word "pilot", so the How to verify `grep -rn -i "pilot"` does not catch it. Fix: say "the Verify cut rewrites the whole file", and add `before-ship`, `before-verify` and `ship-checked` to the "pilot parts gone" test list.
- [Docs: current state only] Lesson 28 says "After each session, `start_session` compacts it" — skills/bootstrap-project/references/lessons.md:44. After this plan only the last session of a chain is compacted. The plan updates contracts.md:61 but not lesson 28. Fix: change lesson 28's "After each session" to "After the last session of a run", or have step 12 do it.
- [Tests: harness] The "compaction after the last session only" test expects one recorded `/compact` call with `--resume <third id>`. But `compact_session()` calls `claude` only when the transcript `$HOME/.claude/projects/<encoded wt>/<id>.jsonl` exists and `context_tokens()` reads a size from it. Otherwise it writes `compaction skipped: no transcript …` and makes no call — auto-pipeline.sh:584-593. The Tests section does not say that the fake writes a transcript with an assistant `usage` line for each session id. Without one, the test cannot pass, or it gets weakened while the run is in progress. Fix: tell the fake to write `<HOME>/.claude/projects/<encoded wt>/<session id>.jsonl` with one assistant usage line for each session.
- [Tests lost] Step 11 deletes `pilot resume: … cleanup removes the handoff file …` — test/bootstrap-project.test.mjs:3952-3977. That test is the only one that proves `--cleanup` deletes `<slug>-handoff.md` (auto-pipeline.sh:763). The plan keeps that behaviour (Decisions: "`--cleanup` keeps deleting it") but no new test covers it. Fix: keep the cleanup part as a plain test, or add it to the kept "handoff file is not a run" test.
- [Bash / set -u] Step 4 says "when `$6` is not empty". The script runs under `set -euo pipefail` (auto-pipeline.sh:40), and `pipelineBash()` adds `set -euo pipefail` too (test:122). A call with five arguments then stops the background block with "unbound variable" before `mark_ended_if_unfinished`. Both real callers will pass six arguments, but the step calls the argument "optional". Fix: write `${6:-}` and keep one test that calls `start_session` with five arguments.
- [Doc comments] The `start_session()` comment lists `$1`–`$5` (auto-pipeline.sh:611-612), and `write_run_settings()` documents `$5 = the report` (auto-pipeline.sh:293). Its only user is `--pilot-arm` (auto-pipeline.sh:824), which this plan deletes. Fix: add `$6 = chain prompt (empty = no chain)` to the first comment, and remove `$5` from the second.
- [Test strength] The "launch and resume prompts" test only greps the source. A grep of the `fresh_arg` assignment and of `$handoff_arg` passes even when the resume adds `--handoff` without checking that the file exists. A behaviour test is possible with the fake `claude` already on PATH: run `--resume <slug> --to-pr` against a rendered repo with a worktree folder, once with and once without `<slug>-handoff.md`, and once with `AUTO_PIPELINE_FRESH_SESSIONS=0`, and record the prompt. Suggest adding it, or say why the preflight makes it too costly.
- [Docs] docs/roadmap.md:37 says "Three plans" while the parent lists four. Step 13 edits the same line and can fix the count.
- [Opt-out value] `AUTO_PIPELINE_FRESH_SESSIONS=false` or `=no` keeps fresh sessions on. The plan documents this ("any other value keeps the default"), but an owner who types `false` expects it off. Consider treating `0|false|no|off` as off, or print one Timeline line with the value that was read.

### Edge cases the plan should address

- Resume after a mode `verify` run into "to PR" (the Take over text says to do this, SKILL.md:198). The handoff file is the one from the Test cut: in mode `verify` there is no Verify cut, so it has no Verify findings. Step 6 passes `--handoff` because the file exists, and the Resume paragraph says to read it first. Say that the report wins when the two disagree, or rewrite the handoff file after Verify in mode `verify` too.
- The gap between two chained sessions. While the gap lasts, no `claude` process runs. The `pgrep` guard of `--resume` (auto-pipeline.sh:935) and `pipelineLive()` (server.mjs:558-565) both see no run. A Resume or a dashboard action in that short window could start a second session. The window is short, and the `running` outcome hides the Resume button. Name it in **Breaking changes** as an accepted risk.
- Old pilot reports after the upgrade. A report with `- **Pilot**:` and `BLOCKED: pilot …` (left in the API and web repos) is no longer refused by `--resume`: today's guard at auto-pipeline.sh:924-932 goes away. A Resume would then ship that pilot branch. Step 15 says to remove the pilot worktrees by hand. Also say there: do not resume a pilot run.
- A fresh session at `--start-at` sets the status to `RUNNING` (Step 0, SKILL.md:70). From then on, `reportPhase()` gets the phase only from the `… Verify starts …` / `… Document starts …` Timeline line (server.mjs:510-511). Keep those exact words in both `handoff: written` lines. A test of the skill text already pins them; name this reason in the plan so a later rewording does not break the dashboard phase.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (auto-pipeline.sh `start_session` 613-656, `compact_session` 577-609, `run_session_id` 545-560, `mark_ended_if_unfinished` 191-199, `write_run_settings` 293-311 pilot part, `--pilot-arm` 777-900, resume 902-970, launch 972-1163, `usage()` `sed -n '2,39p'` at 113 with `set -euo` at 40; SKILL.md argument-hint 10, Step 0 57/62, hard rule 37, Resume 72, `## Handoff pilot` 81-90, Report protocol 94; skill-5-ship Step 2 pinned base 74, Step 3.6 166-168; skill-3-test 129; test pilot block 3921-4169, `pipelineBash()` 118-123; contracts.md 61; lessons.md ends at 33; AGENTS.md:101; server.mjs `reportStartedAt` 483, `reportPhase` 502, `pipelineLive` 558; watch.mjs `parseWaitsFor` 17, the Waits for line matches `PLAN_RE`)
- [x] Reference implementation mirrored, deviations justified (arm B in scripts/handoff-pilot.mjs:597-599 is `--start-at=verify --pilot-stop=before-ship`, then `--start-at=document`)
- [x] Breaking changes for changed symbols listed (consumer search done: `handoff-pilot` is used only in the files the plan deletes or edits, plus the released changelog entry it keeps; `.claude/settings.json` has no pilot rule; this repo's `.claude/` copies have no pilot text)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently (the Codex-decisions test stays open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — N/A, no endpoint
- [x] Restart after dashboard changes respected (no file under apps/dashboard/)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (present; the compaction test needs fake transcripts, the cleanup test is lost)
- [ ] Docs: current state only respected (lesson 28, the `before-ship` sentence)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs --base` exists and is allowed; the two greps exit 1 on a leftover; `npm test` is the full row)

```
Update the plan at .plans/20261206-151536-handoff-default.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 8, reword the kept handoff-file bullet: replace "the `before-ship` update rewrites the whole file" with "the Verify cut rewrites the whole file"; in Tests "pilot parts gone", add `before-ship`, `before-verify` and `ship-checked` to the forbidden strings (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:90).
2. In step 12 (and Affected files), also change lesson 28 "After each session, `start_session` compacts it" to "After the last session of a run" (evidence: skills/bootstrap-project/references/lessons.md:44).
3. In Tests, say that the fake claude writes `<HOME>/.claude/projects/<encoded worktree>/<session id>.jsonl` with one assistant usage line per session, so that `compact_session` reaches its `/compact` call in the "compaction after the last session only" test (evidence: auto-pipeline.sh:584-593).
4. In step 11 / Tests, keep a test that `--cleanup` deletes `<slug>-handoff.md` (today only the deleted pilot resume test covers it) (evidence: test/bootstrap-project.test.mjs:3971-3974, auto-pipeline.sh:763).
5. In step 4, read the chain prompt as `${6:-}` (set -u) and keep one test that calls start_session with five arguments (evidence: auto-pipeline.sh:40, test/bootstrap-project.test.mjs:122).
6. In steps 1 and 4, update the doc comments: add `$6` to the start_session comment and remove `$5 = the report` from write_run_settings (its only user, --pilot-arm, is deleted) (evidence: auto-pipeline.sh:293, 611-612, 824).
7. Add a behaviour test of the resume prompt with the fake claude: with and without `<slug>-handoff.md`, and with AUTO_PIPELINE_FRESH_SESSIONS=0; or say why the source grep is enough (evidence: auto-pipeline.sh:903-969).
8. In step 13, also fix "Three plans" to "Four plans" on the roadmap line (evidence: docs/roadmap.md:37).

ADD THESE EDGE CASES:
- Resume of a mode-verify run into "to PR": the handoff file has no Verify findings; say that the report wins, or rewrite the handoff after Verify in mode verify too.
- The gap between two chained sessions: no claude process, so the --resume pgrep guard and pipelineLive() see no run; name it as an accepted risk in Breaking changes.
- Old pilot reports (`- **Pilot**:`, `BLOCKED: pilot …`) are no longer refused by --resume; step 15 must say not to resume them.
- Keep the exact words "Verify starts" / "Document starts" in the handoff Timeline lines: reportPhase() needs them after the fresh session sets RUNNING (apps/dashboard/server.mjs:510-511).

Do not change anything the validation did not flag.
```

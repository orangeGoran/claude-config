**Validation round:** 4

## Plan validation: 20261206-151536-handoff-default.md

**Verdict:** APPROVE WITH CHANGES

Checked against `origin/auto/20261205-220702-smart-re-runs` (PR #66, not merged) for every file the plan changes, and against `main` for the rules, the dashboard and the settings.

### Blocking issues

None.

### Non-blocking concerns

- [Docs: current state only] `docs/plans-dashboard.md:473` says "Older run sessions (from before a resume) get no tab; they stay in **AI session history**." After this plan, every run has two or three sessions, and the earlier ones come from a cut, not from a resume. The sentence is then incomplete. The plan's Affected files list no change to `docs/plans-dashboard.md`. — Add `docs/plans-dashboard.md` to Affected files and change the sentence to "Older run sessions (from before a resume, or the earlier sessions of a run with fresh sessions) get no tab".
- [Commands] Step 10 says "with a bare `rm <path>` … (not `git rm`: a run has no allow rule for it …)". A bare `rm` has no allow rule either: `.claude/settings.json` `permissions.allow` (lines 2-49) and `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:71`) have no `Bash(rm …)` rule, and `write_run_settings()` adds none (branch `auto-pipeline.sh:323-333`). It still works: the run runs with `--permission-mode acceptEdits`, and an earlier run got a bare `rm` of a worktree file accepted. Evidence: `.plans/auto-runs/20261129-085805-pipeline-permission-gaps.log:1090-1091` (`"command":"rm .plans/.code-reviews/round-1-codex-findings.md"`, `permission_decision: accept, reason_type: subcommandResults`). — Give that as the reason in step 10 ("accepted by the run's acceptEdits mode inside the worktree; see that log"), so a later reader does not add a `git rm` or `rm` allow rule by mistake.
- [Discrepancy] The Context and Reference implementation sections name `.plans/20261205-220702-smart-re-runs.md`. On the plan-2 branch the file is at `.plans/done/20261205-220702-smart-re-runs.md` (`git grep` on `origin/auto/20261205-220702-smart-re-runs` lists only the `done/` path). The plan starts after that merge. — Use the `done/` path. No step depends on it.
- [Edge cases / skill text] Step 8 (a) says "after the Test phase (status `TESTED`), when the run goes on to Verify, write the handoff file … and end the session". A resume of a run that stopped at `TESTED` (the launcher died between two sessions, Decisions) starts with `--fresh-sessions --handoff=<file>` and no `--start-at`. The model can read "status `TESTED`" as a reason to cut again at once. That gives one extra short session, not a wrong result. — Say in step 8 that the cut comes only after a Test phase that ran in this session; a resumed session that starts after Test goes on to Verify in the same session.

### Edge cases the plan should address

- A resume at status `TESTED` or `VERIFIED` (the launcher died between two sessions) — the skill must not cut again before it does any work (see the concern above).
- A Verify session that changes code and then exits early before it rewrites the handoff file — a resume then reads a handoff file with the Test-time data only. The plan already says "the report wins". The `## Fresh sessions` text should say that the `git diff --stat` and the findings come again from disk and the report, not from the handoff file, when the two differ.

### Checks done (evidence)

- `auto-pipeline.sh` on the branch: the header lines 13, 23-24 and 29-31 (`--pilot`, `--pilot-arm`), `usage()` `sed -n '2,39p'` (line 113) with `set -euo pipefail` at line 40, `write_run_settings()` `$5` and `pilot_base` (lines 293-311), `start_session()` (lines 611-656: one `claude -p`, the `Pilot` Session block, the `"BLOCKED: pilot"*` case, `compact_session` with `$log_offset` and `$start_mark`, `vscode-session-copy.mjs`), `--cleanup` comment line 762, the `--status` `*-handoff.md` skip line 699, the `--pilot-arm` block from line 777, the resume pilot block lines 921-932 and the prompt line 964, the launch `PILOT` lines 975-994, 1114 and the prompt line 1159, `drop_suite_marks "$slug"` line 1065. All match the plan's steps 1-6. `--chat-rules` calls `write_run_settings` with 4 arguments (line 679), so removing `$5` is safe.
- `is_final_status()` (lines 152-160): `TESTED` and `VERIFIED` (modes commit, pr) are not final, so `mark_ended_if_unfinished` would mark them ENDED; the plan calls it only after the loop. `sync_report_outcome` is not called between two sessions, so the Outcome stays `running`.
- `skill-auto-pipeline/SKILL.md` on the branch: `argument-hint` line 10, Step 0 line 57 ("see **Handoff pilot** below"), clean-tree line 62, the hard rule line 37, the Resume paragraph line 72, `## Handoff pilot` lines 81-90 (the handoff file field list and "the `before-ship` update rewrites the whole file"), the Report protocol sentence line 94, the status chain line 97. All quotes match.
- `skill-5-ship/SKILL.md` on the branch: "Pinned base (handoff pilot)" line 74, the two `(a pilot run: …)` clauses in line 141, `## Step 3.6 — Pilot checkpoint` line 176. The sentence after removal reads as the plan states. `skill-3-test/SKILL.md` line 129 holds the `QA_RUN_SLUG` pilot sentence.
- `git grep -i pilot` on the branch under `skills/bootstrap-project`: only those four template files. No pilot text in `references/contracts.md` or `references/lessons.md`. No consumer of `handoff-pilot`, `--pilot-arm`, `--pilot-stop` or `PILOT_GH_READONLY_TOKEN` in `apps/` or other tests.
- `test/bootstrap-project.test.mjs` on the branch: pilot block from line 4069 to the end (line 4318); `sleepMs` at line 4071; the cleanup part at lines 4118-4123; the `--status` test at line 4302; plan 2's test with `'`<sha>..HEAD`'` at line 2214; the launch-lines test at line 189 (`--base=$BASE_BRANCH$related_arg`, still passes with `$fresh_arg`); the deny_args-before-nohup test at line 3406-3411 (still passes when `deny_args` stays before the loop); `pipelineBash()` at line 118 loads the CONFIG block up to `usage() {`.
- `apps/dashboard/server.mjs`: `reportStartedAt()` lines 492-497 (last `pipeline session started` line), `reportPhase()` lines 511-523 (regex `\b(<Phase>) starts`, case-sensitive: `handoff: written; Verify starts …` matches, `fresh session for verify started` does not). Not changed by the plan, so no restart.
- `package.json` on the branch: `npm test` uses the glob `test/*.test.mjs`, so deleting `test/handoff-pilot.test.mjs` needs no edit. `.claude/settings.json` has no `pilot` text. `.claude/bootstrap.json:141` has the Handoff pilot row (no `"run": true`); the plan makes it an owner item (step 15).
- `docs/roadmap.md:37` and the parent plan (Plans item 4 line 48, Decisions 2026-12-06 lines 36-37, Open decisions line 52) match the plan's quotes and scope; the open decision stays open.
- `references/lessons.md`: lesson 28 (line 44) holds "After each session, `start_session` compacts it"; the last lesson is 33, so lesson 34 is the next number. `references/contracts.md:61` holds the compaction bullet.
- How to verify: `node --test*`, `grep *`, `node .claude/scripts/changelog-validate.mjs*` and `npm test*` each have an allow rule in `.claude/settings.json` (lines 25, 36, 44, 35); no deny rule matches. `rm <path>` (step 10) has no allow rule, but acceptEdits accepts it (log evidence above). `git add <path>` is in `write_run_settings()` (`Bash(git add*)`).
- The liveness lock between sessions was not raised again (no new evidence).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (one stale path: smart-re-runs plan moves to `done/`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no file under apps/dashboard/)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (docs/plans-dashboard.md:473 needs one line)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261206-151536-handoff-default.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Add docs/plans-dashboard.md to Affected files and to a step: in the "Session tabs" item, change "Older run sessions (from before a resume) get no tab" to "Older run sessions (from before a resume, or the earlier sessions of a run with fresh sessions) get no tab". (evidence: docs/plans-dashboard.md:473)
2. In step 10, give the real reason that a bare rm works: no allow rule matches it, but the run's acceptEdits mode accepts it inside the worktree (an earlier run got "rm .plans/.code-reviews/round-1-codex-findings.md" accepted). (evidence: .plans/auto-runs/20261129-085805-pipeline-permission-gaps.log:1090-1091; .claude/settings.json lines 2-49 and .claude/scripts/auto-pipeline.sh:71 have no rm rule)
3. Name plan 2 as .plans/done/20261205-220702-smart-re-runs.md in Context and Reference implementation (the plan-2 branch moved it there). (evidence: git grep on origin/auto/20261205-220702-smart-re-runs)
4. In step 8 (a), say that the cut comes only after a Test phase that ran in this session; a resumed session that starts after Test (status TESTED) goes on to Verify in the same session. (evidence: skill-auto-pipeline/SKILL.md:72 Resume paragraph on the plan-2 branch)

ADD THESE EDGE CASES:
- A resume at status TESTED or VERIFIED after the launcher died between two sessions: no immediate second cut.
- A Verify session that changed code and exited before it rewrote the handoff file: the resumed session takes git diff --stat and the findings from disk and the report, not from the old handoff file.

Do not change anything the validation did not flag.
```

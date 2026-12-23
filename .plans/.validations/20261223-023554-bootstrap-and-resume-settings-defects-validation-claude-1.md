**Validation round:** 1

## Plan validation: 20261223-023554-bootstrap-and-resume-settings-defects.md

**Verdict:** NEEDS REWORK

Both tickets are open and both defects are still in the code. The #371 part is sound. The #427 part has one unsafe gap: the plan says that the dashboard needs no change, and that is not true for a resumed Codex step that fails its hook checks.

### Blocking issues

- [Breaking changes / safety] The dashboard reads a failed Codex resume as a Claude limit stop — `runLimitStop()` and `lastSession()` take the last Claude session of the run log (`apps/dashboard/core/watch.mjs:202-222`, `:245-259`). A Codex pass writes no Claude `init` line, and the log is appended, not cleared, on a resume (`auto-pipeline.sh` template, `start_session`, `>> "$4"`). Until now each resume started with a Claude session, so the old limit stop always went away. Example with the plan: (1) `order-notes` stops in Test at the Claude 5-hour limit. (2) After the reset, Ana resumes by hand; Test starts on Codex. (3) Codex makes a commit, so the hook check sets `FAILED: test` and the chain ends with no Claude session (`failed) break`, template line 1436). (4) The last Claude session in the log is still the one that hit the limit, so `limitStop` is set. (5) A hand resume saves no `limitResumes` record (only the auto-resume does, `features/watcher/watcher.mjs:503-504`), so `limitResumeDue()` is true at once: the reset time is past (`features/watcher/limit-resume.mjs:59-67`). (6) The watcher resumes the run by itself, on Claude, on top of a change that says "check the change by hand, then Resume" (`codex-step.mjs:424`). The plan view also says `stopped by the Claude 5-hour limit`, and `blockedOf()` returns null (`core/blocked.mjs:76`) — **why it breaks:** the fail-closed hook check is bypassed with no person. The plan's Context line "The plans dashboard needs no change" is wrong — **fix:** make the limit stop go away when a later Codex step ran. The launcher already writes `<time> codex <phase>: started` to the run log (template, `codex_step`), so `lastSession()` or its two callers can drop a Claude session that such a line follows. Add `apps/dashboard/core/watch.mjs` and `apps/dashboard/test/watch.test.mjs` to Affected files, add a test (limit stop, then a `codex test: started` line, outcome `failed` → null for both functions), correct the Context line and the "Restart after dashboard changes" hard rule (restart under Open items), and add the test file to How to verify.

### Non-blocking concerns

- [Wrong session compacted] A resumed chain that runs only Codex can compact an old session. `log_offset` and `start_mark` stay empty when no Claude session ran, and `run_session_id` then reads the log from byte 1 (`$(( $2 + 1 ))`, template line 866) and takes the first `init` line (`head -n 1`): the first session of the launch. When that transcript is over the threshold, the launcher pays for a `/compact` of it. On a resume the log always holds old sessions — evidence: template lines 863-868, `start_session` (`log_offset="" start_mark=""`) and `compact_session "$1" … "$log_offset" "$start_mark"` — set `log_offset` to the log size and make `start_mark` before the loop (keep the `compaction skipped:` line, the chain tests wait for it), and test it.
- [Tests] The end-to-end test cannot pass as written. `launchRepo().run()` sets `AUTO_PIPELINE_FRESH_SESSIONS: '0'` by default (`test/bootstrap-project-helpers.mjs:271`). The plan passes `'1'` only for the launch. The `--resume` call then has an empty `chain`, so Codex never starts — pass `AUTO_PIPELINE_FRESH_SESSIONS: '1'` on the resume too, in both cases. Also say what the fake codex returns: with no result block, `finish` gives `no result block` and one more Claude session runs, so `waitSessions(2)` is right.
- [Wrong claim] D5 says that after `quota or rate limit` "Codex gave no result". Codex can change files before it exits with a quota error: `CODEX_CHANGED` is set before the quota reason (template, `codex_step`). The choice can stay, because the prompt tells Codex to read the diff, but the reason must be true.
- [Status] The reasons of Step 7 cover only `NEEDS DECISION`. D4 says that any doubt keeps Claude, but a `BLOCKED: …` status (for example `BLOCKED: start <name>, then resume`, `skill-auto-pipeline/SKILL.md`, Preflight) or a `FAILED: <step>` status set by a Claude session, with no report section, goes to Codex. Codex runs no service preflight — add these statuses to the reasons, or write why Codex is right for them.
- [Usage text] `usage()` prints the fixed lines 2-51 of the launcher (template line 148), and a test checks that the last header line is still printed (`test/bootstrap-project-pipeline-skill.test.mjs:639`, "the usage range ends at the last header line"). Step 8 changes the header comment — keep the number of header lines, or change `2,51p` in the same step. Add that test file to How to verify.
- [Lost lint file] `codex_step` removes `<slug>-codex-<phase>-lint.txt` at its start (`rm -f "$last" "$out" "$lint"`). After an earlier fallback, the Timeline can still name that file with no `codex lint fixed` line, and `phase-implement-test.md` tells the Claude session to read it. A Codex retry on a resume deletes it — treat an open lint line of the step as a reason for Claude, or keep the file.
- [Docs] `contracts.md:27` lists the consumers of the two engine variables (`codex_phase_for()`, `codex_step()`, `engine_line()`) — add `resume_codex_phase()` to that row in Step 11.
- [Facts] The Context names commit `26987a12`; `sprint/night-1223` is now at `44c252fc` (`git log`). The checked code has both defects.
- [Step size] Step 7 (a function with 5 parts and 6 reasons) and Step 9 are longer than 2-5 minutes — split Step 7 into "find the step" and "the reasons".

### Edge cases the plan should address

- A hand resume after a limit stop whose Codex step fails the hook checks — it must stay failed until a person resumes it (the blocking item).
- A resume whose only pass is Codex — no old session is compacted.
- A run with `AUTO_PIPELINE_FRESH_SESSIONS=0` writes no cut lines, so a resume in Verify is read as `implement` and can write `implement engine: claude (implement section is in the report)`. The engine is right, but the line is misleading: with an empty `chain`, write only the `fresh sessions off` or `fast run` reason, or no line.
- An old `codex hook checks: failed` line of the Implement step keeps a later Test resume on Claude for good — say that this is on purpose, or read only the lines of the same step.
- The section check must match the whole line `## Tests` or `## Implementation`, not a `###` heading or a longer title.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the dashboard's limit-stop reader is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — not applicable, no endpoint
- [ ] Restart after dashboard changes respected — changes with the blocking fix
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — the resume end-to-end test needs its environment value
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38` and `:53`; no deny rule matches)
- [x] Release note step present

Not verified: no test and no launcher was run. The blocking chain comes from reading the code; a `watch.test.mjs` case with a limit-stopped session followed by a `codex test: started` log line would prove it.

```
Update the plan at .plans/20261223-023554-bootstrap-and-resume-settings-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the dashboard forget a Claude limit stop when a later Codex step ran. A resume that starts on Codex and ends FAILED by the hook checks adds no Claude session to the run log, so runLimitStop() still gives the old limit stop, and the watcher resumes the run by itself on Claude, against "check the change by hand, then Resume". Use the log line "<time> codex <phase>: started" that codex_step already writes. Add apps/dashboard/core/watch.mjs and apps/dashboard/test/watch.test.mjs to Affected files, Steps, Tests and How to verify. Correct the Context line "The plans dashboard needs no change", Breaking changes, and the restart hard rule (the restart goes under Open items). (evidence: apps/dashboard/core/watch.mjs:202-259, apps/dashboard/features/watcher/limit-resume.mjs:59-67, apps/dashboard/features/watcher/watcher.mjs:480-504, apps/dashboard/core/blocked.mjs:76)

SHOULD FIX:
1. In start_session(), set log_offset to the log size and make start_mark before the loop, so a chain with only a Codex pass never compacts an old session; add a test. (evidence: auto-pipeline.sh template:863-868)
2. Pass AUTO_PIPELINE_FRESH_SESSIONS '1' on the --resume call of both end-to-end cases, and name the expected fallback and session count. (evidence: test/bootstrap-project-helpers.mjs:271)
3. Correct the reason of D5: Codex can change files before a quota error. (evidence: codex_step in the auto-pipeline.sh template, CODEX_CHANGED before the quota reason)
4. Decide BLOCKED and FAILED statuses in Step 7: keep Claude, or say why Codex is right. (evidence: skill-auto-pipeline/SKILL.md, Preflight, Services)
5. In Step 8, keep the header line count or change "2,51p", and add test/bootstrap-project-pipeline-skill.test.mjs to How to verify. (evidence: auto-pipeline.sh template:148)
6. Keep the lint file of an earlier Codex step, or keep Claude while its Timeline line has no "codex lint fixed" line. (evidence: codex_step, rm -f "$last" "$out" "$lint")
7. Add resume_codex_phase() to the engine variables row of contracts.md. (evidence: skills/bootstrap-project/references/contracts.md:27)
8. Update the commit in Context, and split Step 7.

ADD THESE EDGE CASES:
- A hand resume after a limit stop whose Codex step fails the hook checks stays failed until a person resumes it.
- A resume whose only pass is Codex compacts no old session.
- An empty chain (fresh sessions off, a fast run) writes no misleading "implement section is in the report" line.
- An old hook-check failure of Implement and a later Test resume.
- The section check matches only the whole heading line.

Do not change anything the validation did not flag.
```

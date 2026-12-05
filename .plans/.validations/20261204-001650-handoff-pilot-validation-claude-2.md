**Validation round:** 2

## Plan validation: 20261204-001650-handoff-pilot.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in place and mostly correct (F1 no compaction at the pause, F2 worktree from the run HEAD, F3 arm folders under the worktrees root and `.plans/auto-runs/`, F4 `auto/` arm branches and `--start-at`, F6 mark copies, F7 no client names, F9 content manifest, F14 pinned base). Six new gaps remain. Each one makes an arm get BLOCKED, gives it a wrong status, or makes arms A/B differ from arm 0 for a reason other than the context, which spoils the measurement. Each fix is local to one step. No redesign is needed.

### Blocking issues

- [Discrepancy / permissions] Ship cannot merge the pinned base: no allow rule matches it. — `auto-pipeline.sh:292-293`: the pr overlay allows only `Bash(git fetch origin <base>)` and `Bash(git merge --no-edit origin/<base>)`; `skill-5-ship/SKILL.md:74-75` runs exactly those. — Plan step 4 says that ship "merges that commit instead of `origin/<base>`", so it runs `git merge --no-edit <sha>`. That matches no allow rule, so every headless arm (A, B and arm 0) is refused and stops `BLOCKED`. Neither step 4, step 5 nor Affected files changes `write_run_settings`. — Fix: in `write_run_settings` (or in the `--pilot-arm` overlay), add an exact rule `Bash(git merge --no-edit <pilot base sha>)` when the report has `- **Pilot base**:`. Name it in step 5 and test it.

- [Discrepancy / measurement] The read-only `gh` calls that the arms need are denied, so arms A/B produce a different decision sheet than arm 0. — Plan step 5 denies all of `gh pr`, `gh issue`, `gh api` for A and B. The decision sheet reads each ticket with `gh issue view <n>`, and "a ticket that cannot be read is a `no rule` Needs you item" (`templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:52`). It also reads `gh pr view --json body` (`:52`, `:56`). — Arms A/B would get extra Needs you items and a different sheet and PR body. That is an end-result difference caused by permissions, not by the context, and it can fail the decision rule of step 19. — Fix: deny only the writes: `gh pr create*`, `gh pr edit*`, `gh pr ready*`, `gh pr merge*`, `gh issue comment*`, `gh issue edit*`, `gh issue create*`, `gh label create*`, `gh project*`, `gh api*` with a non-GET method, `git push*`. Keep `gh issue view` and `gh pr view` allowed, as in arm 0.

- [Discrepancy / statuses] An arm that stops after verify on a pr-mode report is marked `ENDED`. — `auto-pipeline.sh:147-155` (`is_final_status`: `VERIFIED*` is final only in mode `verify`) and `:186-193` (`mark_ended_if_unfinished` rewrites a non-final status to `ENDED — session exited before finishing; Resume`), called by `start_session` at `:627`. The arm reports are copies of a pr-mode report (`- **Mode**: pr`). — Step 5 says that `--pilot-arm` runs "the same … as a run (`start_session`)". If it reuses `start_session` or `mark_ended_if_unfinished`, every session 1 ends with status `ENDED`. Then step 11 (expected status `VERIFIED`) marks every attempt `incomplete`, and the pilot measures nothing. Arm 0 also shows the real run as `ENDED … Resume` in the dashboard. `--stop-after=ship-offline` also has no defined end status: the report protocol (`skill-auto-pipeline/SKILL.md:86-90`) allows no other status words, and step 4 does not name one. — Fix: in step 5, say that `--pilot-arm` does not call `mark_ended_if_unfinished` (or that it treats `VERIFIED` as final after `--stop-after=verify`). In step 2 or 4, define the end status of `ship-offline`, for example `VERIFIED`-family or a `BLOCKED: pilot offline ship done`, and say how `is_final_status` treats it. Test both.

- [Discrepancy / ship order] Moving the ticket evidence (Step 4) after the PR body breaks the browser-test gate and the PR body of arm 0. — `skill-5-ship/SKILL.md:242`: each `## Screens` block holds "Evidence: <the comment link from Step 4>". `:201`: the decision sheet is rebuilt in Step 5 from the pictures that Step 4 posted. `:346-347`: Step 5.5 rows b and c need the evidence comment and its link in the PR body. — Plan step 4 has arm 0 write the PR body before Step 4. Then the body has no comment links, row c fails, and arm 0, the real run, stops `BLOCKED — browser test (…)` with no PR (`:363`). This affects every web-repo run with tickets and a browser test. — Fix: in pilot runs, after the late Step 4, rewrite the PR body file with the comment links and redo the Step 5 sheet rebuild, before 5.5. This happens outside the measurement window, because the window ends at the first PR body write. Or end the window at a point before Step 4 that exists in every arm, for example the Step 3 checks or the `decision sheet: done` entry, and keep the Step 4 order unchanged. Put a test assertion on the chosen order.

- [Template gap / scope of a flag] `--stop-after=ship-offline` is not mapped onto the phases of the skill. — `skill-auto-pipeline/SKILL.md:190` ("If `--stop-after=commit` or `pr` — document"), `:203` (decision sheet "`--stop-after=pr` only"), `:237`, `:289-291` (Ship only in "pr mode"), `:300`/`:336` (items 7.5 Tickets and 7.6 Finish). — Step 3 only adds the value to the parse list. Without a mapping, a session with `ship-offline` skips the decision sheet and Ship, or runs items 7.5/7.6, which write to GitHub. Step 4 says that the decision sheet runs, but the sheet lives in the pipeline skill, not in ship. — Fix: in step 3, write that `ship-offline` behaves as `pr` for items 4, 5, 6 and 7 (ship with `--offline`), and skips 7.5, 7.6 and 8. The arm overlay must be the pr overlay, or the merge rules of item 7 are missing (`auto-pipeline.sh:292`), with the deny rules above on top.

- [Tests for logic changes] The script logic with the highest risk has no test. — The Tests section covers snapshot, check-original, measure and compare. It does not cover: (a) `--pilot-arm`, meaning the deny rules for A/B in `--disallowedTools`, the `--resume`/`--fork-session` arguments, no compaction, and no `mark_ended` (a fake `claude` that records its arguments, as at `test/bootstrap-project.test.mjs:566-577`); (b) `run-arm`: the call order of the two sessions, `incomplete` on a missing status or a missing PR body, attempt `A2` naming, and "never overwrite"; (c) `cleanup --arm A`, which keeps the run's own `auto/<slug>` branch and `state.json`; (d) the pinned-base allow rule; (e) `preflight-codex` stopping on a refusal (a fake `codex`). The offline guarantee depends on (a), and AGENTS.md "Tests for logic changes" requires these tests. — Fix: add these cases to the two test files.

### Non-blocking concerns

- [Discrepancy] Hard rules say that "the dashboard does not show arm sessions as runs and shows the real run as `BLOCKED`". — `apps/dashboard/server.mjs:543-549`: `pipelineLive` runs `pgrep -f "[s]kill-auto-pipeline <slug>\.md"`. Each arm prompt is `/skill-auto-pipeline <slug>.md …`, so the real run shows as "● running now" while any arm runs (`docs/plans-dashboard.md:138`). The auto-pipeline `--resume` guard (`auto-pipeline.sh:775`) also refuses a resume then. That guard helps the pilot. — Correct the known-limit text.
- [Discrepancy] Step 4 says that the pipeline writes the PR body in "item 1 of the PR phase". — `skill-auto-pipeline/SKILL.md:246-248`: item 1 is the **commit mode** PR body. In pr mode, the body comes from `skill-5-ship` Step 5 (`skill-5-ship/SKILL.md:196`). — Fix the reference.
- [Scope / consistency] `--pilot` is "all modes", but the measurement window ends at the PR body write, which arm 0 reaches only in `pr` mode, or in commit mode through another path. — Require `--to-pr` with `--pilot` (refuse it otherwise), or say how a verify/commit run is measured.
- [Wiring] Step 1 must keep `STOP_AFTER=pr` for `write_run_settings` (`auto-pipeline.sh:912`, pr rules at `:292`) and change only the `--stop-after` of the prompt (`:990`). Today one variable drives both. The text "the mode is kept in the report" does not say this.
- [Wiring] `- **Session**: <id>` cannot be written at launch: `start_session` runs in the background (`auto-pipeline.sh:603-635`), and the id is known only after the session ends (`run_session_id`, `:534`). Write it after the session, where the compaction is skipped, or let `snapshot` find it with the `run_session_id` rule.
- [Wiring] The `usage()` range `sed -n '2,34p'` (`auto-pipeline.sh:108`) must grow when the header gets the `--pilot` line; the `--help` test (`test/bootstrap-project.test.mjs:2549`) reads it.
- [Wiring] `--pilot-arm` does not name its log file or its run-settings file. Reusing `<slug>.log` and `<slug>-settings.json` mixes the arm sessions with the real run, and `run_session_id` reads the log after a byte offset. Name them, for example `pilot-a/<slug>.log`.
- [Reference implementation] `run-usage.mjs` reads the stream-json **log** plus the subagent transcripts (`.claude/scripts/run-usage.mjs:7`, `:127-139`), not a main transcript. Step 13 reads transcripts. Say that this is a deviation, and that a forked transcript repeats the parent's messages (same ids) before the cut, so the window must start after the fork point.
- [Edge] `fs.cpSync` resolves relative symlinks to absolute ones unless `verbatimSymlinks: true` is set. A pnpm `node_modules` copied this way points into the original worktree. `node_modules` is on the skip list, so writes through it (for example `node_modules/.vite`, `.cache`) change the original without a guard hit. Use `verbatimSymlinks: true`, or run `INSTALL_CMD` in the arm, as the launcher does (`auto-pipeline.sh:964-967`).
- [Edge] Cleanup of an arm with submodules needs the deinit and `modules/` removal of `--cleanup` (`auto-pipeline.sh:716-728`), or `git worktree remove` refuses.
- [Template conditionals] Step 4 (`@@IF HAS_TICKETS@@`, `skill-5-ship/SKILL.md:164`), 5.5 (`HAS_BROWSER_TEST`, `:336`) and 6.5 (`HAS_BOARD`, `:383`) exist only with their modules. The `--offline` text and the pilot order must sit inside the right blocks. The bootstrap test must render with those modules on.
- [Verify] The dry run proves "nothing pushed" with `git ls-remote` only. Also check that no issue comment, label or PR was created (a `gh` read of the plan's tickets and `gh pr list --head auto/<slug>-pilot`).

### Edge cases the plan should address

- A pilot run that stops `BLOCKED` or `NEEDS DECISION` before the pause, and is then resumed: `--resume` (`auto-pipeline.sh:804`) passes the mode's `--stop-after`, so the run continues past test in one session, and the pilot line stays. The resume must keep `--stop-after=test` while the report has the pilot line and no pause status.
- A retry (`A2`) after arm 0 has run: the original is no longer at the pause, so no faithful snapshot can be made again. Say that retries happen only before arm 0, or keep a frozen copy of the snapshot.
- A run commit inside a submodule that is not pushed: `git submodule update --init` in the arm cannot fetch it. Check out from the original submodule's object store, or stop with the reason.
- A dev server or watcher of the test phase still runs in the original worktree and writes ignored files (build caches). Then `check-original` gives a false `invalid`. Stop such processes by PID first, or list them in the skip list.
- Browser-test output of the arms (report pages, `items.json` under `~/.claude/browser-usability-test/projects/<project>/`) can overwrite the real run's report page for the same slug. Not verified: check the path rule of that skill and give each arm its own folder.
- Ignored folders not on the skip list (`.turbo`, `.venv`, `target`, `playwright-report`) can make the manifest slow and huge. Make the skip list cover the common caches, or measure the time in the dry run.
- `handoff-pilot.mjs run-arm` waits about 45 minutes per session in the foreground. A closed terminal stops the arm. Say how it is detached, and keep the PIDs in `state.json`.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (server.mjs:1605 is correct; the "item 1 of the PR phase" reference and the dashboard known limit are wrong)
- [ ] Reference implementation mirrored, deviations justified (`start_session` cannot be reused as is: it runs in the background, has no resume or fork, and marks the run ENDED; run-usage reads logs)
- [x] Breaking changes for changed symbols listed (consumer search done: `-pr-body.md` at server.mjs:1605, `--describe` unchanged)
- [ ] Wiring & registration matches the code (merge allow rule, arm log and settings files, usage range, ship-offline mapping)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoints)
- [x] Restart after dashboard changes respected (no dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `acme-*` names; the client name in `scripts/pipeline-projects.example.json` is correctly left as an open item outside the plan)
- [x] Global rules affect every project respected (opt-in flags)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (`--pilot-arm`, `run-arm`, `cleanup`, `preflight-codex`, the merge rule are untested)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261204-001650-handoff-pilot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add an allow rule for the pinned-base merge: when the report has "- **Pilot base**: <sha>", the run overlay (write_run_settings or the --pilot-arm overlay) gets the exact rule Bash(git merge --no-edit <sha>). Name it in step 5 and in Affected files, and test it. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:292-293; skill-5-ship/SKILL.md:74-75)
2. In step 5, deny only the GitHub writes for arms A and B (gh pr create/edit/ready/merge, gh issue comment/edit/create, gh label create, gh project, gh api with a non-GET method, git push). Keep gh issue view and gh pr view allowed, so the decision sheet reads the tickets as in arm 0. (evidence: templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:52,56)
3. In step 5, say that --pilot-arm does not call mark_ended_if_unfinished (or that it treats VERIFIED as final after --stop-after=verify), so the arm and arm-0 reports are not rewritten to ENDED. Define the end status of --stop-after=ship-offline in step 2 or 4. Test both. (evidence: auto-pipeline.sh:147-155, 186-193, 627; skill-auto-pipeline/SKILL.md:86-90)
4. Fix the ticket-evidence order of step 4: either rewrite the PR body file with the evidence links (and redo the Step 5 sheet rebuild) after the late Step 4 and before Step 5.5, or end the measurement window at a point before Step 4 that exists in every arm and keep Step 4 where it is. (evidence: skill-5-ship/SKILL.md:201, 242, 346-347, 363)
5. In step 3, map --stop-after=ship-offline onto the phases: it acts as pr for items 4, 5 (decision sheet), 6 (commit) and 7 (ship with --offline), and skips 7.5, 7.6 and 8. The arms use the pr overlay plus the deny rules. (evidence: skill-auto-pipeline/SKILL.md:190, 203, 237, 289-291, 300, 336)
6. Add tests for: --pilot-arm (deny rules in --disallowedTools, --resume/--fork-session arguments, no compaction, no ENDED rewrite) with a fake claude that records its arguments; run-arm (session order, incomplete on a missing status or PR body, A2 naming, never overwrite); cleanup --arm (keeps auto/<slug> and state.json); the pinned-base allow rule; preflight-codex with a fake codex that refuses. (evidence: test/bootstrap-project.test.mjs:566-577; AGENTS.md "Tests for logic changes")

SHOULD FIX:
1. Correct the Hard rules known limit: the dashboard shows the real run as "running now" while an arm runs, because pgrep matches "/skill-auto-pipeline <slug>.md". (evidence: apps/dashboard/server.mjs:543-549)
2. Correct the step 4 reference: the pr-mode PR body comes from skill-5-ship Step 5, not from "item 1 of the PR phase" (that item is commit mode). (evidence: skill-auto-pipeline/SKILL.md:246-248; skill-5-ship/SKILL.md:196)
3. Require --to-pr with --pilot, or say how a verify or commit run is measured, because the window ends at the PR body write.
4. In step 1, keep STOP_AFTER=pr for write_run_settings and change only the --stop-after of the prompt. (evidence: auto-pipeline.sh:912, 990)
5. Write "- **Session**: <id>" after the session ends (the id is unknown at launch), or let snapshot find it with the run_session_id rule. (evidence: auto-pipeline.sh:534, 603-635)
6. Extend the usage() range sed -n '2,34p' when the header gets --pilot. (evidence: auto-pipeline.sh:108; test/bootstrap-project.test.mjs:2549)
7. Name the log and run-settings files of each arm (for example pilot-a/<slug>.log), so that they do not mix with the real run. (evidence: auto-pipeline.sh:534-538)
8. State the deviation from run-usage.mjs (it reads the stream-json log plus subagent transcripts), and start a forked transcript's window after the fork point. (evidence: .claude/scripts/run-usage.mjs:7, 127-139)
9. Copy with fs.cpSync verbatimSymlinks: true, or run INSTALL_CMD in the arm, so that the node_modules symlinks do not point into the original worktree. (evidence: auto-pipeline.sh:964-967)
10. Reuse the submodule deinit and modules/ removal of --cleanup in handoff-pilot cleanup. (evidence: auto-pipeline.sh:716-728)
11. Put the --offline text and the pilot order inside the HAS_TICKETS, HAS_BROWSER_TEST and HAS_BOARD blocks, and render the bootstrap test with those modules on. (evidence: skill-5-ship/SKILL.md:164, 336, 383)
12. In the dry run, also check that no issue comment, label or PR was created, not only git ls-remote.

ADD THESE EDGE CASES:
- A pilot run that is resumed before the pause keeps --stop-after=test (auto-pipeline.sh:804 passes the mode's stop point).
- A retry (A2) is possible only before arm 0 runs, or from a frozen copy of the snapshot.
- A submodule commit that is not pushed cannot be fetched by git submodule update in the arm.
- A dev server still running in the original worktree changes ignored files and gives a false "invalid" in check-original.
- The browser-test output of the arms must not overwrite the real run's report page (path rule not verified).
- Large ignored folders that are not on the skip list (.turbo, .venv, target, playwright-report).
- run-arm waits in the foreground for a long time: say how it is detached, and keep the PIDs.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

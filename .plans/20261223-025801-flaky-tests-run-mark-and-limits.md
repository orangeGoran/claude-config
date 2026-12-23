# Plan: Fix the flaky watcher tests (shared run marks) and the flaky script checks test

- **Base**: sprint/night-1223
- **Tickets**: #399, #407, #456, #458
- **Sprint**: night-1223
- **Lane**: fast

## Goal

Make the tests of #399, #456 and #458 give the same result on a busy computer and alone. Each fix removes the cause; no time limit is raised to hide a race. #407 and one half of #399 are fixed already and need no work.

## Context

- Parent plan sections: None. This is repair work for sprint `night-1223`.
- Checked against `origin/sprint/night-1223` at `44c252fc` on 2026-12-23. The working tree differs from it only in the test line files and two docs (`git diff --stat origin/sprint/night-1223`), so none of the files below differ. The branch moved to `b64f981b` during the validation, with no change to these files.
- Two other plans of the sprint change some of the same files, in other places: `20261223-023554-bootstrap-and-resume-settings-defects.md` (the bootstrap helpers, the Codex step tests and the run base tests) and `20261223-023126-plan-start-defects.md` (`watcher-tickets.test.mjs` and `apps/dashboard/AGENTS.md`). The plan that merges second keeps both changes. A new check there that has the old chain slug as fixed text must use the constant (step 2).
- The collision was reproduced on 2026-12-23 on this Mac: a process with the run mark of the test's slug was alive only during the `/api/resume` call. Both tests failed as in the tickets: `watcher-pr-update-a.test.mjs:438` got `the run is live` in place of `PR update is running`, and the engine test of `watcher-tickets.test.mjs` failed with `the run is live`. The 60 s timeout of the launch (line 54) was not reproduced; its cause comes from the code.

| Ticket | Named test | State on the base |
| --- | --- | --- |
| #399 | `test/bootstrap-project-check-slots.test.mjs` | **fixed** by `18fc23e8` (2026-12-20): the check-slot self-test waits for the waiting ticket, stops its process tree and retries the cleanup. The repo copy is equal to the template (`cmp`). No report after it names this test as flaky |
| #399 | `watcher-tickets.test.mjs:42` "engine per step…" | **still flaky**: `18fc23e8` fixed one cause (a resume while the launcher still runs). It failed again on 2026-12-22 (PR #459, #460, #463) for a second cause, below |
| #407 | `test/bootstrap-collect-run.test.mjs` | **fixed** by `18fc23e8`: each run clones a private `--no-local` fixture, not the live checkout. No report after it names this test as flaky |
| #456 | `apps/ab-test/test/checks.test.mjs:41` | **still flaky**: the file still gives the 0.3 s limit to every check |
| #458 | `watcher-pr-update-a.test.mjs:438` | **still flaky**: the shared run mark is still there |

Root cause of the watcher flakes (#399 and #458):

- `pipelineLive()` in `apps/dashboard/routes/project-runs.mjs` says that a run is live when any process of the whole computer has `skill-auto-pipeline <slug>.md` in its command line. This is right for production, because a real plan slug is unique. Two tests with the same slug see each other's processes.
- **#399.** The test uses the slug `20261210-090000-order-notes`. `CHAIN_SLUG` in `test/bootstrap-project-helpers.mjs` is the same text, and the chain tests of the bootstrap skill start a fake `claude` with `/skill-auto-pipeline 20261210-090000-order-notes.md` in its arguments. When both files run at the same time, the server sees a live run. This explains both failures: a resume answers `the run is live` (PR #459), and a launch leaves the launch line, because `startFromLine()` drops a plan that runs, so the launch line of the log never comes and the wait ends after 60 s at line 54 (PR #460). Alone, the test passes.
- **#458.** Two tests of `watcher-pr-update-a.test.mjs` start a helper process with `skill-auto-pipeline pr-b.md`. All the other tests of that file, and `watcher-pr-update-b.test.mjs`, use the plan `pr-b` as a plan that does not run. `resumeRun()` checks the live run before the PR update lock, so a helper of another run of this file (another worktree on the same computer) gives `the run is live` where the test expects `PR update is running`. The mechanism is read from the code. That such a helper was alive in the gate of PR #457 is an inference: no log of that moment exists.

Root cause of #456: `runChecks()` takes one `minutes` for all checks. The test passes `0.005` (0.3 s) so that the check `slow` times out, but the check `db` (its `needs` command) and the check `migrations` must start Node and end in the same 0.3 s. On a loaded computer they do not.

- Decisions taken for this plan: see **Decisions taken for the owner**. Open decisions this plan does not take: None.

## Decisions taken for the owner

- **The tests change, not `pipelineLive()`.** The check of the whole computer is needed: a run can be started by another dashboard or by hand. Real plan slugs are unique.
- **A slug that a test puts into a run mark gets the process id.** This is the pattern of `pause-all.test.mjs` and of the resume guard test in `bootstrap-project-chain.test.mjs`. Live process ids are unique on one computer, so two runs cannot meet.
- **The other tests with a fixed run mark are fixed too**: `watcher-stack.test.mjs`, `watcher-hold.test.mjs`, `watcher-run-resume.test.mjs` and `dashboard-github.test.mjs`. They have the same defect, and it is a rename.
- **A small guard test keeps the defect away.** It fails when a test file has `spawn(` and a fixed run mark on one line, which is the form of all eight marks of today. It does not find a fixed slug in a constant, a `spawn(` over more than one line, or another call such as `execFile(`; the rule in `apps/dashboard/AGENTS.md` covers those.
- **The launcher tests with fixed slugs stay out** (`bootstrap-project-run-base.test.mjs`, `bootstrap-project-stacked-base.test.mjs`). Their fake `claude` ends at once, no dashboard test uses their slugs, and no report names them as flaky. A short window stays: the resume guard of the launcher uses `pgrep -f` on the whole computer, so two worktrees that run one of these files at the same moment can meet.
- **The slow check of #456 keeps its 0.3 s limit, in its own test.** That check never ends by itself in that time, so load cannot change its result. The other checks get the default limit of `runChecks()`.

## Hard rules

- **Restart after dashboard changes.** No server, page or feature runtime file changes, only tests and `apps/dashboard/AGENTS.md`. No restart is needed.
- **No npm dependencies.** Kept: only Node built-ins.
- **Public repo: no private data.** Kept: made-up slugs and project names only.
- **Global rules affect every project.** Not touched: no file of the root `CLAUDE.md` or `skills/` changes.
- **Never stop processes by name.** Kept: the tests stop each helper by its child handle.
- **Tests for logic changes.** No logic changes. The guard test proves that the marks are unique.
- **Docs: current state only.** The new rule in `apps/dashboard/AGENTS.md` describes the rule of today, with no history.

## Contracts

None.

## Reference implementation

- Closest existing pattern: `S()` in `apps/dashboard/features/pause-all/pause-all.test.mjs` ("slugs with the pid: the process list is the one of the whole computer").
- Files read: `watcher-tickets.test.mjs` (end to end), `resume-when-free.test.mjs` (end to end), `apps/ab-test/checks.mjs` and `checks.test.mjs` (end to end), `test/bootstrap-project-helpers.mjs` (end to end), the tests with a run mark in the other files, `pipelineLive()`, `resumeRun()` and `startFromLine()`.
- Mirror: `S(name)` → the slug constants of steps 1 to 7.
- Deviations: None.

## Affected files

- `test/bootstrap-project-helpers.mjs` — modified: the chain slug has the process id
- `test/bootstrap-project-codex-steps.test.mjs` — modified: one check has the old slug as fixed text
- `apps/dashboard/features/watcher/watcher-tickets.test.mjs` — modified: a slug of its own for the engine test
- `apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs` — modified: the two tests with a live run use their own slug
- `apps/dashboard/features/watcher/watcher-stack.test.mjs` — modified: the slug of the stacked plan has the process id
- `apps/dashboard/features/watcher/watcher-hold.test.mjs` — modified: the slug of the live plan has the process id
- `apps/dashboard/features/conductor/watcher-run-resume.test.mjs` — modified: the slug of the live plan has the process id
- `apps/dashboard/features/pr/dashboard-github.test.mjs` — modified: the slug of the live plan has the process id
- `apps/ab-test/test/checks.test.mjs` — modified: the timeout check gets its own test
- `test/run-mark.test.mjs` — new: the guard test
- `apps/dashboard/AGENTS.md` — modified: one rule about run marks in tests
- `changelog.d/20261223-flaky-tests-run-mark.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The `npm test` pattern `test/*.test.mjs` finds the new test file.

## Breaking changes

`CHAIN_SLUG` changes its value. Its users (`grep -rn CHAIN_SLUG test`) are `bootstrap-project-chain`, `-codex-steps`, `-run-base` and `bootstrap-project.test.mjs`; all of them build their texts from the constant, except the one check of step 2. `chainSetup()` is also used by `bootstrap-project-fresh-sessions` and `test-stage-gate-review`, which do not name the slug.

## Steps

1. `test/bootstrap-project-helpers.mjs`: make `CHAIN_SLUG` the template text `20261210-090000-order-notes-p${process.pid}`. Add a comment: the fake claude has this slug in its command line, and the dashboard's live check reads the processes of the whole computer.
2. `test/bootstrap-project-codex-steps.test.mjs`, test "codex chain: implement and test on Codex, both done…": the check of the `Use the pipeline-implement` argument has the old slug in a regular expression. Replace it with two checks on that argument: it includes `.codex/skills/pipeline-implement/SKILL.md`, and it includes `` `Plan: .plans/${PLAN}. Base: develop.` ``. Then run `grep -rn "20261210-090000-order-notes" test apps`: only the constant of step 1 may use the text as the chain slug (a hit in a test with its own plan, such as `test/compact-hooks.test.mjs`, stays). Fix any other hit in the same way; another plan of the sprint can add one.
3. `apps/dashboard/features/watcher/watcher-tickets.test.mjs`, test "engine per step…": change the slug to `20261210-090000-engine-steps`. No process has this slug in a run mark. Step 1 alone removes the collision; this also protects the test from a worktree that still has the old `CHAIN_SLUG`.
4. `apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs`: add the constant `LIVE = 'pr-live-' + process.pid` with a one-line comment. In the tests "the version file is read from the base that is merged" and "a live run waits, and is updated when it stops", use `LIVE` in the helper's run mark, and `'auto/' + LIVE` in place of `auto/pr-b`. Change no other test: after this step no process has `pr-b.md` in a run mark.
5. `apps/dashboard/features/watcher/watcher-stack.test.mjs`: add the constants `ST_B = 'st-b-' + process.pid` and `B_BRANCH = 'auto/' + ST_B`, and use them for each `st-b` and `auto/st-b` of the code, also in object keys, in `auto/st-b^2` and in `report:st-b`. The two regular expressions `no open PR of auto\/st-b on main yet` become an exact text comparison with `B_BRANCH`. Update the comment at the top of the file.
6. `apps/dashboard/features/watcher/watcher-hold.test.mjs`, test "a line with only held items still drops a held item whose plan runs live": use one constant `'holdlive-' + process.pid` for the plan, the calls and the run mark.
7. `apps/dashboard/features/conductor/watcher-run-resume.test.mjs`, test "dash resume: the owner and the conductor at once…": use one constant `LIV = 'liv-' + process.pid` for each `'liv'` and for the run mark (the key in `subs` becomes `[LIV]`). `apps/dashboard/features/pr/dashboard-github.test.mjs`, test "close and merge keep the branch on GitHub…": use one constant `NEXT = 'demo-next-' + process.pid` for the branch, the report file, the report text, the run mark and the two expected notes.
8. `apps/ab-test/test/checks.test.mjs`: take the check `slow` and `minutes: 0.005` out of the test at `:41`, so its four other checks use the default limit; change its title to "a check that cannot start or whose needs fail is not run, and a paths check with no matching change is skipped". Add the test "runChecks: a check that runs longer than the limit is stopped and is not run" with only the check `slow` and `minutes: 0.005`, and the same expected result (`stopped after 0.005 min`).
9. New `test/run-mark.test.mjs` with two tests. First: read every `.mjs` file in `test/`, `apps/*/test/` and `apps/dashboard/features/*/` whose name ends with `.test.mjs` or `-helpers.mjs`, and give no line that has `spawn(` and a run mark with a fixed slug (`skill-auto-pipeline `, then letters, digits, `.`, `_` or `-`, then `.md` and a quote). A comment says what the search does not find (see **Decisions taken for the owner**). The failure text names each file and line, and says to put `process.pid` in the slug. The test also proves its own search: the search finds a made-up bad line, and does not find a line that builds the slug from a constant. Build the made-up lines from parts, so the file does not find itself. Second: `CHAIN_SLUG` ends with `-p` and the process id.
10. `apps/dashboard/AGENTS.md`: after the rule "A server test removes the projects it registers", add one bullet: a test that starts a process with a run mark (`skill-auto-pipeline <slug>.md`) puts `process.pid` in the slug, because `pipelineLive()` reads the processes of the whole computer and a second test run would see the run as live. Example: `S()` in `features/pause-all/pause-all.test.mjs`; `test/run-mark.test.mjs` finds the plain form (`spawn(` and a fixed slug on one line).
11. Run the changed test files through the test line (see **How to verify**), one call after the other: the next call starts after the last one ended (`apps/dashboard/AGENTS.md`, "Run the server test files one at a time"). Each server test file has its own call, because a call with two files can run both at the same time.
12. Add `changelog.d/20261223-flaky-tests-run-mark.yaml` with `/changelog-entry`: `kind: fixed`, `audience: internal`, `scope: tests`.

## Tests

### Unit tests

- `test/run-mark.test.mjs`: no test has `spawn(` and a fixed run mark on one line. It fails when one of steps 4 to 7 is undone. The second test fails when step 1 is undone.
- `checks.test.mjs`: a check that cannot start, a check whose `needs` fails, a check that runs, and a skipped check give their results with no short limit; a check over the limit gives `stopped after 0.005 min`.

### End-to-end tests

- `watcher-tickets.test.mjs`, `watcher-pr-update-a.test.mjs`, `watcher-stack.test.mjs`, `watcher-hold.test.mjs`, `watcher-run-resume.test.mjs`, `dashboard-github.test.mjs`: the same behavior checks as today, with slugs of their own. The tests with a live run still prove that a live run holds the plan.
- The bootstrap chain, Codex step, fresh session and run base tests pass with the new `CHAIN_SLUG`.

### Harness constraints

- The collision needs a second process at the right moment, so a normal run cannot show it. The guard test proves the cause is gone. A green run on an idle computer alone is not a proof.
- The 0.3 s race of #456 needs load too. The proof is the code: no check that must end by itself has a short limit.
- Never start a helper with an old fixed run mark by hand to test this: it makes the tests of other runs on the computer fail.

### AI output

None.

## Browser test

None — no screen, server or page file changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/run-mark.test.mjs apps/ab-test/test/checks.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-tickets.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-hold.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-stack.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/watcher-run-resume.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/pr/dashboard-github.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-codex-steps.test.mjs test/bootstrap-project-chain.test.mjs test/bootstrap-project-fresh-sessions.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-run-base.test.mjs test/bootstrap-project.test.mjs test/test-stage-gate-review.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/sprint/night-1223
```

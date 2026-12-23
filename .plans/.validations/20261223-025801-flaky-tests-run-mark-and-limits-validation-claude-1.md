**Validation round:** 1

## Plan validation: 20261223-025801-flaky-tests-run-mark-and-limits.md

**Verdict:** APPROVE WITH CHANGES

No blocking issue. The causes, the consumers and the steps agree with the code. The changes below are small text changes. This review is by reading only: no test ran.

### Blocking issues

None.

### Non-blocking concerns

- [Verify steps] The guard test of step 9 finds only a slug that is written as fixed text in the run mark, on the same line as `spawn(`. A fixed slug in a constant (`const LIVE = 'pr-b'` and then `'skill-auto-pipeline ' + LIVE + '.md'`), a `spawn(` call over more than one line, and `execFile(` all pass. The `CHAIN_SLUG` case is of this kind: the mark is a template text at `test/bootstrap-project-helpers.mjs:386` with no `spawn(`, which is why the plan needs its second test. So "no test starts a process with a fixed run mark" (Tests, Unit tests) and "It fails when a test file starts a process with a fixed run mark" (Decisions) promise more than the test proves — State the limit in both places, in the comment of the test, and in the `AGENTS.md` bullet of step 10 ("`test/run-mark.test.mjs` checks it").
- [Project rule] Step 11 starts all test calls together, but `apps/dashboard/AGENTS.md:37` says "Run the server test files one at a time", because two runs at the same time make the timing tests fail. Five of the seven calls hold or include server test files, and two of these calls have two server files, which `check-slot.mjs one` can split into parallel parts (`.claude/scripts/check-slot.mjs:1246`) — Run the server test files one after the other, one file per call, or write why the test line replaces the rule here.
- [Parallel plans] Two other plans of the same sprint change the same files, and this plan does not name them. `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:77-79` changes `bootstrap-project-codex-steps.test.mjs`, `bootstrap-project-run-base.test.mjs` and `bootstrap-project-helpers.mjs`. `.plans/20261223-023126-plan-start-defects.md:86-87` changes `watcher-tickets.test.mjs` (another test) and `apps/dashboard/AGENTS.md`. The content does not conflict, but a new test there that writes the old slug as fixed text fails after step 1 — Add one line to Context, and in step 2 search `test/` again for `20261210-090000-order-notes` in the files that use `chainSetup()`.
- [Discrepancy] The base moved on: `origin/sprint/night-1223` is at `b64f981b`, not `44c252fc`. The diff between them touches only plan files, `page/js/shell/scope.js`, `dashboard-scope-mute.test.mjs` and `docs/plans-dashboard.md`, so no claim of the plan is stale — No change is necessary; the run starts from the tip of its own time.
- [Clean-up] After step 1, the slug at `test/bootstrap-project-chain.test.mjs:78` (`${CHAIN_SLUG}-p${process.pid}-${Date.now()}`) has the process id two times. It is harmless — Leave it, or drop the second `-p${process.pid}` and add the file to Affected files.
- [Inference] The #458 mechanism is correct in the code (`apps/dashboard/features/launch/routes.mjs:162-163`: the live check comes before `prUpdateHeld()`). The plan says honestly that nobody saw the helper of another run. Not verified: a log of a process list at the time of a failure would prove it.

### Edge cases the plan should address

- A run mark built from a fixed constant, or a `spawn(` over several lines — the guard test does not see it (see the first concern).
- The launcher tests that stay out: `launchRepo()` starts a fake `claude` with a fixed slug, and the resume guard of the launcher looks at the whole computer too (`pgrep -f`). Two worktrees that run `bootstrap-project-run-base.test.mjs` at the same moment can meet for a short time. The decision to leave them out is acceptable; name this remaining window in it.

### What was checked

- `pipelineLive()` (`apps/dashboard/routes/project-runs.mjs:59-65`) reads the command lines of the whole computer and matches `skill-auto-pipeline <slug>.md`.
- `watcher-tickets.test.mjs:43` and `bootstrap-project-helpers.mjs:102` have the same slug; the fake `claude` gets it at `:386`.
- All fixed run marks in a `spawn(` of `test/` and `apps/`: `watcher-stack` (251, 336, 378), `watcher-hold` (115), `watcher-pr-update-a` (265, 740), `watcher-run-resume` (177), `dashboard-github` (271). The plan covers each one.
- `CHAIN_SLUG` users: as listed. The only other fixed text of it in the chain tests is `bootstrap-project-codex-steps.test.mjs:116` (step 2). The replacement text agrees with `bootstrap-project-run-base.test.mjs:246`.
- The two expressions of step 5 are at `watcher-stack.test.mjs:50` and `:172`; the message comes from `watcher-stack.mjs:199`, so an exact comparison is correct.
- `runChecks()` uses one `minutes` for `needs` and for the command (`apps/ab-test/checks.mjs:85-98`), with the default `CHECK_MINUTES` = 20.
- `18fc23e8` changed the check-slot self-test template, `bootstrap-collect-run.test.mjs` and `watcher-tickets.test.mjs`; the repo copy of the self-test is equal to the template (`cmp`).
- No overlap with `.plans/20261223-023712-failing-tests-on-main.md`: the two plans change different files.
- Lane `fast`: tests and Markdown files do not count in the size, and no affected path matches `riskyPaths` of `.claude/bootstrap.json` (`^AGENTS\.md$` matches only the root file).
- Allow rules: `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`) and `Bash(node .claude/scripts/changelog-validate.mjs*)` (`:53`); no deny rule matches.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected (no runtime file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

```
Update the plan at .plans/20261223-025801-flaky-tests-run-mark-and-limits.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. State the limit of the guard test in Decisions, step 9, step 10 and Tests: it finds only a slug written as fixed text in the run mark on the same line as spawn(; a fixed slug in a constant is not found, so CHAIN_SLUG has its own test (evidence: test/bootstrap-project-helpers.mjs:386)
2. In step 11 and How to verify, run the server test files one after the other, one file per call, or say why the test line replaces the rule (evidence: apps/dashboard/AGENTS.md:37)
3. In Context, name the two other sprint plans that change the same files, and in step 2 search the chainSetup() test files again for the old slug as fixed text (evidence: .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:77-79, .plans/20261223-023126-plan-start-defects.md:86-87)

ADD THESE EDGE CASES:
- In the decision about the launcher tests, name the remaining short window: two worktrees that run bootstrap-project-run-base.test.mjs at the same moment.

Do not change anything the validation did not flag.
```

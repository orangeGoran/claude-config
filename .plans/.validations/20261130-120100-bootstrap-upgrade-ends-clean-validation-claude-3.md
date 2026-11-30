**Validation round:** 3

## Plan validation: 20261130-120100-bootstrap-upgrade-ends-clean.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The cut-down plan (only the lint and type-check gate) has a sound step order, and the code supports it. Two blocking gaps remain. First, the `Waits for` line can never become true, so the plan never starts by itself. Second, the template sections from rounds 1 and 2 are still missing. The other findings are small and specific.

### Rounds 1-2 blocking points: status

- R2-1, R2-2 (CONFIG saving, the reverse map) and R2-4 (the `--adopt-config` tests): **answered** by moving the CONFIG saving to Out of scope (plan:60).
- R2-3 / R1-7 (missing template sections): **not answered** (blocking 2).
- R1-3, R1-4 (commands only from `ctx.params`; never `lint`): **answered** (plan:21-22).
- R2 should-fix items: answered: `<file>` is skipped and no shell is used (plan:21,23), only `checks` is a new step (plan:24), the install comes after the session (plan:24), the worktree path is replaced (plan:26), the fake pnpm uses a marker (plan:48), and the retry reuses the body (plan:42). Not answered: the time budget (non-blocking below).

### Blocking issues

- [Scope / go] The `Waits for` condition can never be true. — plan:5 `claude-config plan 20261130-120200-bootstrap-e2e-template-updates merged`. `apps/dashboard/server.mjs:2384-2391`: the dashboard looks for the PR on the plan's `- **Branch**:` branch, else on `auto/<slug>`. The plan that it waits for has no Branch line (worktree `bootstrap-e2e-template-updates/.plans/done/20261130-120200-bootstrap-e2e-template-updates.md:3-4` has only Base and Parent), and its work is on the branch `feat/bootstrap-e2e-template-updates` (`git branch -a`), not on `auto/20261130-120200-…`. — Until that plan reaches main, the line gives "unknown plan" (`server.mjs:2390`, `fix: true`, so the owner gets a notification). After the merge, `found` is true but no PR is on `auto/<slug>`, so `met` stays false for ever, and the plan never starts. — Fix: write `- **Waits for**: claude-config PR #<n> merged` with the number of the PR for `feat/bootstrap-e2e-template-updates`, or add `- **Branch**: feat/bootstrap-e2e-template-updates` to that plan before it merges. (This review did not query GitHub, so the PR number is not verified.)

- [Template gaps] Contracts, Reference implementation, Affected files, Wiring & registration, Breaking changes, Harness constraints (under Tests) and Browser test are still missing. — plan:1-62 has only Goal, Context, Decisions, Hard rules, Steps, Tests, How to verify and Out of scope. — The implementer then has no single place for these items: the pattern (`installDeps()` at `upgrade-run.mjs:434-442` for `repoChecks()`: argv split, `run()` with `timeout`, the ENOENT case), the files (`upgrade-run.mjs`, `test/bootstrap-upgrade-run.test.mjs`, `references/contracts.md:144`, `docs/plans-dashboard.md:313`, `changelog.d/`), the breaking changes (the new `installDeps()` position, the `step` list in `contracts.md:144`, the two pnpm count tests at `test/bootstrap-upgrade-run.test.mjs:680` and `:726`) and the harness (fake `claude`/`gh`/`pnpm` in `FAKE_DIR`, no network). — Fix: add each section, and write "None" with a reason where a section does not apply (Contracts: "none, no shared contract source"; Wiring: "No new wiring: a function in upgrade-run.mjs"; Browser test: "None, no screen change; the chip shows `step checks` through `app.js:3795,3806` with no code change").

### Non-blocking concerns

- [Discrepancy] Context (plan:16) and Step 2 (plan:40) name `upgrade()`. The steps are in `upgradeInWorktree()` (`upgrade-run.mjs:445-550`). `upgrade()` (`:553`) does the prepare and retry part. Name the right function.
- [Order] Decision "Order" (plan:24) does not place `verifyFailed()` before the apply (`upgrade-run.mjs:496-497`). Write the full sequence: session → `checkDecisions()` → `installDeps()` → `verifyFailed()` before → `repoChecks()` before → apply → `verifyFailed()` after (throws) → `repoChecks()` after → `git add` → "nothing to commit" exit → `prBody()` → commit.
- [Wasted run time] The "nothing to commit" exit (`upgrade-run.mjs:519-525`) now comes after the install and 4 check runs. For a run where the apply writes only `bootstrap.json` (`todo` empty, `saved !== hash`, `:461`), skip `repoChecks()` when `list` and `merged` are empty: no template file changed, so no check can newly fail.
- [Gate gap] "Only a new failure counts" (plan:25) misses the 2026-11-29 case when the base lint already had one error: 1 error before, 17 after, so the check is "already failing" and no ❌ section shows. This goes against the owner's "no second hand" (plan:15). Show the after-tail of an already-failing check in a folded block, or compare the error lines (with the worktree path replaced) and treat new lines as "fails more".
- [Edge] No install (empty `installCmd` or no manifest, `upgrade-run.mjs:437`): `pnpm lint:check` then fails before and after (no `node_modules`) and is only "already failing". Say so in Verify ("the install did not run"). A check tool that is not on PATH (`status === null`, ENOENT, as at `:440`): name it "could not start", not as a lint failure.
- [Edge] Timeout: `spawnSync` with `timeout` kills only the direct child (pnpm), so the eslint or tsc grandchild can keep running. `installDeps()` has the same problem today. Name the env variable for the short test limit (for example `BOOTSTRAP_CHECK_TIMEOUT_MS`), and say that only the tests use it.
- [Redaction] Replace both `wt` and `realpathSync(wt)` in the tail, and also `os.homedir()` (pnpm store paths, global tool paths), before `redactText()` (`upgrade-run.mjs:68-73` removes no local paths).
- [Time budget] Session 45 min (`:45`) + install 20 min (`:426`) + 4 × 10 min checks + 2 verify runs is about 105 min. The dashboard treats a live run as stale after 2 h (`server.mjs:1122,1195`) and lets a second run start. Name the sum, or keep the total check time at 10 min for each pass.
- [PR body] A new failure adds no checkbox, so the TLDR can still say "No question for you." (`upgrade-run.mjs:372-374`). Add one item under "Other checks" ("`pnpm lint:check` fails after the upgrade: fix it on this branch before the merge?"), so `nQ` counts it.
- [Tests] The marker for "after the apply": `changed` files exist before the apply too. Name a file with status `new` in the fixture, or a line that only the stage content has. The fake pnpm writes `.husky/_/h.sh` on every call (`test:103-104`). That is harmless, but `fail-install` (`:102`) also makes `lint:check` fail. Keep the install-failure tests at step `install` (`:696`, `:713`).

### Edge cases the plan should address

- A check that times out before the apply: it counts as already failing, not as passed.
- `lintCheck` equal to `typecheck` (one script for both): run it once, or name it twice in Verify. Say which.
- A retry after a push failure: the saved body keeps the ❌ section, and no check runs again (plan:42; `upgrade-run.mjs:611-627` never reaches `upgradeInWorktree()`, so this holds).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (`upgrade()` vs `upgradeInWorktree()`; the Waits-for plan has no Branch line)
- [ ] Reference implementation mirrored, deviations justified (no section)
- [ ] Breaking changes for changed symbols listed (consumer search done: `installDeps`/`prBody` only in `upgrade-run.mjs` and its test; the step list in `contracts.md:144`; no section)
- [ ] Wiring & registration matches the code (no section; no new wiring is needed)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope fine, parent item b at the parent plan:44; the go line cannot fire)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint; N/A)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (home path redaction suggested)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (`contracts.md:144`, `docs/plans-dashboard.md:313`)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-120100-bootstrap-upgrade-ends-clean.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix the Waits for line: the dashboard looks for the PR on the plan's Branch line or on auto/<slug>, and the e2e plan has no Branch line while its work is on feat/bootstrap-e2e-template-updates, so the condition is never true. Use "claude-config PR #<n> merged" with that PR's number, or add "- **Branch**: feat/bootstrap-e2e-template-updates" to the e2e plan before it merges. (evidence: apps/dashboard/server.mjs:2384-2391; e2e plan header lines 3-4 in the bootstrap-e2e-template-updates worktree)
2. Add the missing sections: Contracts ("none"), Reference implementation (installDeps() at upgrade-run.mjs:434-442 for repoChecks()), Affected files (upgrade-run.mjs, test/bootstrap-upgrade-run.test.mjs, references/contracts.md:144, docs/plans-dashboard.md:313, changelog.d/), Wiring & registration ("No new wiring"), Breaking changes (the installDeps() position, the step list, the pnpm count tests at test/bootstrap-upgrade-run.test.mjs:680 and :726), Harness constraints under Tests (fake claude/gh/pnpm in FAKE_DIR, no network), Browser test ("None, no screen change"). (evidence: plan lines 1-62)

SHOULD FIX:
1. Name upgradeInWorktree(), not upgrade(), in Context and Step 2. (evidence: upgrade-run.mjs:445, 553)
2. Write the full step order, with verifyFailed() before the apply and the "nothing to commit" exit after the checks. (evidence: upgrade-run.mjs:496-525)
3. Skip repoChecks() when the apply writes no template file (list and merged are empty). (evidence: upgrade-run.mjs:461, 519)
4. Show the after-tail of an already-failing check in a folded block (or compare the error lines), so that "1 error before, 17 after" is visible. (evidence: plan:9, 15, 25)
5. Say what Verify shows when the install did not run, and name a check tool that is not on PATH as "could not start". (evidence: upgrade-run.mjs:437, 440)
6. Name the test-only env variable for the check timeout. (evidence: plan:51)
7. Replace realpathSync(wt) and os.homedir() too in the tail. (evidence: upgrade-run.mjs:68-73)
8. Name the time budget against the dashboard's 2-hour stale limit. (evidence: upgrade-run.mjs:45, 426; apps/dashboard/server.mjs:1122, 1195)
9. Add a checkbox for a new failure, so the TLDR does not say "No question for you". (evidence: upgrade-run.mjs:372-374)
10. Name the marker file: a file with status new, because changed files exist before the apply. (evidence: test/bootstrap-upgrade-run.test.mjs:98-105)

ADD THESE EDGE CASES:
- a check that times out before the apply counts as already failing
- lintCheck equal to typecheck: run once or name twice, say which
- a retry after a push failure keeps the saved ❌ section and runs no check

Do not change anything the validation did not flag.
```

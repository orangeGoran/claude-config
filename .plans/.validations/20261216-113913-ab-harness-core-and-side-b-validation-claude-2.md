**Validation round:** 2

## Plan validation: 20261216-113913-ab-harness-core-and-side-b.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes landed: the fresh-reading quota rule, the env allowlist, `planLeaks()` slugs without `.md`, the all-or-nothing `prepare`, the lock, `GIT_OPTS`, `deps` injection and the changelog check are all in the plan. Three new blocking problems remain. Each one would make the metrics or the judge results wrong, but none needs a full rework.

References I checked and found correct:
- `quotaHold({ windows, limitPct, now, maxAgeMs })` at `apps/dashboard/core/launch-gate.mjs:33`.
- `codexNearWindow(usage, now, limitPct)` and `CODEX_NEAR_PCT = 90` at `apps/dashboard/engines.mjs:58` and `:33`.
- `QUOTA_MAX_AGE_MS = 2 h` at `apps/dashboard/features/launch/quota-guard.mjs:12`.
- The `/api/usage` shape `{ claude: { windows, apiAt }, codex: { windows, plan }, hold, codexHold, quotaPct }` at `apps/dashboard/routes/usage.mjs:128-135`. Windows are `{ name, pct, resetsAt, at, reset? }` (`:30`, `:35-37`).
- The run-usage exports at `.claude/scripts/run-usage.mjs:62,103,176,290,467`.
- `poolDirOf` at `.claude/scripts/check-slot.mjs:177`, `KILL_WAIT_MS` at `:181`, and the ticket file fields `ticket-<12 digits>.lock` with `state`, `cores`, `root` at `:119-121`.
- `test-cost.mjs` detached spawn and group kill at `scripts/test-cost.mjs:259,267`, and `folder()` at `test/test-cost.test.mjs:22`.
- PR #335 = merge commit `1074ac48` with first parent `6d37c86a`. Its `--no-renames` list has D/A for the plan, no `.claude/` path and three test files.
- All "How to verify" commands have allow rules (`.claude/settings.json:25,38,49`) and match no deny rule.

### Blocking issues

- [Wrong data / judge] `stripAgentConfig()` removes all of `.claude/`, but in this repo `.claude/scripts/` is product code that the app imports. — Evidence:
  - The plan removes the whole folder: plan line 108 (`removes .claude/, .codex/ and every CLAUDE.md`) and the Goal line 13.
  - `apps/dashboard/features/insights/ledger.mjs:23` imports `../../../../.claude/scripts/run-usage.mjs`.
  - `apps/dashboard/features/index.mjs:11` imports `insights/routes.mjs`, which imports `ledger.mjs`.
  - The hidden test of PR #335, `apps/dashboard/features/test-workers/routes-test-workers.test.mjs:11`, imports `../index.mjs`.
  - `apps/test-worker/worker.mjs:685` spawns `.claude/scripts/check-slot.mjs`.
  - About 25 files in `test/` read `.claude/scripts/`.

  Why it breaks: in B's tree, the dashboard server and every test that loads `features/index.mjs` fail at import. So B cannot run the repo's tests during its run. Plan 3 runs the hidden tests on B's result commit, which also has no `.claude/scripts/`. For ticket #311 the hidden `routes-test-workers.test.mjs` then fails for B by construction, and the A/B comparison shows a false quality gap. Also, `load.tickets` for B is always 0 because `check-slot.mjs` is gone.

  Fix: strip only the files that Claude Code and Codex load by themselves: `.claude/settings.json`, `.claude/settings.local.json`, `.claude/skills/`, `.claude/agents/`, `.claude/commands/`, `.codex/` and every `CLAUDE.md`. Keep `.claude/scripts/` and `.claude/bootstrap.json`. Without `settings.json`, no hook runs. Name the kept paths in the decision, in `stripAgentConfig()` and in the tests. In the unit test, assert that `.claude/scripts/` stays and `.claude/settings.json` is gone. Update the parent decision "How B is isolated" (parent line 18) in the same way.

- [Wrong data / leak scan] `leakNeedles()` flags B's own normal tool inputs. — Evidence:
  - The needles are listed at plan line 117 (`../..`, `runs/a-`, `runs/b-`), and line 118 scans "each tool input (JSON text)".
  - B's cwd is `<sandbox>/runs/b-<n>/tree` (plan line 107). Claude Code's Read, Edit and Write tools always take an absolute `file_path`, so every file call of B holds `runs/b-<n>/`.
  - Relative imports with `../..` are normal in this repo, for example `ledger.mjs:23` (`'../../../../.claude/scripts/run-usage.mjs'`), so any Write or Edit of such a file matches.

  Why it breaks: every real B run gets `leak.suspect: true` with 20 lines of noise. The flag then carries no information, and plan 4 would drop or flag every run. The unit test (plan line 146) passes only because its log has no own-path input.

  Fix:
  - Make the run folder needles "every run folder except the own one". Either strip the own `<sandbox>/runs/<side>-<n>/` prefix before the match, or list `runs/a-` plus `runs/b-<k>` for each k ≠ n.
  - Match `../..` only in a Bash `command` and in the path fields of Read, Glob and Grep (`file_path`, `path`, `pattern`), not in Edit or Write content. Better: resolve the path against the cwd and flag it only when it leaves the tree.
  - Add tests: a Read of `<own tree>/apps/x.mjs` → `suspect: false`, and a Write whose content holds `import '../../core/x.mjs'` → `suspect: false`.

- [Wrong data / isolation] All runs of a ticket share one git object store, so a later run can read the result of an earlier run. — Evidence:
  - `addRun()` makes each run a `git worktree add` of the shared `<dir>/repo` (plan line 107).
  - `commitResult()` commits each result on `ab/<ticket>/<side>-<n>` in that repo (plan line 109).
  - Parent plan Plans item 4 runs B, then A on the same sandbox, and the parent run count decision allows a second run per side.

  Why it breaks: `git log --all`, `git branch -a` or `git show ab/311/b-1` in run b-2 (or in A's run in plan 2) shows the earlier result diff. None of these commands holds a leak needle, so the scan does not see it. This breaks the parent decision that "neither side can find the merged PR, its commits or later code", in a form that is worse: a finished solution to the same ticket.

  Fix: give each run its own clone that holds only the base commit, for example `git clone --single-branch --branch main <dir>/origin.git <run>/tree`, and fetch the result ref back into `<dir>/repo` (or keep it in the run clone) after the run. Another option is to add `ab/` ref names and `--all` to the needles, but the clone closes the hole by construction. Add a test: after run b-1 has committed, run b-2's tree shows no `ab/` ref (`git for-each-ref` is empty except `main`).

### Non-blocking concerns

- [Leak rule scope / owner decision] `planLeaks()` covers only the `.plans/` files that the PR touches. Untouched plans that describe the solution stay in the sandbox. — Evidence:
  - In base `1074ac48^1`, `.plans/20261213-231135-test-workers-parent.md:33` holds the full #311 design: 202 `queued`, the oldest queued part goes to the first worker with free cores, and the 60 s drop. PR #335 does not change this file.
  - `.plans/done/20261215-143707-test-workers-lost-first-job.md:38` and two `-lost-first-job-validation-claude-*.md` files also describe #311.
  - The parent's Reason (parent line 17) is "those plans are the real solution in words".

  Suggestion: decide and record it in the parent plan. Option 1: these plans existed before the work, so they count as fair context (A's real run had them too). Option 2: they count as a leak. Then also remove or flag the files whose text names the moved plan's slug or `#<ticket>`, and record the removed list in `ticket.json`.
- [Quota] The plan stops a running B on any missing quota reading (plan line 132: "a hold or a missing reading stops the group"). The parent stops a running run only at or above the limit (parent line 21), and refuses only a start without a reading. An `npm run restart` of the dashboard during a 3 h run would kill that run. Suggestion: stop on a hold, or after 2 missing readings in a row. Keep "no reading → no start" for the check before the run.
- [Exit codes] Plan line 133 names 0, 1, 2, 3 and 130/143, but does not say what `stopped: time` and a mid-run `stopped: quota` exit with. Suggestion: give `stopped: quota` 3 and `stopped: time` 1 (or a new code), and assert both in `ab-command.test.mjs`.
- [Git hooks] `GIT_OPTS` covers only the commit commands (plan line 99). `git push origin main` (line 104) runs a global `pre-push` hook, and `git worktree add` (line 107) runs `post-checkout`. Suggestion: put `-c core.hooksPath=/dev/null` before every git command of the harness that changes a repo.
- [Test safety] The `failed: spawn ENOENT` e2e case (plan line 152) uses "a `PATH` with no `claude`". If that PATH still holds `/opt/homebrew/bin`, `/usr/local/bin` or `~/.local/bin`, the real `claude` can start, which breaks the Harness constraints (line 156). Suggestion: pass an absolute path that does not exist as `claude` (the `runB({ claude })` option, through `deps`), or set PATH to `/usr/bin:/bin` exactly.
- [Test isolation] `quotaCheck()` reads `process.env.DASH_PORT` (plan line 96), not the `env` that `main()` gets. The e2e quota case then depends on how the port reaches it, and it can read the real dashboard on 4899. Also, `quotaCheck({ ... })` needs a `= {}` default. Suggestion: `ab.mjs` passes `port` from its `env`, and the e2e sets it to the `usageServer()` port.
- [Test gap] The e2e asserts that "its cwd had no `.claude/` and no `CLAUDE.md`" (line 152), but the fake `claude` of `fakeBin()` (line 134) writes only `env` output. Suggestion: the fake also writes `ls -a` of its cwd (and `ls .claude` after the B1 fix) into `$HOME/seen.txt`.
- [Wiring / pattern] `sampler.mjs` imports `.claude/scripts/check-slot.mjs` (line 124), but Wiring (line 88) names only three imports. `check-slot.mjs` already exports `lineTickets(dir, staleMs)` (`:646`), which reads and checks the ticket files. Suggestion: list the import and reuse `lineTickets()` instead of a second parser. A ticket's `root` is `git rev-parse --show-toplevel` (`check-slot.mjs:1082`), which is a real path, so compare it with `realpathSync(sandbox)`.
- [Status] The status rule (lines 33 and 133) shows every run without `metrics.json` as `running` while the sandbox lock's PID is alive. A lost b-1 then shows `running` while b-2 runs. The rule also checks the PID only, not the start time. Suggestion: write `run: "b-2"` into the lock, and compare `start` as `check-slot.mjs` `sameProcess()` (`:365`) does.
- [Parent consistency] Parent Plans item 1 (parent line 28) still says "hidden test stash". The parent prompt rule (line 19) still counts a command by its first word only, while the plan counts each compound command as a prompt (plan line 115). Suggestion: update the two parent lines.
- [Harness crash] When the harness gets SIGKILL, the detached `claude` group keeps running, the lock becomes stale, and `cleanup` then removes the tree under a live process. Suggestion: write the child pgid into the lock or the run folder. `cleanup` then refuses (or stops that group by its pgid) while the group is alive (`groupAlive()` pattern, `check-slot.mjs:382`).

### Edge cases the plan should address

- The issue body names the PR number, the plan slug or the solution. The leak scan sees only tool inputs, not the prompt. `prepare` should warn (or refuse) when the title or body holds `#<pr>`, `pull/<pr>` or the moved plan slug.
- A hidden test imports a helper file that the PR added and that does not match `TEST_PATH` (for example `features/x/x-helpers.mjs`). That is plan 3's concern, but `prepare` can record such added non-test files that a hidden test imports.
- `run-b --ticket <n>` with no sandbox for `<n>` → exit 2 with "no sandbox: run prepare first". Add this to the e2e.
- A second `run-b` on the same ticket while one runs → "sandbox busy" exit 2. This is covered by the lock unit test, but not at command level.
- `status` with no sandbox at all, and `status --ticket <n>` for an unknown ticket.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; no existing symbol changes)
- [ ] Wiring & registration matches the code (the `check-slot.mjs` import is missing from Wiring)
- [ ] Scope stays inside the goal; no open decision is taken silently (the leak rule scope for untouched plans needs a recorded choice)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261216-113913-ab-harness-core-and-side-b.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change stripAgentConfig() and the decision text so they remove only what Claude Code and Codex load by themselves: .claude/settings.json, .claude/settings.local.json, .claude/skills/, .claude/agents/, .claude/commands/, .codex/ and every CLAUDE.md. Keep .claude/scripts/ and .claude/bootstrap.json: the app imports them (ledger.mjs:23 imports .claude/scripts/run-usage.mjs, features/index.mjs:11 loads it, and the #311 hidden test routes-test-workers.test.mjs:11 imports features/index.mjs). Add a unit test that .claude/scripts/ stays and .claude/settings.json is gone. Update parent decision "How B is isolated" the same way. (evidence: plan line 108; apps/dashboard/features/insights/ledger.mjs:23; apps/dashboard/features/index.mjs:11; apps/dashboard/features/test-workers/routes-test-workers.test.mjs:11)
2. Fix leakNeedles()/leakScan() so B's own run folder never matches: drop the own <sandbox>/runs/<side>-<n>/ prefix (or list only the other run folders). Match ../.. only in Bash commands and the path fields of Read/Glob/Grep, not in Edit/Write content, or resolve it and flag it only when it leaves the tree. Add tests: a Read of an absolute path in the own tree → suspect false; a Write with content "import '../../core/x.mjs'" → suspect false. (evidence: plan lines 117-118; Claude Code file tools take absolute paths; ledger.mjs:23 shows ../.. imports)
3. Give each run its own git clone with only the base commit (for example git clone --single-branch --branch main <dir>/origin.git <run>/tree) instead of a worktree of the shared <dir>/repo, so git log --all in a later run cannot show an earlier run's ab/<ticket>/<side>-<n> result. Say how the result ref is kept for plan 3. Add a test that run b-2's tree has no ab/ ref after b-1 committed. (evidence: plan lines 107, 109)

SHOULD FIX:
1. Record in the parent plan whether untouched .plans/ files that describe the ticket (in base 1074ac48^1: .plans/20261213-231135-test-workers-parent.md:33 holds the #311 design) are fair context or a leak. If they are a leak, extend planLeaks() to files whose text names the moved plan slug or #<ticket>. (evidence: parent line 17; git grep in 1074ac48^1)
2. Stop a running B only on a quota hold, or after 2 missing readings in a row, not on one failed fetch. Keep "no reading → no start". (evidence: plan line 132 vs parent line 21)
3. Name the exit codes of stopped: time and of a mid-run stopped: quota, and assert them in ab-command.test.mjs. (evidence: plan line 133)
4. Put -c core.hooksPath=/dev/null before every git command that changes a repo (push, worktree add or clone), not only commits. (evidence: plan lines 99, 104, 107)
5. In the ENOENT e2e case, pass an absolute claude path that does not exist (runB claude option through deps), or PATH=/usr/bin:/bin exactly, so the real claude can never start. (evidence: plan lines 152, 156)
6. Let quotaCheck() get its port from the env that main() gets (default {} for its argument). Make the e2e set it to the usageServer() port. (evidence: plan line 96)
7. Make the fake claude also write `ls -a` of its cwd into $HOME/seen.txt, so the e2e can assert the stripped tree. (evidence: plan lines 134, 152)
8. List the .claude/scripts/check-slot.mjs import in Wiring, reuse lineTickets() (check-slot.mjs:646) and compare ticket roots with realpathSync(sandbox). (evidence: plan lines 88, 124; check-slot.mjs:1082)
9. Write the run name and the child pgid into the lock. status then marks only that run as running, checks the start time as sameProcess() does, and cleanup refuses while the run's process group is alive. (evidence: plan lines 33, 110, 133; check-slot.mjs:365, 382)
10. Update parent Plans item 1 ("hidden test stash") and the parent prompt rule to match the plan. (evidence: parent lines 19, 28)

ADD THESE EDGE CASES:
- The issue title or body names #<pr>, pull/<pr> or the moved plan slug: prepare warns or refuses.
- A hidden test imports a non-test file that the PR added: record it for plan 3.
- run-b for a ticket with no sandbox → exit 2 "no sandbox: run prepare first".
- A second run-b on the same ticket while one runs → exit 2 "sandbox busy" at command level.
- status with no sandbox, and status --ticket <n> for an unknown ticket.

Do not change anything the validation did not flag.
```

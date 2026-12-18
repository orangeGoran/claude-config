**Validation round:** 2

## Plan validation: 20261218-140959-test-tmp-outside-repo.md

**Verdict:** APPROVE WITH CHANGES

The root cause holds against the repo and the run log. All round-1 fixes are in the plan and match the code. No blocking issue was found. The open points are a brittle assertion that depends on the Node version, a strict reading of the restart rule, and small text errors.

### Blocking issues

None.

### Non-blocking concerns

- [Edge cases / Tests] The "#322 chain" unit case asserts that stderr contains `require is not defined`. That text comes from Node 22+/24, where Node loads an extensionless file below `"type": "module"` as an ES module. Older Node versions that the repo still supports (AGENTS.md: "Node.js 18+", `npm test` needs 20.11+) can fail in another way (for example `ERR_UNKNOWN_FILE_EXTENSION`), and a Linux test worker can run another Node version. — plan line 144; AGENTS.md Commands ("Node.js 18+ … Node 20.11+") — Assert a non-zero exit and match `/require is not defined|ERR_UNKNOWN_FILE_EXTENSION/`, or name the Node version that the case needs.
- [Restart after dashboard changes] The plan says "No restart is needed" (line 51). The hard rule names every change below `apps/dashboard/features/`, and `watcher-helpers.mjs`, `conductor-helpers.mjs`, `watcher-tick.test.mjs`, `conductor-conductor-restarts.test.mjs` and `dashboard-chat.test.mjs` are all below it. A restart costs nothing, so this is not harmful. But the run's rule audit can flag the missing Open item. — AGENTS.md hard rule 1; plan line 51 — Keep the reason (the server imports none of these files), and add that the run report still lists `npm run restart` under Open items, as the rule says for a worktree run.
- [Discrepancies] Context line 27 names `test/dashboard-helpers.mjs`. The file is `apps/dashboard/test/dashboard-helpers.mjs` (the Affected files and Wiring use the right path). — plan line 27; `apps/dashboard/test/dashboard-helpers.mjs:277` — Fix the path.
- [Discrepancies] Line 37 says the plan does not change the #322 files from PR #318. `dashboard-app-build.test.mjs` uses `setup()` of `apps/dashboard/test/dashboard-helpers.mjs`, which step 5 changes, so the guard covers that file too. — `apps/dashboard/test/dashboard-app-build.test.mjs` imports the helpers; plan line 37 — Say that `dashboard-app-build.test.mjs` gets the guard through `setup()`.
- [Estimates vs measurements] The header says `Lane: full (R1 size: 25 files, limit 4)`, but Affected files lists 16 paths. No command in the plan shows where 25 comes from. — plan line 6; `.claude/scripts/lane-check.mjs:331` — Run `node .claude/scripts/lane-check.mjs plan <plan>` again and copy its line, or say which count it is.
- [Tests] Step 7 does not say where the two new asserts go in the long test at `conductor-conductor-restarts.test.mjs:36-67`. Put them right after line 49, before the `askBefore` comparison at line 54. A ticked non-holder must not change `w.ask()` (this is expected, but a fixed place makes the test easier to read). — `apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs:49-54` — Say "directly after the `ran === false` assertion".
- [Size] `watcher-helpers.mjs` has 772 lines (`wc -l`). The plan adds about 10, so the file stays under the "about 800 lines" rule of `apps/dashboard/AGENTS.md`, but it is close. — `wc -l` output — No action. The next helper addition will need a split.

### Edge cases the plan should address

- A stray `package.json` or `.git` directly in the system temp folder, or a `TMPDIR` below a home folder that is a dotfiles git repo. — With such a folder, `testTmpDir()` refuses every server test, also when the fakes would run. The error text should name the found folder and marker (step 1 does this), so the owner can see the cause at once. One sentence in Harness constraints would make this a known behaviour.
- Two test files that call `testTmpDir()` at the same time. — `mkdtempSync` gives unique names, so this is safe. No change needed; it is listed only for completeness of the review.

### Verified against the repo

- Root cause chain: `.plans/auto-runs/20261217-234828-plan-lanes-app-roots-codex-test.out:2160` (TMPDIR inside the worktree), `:8335-8338` (`…/.pipeline-test-tmp/plans-watch-test-8W0g7s/bin/gh:2`), `:4247` (conductor first-tick timeout), `:12501-12506` (test-cost case); `apps/dashboard/features/watcher/fake-gh.mjs:39` (`require`); `package.json:5` (`"type": "module"`); `.codex/skills/pipeline-test/SKILL.md:52` and the template line 52 (the Limits that made Codex move TMPDIR).
- `watcher-helpers.mjs`: `before()` at 224-243 (`realpathSync(mkdtempSync(...'plans-watch-test-'))` at 225, `await tick()` at 242), `restartMain()` at 218-222, `settle()` at 128-138, `after()` at 245-253 (`path.join(home, …)` with no guard at 250), `until()` at 109-117 (it catches a thrown `tick()` assert), export list at 772.
- `conductor-helpers.mjs`: own `until()` 239, `tick()` 250, `settle()` 258-268, `restartMain(ready)` 277-282, `before()` 492-506, `after()` 508-518 (safe with empty `servers`/`homes`), export list 607; it does not import watcher-helpers.
- `server.mjs:403` gives `{ tick, ran: holdsLock() }`, so `holdLock()` on `(await tick(p)).ran` is right.
- `watcher-tick.test.mjs`: the test at 112-120 (second server, `ran` false at 118) and the test at 122-133 (the regex at 131); the "no timer sleeps" check at 135-143 is not affected by `holdLock()`.
- `conductor-conductor-restarts.test.mjs:49` asserts `ran === false` on p2.
- `dashboard-chat.test.mjs:130-132` (the context wait) and `chat-session.mjs:115-122` (`{ used, max: saved.max || 0 }` fallback). Step 8 fixes the race.
- Step 5 targets: `apps/dashboard/test/dashboard-helpers.mjs:277`, `apps/scout/test/scout.test.mjs:209`, `test/bootstrap-collect-run.test.mjs:114`, `test/bootstrap-upgrade-run.test.mjs:140` and `:1015` (the check.js case "repoChecks does not wait for a process that left the group and holds the output pipe"). Sweep: the other files that use `require(` run it with `-e` (CommonJS by default: `teardown.test.mjs:103`, `test-cost.test.mjs:410`, `branch-suite.test.mjs`) or as a `.cjs` file (`watcher-ask-po.test.mjs:52`, `FAKE_UPGRADE` → `fake-upgrade.cjs`), so they are safe. `routes-gh-lists.test.mjs` and `bootstrap-project-stacked-base.test.mjs` write shell fakes.
- `restartMain()` callers (watcher-questions, watcher-waits, watcher-notifications, watcher-launch-queue, watcher-merge-back, and the conductor lead and restart tests) stop their second servers in the main HOME before the restart (for example `watcher-launch-queue.test.mjs:478` before `:488`). `holdLock()` therefore passes on the normal path.
- Templates: the "The two exceptions:" sentence (pipeline-test line 52) and the "The one exception:" sentence (pipeline-implement line 51) exist. The assertions at `test/bootstrap-project-codex-steps.test.mjs:348-351` stay true when the plan adds a new sentence. The test name at line 335 matches step 10, and `text` and `p` are in scope (line 339).
- `.codex/` stays out of the run (`PROTECTED` in `codex-step.mjs`). No repo test compares this repo's `.codex/` copies with the templates (`test-line-guard.test.mjs:124-126` reads only other sentences).
- `apps/dashboard/test/features.test.mjs:228-252` checks only imports of feature files from outside a feature. An import of `test/test-tmp.mjs` from a feature file is not such an import.
- `npm test` glob (`package.json:10`) matches `test/test-tmp.test.mjs` and not `test/test-tmp.mjs`.
- `apps/dashboard/AGENTS.md` has the rule "A server test tears down with `test/teardown.mjs`." (step 11 anchor).
- Merge overlap: `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md` changes other sentences of the same template (its step 11), as the plan says.
- How to verify: each line is a `check-slot.mjs one|full` row. `.claude/settings.json:38` allows `Bash(node .claude/scripts/check-slot.mjs *)` (also in `RUN_EXTRA_ALLOW`, `auto-pipeline.sh:82`), and no deny rule matches. Each line can fail (the new cases fail without the change).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the Context path `test/dashboard-helpers.mjs`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `ticks asked` matched only in `watcher-tick.test.mjs:131`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [ ] Restart after dashboard changes respected (strict reading: the run report should list the restart under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261218-140959-test-tmp-outside-repo.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In the "#322 chain" unit case, do not depend on the exact Node error text: assert a non-zero exit and match stderr with /require is not defined|ERR_UNKNOWN_FILE_EXTENSION/, or name the Node version that the case needs (evidence: plan line 144; AGENTS.md Commands "Node.js 18+ ... Node 20.11+").
2. In Hard rules, keep the reason that the server imports none of the changed files, and add that the run report still lists `npm run restart` under Open items, because the changed files are below apps/dashboard/features/ (evidence: AGENTS.md hard rule "Restart after dashboard changes"; plan line 51).
3. Fix the Context path `test/dashboard-helpers.mjs` to `apps/dashboard/test/dashboard-helpers.mjs` (evidence: plan line 27; apps/dashboard/test/dashboard-helpers.mjs:277).
4. In Context, say that dashboard-app-build.test.mjs gets the guard through setup() of apps/dashboard/test/dashboard-helpers.mjs (evidence: plan line 37).
5. Recompute the Lane line with `node .claude/scripts/lane-check.mjs plan <plan>` and copy its output (Affected files lists 16 paths, not 25) (evidence: plan line 6).
6. In step 7, place the two new asserts directly after the `(await tick(p2)).ran === false` assertion at line 49 (evidence: apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs:49-54).

ADD THESE EDGE CASES:
- A stray package.json or .git directly in the system temp folder, or a TMPDIR below a home folder that is a git repo: testTmpDir() refuses every server test, and its error names the found folder and marker (one line in Harness constraints).

Do not change anything the validation did not flag.
```

**Validation round:** 1

## Plan validation: 20261218-140959-test-tmp-outside-repo.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The root-cause chain is right and the run log backs it up. Codex set `TMPDIR` inside the worktree. The repo's `"type": "module"` then made Node load the extensionless fake `gh` as an ES module, so `require` failed. No PR list was written, and each `seen()` waited 60 s. Every path, symbol, line and import path checks out. Nothing blocks. There are six should-fix items: a wrong "no fake tools" claim (bootstrap-upgrade-run.test.mjs:1015), a template sentence that is not true for other projects, an incomplete "failed the same way" claim (test-cost.test.mjs also failed), a teardown crash when `before()` refuses, the unchanged `restartMain()` lock tick, and a `.codex/` edit risk when the implement engine is Codex.

### Root-cause chain (checked against the log)

- Line 2160 of `.plans/auto-runs/20261217-234828-plan-lanes-app-roots-codex-test.out` holds the run with `TMPDIR="<worktree>/.pipeline-test-tmp" node .claude/scripts/check-slot.mjs one …`. This is correct.
- Log lines 8335–8338 show that `watcher-waits.test.mjs:83` got `'file:///…/.pipeline-test-tmp/plans-watch-test-8W0g7s/bin/gh:2'`. Lines 19470–19473 show the same for `.plans/auto-runs/pipeline-test-tmp`. This is correct.
- Line 4247 has `timed out waiting for the first tick of cd-b1-api (ticks asked: 59)` from `conductor-helpers.mjs:267`. This is correct.
- Lines 12755 and 23914 have `[check-slot] one: 12 shards, failed: 1 … 12`. This is correct.
- `fake-gh.mjs:38-39`: the fake starts with `#!/usr/bin/env node`, then `const fs = require('fs'), path = require('path');`, so line 2 of `bin/gh` is the `require` line. This is correct. `package.json:5` has `"type": "module"`. This is correct.
- `watcher-helpers.mjs:225` has `mkdtempSync(path.join(os.tmpdir(), 'plans-watch-test-'))`, `:188` has `seen()` → `settle()`, `:137` has the timeout text, and `:242` has `await tick();`. These are correct.
- `server.mjs:397-403`: `runTestTick()` returns `{ tick: testTicks, ran: holdsLock() }`. The plan's use of `ran` is correct.
- Log lines 1440–1467 show that Codex read `package.json` and searched for `mkdtemp|tmpdir|TMPDIR` before it set TMPDIR. This agrees with the plan's reading of the Limits text (an inference, but a reasonable one).

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy] Step 5 says that the other `mkdtempSync` calls of the changed files "make no fake tools". `test/bootstrap-upgrade-run.test.mjs:1015-1022` writes `check.js` with `require('child_process')` into a `bootstrap-upgrade-checks-` folder and runs it with `node check.js`. A `.js` file below a `"type": "module"` package.json is an ES module, so this test fails in the same way under an in-repo TMPDIR. Suggestion: also use `testTmpDir('bootstrap-upgrade-checks-')` at line 1015, or correct the claim.
- [Discrepancy / Context] "all 12 parts of both Codex runs failed the same way" is not complete. `test/test-cost.test.mjs` ("a relative file name …", "..cache …") failed in both runs because of the same TMPDIR, by a different mechanism: the file name became `.pipeline-test-tmp/test-cost-mZGfuc/pass.test.mjs` (log lines 12501–12506 and 23660–23665). The Codex Limits fix covers it, but the guard does not, because `test/test-cost.test.mjs:23` uses a plain `mkdtempSync`. Suggestion: name it in Context, and use `testTmpDir()` in `folder()` of `test-cost.test.mjs` or say why not.
- [Global rules / public templates] The sentence of steps 8–9 goes into `skills/bootstrap-project/templates/modules/codex/...`, which every project renders. It says "a test file refuses a temp folder inside a project", but only this repo has `testTmpDir()`, so the sentence is false in other projects. Suggestion: make the template sentence generic and true everywhere. Example: "The test rows make their throwaway folders in the system temp folder; that write is allowed. Run each test row with the default temp folder, and never set `TMPDIR`." Then change the step 10 substring to match.
- [Edge / teardown] When `testTmpDir()` throws in `before()` of `watcher-helpers.mjs`, `after()` (watcher-helpers.mjs:245-249) runs `path.join(home, '.claude', …)` with `home` undefined. This throws a second TypeError, which hides the clear refusal. Suggestion: return early in `after()` when `home` is not set (or guard `chatsRoot` with `if (home)`). `conductor-helpers.mjs:508-518` and `dashboard-helpers.mjs:309-315` already handle an unset value.
- [Scope / consistency] `restartMain()` in `watcher-helpers.mjs:214-218` and `conductor-helpers.mjs:277-282` still asks one tick and does not check it ("so it holds the watcher lock again"). A restarted server that does not get the lock gives the same silent 60 s waits. Suggestion: use the same `until(… .ran …)` wait there, or say why not. `watcher-fleet.test.mjs` passes its own `extra`, so check that file first.
- [Engine risk, not verified] Steps 8–9 edit `.codex/skills/…`. The Codex `pipeline-implement` Limits say "Never edit a file under `.claude/`, `.vscode/` or `.codex/`" (`.codex/skills/pipeline-implement/SKILL.md:47`), and `codex-step.mjs:65` `PROTECTED` refuses such a change. When the sprint's implement engine is Codex (auto-pipeline.sh:953-965 logs "engines requested: implement …"), these two steps cannot be done by Codex. Past pipeline commits did edit `.codex/` (5769a931, dbe5e7e3), so a Claude implement works. Suggestion: add a note that steps 8–9 need the Claude implement engine, or that Claude does them after a Codex step.
- [Overlap] `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md` (same sprint) edits the same template `pipeline-test/SKILL.md` (its line 74) and `test/bootstrap-project-codex-steps.test.mjs` (its line 79). Expect a merge conflict in the second PR. This is not a real code dependency, so no Waits-for is needed.
- [Precision] Step 3 says "keep the last tick answer (`const t = await tick(p)`)" and then uses `ran`. Say `ran = t.ran`. When no tick runs (a `ms` smaller than one tick), the text says `last tick ran: undefined`. Suggestion: start `ran` as `'none'` (or similar).
- [Tests] In the "#322 chain" case, the folder from `testTmpDir('fake-')` is not inside the case's outer folder, so the `finally` of step 2 does not remove it. Suggestion: pass the outer folder as `root` or remove that folder too.

### Edge cases the plan should address

- The `root` does not exist: `realpathSync` throws ENOENT. Say what the helper does, and check that the error is clear.
- The `root` itself holds `package.json` or `.git`: say that the walk checks `root` first (the text "walk from it up" does not say so), and add one assertion.
- `.git` as a file (a git worktree has a `.git` file, not a folder). `existsSync` finds it, but the unit case covers only a `.git` folder. Add a file case, because the real trigger was a worktree.
- `before()` refuses → `after()` must not throw a second error (see above).
- A restarted main server that never gets the lock (`restartMain()`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (one wrong claim: bootstrap-upgrade-run.test.mjs:1015 does make a CommonJS script)
- [x] Reference implementation mirrored, deviations justified (`teardown.mjs` pattern; root `test/` location justified)
- [x] Breaking changes for changed symbols listed (consumer search done: "ticks asked" only in watcher-tick.test.mjs:131 and the two helpers)
- [x] Wiring & registration matches the code (import depths checked; `test/test-tmp.mjs` is not matched by the npm test glob in package.json:10; features.test.mjs does not apply)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint, so not applicable)
- [x] Restart after dashboard changes respected (test helpers only; the server does not import them)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected (the template sentence names a behaviour that only this repo has)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (none)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(git diff*)` in .claude/settings.json allow; no deny rule matches, because `--exit-code --no-index` contains neither `--ou` nor `--ext`; no bare test runner)

```
Update the plan at .plans/20261218-140959-test-tmp-outside-repo.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Correct step 5: test/bootstrap-upgrade-run.test.mjs:1015 makes a CommonJS check.js (require('child_process')) and runs it with node, so that folder also needs testTmpDir('bootstrap-upgrade-checks-'), or remove the claim "they make no fake tools" (evidence: test/bootstrap-upgrade-run.test.mjs:1015-1022).
2. In Context, say that test/test-cost.test.mjs also failed in both runs because of the in-repo TMPDIR (the file name got the .pipeline-test-tmp/ prefix), and either use testTmpDir() in its folder() helper or say why the Codex rule alone covers it (evidence: codex-test.out lines 12501-12506 and 23660-23665; test/test-cost.test.mjs:23).
3. Make the template sentence of steps 8-9 generic and true for every project. Example: "The test rows make their throwaway folders in the system temp folder; that write is allowed. Run each test row with the default temp folder, and never set `TMPDIR`." Change the step 10 substring to match (evidence: skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md:52; only this repo has testTmpDir()).
4. In watcher-helpers.mjs after(), skip the chat cleanup when home is not set, so that a refused before() gives one clear error and no second TypeError (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:245-249).
5. Apply the same until(... .ran ...) lock wait in restartMain() of both helpers, or say why not (evidence: watcher-helpers.mjs:214-218, conductor-helpers.mjs:277-282).
6. Add a note that steps 8-9 edit .codex/, which a Codex implement step may not change, so these steps need the Claude implement engine (evidence: .codex/skills/pipeline-implement/SKILL.md:47; .claude/scripts/codex-step.mjs:65).
7. In step 3, write `ran = t.ran` explicitly, and give `ran` a start value for a settle that asked no tick (evidence: watcher-helpers.mjs:128-138).
8. In the "#322 chain" unit case, remove the testTmpDir('fake-') folder too (or make it below the case folder through `root`).

ADD THESE EDGE CASES:
- testTmpDir with a root that does not exist: a clear error.
- testTmpDir where root itself holds package.json or .git: the walk checks root first.
- A `.git` FILE (a git worktree), not only a `.git` folder.
- before() refuses → after() runs without a second error.
- A restarted main server that never gets the watcher lock.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none. (`node .claude/scripts/lane-check.mjs plan <plan>` was run read-only on the plan file.)

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261218-140959-test-tmp-outside-repo-validation-claude-1.md

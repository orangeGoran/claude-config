# Plan: Test folders outside a project — the fake tools and the watcher ticks work again (#322)

- **Base**: main
- **Tickets**: #322
- **Sprint**: test-stage-fix
- **Lane**: full (R1 size: 25 files, limit 4)

## Goal

The dashboard server tests and the bootstrap run tests use fake `gh`, `claude`, `aws` and `pnpm` tools. Each fake is a CommonJS script with no file extension, written into a throwaway folder below the temp folder. When the temp folder is inside this repo, Node runs each fake as an ES module, and every fake call fails. Then no watcher tick can do its work, and each test waits 60 s for a tick that cannot come.

This plan makes each such test file refuse a temp folder inside a project at once, with a clear reason, and tells the Codex steps (through the bootstrap templates) that the test rows may use the system temp folder and that they must not move it. It also makes the watcher and conductor test helpers wait for the watcher lock and fail with a clear reason when the main test server never gets it, and it fixes the context-size wait of `dashboard-chat.test.mjs` that the #322 comment names.

## Context

### Root cause (verified in this session)

1. The Codex test step of run 20261217-234828-plan-lanes-app-roots started the "Test (one file)" row as `TMPDIR="<worktree>/.pipeline-test-tmp" node .claude/scripts/check-slot.mjs one …` (`.plans/auto-runs/20261217-234828-plan-lanes-app-roots-codex-test.out`, line 2160), and the second run with `TMPDIR=<worktree>/.plans/auto-runs/pipeline-test-tmp`. Codex did this because the Limits of `.codex/skills/pipeline-test/SKILL.md` say "Work only inside the worktree (the current folder): never write, move or delete a file outside it", and the temp folder is not one of the named exceptions.
2. `before()` in `apps/dashboard/features/watcher/watcher-helpers.mjs` makes its folder with `mkdtempSync(path.join(os.tmpdir(), 'plans-watch-test-'))`, so the folder was inside the worktree. The worktree's `package.json` has `"type": "module"`.
3. `before()` writes `bin/gh` from `FAKE_GH` (`apps/dashboard/features/watcher/fake-gh.mjs`, line 39: `const fs = require('fs'), path = require('path');`). Node 24 (`node --version` gives v24.21.0) loads a file with no extension as an ES module when the nearest `package.json` says `"type": "module"`. Line 2 of `bin/gh` then throws `ReferenceError: require is not defined in ES module scope`.
   - Proof in the run log: watcher-waits.test.mjs:83 expected `/HTTP 401/` and got the gh error text `file:///…/.pipeline-test-tmp/plans-watch-test-8W0g7s/bin/gh:2` (log lines 8335–8338, and 19470–19473 for the second run).
   - Proof by a repro in this session: an extensionless script `#!/usr/bin/env node` + `require('fs')` in a temp folder prints `ok`; with a `{"type":"module"}` package.json one folder up it fails with `ReferenceError: require is not defined in ES module scope`.
4. The watcher reads each PR list with the fake gh. A failed read keeps the last good list (`refreshPrList()` in `apps/dashboard/routes/gh-lists.mjs`), and there is none, so `watchProject()` in `apps/dashboard/features/watcher/watcher.mjs` gets no rows and never writes `prs` to `watch.json`.
5. `seen()` in `watcher-helpers.mjs` (line 188) waits with `settle()` for `watchJson(name)?.prs`. Each test tick answers 200 in about 0.3 s (213 ticks in 60 s), the condition never comes true, and each case times out after `WAIT_MS` = 60 s: "timed out waiting for the first tick of pu-off (ticks asked: 213)". The test process waits on HTTP, so it uses almost no CPU (the 0.4 % in the request).
6. Alone, the owner runs the file with the default `TMPDIR` (`/var/folders/…`), which has no `package.json` above it, so the fakes run as CommonJS and the case passes in about 2 s.

This is not load and not shared state between tests: all 12 parts of both Codex runs failed the same way (log lines 12755 and 23914), and the first test of `watcher-pr-update-a.test.mjs` failed too. The same fake pattern is in `conductor-helpers.mjs` ("timed out waiting for the first tick of cd-b1-api", log line 4247), `apps/dashboard/test/dashboard-helpers.mjs`, `apps/scout/test/scout.test.mjs`, `test/bootstrap-collect-run.test.mjs` and `test/bootstrap-upgrade-run.test.mjs` (also its `check.js` case, which runs a CommonJS `.js` file from a temp folder).

A second risk of the same trigger: a test folder inside the worktree is inside a git work tree. A git command in a test folder that has no own `git init` (for example `makeRepo()` without `gitRemote()`) then reads the worktree's repo, not a missing repo. The guard of step 1 closes this risk too.

A third file failed in both runs from the same trigger with another cause: `test/test-cost.test.mjs:426` ("a relative file name resolves against the current folder") got `.pipeline-test-tmp/test-cost-…/pass.test.mjs` instead of `pass.test.mjs` (log lines 12501–12506 and 23660–23665), because its temp folder was below the current folder. The plan does not change this file: with the default temp folder (the template change of step 9, then the upgrade) the case passes, as it does on main.

- Parent plan sections: none (one PR; `docs/roadmap.md` has no parent plan for the test-stage-fix sprint).
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.
- Open pipeline tickets read: 31 open `from-pipeline` tickets (`gh issue list --label from-pipeline --state open --limit 100`); none has the label `needs-triage`. #379 (`apps/test-worker/test/worker.test.mjs:901` under load) and #210 (the launch gap test under load) are other files with no fake-tool failure in their evidence: not merged.
- Ticket #322 also names `watcher-quota.test.mjs:120`, `watcher-tickets.test.mjs:4` and `dashboard-app-build.test.mjs:167`/`:180` from PR #318. Their logs are not in the repo, so this plan cannot show their cause. The two watcher files use the same fake gh, so the same trigger is likely; the plan does not change them. When one of them fails again with a temp folder outside the repo, that run is new evidence for a new ticket.
- Merge overlap: `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md` also changes `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md` and `test/bootstrap-project-codex-steps.test.mjs`. The plans touch other lines (no code dependency, no Waits for line); the second PR to merge resolves a text conflict with `/merge-parent`.

## Decisions taken for the owner

- **Refuse, do not repair.** The shared helper refuses a temp folder inside a project (a folder with `package.json` or `.git` at or above it) and does not write a `{"type":"commonjs"}` file next to the fakes. Reason: a `package.json` marker fixes only the module type; the folder stays inside a git work tree, where a git command of a test can read the worktree's repo. A clear refusal in `before()` costs one failed hook per file, not 60 s per case.
- **Templates in the run, this repo's `.codex/` copies after the merge.** Step 9 changes only the bootstrap templates. The Codex implement engine must not change `.codex/` (`PROTECTED` in `.claude/scripts/codex-step.mjs`), so this repo's `.codex/skills/pipeline-test/SKILL.md` and `.codex/skills/pipeline-implement/SKILL.md` get the change with `/bootstrap-project --upgrade` after the merge (owner, by hand), as `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md` does. Reason: the implement step works with either engine. This plan's own run still has the old `.codex/` text: when its Codex test step moves `TMPDIR` into the worktree again, the server tests stop at once in `before()` with the reason of `testTmpDir()` (no 60 s waits), and the step falls back to Claude as it does today (`test engine: codex → claude (tests failing)`). Launching this plan with the Claude test engine avoids that fallback; it is a launch choice, not a plan step.
- **An explicit allowed write, with a generic text.** The template sentence says that the test rows make and remove their throwaway folders in the system temp folder (an allowed write of the test processes, not of the agent), and that the agent never sets `TMPDIR` to a folder in the worktree. It does not name `testTmpDir()`, because other projects render the same template and have no such helper. It is a new sentence after the exceptions sentence, so the exception counts ("The one exception", "The two exceptions") and their assertions stay. Reason: Codex moved TMPDIR because the temp folder was not an allowed write.
- **Wait for the lock, then go.** The watcher and conductor helpers get one shared wait `holdLock(p, ms)` that asks ticks until the answer is `ran: true` (the deadline is `WAIT_MS`; `until()` checks it between requests, so one tick request that hangs can take longer, and the node:test timeout of the file then ends it), used in `before()` and in `restartMain()`. Reason: a test server that never gets the lock then fails once with a clear reason, and a slow `ps` call under load (the lock code needs it) still gets its time.
- **Say why a settle timed out.** `settle()` of both helpers adds `last tick ran: <true|false>` to its timeout text. It does not fail fast on `ran: false`: `watcher-fleet.test.mjs` waits with `w.settle()` for a lock takeover after a restart. Reason: a clear reason with no change of wait behaviour.
- **The #322 comment fix is in this plan.** `dashboard-chat.test.mjs` waits for the live context answer (`max` set too), not only for `used`. Reason: the ticket comment shows the cause (`chatContext()` in `apps/dashboard/features/chat/chat-session.mjs` gives the transcript fallback `{ used, max: saved.max || 0 }`), and the fix is one test line.

## Hard rules

- **Restart after dashboard changes.** The plan changes files below `apps/dashboard/features/` (test helpers and tests only; the server does not import them). The rule names every file below `apps/dashboard/features/`, so the run report lists `npm run restart` under Open items (after the merge lands in the main checkout), and `## After the merge (owner, by hand)` names it. The restart keeps the live chats (chat relay).
- **No npm dependencies.** The new helper uses only `node:fs`, `node:os` and `node:path`.
- **Public repo: no private data.** The texts name no client or private path. The tests use made-up folder names below a throwaway temp folder.
- **Global rules affect every project.** The plan changes no root `CLAUDE.md`. In `skills/` it changes only the two Codex skill templates of `skills/bootstrap-project/templates/modules/codex/`; the added sentence is generic (it names no project value and no helper of this repo), so each project that renders the Codex module gets a true rule.
- **Never stop processes by name.** No step stops a process. The existing teardown (`stopServer()` of `apps/dashboard/test/teardown.mjs`) stays.
- **Tests for logic changes.** The new helper gets `test/test-tmp.test.mjs`. The lock wait and the settle text get cases in `apps/dashboard/features/watcher/watcher-tick.test.mjs` and `apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs`. The template sentence is checked in `test/bootstrap-project-codex-steps.test.mjs`.
- **Docs: current state only.** `apps/dashboard/AGENTS.md` gets one rule line in ASD-STE100, current state only.

## Contracts

None. The project has no shared contract source.

## Reference implementation

- Closest existing pattern: the shared teardown of the server tests, `apps/dashboard/test/teardown.mjs` (one small module of test helpers that `test/dashboard-helpers.mjs`, `watcher-helpers.mjs` and `conductor-helpers.mjs` import, with `RM_RETRY` and doc comments with an example), and the root test helper `test/bootstrap-project-helpers.mjs` (a helper module in `test/` that is not matched by the `test/*.test.mjs` glob of `npm test`). For the template-only change: `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md` ("Templates only, then the upgrade").
- Files read end to end: `apps/dashboard/features/watcher/watcher-helpers.mjs`; the relevant parts of `apps/dashboard/features/conductor/conductor-helpers.mjs` (`tick`, `settle`, `restartMain`, `before`, `after`), `apps/dashboard/test/dashboard-helpers.mjs` (`setup`, `cleanup`), `apps/scout/test/scout.test.mjs` (`before`, `after`), `test/bootstrap-collect-run.test.mjs` and `test/bootstrap-upgrade-run.test.mjs` (`setup`, the `repoChecks` check.js case), `apps/dashboard/test/teardown.mjs` (`stopServer`), `apps/dashboard/features/watcher/watcher.mjs` (`watchTick`, `watchProject` step 1), `apps/dashboard/features/watcher/watcher-notify.mjs` (the lock), `apps/dashboard/server.mjs` (`runTestTick`, the `/api/test/tick` row), `.claude/scripts/codex-step.mjs` (`PROTECTED`).
- Mirror: `RM_RETRY` + `stopServer()` in `apps/dashboard/test/teardown.mjs` (one shared test helper, imported by path) → `testTmpDir()` in `test/test-tmp.mjs`.
- Deviations: the new helper lives in the root `test/` folder, not in `apps/dashboard/test/` — reason: `apps/scout/test/scout.test.mjs` and the two root bootstrap tests use it too, and the root `test/` is the shared test folder of the repo (watcher-helpers.mjs already imports from outside its app: `../../../../skills/bootstrap-project/scripts/render.mjs`).

## Affected files

- `test/test-tmp.mjs` — new: `testTmpDir(prefix, root)`, the shared maker of a throwaway test folder that refuses a temp folder inside a project.
- `test/test-tmp.test.mjs` — new: the tests of `testTmpDir()`.
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: `before()` makes `tmp` with `testTmpDir()`; new `holdLock()` used in `before()` and `restartMain()`; `settle()` names the last ran value in its timeout text; `after()` skips the chat folders when `home` is not set.
- `apps/dashboard/features/conductor/conductor-helpers.mjs` — modified: the same changes (testTmpDir, holdLock in `before()` and `restartMain()`, the `settle()` text).
- `apps/dashboard/test/dashboard-helpers.mjs` — modified: `setup()` makes `tmp` with `testTmpDir()`.
- `apps/scout/test/scout.test.mjs` — modified: `before()` makes `tmp` with `testTmpDir()`.
- `test/bootstrap-collect-run.test.mjs` — modified: `setup()` makes `dir` with `testTmpDir()`.
- `test/bootstrap-upgrade-run.test.mjs` — modified: `setup()` and the check.js case of repoChecks make their folder with `testTmpDir()`.
- `apps/dashboard/features/watcher/watcher-tick.test.mjs` — modified: the settle timeout text with ran true and ran false; holdLock on the main server and on a server with no lock.
- `apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs` — modified: the conductor settle text and holdLock on the second server (ran false).
- `apps/dashboard/features/chat/dashboard-chat.test.mjs` — modified: the context wait waits for max 200000 too.
- `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md` — modified: the Limits sentence on the system temp folder and TMPDIR.
- `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-implement/SKILL.md` — modified: the same sentence.
- `test/bootstrap-project-codex-steps.test.mjs` — modified: the rendering test checks the new sentence in both rendered skills.
- `apps/dashboard/AGENTS.md` — modified: one rule line, a test with fake tools makes its folder with testTmpDir().
- `changelog.d/20261218-test-tmp-outside-repo.yaml` — new: the release note (written by /changelog-entry; format from `changelog.d/AGENTS.md`).

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `test/test-tmp.mjs` is a plain test helper module, imported by relative path from each test file or helper that uses it. It is not a `*.test.mjs` file, so the `npm test` globs (`package.json` `scripts.test`) do not run it as a test; `test/test-tmp.test.mjs` matches `test/*.test.mjs` and runs. `holdLock` is added to the export list at the end of `watcher-helpers.mjs` and of `conductor-helpers.mjs`.

Import paths (each one checked against the folder depth):

| Importer | Path to `test/test-tmp.mjs` |
| --- | --- |
| `apps/dashboard/features/watcher/watcher-helpers.mjs` | `../../../../test/test-tmp.mjs` |
| `apps/dashboard/features/conductor/conductor-helpers.mjs` | `../../../../test/test-tmp.mjs` |
| `apps/dashboard/test/dashboard-helpers.mjs` | `../../../test/test-tmp.mjs` |
| `apps/scout/test/scout.test.mjs` | `../../../test/test-tmp.mjs` |
| `test/bootstrap-collect-run.test.mjs` | `./test-tmp.mjs` |
| `test/bootstrap-upgrade-run.test.mjs` | `./test-tmp.mjs` |

`apps/dashboard/test/features.test.mjs` (`KNOWN_USES`) checks only imports of feature files from outside a feature; an import of `test/test-tmp.mjs` is not such an import.

## Breaking changes

- `settle()` of `watcher-helpers.mjs` and `conductor-helpers.mjs`: the timeout text changes from `… (ticks asked: N)` to `… (ticks asked: N, last tick ran: <true|false>)`. Consumers that match the text: `apps/dashboard/features/watcher/watcher-tick.test.mjs` line 131 (`/timed out waiting for never \(ticks asked: \d+\)/`), updated in step 6. `grep -rn "ticks asked" apps test` finds no other matcher.
- The helpers' `before()` and `restartMain()` now fail when the main server never answers `ran: true`. Each file that imports the helpers expects the main server to hold the lock (the helpers' comments "the main server holds the watcher lock from the start" and "the first tick takes the watcher lock"; `watcher-tick.test.mjs` line 117 and `conductor-conductor-restarts.test.mjs` line 49 assert it).
- No production signature changes.

## Steps

1. Create `test/test-tmp.mjs`. Export `testTmpDir(prefix, root = os.tmpdir())`: take `realpathSync(root)` (a root that does not exist throws its `ENOENT`), walk from that folder itself up to the file-system root, and at the first folder that has a `package.json` or a `.git` entry (`existsSync`, so a `.git` file of a git worktree counts too), throw `new Error('test folders must be outside a project: the temp folder ' + root + ' is inside ' + found + ' (it has ' + marker + '). Unset TMPDIR, or set it to a folder outside any project.')`, before any folder is made. A stray `package.json` or `.git` in the system temp folder itself (or above it) also makes it refuse: that is wanted, and the text names the folder to clean. Else return `realpathSync(mkdtempSync(path.join(<real root>, prefix)))`. Add a doc comment in ASD-STE100 with the #322 chain as its example (Codex set TMPDIR inside the worktree; the worktree's `"type": "module"` made Node load the extensionless fake gh as an ES module; `require` failed at line 2; every first-tick wait ran for 60 s).
2. Create `test/test-tmp.test.mjs` with the `testTmpDir` cases of `### Unit tests` below. Each case makes its own outer throwaway folder with `mkdtempSync(path.join(os.tmpdir(), 'test-tmp-case-'))` and passes that folder (or a child) as `root`, so no case changes `process.env.TMPDIR`. A `finally` removes the outer folder and each folder that `testTmpDir()` gave in the case (`rmSync(dir, { recursive: true, force: true })`).
3. In `apps/dashboard/features/watcher/watcher-helpers.mjs`:
   - import `testTmpDir`; in `before()` replace `realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-watch-test-')))` with `testTmpDir('plans-watch-test-')`;
   - add `holdLock(p = port, ms = WAIT_MS)` after `settle()`: `until(async () => (await tick(p)).ran, 'the test server on port ' + p + ' holds the watcher lock (POST /api/test/tick answers ran: true)', ms)`, with a doc comment;
   - replace the last line of `before()` (`await tick();`) and the last line of `restartMain()` (`await tick();`) with `await holdLock();`;
   - in `settle()`, write `let ran = null;` before the loop, `const t = await tick(p); ran = t.ran;` in the loop, and change the thrown text to `'timed out waiting for ' + what + ' (ticks asked: ' + asked + ', last tick ran: ' + ran + ')'` plus the existing error suffix;
   - in `after()`, run the chat-relay part only when `home` is set (`if (home) { … }`), so a refused `before()` gives only its own error;
   - add `holdLock` to the export list.
4. In `apps/dashboard/features/conductor/conductor-helpers.mjs`: the same changes — `testTmpDir('conductor-test-')` in `before()`; `holdLock()` (on its own `until()` and `tick()`) after `settle()`; `await holdLock();` in place of the last `await tick();` of `before()` and of `restartMain()`; the `settle()` text; `holdLock` in the export list. Its `after()` reads only `servers`, `homes` and `tmp`, which are safe when `before()` throws early (no change). Keep its own `until()`, `tick()` and `settle()` (the file does not import watcher-helpers.mjs).
5. Replace `mkdtempSync(path.join(os.tmpdir(), '<prefix>'))` with `testTmpDir('<same prefix>')` (keep a `realpathSync` around it only where the old code had none and a path is compared; `testTmpDir()` gives a real path already) for each folder that gets a Node script run as a file: `setup()` of `apps/dashboard/test/dashboard-helpers.mjs` (`plans-dash-test-`), `before()` of `apps/scout/test/scout.test.mjs` (`scout-test-`), `setup()` of `test/bootstrap-collect-run.test.mjs` (`bootstrap-collect-test-`), `setup()` of `test/bootstrap-upgrade-run.test.mjs` (`bootstrap-upgrade-test-`), and the case "repoChecks does not wait for a process that left the group and holds the output pipe" of `test/bootstrap-upgrade-run.test.mjs` (`bootstrap-upgrade-checks-`, it runs `check.js` with `require`). Keep the other `mkdtempSync` calls of these files (they run no script file). Remove an import that is no longer used.
6. In `apps/dashboard/features/watcher/watcher-tick.test.mjs`:
   - test "tick on demand: settle() asks one tick per check, takes a thrown error as not yet, and times out": change the rejection match to `/timed out waiting for never \(ticks asked: \d+, last tick ran: true\)/`, and add `await holdLock(p, 1000)` (it resolves: the own-HOME server holds its lock);
   - test "tick on demand: a second server in the HOME of the main server answers ran false": add `await assert.rejects(settle(() => false, 'never', 1000, p2), /last tick ran: false\)/)` and `await assert.rejects(holdLock(p2, 1000), /timed out waiting for the test server on port \d+ holds the watcher lock/)`; import `holdLock`.
7. In `apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs`, in the test that asserts `(await tick(p2)).ran === false` (line 49): add `await assert.rejects(holdLock(p2, 1000), /holds the watcher lock/)` and `await assert.rejects(settle(() => false, 'never', 1000, p2), /last tick ran: false\)/)`; import `holdLock`.
8. In `apps/dashboard/features/chat/dashboard-chat.test.mjs`, the wait after "the open session reports its own context size": change it to `until(async () => { const c = (await chat()).context; return c?.used === 150000 && c.max === 200000; }, 'the live context size')`, so the next `assert.deepEqual` reads the live answer, not the transcript fallback of `chatContext()`.
9. In `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md`, Limits: after the sentence that starts "The two exceptions:", add: "The test rows make and remove their throwaway test folders in the system temp folder: these writes of the test processes are allowed. Keep the temp folder of your shell as it is: never set `TMPDIR` to a folder in the worktree." In `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-implement/SKILL.md`, Limits: add the same two sentences after the sentence that starts "The one exception:". Do not edit `.codex/` (see `## After the merge (owner, by hand)`).
10. In `test/bootstrap-project-codex-steps.test.mjs`, test "rendering: the codex module adds the two pipeline skills; without it neither exists and no codex exec": after the Limits exception check, add `assert.ok(text.includes('never set `TMPDIR` to a folder in the worktree.'), p + ': the temp folder rule')`.
11. In `apps/dashboard/AGENTS.md`, after the rule "A server test tears down with `test/teardown.mjs`.", add one rule line: "**A test with fake tools makes its folder with `testTmpDir()`.** A fake `gh` or `claude` is a CommonJS script with no extension; below a `package.json` with `\"type\": \"module\"` Node runs it as an ES module and each call fails, so `testTmpDir()` of `test/test-tmp.mjs` refuses a temp folder inside a project. A harness with the watcher on waits for the lock with `holdLock()`. Example: `before()` in `features/watcher/watcher-helpers.mjs`."
12. Run `/changelog-entry` and write the release note `changelog.d/20261218-test-tmp-outside-repo.yaml` (format from `changelog.d/AGENTS.md`).

## Tests

### Unit tests

- `test/test-tmp.test.mjs` — "testTmpDir gives a new real folder below a clean temp folder": root = a fresh throwaway folder (the system temp folder has no `package.json` or `.git` above it). The result exists, is a real path (`realpathSync(result) === result`), starts with the real root and with the prefix; two calls give two different folders. Fails without the helper (import error).
- "testTmpDir refuses a temp folder below a package.json": write `<case>/package.json` with `{"type":"module"}`, root = `<case>/tmp` (made). The call throws an error whose message contains `test folders must be outside a project`, the real path of `<case>` and `package.json`; `<case>/tmp` holds no new folder afterwards (`readdirSync` gives `[]`). This is the #322 trigger.
- "testTmpDir refuses a root that holds package.json itself": root = `<case>` with `<case>/package.json`; the call throws and names the real path of `<case>`.
- "testTmpDir refuses a temp folder inside a git work tree, also with a .git file": `mkdirSync('<case>/.git')`, root = `<case>/a/b` (made): the call throws and names `.git`. Then a second case folder with a `.git` file (`writeFileSync('<case2>/.git', 'gitdir: x')`, as in a git worktree): the call throws too.
- "testTmpDir with a root that does not exist throws ENOENT": root = `<case>/missing`; `assert.throws(..., { code: 'ENOENT' })`.
- "the #322 chain: a CommonJS fake below a type module package.json fails, and the same fake in a folder from testTmpDir runs": write the extensionless script `#!/usr/bin/env node\nrequire('fs'); console.log('ok')` (mode 0o755) into `<case>/tmp/x/gh` below `<case>/package.json` `{"type":"module"}` and run it with `execFileSync`: it throws, and its stderr matches `/require is not defined|ERR_UNKNOWN_FILE_EXTENSION/` (the first is the text of Node 24, measured in this session; the second is the text of older Node versions for an extensionless file under `"type": "module"`; a test worker can run another Node version). Then write the same script into a folder from `testTmpDir('fake-')` and run it: the output is `ok`. The `finally` removes both folders. This proves the cause that the guard stops.
- `apps/dashboard/features/watcher/watcher-tick.test.mjs` — the settle timeout text with `last tick ran: true` (own-HOME server) and `last tick ran: false` (a second server in the main HOME); `holdLock()` resolves on a server with the lock and times out with the lock reason on a server without it (step 6). Each check fails without the helper change.
- `apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs` — the same `holdLock()` refusal and `last tick ran: false` text for the conductor helpers (step 7).
- The existing server tests of the changed helpers (all `watcher-*.test.mjs`, the conductor tests, the `dashboard-*.test.mjs` users of `setup()`, `scout.test.mjs`, the two bootstrap run tests) are the regression check: they must pass with the default temp folder; the `before()` and `restartMain()` lock waits pass when the main server takes the lock (the normal path).
- `test/bootstrap-project-codex-steps.test.mjs` — the rendering case checks the new sentence in both rendered Codex skills (step 10). It fails without the template change.
- `apps/dashboard/features/chat/dashboard-chat.test.mjs` — the changed wait (step 8); the existing `assert.deepEqual(... { used: 150000, max: 200000 })` stays as the check.

### End-to-end tests

None: the project has no end-to-end test harness ("Test (end to end)" is not available yet), and the plan adds or changes no endpoint.

### Harness constraints

- The guard cannot be shown inside a whole server test file with an in-repo `TMPDIR`: such a file would refuse its own folders. The guard is checked through its `root` argument in `test/test-tmp.test.mjs`.
- A refused `before()` (no `home`) cannot be run inside the watcher test files without failing them. `after()` gets a plain `if (home)` guard (step 3), the same form as `cleanup()` of `test/dashboard-helpers.mjs` (`if (home) …`, `if (tmp) …`); the code review checks it.
- A server that first answers `ran: false` and later takes the lock (a lock takeover) is already covered by the restart and takeover tests that use `w.settle()` in `apps/dashboard/features/fleet/watcher-fleet.test.mjs`; `holdLock()` is the same `until()` loop.
- The Codex side is checked as rendered text in `test/bootstrap-project-codex-steps.test.mjs`. The real check is the next Codex test step of a pipeline run after the upgrade: no `TMPDIR=` in its `-codex-test.out`.

### AI output

None.

## Browser test

None — the change has no screen change (test helpers, tests, skill templates and docs only).

## After the merge (owner, by hand)

- `npm run restart` after the merge lands in the main checkout (the rule "Restart after dashboard changes": files below `apps/dashboard/features/` changed). The run report lists it under Open items.
- `/bootstrap-project --upgrade` in this repo, so `.codex/skills/pipeline-test/SKILL.md` and `.codex/skills/pipeline-implement/SKILL.md` get the sentence of step 9. Until then, a Codex test step of this repo can still set `TMPDIR` inside its worktree, and the server tests then stop at once in `before()` with the reason of `testTmpDir()` (no 60 s waits).

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/test-tmp.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-tick.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/dashboard-chat.test.mjs
node .claude/scripts/check-slot.mjs one apps/scout/test/scout.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-collect-run.test.mjs test/bootstrap-upgrade-run.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-codex-steps.test.mjs
node .claude/scripts/check-slot.mjs full
```

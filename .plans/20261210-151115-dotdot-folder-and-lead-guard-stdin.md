# Plan: a "..cache" folder is inside the checkout, and lead-guard reads a late stdin

- **Base**: main
- **Tickets**: #124, #125

## Goal

Fix two small dashboard defects that the run of PR #122 (big-file read rule) found in sibling code:

1. #124 — `jumpCards()` in `apps/dashboard/server.mjs` treats a plan file below a folder whose name starts with two dots (for example `..cache/`) as outside the project root. The contracts jump card then shows no push state (`pushed: null`, `push: ''`) for that blocker.
2. #125 — `apps/dashboard/lead-guard.mjs` reads the hook input with one `readFileSync(0, 'utf8')`. When fd 0 is non-blocking and the writer is late, the read fails with EAGAIN; the guard then gets no input and refuses an allowed edit below `.plans/` (it fails closed: `leadDecision(null, root)` gives `DENY_TEXT`).

Both fixes reuse the fixes of `big-file-guard.mjs` (PR #122): `relFile()` (only `..` and `../…` are outside) and `readStdin()` (blocking `readSync` loop, EAGAIN retry for max 5 s). The change stays small: one line in `server.mjs`, one function in `lead-guard.mjs`, and their tests.

## Context

- Parent plan sections: none. This is a defect fix, not a part of a parent plan.
- Merge hazard: the sprint dashboard-split (`.plans/20261205-210714-dashboard-split-parent.md`) moves areas of `server.mjs` into `routes/*.mjs`. PR #123 (plans 3b, 3c: `routes/github.mjs`, `routes/launch.mjs`) is open. Checked on its branch `origin/auto/dashboard-routes-github-launch`: `jumpCards()` and its `rel.startsWith('..')` line stay in `apps/dashboard/server.mjs` (`git grep -n "jumpCards" origin/auto/dashboard-routes-github-launch -- apps/dashboard`). Plan 3d (not written yet) moves the group ledger section (`/api/ledger*`), so `jumpCards()` can move to a `routes/` module later. This plan changes only the one condition line in `jumpCards()`, so a merge with PR #123 or 3d is a one-line conflict at most: keep the new condition wherever `jumpCards()` lives then.
- `lead-guard.mjs` is not touched by PR #123 or by plan 3d (it is a separate hook file; `server.mjs` only names its path in the lead chat settings).
- PR #122 is open (not merged). `big-file-guard.mjs` is a template file (`skills/bootstrap-project/templates/core/dot-claude/scripts/`) that is rendered into other repos; the dashboard cannot import it.
- Decisions taken for this plan: see "Decisions taken for the owner".
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Copy `readStdin()` into `lead-guard.mjs`, no shared module.** The source is a template script of PR #122 (open, rendered into other repos), so the dashboard cannot import it; a new shared dashboard module would have one consumer. The copy names its source in its doc comment.
- **Fix #124 inline in `jumpCards()`, no new helper.** `contracts-jump.mjs` must have no imports (its test "contracts-jump.mjs has no imports") and a path check needs `path.sep` and `path.isAbsolute`; one condition line is the smallest change that survives the split.
- **The copied `readStdin()` fails closed: it gives `null` when it does not reach the end of input.** The source gives "the text read so far" after a timeout or a read error, which suits big-file-guard (it fails open). For lead-guard, a stalled writer or a read error must refuse the edit, so the copy returns the text only at the end of input (`n === 0` or `EOF`) and `null` otherwise; the hook then refuses. It takes the wait limit as a second parameter (`maxWait = 5000`), so a test can check a stalled writer in a short time. Found by Codex in validation round 2.
- **Siblings outside the tickets go to a ticket, not into this plan.** `scripts/test-cost.mjs` `shown()` and `skills/bootstrap-project/scripts/render.mjs` (`relParams` inside check) have the same `startsWith('..')` defect: ticket orangeGoran/claude-config#126. `compact-hooks.mjs` `readStdin()` has the stdin race; the compaction-defects plan owns that file (the run report of PR #122 says so).

## Hard rules

- Restart after dashboard changes: the change touches `apps/dashboard/server.mjs` and `apps/dashboard/lead-guard.mjs`. The pipeline run is in a worktree, so its report lists `npm run restart` under Open items (after the merge and `git pull` in the main checkout). `lead-guard.mjs` runs as a new process per hook call, so it needs no restart; `server.mjs` does.
- No npm dependencies: only Node built-ins (`node:fs` `readSync`, `node:tty` `isatty`, `node:buffer` `Buffer`, `SharedArrayBuffer`, `Atomics`).
- Public repo: no private data: test data is made up (temp folders, plan slug `20261210-090000-contracts-jump-contracts`, project prefix `cj11`).
- Global rules affect every project: not touched (no root `CLAUDE.md`, no `skills/` file).
- Never stop processes by name: the tests start their own child processes and servers and end them through the existing harness; no `pkill` or `killall`.
- Tests for logic changes: one new watcher test (#124) in `apps/dashboard/test/watcher-contracts-jump.test.mjs`, three new tests (#125) in `apps/dashboard/test/lead-guard.test.mjs`.
- Docs: current state only: no doc text describes the stdin read or the inside check (`grep -n "lead-guard" docs/plans-dashboard.md` names only the hook's job). No doc change.

## Contracts

None. The `contracts` field of `GET /api/ledger` keeps its shape; a blocker below a `..x` folder now has `pushed` (boolean) and `push` (text) as every other blocker inside the root.

## Reference implementation

- Closest existing pattern: `big-file-guard.mjs` of PR #122 (`git show origin/auto/20261210-102246-big-file-read-rule:skills/bootstrap-project/templates/core/dot-claude/scripts/big-file-guard.mjs`): `relFile()` and `readStdin()`; its self-test "stdin written 300 ms late (and in two parts) is still read" in `big-file-guard.selftest.mjs`. For the server test: the test "contracts jump: Confirm refuses a project whose plans folder is not <root>/.plans" (`cj8`) in `apps/dashboard/test/watcher-contracts-jump.test.mjs`, with `subWorld()`, `jumpEntries()`, `cardIn()`, `setPrs()`, `register()` and `unregister()`.
- Files read end to end: `apps/dashboard/lead-guard.mjs`, `apps/dashboard/test/lead-guard.test.mjs`, `big-file-guard.mjs` and `big-file-guard.selftest.mjs` of PR #122; the `jumpBlockers()`, `jumpPushText()`, `jumpCard()` and `jumpCards()` functions of `apps/dashboard/server.mjs`; the contracts jump block of `apps/dashboard/test/watcher-contracts-jump.test.mjs` (`subWorld()` to the `cj8` test).
- Mirror:
  - `relFile()` condition `rel && rel !== '..' && !rel.startsWith(\`..${path.sep}\`) && !path.isAbsolute(rel)` → the outside test in `jumpCards()`: `rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)`.
  - `readStdin(fd = 0)` of `big-file-guard.mjs` → `export function readStdin(fd = 0, maxWait = 5000)` in `lead-guard.mjs`, the same loop with a fail-closed end (next list).
  - The self-test "stdin written 300 ms late" → the late-writer hook test in `lead-guard.test.mjs`.
- Deviations:
  - `readStdin()` gives `null` (not the text read so far) after a timeout or a read error, and takes `maxWait` as a parameter — lead-guard fails closed (see "Decisions taken for the owner").
  - `rel === ''` (the file is the root itself) stays inside in `jumpCards()` as today — a plan file is never the root folder, and `relFile()`'s `rel &&` serves another need (the log key).
  - `lead-guard.mjs` keeps its fail-closed result for an empty input (`leadDecision(null)` → deny): big-file-guard fails open, but a lead chat guard must not allow an edit it cannot check.

## Affected files

- `apps/dashboard/server.mjs` — modified: the outside condition in `jumpCards()` (one line).
- `apps/dashboard/lead-guard.mjs` — modified: new exported `readStdin(fd = 0, maxWait = 5000)`; the main block reads stdin with it and refuses on `null`; imports `readSync` (`node:fs`), `isatty` (`node:tty`), `Buffer` (`node:buffer`).
- `apps/dashboard/test/watcher-contracts-jump.test.mjs` — modified: one new test in the contracts jump block (`cj11`).
- `apps/dashboard/test/lead-guard.test.mjs` — modified: three new tests (late writer through the hook; `readStdin()` on a non-blocking fd 0; a stalled writer gives `null`).
- `changelog.d/20261210-dotdot-folder-and-lead-guard-stdin.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `readStdin` is a new export of `lead-guard.mjs`, used by its own main block and imported only by its test. The hook command that starts `lead-guard.mjs` (the lead chat settings in `server.mjs`, `const hook = { type: 'command', … lead-guard.mjs … }`) does not change.

## Breaking changes

- `jumpCards()` (server internal, the `contracts` field of `GET /api/ledger`, read by `jumpCardHtml()` in `page/app.js` and by `dash ledger`): a blocker below a `..x` folder now gets `pushed`/`push` values. Its consumers already handle these values for every other blocker. No breaking change.
- `lead-guard.mjs`: new export only; `leadDecision`, `DENY_TEXT` and `WRITE_TOOLS` do not change. None.

## Steps

1. `apps/dashboard/server.mjs`, `jumpCards()`: replace `if (rel.startsWith('..') || path.isAbsolute(rel))` with `if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel))`, and add the comment `// a folder named "..x" inside the root is inside; only ".." itself or "../…" is outside` above it (the comment of `relFile()`). Find the line with `grep -n "rel.startsWith('..')" apps/dashboard/server.mjs` (it is the only one). If PR #123 or plan 3d moved `jumpCards()` to a `routes/` module before this run starts, make the same change there.
2. `apps/dashboard/test/watcher-contracts-jump.test.mjs`: add the test "contracts jump: a plan below a folder named ..cache is inside the root and gets its push state" after the `cj8` test (step "Tests" below).
3. `apps/dashboard/lead-guard.mjs`: add `readSync` to the `node:fs` import, `import { isatty } from 'node:tty';` and `import { Buffer } from 'node:buffer';`. Add `export function readStdin(fd = 0, maxWait = 5000)`: the loop of `readStdin()` of `big-file-guard.mjs` (PR #122), with a fail-closed end. Its doc comment in ASD-STE100 says: it reads fd 0 with blocking reads and does not touch `process.stdin`; it waits 10 ms and reads again on EAGAIN, for max `maxWait` ms; it gives the text only at the end of input, else `null` (a timeout, a read error or a terminal), so the hook refuses the edit; the loop is the same as `readStdin()` of `big-file-guard.mjs`. The body (here, so the run does not need the PR #122 branch):

   ```js
   const parts = [];
   try {
     if (isatty(fd)) return null;
     const buf = Buffer.alloc(65536);
     const sleeper = new Int32Array(new SharedArrayBuffer(4));
     for (let waited = 0; ;) {
       let n;
       try { n = readSync(fd, buf, 0, buf.length, null); } catch (e) {
         if (e && e.code === 'EAGAIN' && waited < maxWait) { Atomics.wait(sleeper, 0, 0, 10); waited += 10; continue; }
         if (e && e.code === 'EOF') break;
         return null;
       }
       if (n === 0) break;
       parts.push(Buffer.from(buf.subarray(0, n)));
     }
   } catch { return null; }
   return Buffer.concat(parts).toString('utf8');
   ```

   In the main block, replace `try { input = JSON.parse(readFileSync(0, 'utf8')); } catch {}` with `const text = readStdin(); try { input = text === null ? null : JSON.parse(text); } catch {}`. `input` stays `null` for a timeout, a read error or bad JSON, and `leadDecision(null, root)` gives `DENY_TEXT` (fail closed, as for `not json` today). Keep `readFileSync` in the import only when the file still uses it (after the change it does not: remove it).
4. `apps/dashboard/test/lead-guard.test.mjs`: add the three new tests of "Tests" below.
5. Run `node --test apps/dashboard/test/lead-guard.test.mjs`, then `node --test apps/dashboard/test/watcher-contracts-jump.test.mjs` (one at a time: `apps/dashboard/AGENTS.md`). Run the revert check of the `readStdin` test: for one run, keep the export `readStdin(fd = 0, maxWait = 5000)`, replace only its body with `return readFileSync(fd, 'utf8');` and add `readFileSync` back to the `node:fs` import (else the test fails with a ReferenceError, for the wrong reason); the test must fail, and the run report quotes the EAGAIN line of the child's stderr. Then restore the new body and import byte for byte.
6. Add the release note `changelog.d/20261210-dotdot-folder-and-lead-guard-stdin.yaml` with `/changelog-entry` (`kind: fixed`, `audience: internal`, `scope: dashboard`; `summary` and `internal`, no `customer`).

## Tests

### Unit tests

- `lead-guard.test.mjs`, "lead-guard.mjs as a hook: stdin written 300 ms late (and in two parts) is still read": make `repo()`; `spawn(process.execPath, [GUARD, root], { stdio: ['pipe', 'pipe', 'ignore'] })`; write the first 20 characters of `JSON.stringify({ tool_name: 'Write', tool_input: { file_path: path.join(root, '.plans', 'y.md') }, cwd: root })` after 300 ms and the rest with `end()` after 400 ms; collect stdout. Expect exit 0 and stdout `''` (an allowed edit). A second run with a path outside `.plans/` (`path.join(root, 'x.txt')`), written the same late way, gives the deny JSON. Proves the hook reads a late and split input. This is a guard test, not the revert check: a spawned child gets a blocking pipe, so the old `readFileSync(0)` also passes it.
- `lead-guard.test.mjs`, "readStdin: a non-blocking fd 0 with a late writer gives the full text" (the revert check of #125): write a child script `child.mjs` into a temp folder (`mkdtempSync`), with the text `void process.stdin.fd; const { readStdin } = await import(<JSON of the file URL of lead-guard.mjs>); process.stdout.write(String(readStdin()));`. Getting `process.stdin` makes fd 0 non-blocking (`uv_pipe_open`); the child only touches the handle (no `.on('data')`, no `.resume()`), so the stream takes no bytes. A script file (not `-e`) gives `process.argv[1]` a real path, so the main-block check of `lead-guard.mjs` is false on import. Spawn `process.execPath` with `[child]`, collect stdout and stderr, write `'{"a":1}'` after 800 ms (so a slow child start still reads before the write) and end. Expect stdout `{"a":1}`; the assertion message shows the child's stderr. Revert check: with the body `return readFileSync(0, 'utf8')` this test must fail (EAGAIN, empty stdout or a non-zero exit). When the implementer finds that the test does not fail with the old body on this Node version, the run report says "revert check of #125 unverified" with the Node version, and lists it under Open items.
- `lead-guard.test.mjs`, "readStdin: a writer that stalls after a valid JSON object gives null": a child script as above, but its last statement is `process.stdout.write(JSON.stringify(readStdin(0, 200)));` (one call, wait limit 200 ms). The parent writes `'{"tool_name":"Read"}'` at once and does not end stdin until the child exits (end it in the child's `exit` handler, and give the test a 5 s timeout). Expect stdout `null`. The child needs `void process.stdin.fd` (non-blocking fd 0): with a blocking pipe, `readSync` waits and never times out. The main block's `null` → deny path is the same path as the existing `not json` case. Fails with the source body, which gives the text read so far (`'{"tool_name":"Read"}'` parses, and `leadDecision` allows a non-write tool).
- The existing tests of `lead-guard.test.mjs` stay green (the main block still refuses bad JSON: `run('not json')` gives deny).

### End-to-end tests

- `watcher-contracts-jump.test.mjs`, "contracts jump: a plan below a folder named ..cache is inside the root and gets its push state" (mirror of `cj8`): `const w = subWorld('cj11')`; `setPrs('cj11-api', [])`; `w.push()`; `const dotdot = path.join(w.web, '..cache')`; `mkdirSync(dotdot, { recursive: true })`; write `path.join(dotdot, '20261210-090000-contracts-jump-contracts.md')` with `'# Plan: jump\n\n- **Base**: main\n- **Contracts jump**: contracts\n\n## Goal\n\nx\n'`; `register([{ name: 'cj11-api', root: w.api }, { name: 'cj11-web', root: w.web, group: 'cj11-group', watchSubmodules: ['contracts'], plansDir: dotdot }])`. Then `const c = await cardIn('cj11-group', 'blocked')`; expect `c.blockers[0].slug === '20261210-090000-contracts-jump-contracts'`, `c.blockers[0].pushed === false` (a boolean, not null) and `c.blockers[0].push` to match `/^git add -- \.\.cache\/20261210-090000-contracts-jump-contracts\.md\n/`. `finally { unregister(['cj11-api', 'cj11-web']); }`. Fails without step 1: `pushed` is `null` and `push` is `''`.
- No endpoint is added or changed: no access or 401/403 cases.

### Harness constraints

- The real hook writer (Claude Code) cannot run in the test; the late writer is a `spawn` with a timed `stdin.write`, as in the PR #122 self-test. A non-blocking pipe from Claude Code is simulated by reading `process.stdin` in the child before `readStdin()`.
- The watcher test needs the watcher on with ticks (`settle()` through `cardIn()`), as the other contracts jump tests.

### AI output

None.

## Browser test

None — no screen changes: the card HTML (`jumpCardHtml()`) already shows `pushed` and `push` for a blocker; only the server value for a rare folder name changes, and the server test checks it.

## How to verify

```bash
node --test apps/dashboard/test/lead-guard.test.mjs
node --test apps/dashboard/test/watcher-contracts-jump.test.mjs
node --test apps/dashboard/test/contracts-jump.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```

Run them one at a time; the last one (the full suite) runs in the background (`apps/dashboard/AGENTS.md`: server test files one at a time). The new watcher test and the revert check of the `readStdin` test prove the two fixes; no `grep` check is needed.

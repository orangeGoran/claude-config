**Validation round:** 2

## Plan validation: 20261210-151115-dotdot-folder-and-lead-guard-stdin.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Tests / revert check] Step 3 removes `readFileSync` from the `node:fs` import of `lead-guard.mjs`. The revert check in Tests ("with the body `return readFileSync(0, 'utf8')` this test must fail") and in Step 5 ("put back `readFileSync(0, 'utf8')` for one run") do not say that the import comes back too. Without the import, the reverted `readStdin()` throws `ReferenceError: readFileSync is not defined`, the child exits non-zero, and the test fails for the wrong reason. The revert check then "passes" even if `void process.stdin.fd` did not make fd 0 non-blocking. Step 5 is also unclear: putting back the old main block alone does not change the `readStdin` test at all. — evidence: `apps/dashboard/lead-guard.mjs:6` (today's import has `readFileSync`), plan lines 99, 101, 109. — Suggestion: write the revert as "keep `export function readStdin(fd = 0)`, replace only its body with `return readFileSync(fd, 'utf8');`, and add `readFileSync` back to the `node:fs` import for that one run". Have the test collect the child's stderr and put it in the assertion message, and have the run report quote the EAGAIN line of the failing run. Then the run report proves the right reason.
- [Reference implementation / doc comment] The doc comment of the source `readStdin()` says "the hook would see no input and allow a whole read" (`git show origin/auto/20261210-102246-big-file-read-rule:skills/bootstrap-project/templates/core/dot-claude/scripts/big-file-guard.mjs`, the comment above `readStdin`). That is true for big-file-guard (it fails open). It is wrong for lead-guard, which fails closed. — Suggestion: in Step 3, say that the copied comment says "the guard then gets no input and refuses an allowed edit".
- [Tests / timing] The revert check needs the child to call `readSync`/`readFileSync` before the parent writes at 300 ms. On a busy machine, Node startup plus `await import()` can take longer, and the old body then passes. The plan already has a fallback ("revert check of #125 unverified" under Open items), so this is fine. A bigger delay (for example 800 ms) makes the check more reliable and still stays far below the 5 s retry limit.

### Edge cases the plan should address

- Revert run fails with ReferenceError in place of EAGAIN (see the first concern): the run must be able to tell the two failures apart.
- fd 0 closed or invalid (EBADF): `readSync` throws, the outer `catch` gives `''`, `JSON.parse('')` throws, and the guard refuses. This is the same fail-closed path as `not json`, and the plan already covers it (plan line 99). No new test is needed.

### Checks done (evidence)

- Copied `readStdin` body (plan lines 80-96) is the same, line for line, as `readStdin()` in `big-file-guard.mjs` on `origin/auto/20261210-102246-big-file-read-rule`. It compiles with the stated imports: `readSync` (`node:fs`), `isatty` (`node:tty`), `Buffer` (`node:buffer`). `SharedArrayBuffer` and `Atomics` are globals. `Atomics.wait` is allowed on the Node main thread.
- After the change, `lead-guard.mjs` still uses `realpathSync` and `existsSync` (`lead-guard.mjs:19-23,41`). `readFileSync` is used only at line 43, so it can be removed.
- Child script revert check (reasoning; not run, per the review limits). The `process.stdin` getter makes a pipe or a socket fd 0 into a `net.Socket` with `manualStart: true`. Its `Pipe.open(fd)` calls `uv_pipe_open`, which calls `uv__nonblock(fd, 1)`. So fd 0 becomes non-blocking and no read starts. A spawned child's stdio is a libuv socketpair, which `guessHandleType` reports as `PIPE`. With no data, `readFileSync(0)` then throws EAGAIN, and the new loop retries. The idle stdin handle has no active read, so the child exits cleanly. The child imports by file URL, and `argv[1]` is `child.mjs`. So `import.meta.url === 'file://' + realpathSync(argv[1])` (`lead-guard.mjs:41`) is false, and the main block does not run on import. This is not verified by a run: the run's revert check proves it.
- `jumpCards()` condition: `apps/dashboard/server.mjs:2137` is the only `rel.startsWith('..')` line, as Step 1 says. On PR #123's branch it is at `server.mjs:1980`, also still in `server.mjs`, as Context says.
- cj11 test: `subWorld`, `setPrs`, `register`, `unregister` and `cardIn` exist (`watcher.test.mjs:193,194,203,1630,1669`). `plansDir` registration is used by cj8 (`watcher.test.mjs:1972`). `jumpBlockers()` reads `proj.plansDir` (`server.mjs:2077`). `recommendJump()` gives `blocked` when it finds a blocker, after the `checkedAt`, error and diverged checks (`contracts-jump.mjs:139-142`). `jumpPushText()` starts with `git add -- ` + `path.relative(proj.root, file)` (`server.mjs:2100`), so the regex `^git add -- \.\.cache\/…\.md\n` matches. `pushed` is the `.ok` of `git cat-file -e`, which is false for a file that is not on origin. Without Step 1, the test gets `null`/`''` and fails.
- Changelog: `kind: fixed` is in `KINDS` (`.claude/scripts/changelog-validate.mjs:39`). `audience: internal` with no `customer` is correct (lines 166, 181).
- How to verify: `node --test*` (`.claude/settings.json:38`), `node .claude/scripts/changelog-validate.mjs*` (`:46`) and `node .claude/scripts/check-slot.mjs *` (`:36`, also in `RUN_EXTRA_ALLOW` in `auto-pipeline.sh:71`) have allow rules. No deny rule matches. `apps/dashboard/test/contracts-jump.test.mjs` exists. `changelog-validate.mjs` reads `--base` (line 206) and exits 1 on an error (line 257). Each command can fail.
- Consumers of `lead-guard.mjs`: `server.mjs:6499` (hook command path only), `test/conductor.test.mjs:2000` (checks the command text) and its own test. None depends on `readFileSync` or on the main block. The Breaking changes section is correct.
- Round 1 rejected F10: not raised again. No new evidence.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (doc comment wording: see concern)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no endpoint changes)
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
Update the plan at .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Tests (the readStdin revert check) and in Step 5, say exactly how to revert: keep `export function readStdin(fd = 0)`, replace only its body with `return readFileSync(fd, 'utf8');`, and add `readFileSync` back to the `node:fs` import for that one run. Then restore the new file byte for byte. Have the test collect the child's stderr and show it in the assertion message. Have the run report quote the EAGAIN line of the failing run, so a ReferenceError (missing import) cannot count as a valid revert failure. (evidence: apps/dashboard/lead-guard.mjs:6; plan lines 99, 101, 109)
2. In Step 3, say that the copied doc comment says the guard "then gets no input and refuses an allowed edit" (lead-guard fails closed), not "allow a whole read" (the big-file-guard wording). (evidence: readStdin doc comment in big-file-guard.mjs on origin/auto/20261210-102246-big-file-read-rule)
3. Optional: in the readStdin test, write after about 800 ms in place of 300 ms, so the child surely reads before the writer on a busy machine (still far below the 5 s retry limit).

ADD THESE EDGE CASES:
- The revert run must fail with EAGAIN, not with ReferenceError or a missing export.

Do not change anything the validation did not flag.
```

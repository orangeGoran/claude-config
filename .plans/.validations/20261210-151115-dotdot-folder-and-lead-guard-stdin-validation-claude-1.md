**Validation round:** 1

## Plan validation: 20261210-151115-dotdot-folder-and-lead-guard-stdin.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Commands / changelog] Step 6 sets `kind: fix`. The validator accepts only `added, changed, fixed, removed, security, performance` — `.claude/scripts/changelog-validate.mjs:39` (`const KINDS = [...]`), checked at `:165`. A literal `kind: fix` makes the "How to verify" line `node .claude/scripts/changelog-validate.mjs --base origin/main` print FAIL. Fix: write `kind: fixed`.

### Non-blocking concerns
- [Tests / revert check] The first new lead-guard test ("stdin written 300 ms late through the hook") passes on the old code too, so it does not prove the fix. `spawn(..., { stdio: ['pipe', …] })` gives the child a libuv socketpair, and libuv leaves the child's end blocking (`uv_socketpair(..., 0, 0)`). So `readFileSync(0, 'utf8')` at `apps/dashboard/lead-guard.mjs:43` waits until EOF and reads the late, split input with no error. That is different from PR #122: its old code read through `process.stdin`. The plan does not say that this test is a revert check, which is correct. But `/test-review`'s `Revert checks:` line must name only the second test (`readStdin` on a non-blocking fd 0) as the test that fails without the fix. Suggestion: in Tests, label the first test as coverage of the hook path, not as a revert check.
- [Tests / precision] The second test says the child "first reads `process.stdin`". The `process.stdin` getter alone makes fd 0 non-blocking: for a pipe or socket, Node makes a `net.Socket` with `fd: 0` and `manualStart`, and `uv_pipe_open` sets O_NONBLOCK. When the child also calls `.on('data')` or `.resume()`, libuv starts to read during the `await import(...)` and can take the bytes before `readStdin()` gets them (a race with the 300 ms writer). Suggestion: tell the implementer to only touch the handle (for example `void process.stdin.fd;`) and never resume it. With this change the revert claim is sound: `readFileSync(0)` on a non-blocking fd with no data throws EAGAIN, the child exits with an error, stdout is not `{"a":1}`, and the test fails. I reasoned this from the libuv/Node sources and did not run it (review by reading only).
- [Tests / `-e` child] Under `node --input-type=module -e`, `process.argv[1]` is undefined. So the main-block guard at `apps/dashboard/lead-guard.mjs:41` runs `realpathSync('')`. Node resolves `''` to the cwd, so the guard should be false and nothing should throw, but I did not run it. Suggestion: the plan asks the implementer to confirm that the import has no side effect (the child must print only `{"a":1}`). When it does have one, pass an argument after `-e` code, for example `--` and a dummy path.
- [How to verify / exit codes] The two `grep` lines pass when they print nothing, and then they exit 1. A headless step that treats a non-zero exit as a failure can report this wrongly. Suggestion: write "pass = no output (exit 1)" next to them. Use `grep -nF` so the `.` characters in the pattern match only a literal dot. Today the BRE pattern matches only `apps/dashboard/server.mjs:2137`, which I checked.
- [Scope / siblings] Not verified: that ticket #126 exists (I did not run `gh`). The sibling list is complete. A repo grep of `startsWith('..')` finds path checks only at `scripts/test-cost.mjs:243,245`, `skills/bootstrap-project/scripts/render.mjs:1492` and `apps/dashboard/server.mjs:2137`. The other matches are `--` flag checks.

### Edge cases the plan should address
- A `..cache` plans folder in the cj11 test: `jumpBlockers()` (`server.mjs:2074`) reads `proj.plansDir` directly. `recommendJump()` (`contracts-jump.mjs:139-142`) gives `blocked` for any blocker after the first check (`checkedAt`, no error, relation not ahead/diverged). This happens with no `Waits for` line, and also before the upstream PR list is read. So `cardIn('cj11-group', 'blocked')` works. The `w.push()` and `setPrs` calls are harmless but not needed. `card.base` is `main` (`BASE_SCRIPT`, `watcher.test.mjs:1623`). So `pushed` is `false` from `git cat-file -e`, and `push` starts `git add -- ..cache/…` (`jumpPushText`, `server.mjs:2099-2103`). Without step 1, `server.mjs:2137` gives `pushed: null` and `push: ''`, so the test fails as the plan claims. No change needed. This is confirmation only.
- `rel === ''` and a plan file that is a symlink out of the root: the plan keeps today's behaviour (no realpath). That is acceptable, because a jump plan file is written by the server.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`jumpCards()` and the `rel.startsWith('..')` line at `server.mjs:2137`; on PR #123's branch it stays in `server.mjs:1980`; `lead-guard.mjs:43`; the `cj8` test at `watcher.test.mjs:1964`; `relFile()` and `readStdin()` in PR #122's `big-file-guard.mjs`; the selftest "stdin written 300 ms late" at `big-file-guard.selftest.mjs:68`)
- [x] Reference implementation mirrored, deviations justified (fail-closed kept; `rel === ''` stays inside)
- [x] Breaking changes for changed symbols listed (only a new export; PR #122 and PR #123 do not touch `lead-guard.mjs`, its test or `watcher.test.mjs`)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint added or changed)
- [x] Restart after dashboard changes respected (listed under Open items for the worktree run)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (no `skills/` or root `CLAUDE.md` file)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (`docs/plans-dashboard.md:686` names only the hook's job)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. All have allow rules (`.claude/settings.json`: `Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`) and no deny rule matches. But the changelog check fails with `kind: fix` (blocking item 1).

```
Update the plan at .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 6, change `kind: fix` to `kind: fixed`; the validator accepts only added, changed, fixed, removed, security, performance (evidence: .claude/scripts/changelog-validate.mjs:39 and :165).

SHOULD FIX:
1. In Tests, say that the first lead-guard test (late writer through the hook) is coverage only and passes on the old code too (a spawn pipe is blocking in the child, so readFileSync(0) waits); only the readStdin non-blocking test is the revert check (evidence: apps/dashboard/lead-guard.mjs:43).
2. In the readStdin test, say the child only touches the handle (for example `void process.stdin.fd;`) and never calls .on('data') or .resume(), so the stream cannot take the bytes before readStdin() reads them.
3. In the readStdin test, ask the implementer to confirm that importing lead-guard.mjs in a `-e` child (process.argv[1] undefined, guard at apps/dashboard/lead-guard.mjs:41) prints nothing and does not throw; if it does, pass `--` and a dummy argument after the -e code.
4. In How to verify, use `grep -nF` for the two grep lines and write "pass = no output (grep exits 1)".

ADD THESE EDGE CASES:
- None beyond the above.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

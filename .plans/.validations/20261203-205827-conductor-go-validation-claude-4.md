**Validation round:** 4

## Plan validation: 20261203-205827-conductor-go.md

**Verdict:** APPROVE WITH CHANGES

The round 3 fixes are correct and agree across D4, D5, D7, D8, Steps 4–5, Tests and How to verify. I found no new blocking defect. Three small new points are below.

Round 3 fixes checked:

- D4 order (plan .md:48) and Step 4 (plan .md:138) say the same order: request guards, lock, branch, fetch with an explicit refspec, fast-forward, equality, then the plan guards on the files after the fast-forward. The test "Fast-forward brings owner questions" (plan .md:171) fails when the guards run before the fast-forward. OK.
- D5 (plan .md:50) and Step 5 (plan .md:139): a path that was staged by hand is refused before `git add`. So `git reset -q -- <paths>` after a failed add or commit can only reset entries that the server staged. `files` comes from `git diff --name-only <verified> HEAD`. The tests "Staged by hand" (.md:167) and "Commit fails" (.md:168) check these points. OK.
- D7 (plan .md:53): the causes are fixed texts and the log gets the step, the exit code and the cause, never stderr. The test harness collects server stdout and stderr through `child.out()` (`apps/dashboard/test/watcher.test.mjs:116-121`), so the claims "the server log holds no `secret-0000`" and "no `sk-test-0000`" can be tested. OK.
- D8 (plan .md:54): a Map from root to `push` or `pull`. The Wiring row (.md:119), Step 4 and the Harness constraints (.md:187) agree. OK, apart from the concern below.
- "Another upstream is not used" (.md:176) now adds a commit to origin/main, so it fails when the code uses `git pull --ff-only` (`server.mjs:2784`). OK.
- How to verify (.md:204): `.claude/scripts/changelog-validate.mjs` exists and reads `--base` (`changelog-validate.mjs:5,150-157`). It can fail: the base is unknown, or no entry was added under `changelog.d/`. OK.

### Blocking issues

None.

### Non-blocking concerns

- [Breaking changes] The list of `pullRoot()` consumers is not complete. Breaking changes (.md:130) names only the merge flow of the watcher (`server.mjs:3828`). The PR tab merge button also calls `pullRoot()` (`server.mjs:2962`, `notes.push(await pullRoot(proj, base))`), and there the new "Not pulled: a plan push runs in …" text goes into the notes that the page shows. Suggestion: add this consumer. No code change is needed, because the text has the same form as the other "Not pulled" texts.
- [Edge case / D8] Two pulls of the same root can release the lock too early. D8 (.md:54) says that "a second pull of the same root runs as today", and the `finally` releases the lock. The Map holds one value for each root. If two pulls run at the same time, the first one to end deletes the `'pull'` entry while the second `git pull` still runs, so a push can then start its fetch and fast-forward during that pull. Two pulls at the same time are possible: the comment at `server.mjs:2948` stops a button pull and a watcher pull of the same PR, but not the pulls of two different PRs. Suggestion: keep a count of the pulls of each root (for example `'pull:<n>'`, or a second Map), or let a pull delete the entry only when it set it and no other pull runs.
- [Tests / flakiness] The test "One push at a time" (.md:170) sends two POSTs "without waiting" and expects the first (`a`) to win. The two requests come in on two connections, and the server can read the body of `b` first. Then `b` takes the lock, and the assertion "origin gets one commit, with only plan `a`" fails for no real defect. Suggestion: let the `pre-push` hook write a marker file before its sleep, and send the second POST only when the marker exists. The other way: assert that exactly one request succeeds, and that origin holds the plan of that request.

### Edge cases the plan should address

- Two pulls of the same root at the same time while a push waits (see D8 above). This matters because a push during a pull can fast-forward from a ref that is moving, or fail the merge.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`pullRoot` 2778, `conductorLaunch` 6325, `jumpConfirm` 2221, `saveGo` 6228, `gitIn` 2774, `ownsConductors` 5908, `createHash` and `parseJumpLine` imports at 32/55, `proj.doneDir` at 252, the template line at `AGENTS.md.tmpl:90`, the root `AGENTS.md:74`, `changelog-validate.mjs`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the `pullRoot()` call of the PR merge button (`server.mjs:2962`) is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the cross-site 403 and the second-dashboard `NOT_OWNER`; no sign-in exists)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In "Breaking changes", add the PR tab merge button as a consumer of pullRoot(): the new "Not pulled: a plan push runs in <root>. Pull by hand." text goes into the merge notes that the page shows (evidence: apps/dashboard/server.mjs:2962).
2. In D8, make a pull release the root only when no other pull of the same root still runs. Keep a count of the running pulls of each root, or a second Map. The reason: with one 'pull' value for each root, the first of two pulls that run at the same time deletes the entry while the second git pull still runs, and a push can then start (evidence: plan D8; apps/dashboard/server.mjs:2948 stops only two pulls of the same PR).
3. In the test "One push at a time", make the order fixed. Let the pre-push hook write a marker file before it sleeps, and send the second POST (slugs ['b']) only after the marker exists. The other way: assert that exactly one request wins and that origin holds only the plan of that request (evidence: plan Tests "One push at a time").

ADD THESE EDGE CASES:
- Two pulls of the same root at the same time while a push waits for the lock.

Do not change anything the validation did not flag.
```

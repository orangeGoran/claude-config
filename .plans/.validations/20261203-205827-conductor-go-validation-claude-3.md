**Validation round:** 3

## Plan validation: 20261203-205827-conductor-go.md

**Verdict:** APPROVE WITH CHANGES

The round 2 fixes are mostly correct and consistent. Step numbers and cross-references (Breaking changes "step 10", unit tests "step 9" / "step 8", "steps 3–5", "step 1") match the 16 steps. Affected files, Hard rules and Wiring agree. `git push origin <sha>:refs/heads/<base>` is valid: the remote moves only on a fast-forward, and git also updates `refs/remotes/origin/<base>` from the destination ref. The D7 cause texts match git's stderr forms (`[remote rejected] … (pre-receive hook declined)`, `(fetch first)`, `(non-fast-forward)`). `redact()` (apps/dashboard/watch.mjs:177) turns `token=sk-test-0000` into `token=[redacted]`, so the "Push fails" log assertion can pass and can fail. Holding `rootGitBusy` in `pullRoot()` fits its shape: it is async, returns one string, and both callers (server.mjs:2962 merge button, server.mjs:3828 watcher, wrapped in `redact()`) only use that string. One real defect remains in the round 2 F3 fix.

### Blocking issues

- [Edge case / data loss] The F3 fix ("the owner's own staged entries stay") is incomplete: the server's own `git add -- <paths>` replaces the owner's staged version of a path before the commit. D5 runs `git add` on every listed path, then `git commit --only`. When the commit fails, it resets only the paths that were not staged before. A path that the owner had staged (an older version) is now staged with the work-tree version, so the owner's staged content is lost. The "Commit fails" test sets up exactly this case, but it checks only `git diff --cached --name-only`, so it passes while the content is lost. — plan lines 50 (D5: "it runs `git reset -q -- <only the paths that were not staged before>` (the owner's own staged entries stay …)") and 168 (test asserts only the name list) — it breaks the promise of D5 and of decision log round 2 F3, and the test cannot catch it. — Fix: run `git add -- <path>` only for the listed paths that git does not track yet (`git ls-files -- <paths>` gives the tracked ones). `git commit --only -- <paths>` itself commits the work-tree content of tracked paths, and git rolls back the real index when the commit fails (a hook refusal included). On a failure, reset only the paths that this request added. In the "Commit fails" test, assert that the staged content of the validation file is still the older version (`git show :.plans/.validations/<file>` equals the older text), not only that its name is staged.

### Non-blocking concerns

- [Consistency with D7 / round 2 F5] D5 answers `not committed: <first error line, redact()>`. A `commit-msg` or `pre-commit` hook prints its own text, and the answer goes to the conductor chat. D7 keeps all git and hook output out of the answer because `redact()` matches patterns only. — plan line 50 vs line 53 — Use a fixed text (for example `not committed: a git hook or git refused the commit. The dashboard log has the details.`) and put the stderr lines into the server log through `redact()`, as D7 does. The "Commit fails" hook can print `token=sk-test-0000` to prove it.
- [D8 messages] One `Set` of roots cannot tell a push from a pull. Two merge-button merges of the same repo, close together, now make the second `pullRoot()` say "a plan push runs" while no push runs; a push during a pull says "a push of <project> is running". — plan line 54; `pullRoot` callers server.mjs:2962, 3828 — Use a `Map` root → `'push' | 'pull'` and pick the text from the value, or use neutral texts ("a git step of the dashboard runs in <root>").
- [D5 text] "Before the push, three checks:" lists two (`HEAD^` = `<verified>`, and the path list). — plan line 50 — Name the third check (for example "HEAD is the commit that this request made") or write "two checks".
- [D5 file count] `files` is "the same list" as `git add`, so it also counts listed validation files that are already on origin unchanged (a plan revalidated after an earlier push). The output `(1 plan, 3 files)` can then be larger than the commit. — plan line 50 — Count `git diff --name-only <verified> HEAD` instead.
- [Test can pass without the feature] "Another upstream is not used": when local main equals `origin/main`, an implementation that fast-forwards only when local is strictly behind never runs the pull, so the test passes even with `git pull --ff-only`. — plan line 175 — Also put one new commit on `origin/main` (from the second clone), so the fast-forward path runs; then assert local main has the `origin/main` commit and not the `other` commit.
- [Test detail] "One push at a time": name the slugs of the two requests (the same plan is simplest), and state that the busy check and the `add` to the set run with no `await` between them, or two requests that both finish their branch check before the fetch can both pass. — plan lines 54, 170.

### Edge cases the plan should address

- The owner staged an older version of the plan file itself (not only a validation file) — the same content loss as the blocking issue.
- A merge-button pull and a watcher pull of the same repo at the same time — the D8 text is wrong (see above).
- A hook prints a secret on a commit refusal — the answer reaches the conductor chat (see above).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the "Commit fails" test cannot catch the staged-content loss)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In D5, stop running `git add` on paths that git tracks already: run `git add -- <path>` only for listed paths that are untracked (`git ls-files -- <paths>` gives the tracked ones), then `git commit --only -m <message> -- <paths>` (it commits the work-tree content of tracked paths, and git rolls back the real index when the commit fails). On a failure, reset only the paths that this request added. In the "Commit fails" test, assert that `git show :<validation file>` still gives the older staged text, not only that the name is staged. (evidence: plan lines 50 and 168)

SHOULD FIX:
1. In D5, replace `not committed: <first error line, redact()>` with a fixed text, and put the git and hook stderr only into the server log through `redact()`, as D7 does; let the "Commit fails" hook print `token=sk-test-0000` and assert the answer does not hold it. (evidence: plan lines 50, 53)
2. In D8, make `rootGitBusy` a Map of root to 'push' or 'pull' and pick the refusal text from the value, or use neutral texts, so a pull is never reported as a push and the reverse. (evidence: plan line 54; server.mjs:2962, 3828)
3. In D5, fix "three checks" (two are listed) and count `files` from `git diff --name-only <verified> HEAD`. (evidence: plan line 50)
4. In the "Another upstream is not used" test, also put a new commit on origin/main, so the fast-forward path runs. (evidence: plan line 175)
5. In the "One push at a time" test and D8, name the slugs of the two requests and state that the busy check and the add to the set run with no await between them. (evidence: plan lines 54, 170)

ADD THESE EDGE CASES:
- The owner staged an older version of the plan file itself.
- A merge-button pull and a watcher pull of the same repo at the same time.
- A commit hook prints a secret when it refuses the commit.

Do not change anything the validation did not flag.
```

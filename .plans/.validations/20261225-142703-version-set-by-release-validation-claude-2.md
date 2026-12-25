**Validation round:** 2

## Plan validation: 20261225-142703-version-set-by-release.md

**Verdict:** APPROVE WITH CHANGES

The seven blocking findings of round 1 are fixed in the plan. One new blocking finding comes from the round 1 fix "a damaged file stops". This was a review by reading: no test was run.

### Blocking issues
- [Breaking changes / tests] Step 9 breaks an existing test that the plan does not name — `apps/dashboard/features/watcher/routes-watcher-pr-update.test.mjs:56-69` — The test "queue takes and drops its PR lock when a chat is busy" has a git stub that answers each call with `{ ok: true, out: '', err: '' }` (line 60). `readBase()` (`watcher-pr-update.mjs:295-306`) then also gets an empty text for `.claude/bootstrap.json`. By Step 8, a text that is not a JSON object is `{ error }`, so `readBase()` gives a `stop`, and `baseStop()` (`:308-317`, called at `:344-346`) calls `addEvents`, which the test sets to throw (line 35, `never('addEvents')`). Today the same empty text gives `package.json` from `versionFileOf('')` (`pr-update.mjs:61-64`), so the test passes. The file is not in Affected files, Breaking changes or How to verify, so the plan's own checks stay green while the full suite fails after the merge — Fix: keep the Step 8 rule, add this test file to Affected files (the stub answers the read of the answers file as a missing file: `ok: false` with git's "does not exist in" text), and add it to How to verify. If the helper of Step 9 also resolves `origin/<base>` to a commit first, the stub needs a 40-character hash for that call too.

### Non-blocking concerns
- [Discrepancy / integration] The decision "a project with `validateCmd` has no `changelog-validate.mjs`" is not always true — `render.mjs:1260-1262` (the old script is an orphan: "delete by hand"), `references/contracts.md:290` ("an existing one shows as orphan"), `merge-parent.mjs:130-136` (`changelogCommand()` takes that script first when it exists) — A project that moves from the rendered validator to the release mode and has not deleted the old script runs the one-step rule in `/merge-parent`. Each PR with no raise then prints "the version is still …", and Step 10 makes that line a hard stop (today it is tolerated, `:192-195`). So every `/merge-parent` of a PR merges and commits locally, but does not push — Suggestion: in the release mode, `changelogCommand()` skips the old script and takes the project command. Add one test with the old script still in the repo, and correct the sentence in Context.
- [Integration] The version-line stop of Step 10 depends on the words of the rendered validator — `merge-parent.mjs:160` (`the version is still|is not one step|has no version`) — In the release mode the check is always the project's own, with its own words (for example "This PR must not change the version"). Such a line goes to `other` and stops at `:191` with "has a line that blocks the push". The result is safe, but the new message appears only when the project uses the same words — Suggestion: say in Step 10 that any other `x` line already stops, and test both: a line that matches the pattern, and a version line in other words.
- [Stale text] `skill-5-ship/SKILL.md:63` says "a version file changes on every PR". That is false in the release mode, and Step 6 changes only line 110 — Suggestion: make this part neutral for both modes ("and a version file changes often"), or use a text value. The search words of the render test do not find it. A changed default text is fine for the test "no `versionBy` and `"pr"` are equal", because it compares two new renders.
- [Lane] The header says "R1 size: 8 files, limit 4". Not verified: the lane check reads the config of the folder it runs in, and this review could not start it inside the repo — Suggestion: run `node .claude/scripts/lane-check.mjs plan <plan>` in the repo and copy its line. The result `full` is right in any case: `^skills/` is a risky path (`.claude/bootstrap.json:251-255`).
- [Consistency] Affected files says "one test of the PR update" for `watcher-pr-update-a.test.mjs`; the Tests section lists three cases (the parent's version, a nested version file, a broken answers file) — Suggestion: write "three tests".

### Edge cases the plan should address
- The old `changelog-validate.mjs` is still in a release-mode repo — the merge code reads the right version file (from the answers), but the changelog check of `/merge-parent` runs the wrong rule.
- A failed read of the answers file in the PR update (a git error that is not "does not exist") — the plan says retry, but no test proves it. A guess of `"pr"` here pushes an invented version, so one test with a stub is useful.
- Both sides moved to the same version in the release mode (branch `1.6.0`, parent `1.6.0`) — `targetVersion()` returns a version although nothing changes. The merge must still commit, and the message `1.6.0 -> 1.6.0` is harmless. One line in the `targetVersion` tests is enough.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (one wrong statement: the old validator can still exist)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done: `targetVersion()` and `HAS_VERSION_BUMP` are complete; the `readBase()` test is missing)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`check-slot.mjs *` at `.claude/settings.json:38`, `changelog-validate.mjs*` at `:53`; no deny rule matches). One command is missing, see Blocking
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at /Users/gorantubic/Workspace/claude-config/.plans/20261225-142703-version-set-by-release.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add apps/dashboard/features/watcher/routes-watcher-pr-update.test.mjs to Affected files, Breaking changes and How to verify (node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/routes-watcher-pr-update.test.mjs). Its git stub returns an empty text with ok: true for every call, so with Step 8 and 9 the answers file counts as damaged, readBase() stops and the test throws at addEvents. Change the stub so the read of .claude/bootstrap.json fails as a missing file; keep the rule that a damaged file stops. (evidence: apps/dashboard/features/watcher/routes-watcher-pr-update.test.mjs:35 and :56-69; apps/dashboard/features/watcher/watcher-pr-update.mjs:295-317 and :344-346)

SHOULD FIX:
1. In Step 10, make changelogCommand() skip an old .claude/scripts/changelog-validate.mjs in the release mode and take the project command. Correct the Context sentence that says such a project has no changelog-validate.mjs, and add a test with the old script still in the repo. (evidence: skills/bootstrap-project/scripts/render.mjs:1260-1262; skills/merge-parent/merge-parent.mjs:130-136 and :192-195)
2. In Step 10, say that a version line in the project's own words already stops as an "other" line, and test both forms. (evidence: skills/merge-parent/merge-parent.mjs:160 and :191)
3. In Step 6, also change "a version file changes on every PR" so it is true in both modes. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:63)
4. Copy the Lane line from a run of lane-check.mjs in the repo. (evidence: .claude/bootstrap.json:251)
5. In Affected files, write that watcher-pr-update-a.test.mjs gets three tests, as the Tests section lists.

ADD THESE EDGE CASES:
- The old changelog-validate.mjs is still in a release-mode repo.
- A failed read of the answers file in the PR update that is not "does not exist": a retry, no push.
- Branch and parent moved to the same version in the release mode: the merge commits and the version stays.

Do not change anything the validation did not flag.
```

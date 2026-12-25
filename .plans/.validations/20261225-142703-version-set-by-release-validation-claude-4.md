**Validation round:** 4

## Plan validation: 20261225-142703-version-set-by-release.md

**Verdict:** APPROVE

The round 3 findings are closed: `setupAt()` reads only the answers (step 10), so a default-mode push with a version file that is not a `package.json` works as today; `start()` checks the answers before the "Already up to date" path; the render refuses an unsafe path (step 1); `changelogCommand()` gets `setup`. No new blocking issue was found.

### Blocking issues
- None.

### Non-blocking concerns
- [Robustness] Steps 9 and 10 tell a missing answers file from a failed read by the English text of git's error — `skills/merge-parent/merge-parent.mjs:67`, `apps/dashboard/server.mjs:428-432` (git runs with the user's `ENV`, `:240`, with no `LC_ALL`) — With a git that prints another language, a project with no `.claude/bootstrap.json` would get "retry" in each tick of the PR update, until the 24-hour limit drops it. Today a failed `git show` of `changelog-validate.mjs` there is only "no file" (`watcher-pr-update.mjs:118-119`), so this is a new dependency of the default mode. Suggestion: set `LC_ALL=C` for this read, or list the file first with `git ls-tree --name-only <commit> -- .claude/bootstrap.json` (exit 0 and an empty output means a missing file). The second form needs another answer of the git stub than the one that the plan names.
- [Clarity] Step 4 says that a breaking change starts its `internal` note with `BREAKING:` "as the current rule says", but the current rule asks for it only while the version is `0.x` — `templates/modules/changelog/changelog.d/AGENTS.md.tmpl:15`, `changelog-entry/SKILL.md:92`, `changelog.d/README.md:41` — In the release mode the release command reads this word, so it is necessary at each version. Suggestion: write "at each version, not only `0.x`".
- [Clarity] Step 6 makes the words "and a version file changes on every PR" empty, but a comma stands before them — `templates/core/dot-claude/skills/skill-5-ship/SKILL.md:63` — Put the comma into the text value, else the sentence ends with ", .".

### Edge cases the plan should address
- A git with translated messages and a project with no answers file — see the first concern.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `targetVersion`, `versionFileOf` and `versionFields` are used only in `merge-parent.mjs`, `watcher-pr-update.mjs` and `pr-update.test.mjs`)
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38` and `:53`; no test was run in this review)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at /Users/gorantubic/Workspace/claude-config/.plans/20261225-142703-version-set-by-release.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In steps 9 and 10, do not depend on the language of git's messages when you tell a missing answers file from a failed read: set LC_ALL=C for that read, or check the file first with git ls-tree. (evidence: skills/merge-parent/merge-parent.mjs:67, apps/dashboard/server.mjs:428-432)
2. In step 4, say that in the release mode the BREAKING: word is necessary at each version, not only 0.x. (evidence: skills/bootstrap-project/templates/modules/changelog/changelog.d/AGENTS.md.tmpl:15)
3. In step 6, include the comma before "and a version file changes on every PR" in the text value. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:63)

ADD THESE EDGE CASES:
- A git with translated messages and a project with no .claude/bootstrap.json: the PR update works as today.

Do not change anything the validation did not flag.
```

**Validation round:** 3

## Plan validation: 20261225-142703-version-set-by-release.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Breaking change] Step 10 uses `fieldsAt('origin/' + parent)` inside `publish()`, and this changes the default mode — `skills/merge-parent/merge-parent.mjs:70-71` (`fieldsAt()` stops the run for a version file that is not a `package.json`), `:308-312` (with no incoming commits, `start()` calls `publish()` before it reaches `fieldsAt()` at `:315`), `:252-257` (only an unpushed merge plus a version line reads it today) — A default-mode project with `VERSION_FILE = 'pyproject.toml'` can push today when the branch already holds the parent: `publish()` never reads the version file when the check passes. This is also the route after "set the version by hand": the owner commits the merge and runs `/merge-parent` again. Both parts of step 10 that need the mode in `publish()` (the stop on a version line, and `changelogCommand()`, which must know the mode before the check runs) lead to a `fieldsAt()` call there. If `changelogCommand()` gets the mode that way, each such run stops with "is not a package.json". If only the version-line stop does, the run stops when the branch has not raised its version. Both contradict "The default mode does not change" (plan line 126) and the hard rule at plan line 36. — Fix: add a small reader in `merge-parent.mjs` that reads only `.claude/bootstrap.json` at a ref and returns the `versionSetupOf()` result (stop on `{ error }` or a failed read). `fieldsAt()` uses it first, and `publish()` uses it alone, one time, for both `changelogCommand()` and the version-line stop. Add a default-mode test: `VERSION_FILE = 'pyproject.toml'`, an open PR, nothing incoming, one unpushed commit → `RESULT: pushed`, with a PASS check and with a "the version is still" line.

### Non-blocking concerns
- [Clarity] Step 10 does not say how `changelogCommand(parent, labels)` learns the mode — `merge-parent.mjs:130` and its only call at `:180` have no mode input — Name the new argument and its source (the mode at `origin/<parent>`).
- [Clarity] Step 8 says "for null (no file) for an object with no `changelog`": a comma or "and" is missing (plan line 117) — Write it as a list: null; an object with no `changelog`; no `changelog.versionBy`; the value `'pr'`.
- [Consistency] The render accepts a version file that the merges refuse: `render.mjs:252` allows `..` and a leading `/` (`/^[\w./-]+$/`), while the safe-path rule (`pr-update.mjs:67`) refuses them — With `"release"`, such an answer renders without an error and then stops each merge. Refuse it in `checkParams()` for `"release"`, or accept the later stop and say so.

### Edge cases the plan should address
- Nothing incoming, default mode, version file that is not a `package.json` — the blocking issue above.
- Nothing incoming, release mode, an open PR and a check that passes — the push must work, with the project command and not an old script. The planned old-script test can cover it with one more run.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the new read in `publish()` is not listed
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected — a default-mode project can get another result (blocking issue)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38` and `:53`; no test was run in this review)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at /Users/gorantubic/Workspace/claude-config/.plans/20261225-142703-version-set-by-release.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 10, do not call fieldsAt() from publish(). Add a reader in merge-parent.mjs that reads only .claude/bootstrap.json at a ref and returns the versionSetupOf() result (stop on { error } or a failed read). fieldsAt() uses it first; publish() uses it alone, one time, for changelogCommand() and for the stop on a version line. Add a default-mode test: VERSION_FILE = 'pyproject.toml', an open PR, nothing incoming, one unpushed commit gives RESULT: pushed, with a PASS check and with a "the version is still" line. Add the new read to Breaking changes. (evidence: skills/merge-parent/merge-parent.mjs:70-71, :308-315)

SHOULD FIX:
1. In step 10, name the new mode argument of changelogCommand() and say that it comes from origin/<parent>. (evidence: skills/merge-parent/merge-parent.mjs:130, :180)
2. In step 8, write the cases that give { by: 'pr' } as a clear list; a word is missing after "null (no file)". (evidence: plan line 117)
3. In step 1, refuse a versionFile with ".." or a leading "/" when versionBy is "release", or say that the merge stops on it. (evidence: skills/bootstrap-project/scripts/render.mjs:252, apps/dashboard/core/pr-update.mjs:67)

ADD THESE EDGE CASES:
- Nothing incoming, default mode, a version file that is not a package.json: the push works as today.
- Nothing incoming, release mode, a check that passes: the push works with the project command.

Do not change anything the validation did not flag.
```

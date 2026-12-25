**Validation round:** 1

## Plan validation: 20261225-142703-version-set-by-release.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy / wiring] In the release mode, the merge code never reads the `changelog.versionFile` that Step 1 makes mandatory — `skills/bootstrap-project/scripts/render.mjs:1260-1262` (with `validateCmd`, no `changelog-validate.mjs` is rendered), `apps/dashboard/core/pr-update.mjs:62` (`versionFileOf(null)` gives `package.json`), `skills/merge-parent/merge-parent.mjs:65-68`, `apps/dashboard/features/watcher/watcher-pr-update.mjs:118-119` and `:299-300` — Release mode always has `validateCmd`, so the script is absent and the version file is always guessed as the root `package.json`. With `versionFile: "apps/web/package.json"`, a branch on `1.5.0` and a parent on `1.6.0` conflict in a file that is not `fields.file`; `classifyConflicts()` then returns `'other'` (`pr-update.mjs:143-146`), and the dashboard stops with "merge conflict" where the Goal promises `1.6.0`. An unused old script that was not deleted (render.mjs:1262 leaves the delete to the owner) can also name a wrong file. The guess exists today for each project with `validateCmd`, but this plan reads the answers file at the same ref and builds a mode on it — Fix: with `versionBy: "release"`, take the version file from `changelog.versionFile` of the same answers text, through the same safe-path check as `versionFileOf()`. Do it in `fieldsAt()`, `updateOnePr()` and also `readBase()`, so the statement in Step 9 "`readBase()` needs no change" goes. Say what happens for a file that is not a `package.json`: `versionFields()` returns null for it, and both callers then stop before the merge.
- [Tests] The merge tests can pass with a setup that release mode never has — `test/merge-parent-script.test.mjs:39` (`setup()` always commits a `changelog-validate.mjs` with `VERSION_FILE`), `apps/dashboard/features/watcher/watcher-helpers.mjs:519-520` (`CV`, `VALIDATE`) — the plan names no fixture without the script, so the finding above stays hidden — Fix: the release-mode tests of `/merge-parent` and of the PR update use a repo with no `changelog-validate.mjs`, a `.claude/bootstrap.json` with `versionBy`, `versionFile` and `validateCmd`, and one case with a nested version file. For the PR case of `/merge-parent`, the check command comes from `changelog.d/AGENTS.md` (the existing test at the end of the file shows how).

### Non-blocking concerns

- [Scope] Step 7 (no link line for a parent plan) has nothing to do with the version. The Goal does not name it, and the Context lists no decision or reason for it. It also changes the texts of every project, and this repo's own `docs/roadmap.md` says that it is "the list of parent plans" and `AGENTS.md` (Plans) says "`docs/roadmap.md` links each parent plan" — Suggestion: move it to its own plan, or add it to the Goal and to "Decisions taken" with the owner's reason, and say what happens to this repo's `AGENTS.md`, `.claude/skills/skill-1-plan/SKILL.md` and roadmap (the next upgrade, or by hand).
- [Tests] The render test "no rendered file asks for a raise" cannot search all rendered files for "version raise" — `templates/core/dot-claude/scripts/lane-check.mjs:339` and `lane-check.selftest.mjs:81` hold that text in every render — Suggestion: search only the rendered `.md` and `.yml` files, and name them.
- [Template engine] Step 5 says that a part of a line "shows only with `HAS_VERSION_BUMP`", but `@@IF@@` works only on a whole line — `render.mjs:1198` — the two lines are `skill-1-plan/SKILL.md:214` and `phase-document-commit.md:45` and `:48` — Suggestion: say how: a text placeholder from `buildVars()` (as `CHANGELOG_NO_ENTRY_SHORT`), or two full copies of each line. The existing test `test/bootstrap-project-pipeline-skill.test.mjs:733` needs "One path per item" and "the version raise" in the default mode.
- [Failed read] Step 10 stops when the read of the answers file fails; Step 9 does not say what the dashboard does — `watcher-pr-update.mjs:118-119` treats every failed `git show` as "no file" — a git error would mean `'pr'`, and the dashboard would push `1.7.0`, the exact error of the Goal — Suggestion: only a missing file means `'pr'`; any other failure is `retry(...)`.
- [Wrong message] A release-mode merge gives `versionCase: 'step'` — `merge-parent.mjs:355` and `:193-194` — a version line of the check then stops with "the version line is wrong after the version step", but no step was made — Suggestion: name this in Step 10 and give the release mode its own text.
- [Consistency] Step 4 writes `BREAKING`; the existing rule is `BREAKING:` — `changelog-entry/SKILL.md` Step 3b, `changelog.d/README.md:41`, `changelog.d/AGENTS.md.tmpl:15`. The reason "the release reads that word" is about a release tool that this repo does not have: not verified — Suggestion: use `BREAKING:` and say that the project's release must read it, in the `contracts.md` row too.
- [Docs] Step 11 names "the changelog row" of `checklist.md`, but two rows are affected: `checklist.md:35` ("the one-step version raise") and `:100` (the interview). In `contracts.md`, row `:289` ("The file whose `version` each PR raises by one step") is also wrong for the release mode — Suggestion: name all three rows.

### Edge cases the plan should address

- An open PR that raised the version before the switch to `"release"`, with no release on the parent yet (merge base `1.4.0`, PR `1.5.0`, parent `1.4.0`) — the keep rule leaves `1.5.0`, and a gate that refuses a raise in a PR stays red. "Old data: none" is not true for these PRs. Say who removes the raise.
- Two releases at the same time: a release branch on `1.6.0` takes in a parent that moved from `1.4.0` to `1.5.1` (a hotfix) — "the parent's version wins" sets the release branch back to `1.5.1`. This is against the plan's own reason "a release branch must keep its new version". Decide: keep the higher version, stop, or accept it and write it down.
- A sprint branch or a branch with no PR now goes through `targetVersion()` in the release mode — its errors (a parent with no version, a file that does not parse) stop a merge that passes today (`merge-parent.mjs:95`). Say that this is intended.
- `versionBy: "release"` with the changelog module off — the flags are on, but there is no gate and no `changelog.d/`. Say if this is an error or has no effect.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [ ] Reference implementation mirrored, deviations justified (the version file is not read from the answers)
- [x] Breaking changes for changed symbols listed (consumer search done: `targetVersion()` has the two named consumers and its test; every `HAS_VERSION_BUMP` template file is in Affected files)
- [ ] Wiring & registration matches the code (`readBase()` also needs the version file of the answers)
- [ ] Scope stays inside the goal; no open decision is taken silently (Step 7)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (tests are planned, but with a fixture that release mode never has)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`check-slot.mjs *` and `changelog-validate.mjs*` in `.claude/settings.json`; no deny rule matches). They were not run: this review only reads
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261225-142703-version-set-by-release.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the release mode, read the version file from changelog.versionFile of .claude/bootstrap.json at the same ref, with the same safe-path check as versionFileOf(). Do it in fieldsAt(), updateOnePr() and readBase(), and remove "readBase() needs no change" from Step 9. Say what happens for a file that is not a package.json. (evidence: skills/bootstrap-project/scripts/render.mjs:1260-1262, apps/dashboard/core/pr-update.mjs:62, skills/merge-parent/merge-parent.mjs:65-68, apps/dashboard/features/watcher/watcher-pr-update.mjs:118-119 and 299-300)
2. Make the release-mode merge tests use a repo with no changelog-validate.mjs and an answers file with versionBy, versionFile and validateCmd, with one case for a nested version file. (evidence: test/merge-parent-script.test.mjs:39, apps/dashboard/features/watcher/watcher-helpers.mjs:519-520)

SHOULD FIX:
1. Move Step 7 (the parent plan link) to its own plan, or add it to the Goal and the decisions with the owner's reason, and say what happens to this repo's own AGENTS.md, skill-1-plan and roadmap. (evidence: AGENTS.md "Plans", docs/roadmap.md line 5)
2. Limit the "no rendered file asks for a raise" test to the rendered .md and .yml files. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/lane-check.mjs:339)
3. Say how a part of a line follows the flag: a text placeholder or two full lines. (evidence: skills/bootstrap-project/scripts/render.mjs:1198, skill-1-plan/SKILL.md:214, phase-document-commit.md:45 and 48)
4. In Step 9, only a missing answers file means "pr"; any other failed read is a retry. (evidence: apps/dashboard/features/watcher/watcher-pr-update.mjs:118-119)
5. Give the release mode its own stop text for a version line of the changelog check. (evidence: skills/merge-parent/merge-parent.mjs:193-194 and 355)
6. Write BREAKING: with the colon, as the existing rule does, and document in contracts.md that the project's release reads it. (evidence: skills/bootstrap-project/templates/modules/changelog/changelog.d/README.md:41)
7. Name the rows to update: checklist.md:35 and :100, contracts.md:289.

ADD THESE EDGE CASES:
- An open PR that raised the version before the switch, with no release on the parent yet.
- A release branch on 1.6.0 that takes in a parent on 1.5.1 (a hotfix): the parent's version would set it back.
- A sprint branch or a branch with no PR, when targetVersion() gives an error in the release mode.
- versionBy "release" with the changelog module off.

Do not change anything the validation did not flag.
```

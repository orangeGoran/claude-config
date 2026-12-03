**Validation round:** 4

## Plan validation: 20261203-150721-remove-pr-feedback-module.md

**Verdict:** APPROVE WITH CHANGES

The round 3 edits hold against the code. I found no blocking issue. Three small points: two places in the text do not agree with each other, and there is one edge case in the interactive handoff.

### Blocking issues

None.

### Checked against the repo (round 3 edits)

- Step 15: `lstatSync` and `rmSync` are already imported (`skills/bootstrap-project/scripts/upgrade-run.mjs:44-45`). `symlinkedPath(root, paths)` (`render.mjs:1304-1314`) walks each path with `lstatSync` and swallows errors, so the new `retiredPresent()` filter (ENOENT/ENOTDIR = not there, other errors thrown) must run first, as the plan says. The check sits before the "nothing to upgrade" check (`upgrade-run.mjs:763`), which comes after the render (`:757`) and before Claude (`:776`). So a throw at that point stops the run before Claude, and the catch at `:878-885` drops the worktree. The new error text starts like the existing one at `:773`, so a match on "is a symlink or lies under one" works for both.
- Symlinked-parent test: `lstat` of `.claude/skills/pr-feedback/SKILL.md` through a symlinked `.claude/skills` with no file gives ENOENT, so no check runs and the run ends "nothing to upgrade". Without the filter, `symlinkedPath` finds the `.claude/skills` link and throws, so the test can fail. The plan states that it passes on today's code: this is correct.
- `retiredPresent()` unit test: a folder with mode `0o000` gives EACCES on `lstat` of a child on macOS and Linux. The root skip is right. The test file loads the script with `await import(SCRIPT)` and a destructure (`test/bootstrap-upgrade-run.test.mjs:17`). The main guard at `upgrade-run.mjs:1050` prevents a run on import. So adding `retiredPresent` to that destructure is all the wiring the test needs.
- Step 16: `git rm -q --ignore-unmatch -- <paths>` in a fresh worktree has no local changes to refuse. The `git add` at `:840` and the `--cached --quiet` check at `:841` see the staged delete. `retired.length` added to the condition at `:818` makes the checks run before the apply. This is correct.
- Step 18: since git 2.0, `git add -- <path>` stages the removal of a tracked file that was deleted. This is correct for a tracked file (see the edge case below).
- Step 7: the template list items and the `@@IF@@`/`@@END@@` lines inside the follow-up rule are indented 2 spaces (`skills/bootstrap-project/templates/core/AGENTS.md.tmpl:93-108`). "Commit by path." is at `:97`, and the `MOD_DECISION_SHEET` switch is already used in this list at `:106-108`. The new bullet and its switch match. "Such a turn is not an answer-only turn" correctly overrides the answer-only skip at `:92`.
- Step 22: the four lines exist in the hands-off parent at `:45`, `:99`, `:101` and `:104`. The open item is at `:207`, and the Files lists of plans 2 and 8 are at `:155` and `:203`.
- How to verify: `node .claude/scripts/changelog-validate.mjs --base origin/main` is real. It is allowed in `.claude/settings.json:43` and used by `.github/workflows/changelog-gate.yml:55`. It counts an untracked new entry (`changelog-validate.mjs:164`), and it fails with "The branch adds no file under changelog.d/" when the entry is missing (`:182`). `VERSION_FILE` is empty (`:29`), so it needs no version step.
- Wiring table and Breaking changes: `RETIRED_MODULES` is imported by `upgrade-run.mjs`, and `retiredPresent` is exported and imported by the test. Both agree with steps 15 and 21.

### Non-blocking concerns

- [Discrepancy] The Goal example says the run "runs `git rm -q -- .claude/skills/pr-feedback/SKILL.md`" (plan line 18), but step 16 now runs `git rm -q --ignore-unmatch -- …` and then `rmSync`. Suggestion: make line 18 match step 16.
- [Discrepancy] Step 22 rewrites only the start of the parent line at `.plans/20261127-233245-hands-off-pipeline-parent.md:45`. The full line ends "… and only a comment counts as a "no" (Step 4, "Keep the owner's ticks").", and that "Step 4" is the Step 4 of the removed pr-feedback skill. If you keep only the new start, the line still points to a step that no longer exists. Suggestion: write the full new line, with no "(Step 4, …)" ending.
- [Edge case] Step 18, interactive `--upgrade`: `git add -- <path>` fails with "pathspec did not match any files" when the deleted retired file was never tracked. It fails with "paths are ignored" when the project's `.gitignore` covers it. In the main checkout, either case can happen, because the owner's tree is not a fresh worktree. Suggestion: put the path in the handoff only when `git ls-files --error-unmatch -- <path>` finds it; otherwise only say that the file was deleted.

### Edge cases the plan should address

- An untracked or ignored retired file in the interactive upgrade (step 18). The handoff `git add` line must not fail.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint: not applicable)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261203-150721-remove-pr-feedback-module.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In the Goal example, step 4, change "runs `git rm -q -- .claude/skills/pr-feedback/SKILL.md`" to match step 16 (`git rm -q --ignore-unmatch -- …`, then the file is removed). (evidence: plan line 18 vs plan step 16)
2. In step 22, give the full new text of the hands-off parent Findings line, with no "(Step 4, "Keep the owner's ticks")" ending: that step belongs to the removed pr-feedback skill. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:45)
3. In step 18, put the retired path in the `git add` handoff only when git tracks it (`git ls-files --error-unmatch -- <path>`). For an untracked or ignored file, only say that it was deleted: `git add -- <path>` fails for such a path. (evidence: skills/bootstrap-project/SKILL.md:48 Step 3a, plan step 18)

ADD THESE EDGE CASES:
- An untracked or gitignored retired file in the interactive upgrade: the handoff must not print a `git add` line that fails.

Do not change anything the validation did not flag.
```

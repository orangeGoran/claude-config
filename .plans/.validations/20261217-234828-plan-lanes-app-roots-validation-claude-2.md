**Validation round:** 2

## Plan validation: 20261217-234828-plan-lanes-app-roots.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are correct and complete. No blocking issue is left. Three small points make the step 0 rehash and the two tests more precise.

### Round-1 fixes checked

- `render.mjs . --rehash` exists and the command form is right: the usage line is `node render.mjs <repo> --rehash` (`skills/bootstrap-project/scripts/render.mjs:7`). The flag is parsed at render.mjs:1711. The repo comes from the first positional argument (render.mjs:1736). The branch at render.mjs:1797-1803 writes only `renderHash` into `.claude/bootstrap.json`. `skills/bootstrap-project/SKILL.md:22` asks for it after a hand edit. `~/.claude/skills/bootstrap-project/...` is the symlink of this repo's `skills/`, so the path is generic and correct.
- Today FOOTPRINT_ROOTS (`.claude/scripts/plan-lanes.mjs:42`) is `apps/dashboard/, apps/dashboard/page/, apps/dashboard/features/, apps/scout/, apps/plans-mac/, test/, scripts/, skills/, docs/, .github/`. layout.folders (`.claude/bootstrap.json:164-200`) is `apps/dashboard/, apps/dashboard/page/, apps/dashboard/features/, apps/scout/, apps/plans-mac/, test/, scripts/, skills/, docs/`. The render rule (render.mjs:900: folders, then `docs/`, `scripts/` and `.github/` in a Set) gives exactly today's FOOTPRINT_ROOTS. After step 0 (two entries after `apps/scout/` in both files), the folders plus `.github/` equal the new FOOTPRINT_ROOTS in the same order. So the equality part of test 1 passes after step 0.
- In test 1, the app part fails before step 0 and passes after it. The tracked app folders are `apps/ab-test`, `apps/dashboard`, `apps/plans-mac`, `apps/scout` and `apps/test-worker` (`git ls-tree -d --name-only HEAD apps/`). The counts 16 and 23 are correct (`git ls-files apps/test-worker apps/ab-test`). The regex `/^const FOOTPRINT_ROOTS = (.*);$/m` captures the `[...]` of line 42. JSON.parse works after the quote swap, because no path has a quote in it.
- Test 2 is possible. bootstrapRepo(edit) (`test/bootstrap-project-helpers.mjs:25-35`) renders with the edited answers. checkParams does not check that a layout path exists. plan-lanes reads tracked files with `git ls-files` (plan-lanes.mjs:202), so `git add` plus a commit with a made-up identity puts `apps/test-worker/worker.mjs` into `trackedSet`. The file test at `test/bootstrap-project-plan-lanes.test.mjs:227-229` already commits in a rendered repo in this way. resolveName() (plan-lanes.mjs:221-227) returns a new file under a root as `{file}`. With no root entry, it returns `{unresolved}`. A plan with no hard file is in `excluded` together with its `unresolvedNames` (plan-lanes.mjs:595-597, 723-732). So each assertion of test 2 can be checked against the JSON.
- The run steps (1-3) need no `.claude/` write. Step 0 and step 4 are both marked as owner steps. The two How to verify commands match `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`), and they are the "Test (one file)" and "Test (full)" rows. The plan has no `--json`, `node -e` or other unallowed command left. The test file is in the npm test glob (`package.json:10`, `test/*.test.mjs`).
- The order fix is correct. AGENTS.md:29-30 has `apps/ab-test/` and then `apps/plans-mac/`, so the new `apps/test-worker/` row goes between them. The step 0 `what` text of `apps/ab-test/` is the same as AGENTS.md:29.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / step 0] `--rehash` stores the hash of the current render (render.mjs:1490-1496). When the setup already has an open template update before step 0 (saved hash differs from the current render), the rehash hides that update. render.mjs:1623 avoids this for its own flow ("--rehash after the hand work only when the setup was current"), and SKILL.md:55 does the same. Suggestion: in step 0, first run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs . --status` and check that `hash` equals `saved`. When they differ, run the open upgrade first (or skip the rehash and say so). I did not check if the saved hash is current today (that needs a run of render.mjs).
- [Tests / test 1] The plan writes the render rule by hand ("followed by docs/, scripts/, .github/ with duplicates removed"). render.mjs:900 also cuts a leading `./` and adds a missing trailing `/`. Today's data needs neither change, so the test passes. Suggestion: apply the same two replaces in the test, or compare with `render.buildVars(answers).LANES_ROOTS` (buildVars is exported at render.mjs:640, LANES_ROOTS is set at render.mjs:1019, and the helpers export `render` at helpers.mjs:59). Not verified: buildVars may need partsOff() for the real answers file.
- [Tests / test 2] Say how the commit is made: `execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', ...])` as at test file line 227, or `runGit` with `GIT_ID` (helpers.mjs:190-193). Commit only the one file. Then `configWarnings` lists the other roots as "no tracked file", which does not change `plans` or `excluded`. Use `git add -A` only when the test does not care about the warnings.

### Edge cases the plan should address

- A new app folder that has no tracked file yet (a plan that creates `apps/<new>/`): test 1 does not see it, because it reads `git ls-files`. This is acceptable, because the first plan of such an app adds the folder entry. One sentence in Tests can say this.
- A saved renderHash that is already stale before step 0 (see the first non-blocking concern).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: FOOTPRINT_ROOTS is read only in plan-lanes.mjs, its template, and the drift test `test/bootstrap-project-run-rules.test.mjs:238`, which works on a rendered repo)
- [x] Wiring & registration matches the code (no new wiring; the test file is in the npm test glob)
- [x] Scope stays inside the goal; no open decision is taken silently (the step 0 owner question is intended)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up names in tests; `~/.claude/...` is a generic path)
- [x] Global rules affect every project respected (no change to the template or skills/)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (`layout.folders[]` keeps `{path, what}`)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261217-234828-plan-lanes-app-roots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 0, before the edits, run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs . --status` and check that `hash` equals `saved`. When they differ, apply the open upgrade first, or skip the rehash and say so. Without this check, `--rehash` hides an open template update. (evidence: skills/bootstrap-project/scripts/render.mjs:1623, :1797-1803; skills/bootstrap-project/SKILL.md:55)
2. In test 1, normalize the layout paths as render.mjs does (cut a leading `./`, add a missing trailing `/`), or compare with `render.buildVars(answers).LANES_ROOTS`. (evidence: skills/bootstrap-project/scripts/render.mjs:900, :640, :1019; test/bootstrap-project-helpers.mjs:59)
3. In test 2, say how the tracked file is committed: git with the made-up identity `-c user.name=Ana Example -c user.email=ana@example.test`, as test/bootstrap-project-plan-lanes.test.mjs:227-229 does, or runGit with GIT_ID (test/bootstrap-project-helpers.mjs:190-193). Commit only that file. (evidence: .claude/scripts/plan-lanes.mjs:202)

ADD THESE EDGE CASES:
- A new app folder with no tracked file is not seen by test 1 (it reads git ls-files). The first plan of such an app adds its layout.folders entry.

Do not change anything the validation did not flag.
```

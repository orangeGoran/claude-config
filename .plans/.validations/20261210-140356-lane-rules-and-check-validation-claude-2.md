**Validation round:** 2

## Plan validation: 20261210-140356-lane-rules-and-check.md

**Verdict:** APPROVE WITH CHANGES

Most of the round 1 fixes hold together. The decisions, Contracts, Steps 1–4, 6 and 8, and Tests agree on: `--no-renames`, `diffChange()` exported, `node:util`, null = missing, `BULLET_RE`, the gitignore form, and fast → full counting as an accepted fix. I checked every symbol the plan names against the repo: `e2ePathsOf()`, `ignored()`, `versionlessText()`, `versionlessJson()`/`versionlessToml()`, `changedPaths()`, `normalVersionFile()`, `git()`, `lines0`, `oneLine` (suite-mark.mjs:82–313), `sectionsOf()`, `waitsForLines()`, `MIGRATION_HINTS`, the `addsMigration` regex (plan-lanes.mjs:67,155,172,517), `BULLET_RE`, `sectionBullets()`, `ownerQuestions()`, `NO_QUESTION_RE` (conductor.mjs:427–473), `PLAN_SECTION_SWITCHES`, the `e2ePaths` block, `CHECK_SLOT_RULE`, `usageRows` (last row `Test check-slot.mjs`), and the `allow` order (render.mjs:89,252–259,500,624–636,667–670). They all exist as the plan states. Two gaps are left in the `diff` rules: one round 1 fix did not fully land, and one hole sits in the new submodule rule.

### Blocking issues

- [Edge case / round 1 C3 not fully landed] The line rule does not cover an untracked folder, but the submodule rule makes one a changed path. Evidence: plan:42 ("How lines count in `diff`") defines binary, symlink, text file and empty file, but not a folder. plan:127 (step 4) adds "each untracked path that is a folder (an embedded repo)" to `submodules`, and that path also stays in the kept untracked paths whose lines are counted. `git ls-files --others --exclude-standard` lists a nested repo as `vendor/tool/` (precedent: suite-mark.selftest.mjs:810). Why it breaks: a plain `readFileSync` on that path throws EISDIR, so `diff` exits 2. Also, R1 lines runs before R2 in `checkPaths()` (plan:126), so the count of the folder decides R1 before the submodule rule can give R2. The test at plan:172 ("an untracked embedded repo folder → R2") then fails, or the implementer has to invent a rule. Round 1 accepted C3 ("folder … not defined"), but the decision does not say it. Fix: add to the line rule "an untracked folder (an embedded repo) counts 0 lines and is not read; it gives R2 through `submodules`". Also add to step 4 "a path that ends in `/` is not read".

- [Edge case / submodule rule] The R2 submodule rule depends on the project's submodule ignore settings. Evidence: plan:41 and plan:127 use `git diff --no-renames --raw -z <mb> --`, `--name-only` and `--numstat` without `--ignore-submodules=none`. Git honours `submodule.<name>.ignore` in `.gitmodules` and `diff.ignoreSubmodules` in the git config. With `ignore = dirty`, a dirty submodule is not listed. With `ignore = all`, a new submodule commit is not listed either. suite-mark.mjs does not depend on these calls: it reads every index submodule and checks it with `git -C <sub> status` (suite-mark.mjs:118,188–195). The plan replaces that with the diff only (plan:79, step 1). Why it breaks: the guard of plan 3 (`lane-check.mjs diff`) lets a submodule change through as `fast` in such a project. That is the case X3 wanted to close. Fix: add `--ignore-submodules=none` to the three `git diff` calls in step 4 and in the line rule. Add a self-test case: a `.gitmodules` with `ignore = all` plus a new submodule commit → `R2 dependency: submodule <path>`.

### Non-blocking concerns

- [Wrong reference / skill text order] Step 8 says "Step 0, after `<max>`: Read the `- **Lane**:` line of the plan header". In the template, the `<max>` bullet comes before the bullet that resolves the plan (skill-auto-validate-plan/SKILL.md:28 is `<max>`; :29–34 resolve the plan, in two `MOD_STEP_GATE` variants). Taken literally, the new bullet reads the plan before it is resolved. Suggestion: put it after the resolve bullets (after line 34) and before the Codex preflight (line 37).

- [Skill text consistency] Step 8 says "Step d part 1 names the lane change as an accepted fix". The lane check runs after step e (that is, after part 3), so part 1 has already run when the lane can change (SKILL.md:125 "Each part runs only when the part before it did not start a new round"; parts 1–4 at :127–139). Suggestion: make the lane check an explicit part between part 3 and part 4. Say that a fast → full result starts round `k+1` directly and replaces parts 2–4 for that round. Drop the part 1 sentence, or say that it applies only to the next round's status rule 3. Also say what a full → fast change does: the line changes, and `<max>` and the validators stay the same.

- [Skill text gap / Validator availability] "On a fast plan, Claude OFF → full validation" (plan:45, step 8) does not say which round runs Codex. In round 1 of a fast plan, Codex was skipped, not OFF. So the round has no report, and the "Both OFF in the same round → BLOCKED" rule (SKILL.md:48) does not clearly apply. Suggestion: "run the Codex preflight now, and run Codex in the same round `<n>`. `<max>` becomes the `--max-rounds` value or 4. Claude is retried in the next round as usual."

- [Skill text gap / report] In the codex-on render, the Final report has `Codex ON|OFF` per round (SKILL.md:154). A skipped Codex on a fast plan is neither. Suggestion: `Codex skipped (fast plan)`. In skill-1-plan, the Step 7 validation-status bullet exists twice, once for each `MOD_CODEX` value (skill-1-plan/SKILL.md:360–365). Put the "Show the lane line" bullet after the `@@END@@` at line 365, so both renders get it. Add that to the render test.

- [Plan-mode version-file rule] plan:39 and step 3 give `text: <the item text>`. The plan does not say if that text includes the path span. When `changelog.versionFile` is `VERSION` or `version.txt`, its own path holds the word `version`, so the file is always dropped. Suggestion: "the item text after the first backtick span". Also, Step 5.5 or the Affected files note of the skill-1-plan template does not tell the planner to write "the version raise" in that item. Without that, most plans with a version bump get R2 by accident. Add one sentence.

- [Plan-mode coverage] Only the first backtick span of an item counts (plan:63). An item `- \`src/a.ts\`, \`src/auth/b.ts\` — modified` counts as 1 file and misses R6 on the second path until the diff guard runs. Suggestion: Step 5.5 asks for one path per Affected files item (the template already shows one path per item, skill-1-plan/SKILL.md:209).

- [Tests that pass without the feature] "a file named only inside a ``` fence of the section does not count" (plan:151) proves nothing unless the fenced line is a bullet with a backtick path (for example ``- `src/x.ts` ``). A plain line in a fence is skipped even by a parser that does not know fences. Also, `globToRegExp('gen/')` matches `gen/a/b.ts` (plan:176), which a root-anchored implementation also passes. Add `x/gen/a.ts` → match (no `/` before the trailing one: any depth, plan:43).

- [Commands] `node .claude/scripts/changelog-validate.mjs --base origin/main` (How to verify) is not a row of the AGENTS.md Commands table. It has an allow rule (`.claude/settings.json:46` `Bash(node .claude/scripts/changelog-validate.mjs*)`), and the file exists in `.claude/scripts/`. It works, but the plan should say where the command comes from (the changelog module).

### Edge cases the plan should address

- An untracked embedded repo folder in `diff` mode: no read, 0 lines, R2. This is blocking issue 1.
- A `.gitmodules` with `ignore = dirty` or `ignore = all`. This is blocking issue 2.
- A full plan that becomes fast during validation: the lane line changes, and nothing else changes.
- A fast plan where Claude fails in round 1: Codex runs in the same round.
- A version file whose path holds the word `version`.
- An Affected files item with two backtick paths.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (the submodule deviation is justified, but it loses the ignore-proof check: blocking issue 2)
- [x] Breaking changes for changed symbols listed (consumer search done: `usageRows` rows only in render.mjs, checklist.md, tests; no dashboard reader of `READY (` or of the header line)
- [x] Wiring & registration matches the code (the render copies `templates/core` through `walk()`, render.mjs:1106–1123)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (two cases missing: blocking issues 1 and 2; the fence and `gen/` cases are weak)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` :38, `Bash(grep *)` :25, changelog-validate :46, check-slot :36; no deny rule matches)

```
Update the plan at .plans/20261210-140356-lane-rules-and-check.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add the untracked folder to the line rule in "How lines count in `diff`" and to step 4: an untracked folder (an embedded repo, listed by git with a trailing `/`) is not read, counts 0 lines, and gives R2 through `submodules`. Keep the test "an untracked embedded repo folder → R2". (evidence: plan:42, plan:127, suite-mark.selftest.mjs:810)
2. Add `--ignore-submodules=none` to the `git diff --raw`, `--name-only` and `--numstat` calls in step 4 and in the line rule, so `submodule.<name>.ignore` and `diff.ignoreSubmodules` cannot hide a submodule change. Add a self-test: `.gitmodules` with `ignore = all` plus a new submodule commit → `R2 dependency: submodule <path>`. (evidence: plan:41, plan:127; suite-mark.mjs:118,188-195 did not depend on git diff)

SHOULD FIX:
1. In step 8, put the lane-line read of Step 0 after the bullets that resolve the plan (not "after `<max>`"). (evidence: skill-auto-validate-plan/SKILL.md:28-34)
2. In step 8, make "Lane check" an explicit part between step d part 3 and part 4. A fast → full result starts round k+1 directly. Remove or reword "Step d part 1 names the lane change". Say that a full → fast change only rewrites the line. (evidence: SKILL.md:125-139)
3. In the decision "A fast plan whose Claude validator fails" and in step 8: run the Codex preflight and Codex in the same round <n>; <max> becomes the --max-rounds value or 4; a skipped Codex is not OFF. (evidence: SKILL.md:41-48)
4. In the Final report of the codex-on render, write `Codex skipped (fast plan)`. Put the skill-1-plan Step 7 lane bullet after the `@@END@@` of the two status bullets, so both renders get it, and test it. (evidence: SKILL.md:153-154; skill-1-plan/SKILL.md:360-365)
5. Define the plan-mode item text as the text after the first backtick span. Tell the planner (Step 5.5 or the Affected files note) to write "the version raise" in the version-file item. (evidence: plan:39, plan:126)
6. In Step 5.5, ask for one path per Affected files item. (evidence: plan:63, skill-1-plan/SKILL.md:209)
7. Make the fence test use a bullet line with a backtick path inside the fence. Add `globToRegExp('gen/')` matches `x/gen/a.ts`. (evidence: plan:151, plan:176)
8. Say in How to verify that `changelog-validate.mjs` comes from the changelog module (not a Commands row). (evidence: .claude/settings.json:46)

ADD THESE EDGE CASES:
- A full plan that becomes fast during validation (line only).
- A fast plan where Claude fails in round 1 (Codex runs in the same round).
- A version file whose own path holds the word "version".
- An Affected files item with two backtick paths.

Do not change anything the validation did not flag.
```

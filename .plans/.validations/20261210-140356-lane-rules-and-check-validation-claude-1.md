**Validation round:** 1

## Plan validation: 20261210-140356-lane-rules-and-check.md

**Verdict:** APPROVE WITH CHANGES

Context read (not validated): `.plans/20261210-111918-fast-lane-parent.md` (Q1–Q3, "The fast run", Plans item 2) and `.plans/20261210-111919-unit-suite-covers.md` (plan 1). The plan matches Q1, Q2 and Q3 of the parent and takes no open decision; the parent hands it the `OWNER_VALUES` question explicitly (parent line 49), and the plan answers it with a reason.

### Blocking issues

- [Discrepancy / wrong data] `diff` mode line count calls `git diff --numstat -z <mb> --` without `--no-renames` — plan Step 4 (line 122) and Contracts (line 59) — `changedPaths()`, which the plan copies, lists paths with `--no-renames` (`skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:116`), but `git diff` (porcelain) detects renames by default (`diff.renames`, default true since git 2.9). With `-z`, a rename record is `<a>\t<d>\t\0<old>\0<new>\0`, so a parser that splits `<a>\t<d>\t<path>` gets an empty path and shifts every later record. The "kept tracked paths" filter then misses the renamed file, and a rename of a 500-line file counts about 0 lines, not 1000. R1 gives a wrong `fast`. — Fix: use `git diff --numstat --no-renames -z <mb> --` (the same rename rule as `changedPaths()`), and add a self-test case: a committed `git mv` of a 200-line file → `full (R1 size: … changed lines, limit 150)`.

- [Tests pass without the feature] No test proves that the tracked diff lines count — plan Tests lines 155–159 — every `diff` case that involves a tracked file expects `fast` (2 lines in `scripts/tool.js`) or fails on another rule (R2, R6). Only the untracked 200-line file reaches the line limit. An implementation that never sums `--numstat` (or sums `NaN` for a binary `-`, because `NaN > 150` is false) passes every case. "A binary file counts 1 line" cannot fail either: with the output only `fast`/`full`, 0, 1 and `NaN` all print `fast`. — Fix: (a) add a case "a committed edit of 160 lines in `scripts/tool.js` → `full (R1 size: 160 changed lines, limit 150)`" and one with an uncommitted edit; (b) export `diffChange()` and assert its exact `lines` value for a tracked binary (1), an untracked binary (1), a 3-line untracked text file (3) and a file with no final line break (1); or test the binary rule with `maxLines: 1` (one binary → `fast`, one binary plus a 1-line text file → `full`).

### Non-blocking concerns

- [Edge case: untracked files] Step 4 counts an untracked file by its line breaks ("1 when it has no line break"), but Contracts line 59 says "a binary file counts as 1 line per file". A new untracked image or `.wasm` file has many `\n` bytes and can fail R1 alone. Also `git ls-files --others` lists an embedded repo as `sub/` (a folder): `readFileSync` throws `EISDIR`, and the run gets exit 2. An untracked symlink is followed out of the repo. — Suggestion: `lstat` first (folder or symlink → 1 line); a file with a NUL byte in its first 8000 bytes (the git binary test) → 1 line; else count line breaks plus 1 when the last line has none; an empty file → 0.

- [Edge case: version file] `diffChange()` reads the base blob and the work file of the version file. Two cases need a rule: the version file is new on the branch (no base blob → `git cat-file` fails) and the version file is deleted (no work file → `ENOENT`). Both now end as exit 2. — Suggestion: keep the path counted (not dropped) when one side is missing, and add one self-test case.

- [Edge case: version file that is not JSON or TOML] `versionlessText()` masks only `.json` and `.toml` (`suite-mark.mjs:159-164`). A project with `changelog.versionFile` = `VERSION`, `pubspec.yaml` or `build.gradle` gets the version file counted in `diff` mode (it is never dropped), but dropped in `plan` mode. Such a plan reads `fast` and its run guard (plan 3) can say `full`. — Suggestion: name this in Contracts and in the `references/contracts.md` row, so the owner knows; plan 3 can then decide.

- [Clarity: submodules] Step 1 says "copy `changedPaths()`", and that function adds every submodule of the index (`suite-mark.mjs:118`). Step 4 says "no submodule list" only in brackets. A literal copy makes every repo with a submodule count all its submodules as changed files (R1 fails at once). — Suggestion: in Step 1, say that the copy leaves out the third list, and add a self-test case with an unchanged submodule → `fast`.

- [Ordering in skill-auto-validate-plan] Step 8 runs the lane check "after the plan edits and before the decision on a next round", but step e (Final edits check, template line 146–148) runs after that decision (d.3) and can edit the plan again (for example Affected files). The lane line can then be wrong after the last round. — Suggestion: also run the lane check after step e, as the last plan edit before the Final report.

- [Codex after a fast → full flip] For a fast plan, Step 8 skips the Codex preflight of Step 0 (template line 38–39: `command -v codex`, `<codex> login status`). When the plan becomes full in round 1, round 2 runs "Codex on", but `<codex>` was never found and the login was never checked. "Validator availability" (line 46) says an OFF validator that "failed the preflight" stays OFF, which does not cover a skipped preflight. — Suggestion: write that the flip runs the Codex preflight of Step 0 before the next round, and that a skipped preflight is not a failure.

- [Fast plan with Claude OFF] With `MOD_CODEX` on, a fast plan has one validator. When the Claude validator fails, "Validator availability" would continue "with the other", but Codex is skipped. The plan does not say what happens (retry once, then `BLOCKED`, as the no-Codex render does at line 99, or a fallback to Codex). — Suggestion: take the no-Codex rule: run it again once, a second failure → `BLOCKED`. Add the text check to the render test.

- [Trust of the lane line] Step 0 of `skill-auto-validate-plan` trusts a `- **Lane**: fast` line that a person or a chat wrote by hand. — Suggestion: Step 0 runs `lane-check.mjs plan` itself when the line says `fast`, and uses its result. It costs one bare command.

- [Glob semantics of rules.protectedPaths] These values become `Edit(<pp>)`/`Write(<pp>)` deny rules (`render.mjs:688`). Claude Code reads such path rules with gitignore rules: a pattern with no `/` (for example `*.env`) matches in every folder, and a leading `/` means the project root. The plan's `globToRegExp()` anchors `*.env` at the root and its test asserts that `x/a.env` does not match (plan line 163). It strips only `./`, so `/src/generated/**` never matches. `{a,b}` and `[abc]` are escaped as plain text. R3 then misses a path that the deny rule protects. — Suggestion: a pattern with no `/` (after the trailing `/**` is taken off) matches at any depth; take off a leading `/`; skip `//` and `~/` patterns; change the test to match `x/a.env`.

- [R5 source] No template writes `## Questions for the owner`. Only lead chats of the dashboard do that (`docs/plans-dashboard.md:692`). A `/skill-1-plan` plan keeps its open items in the Context line "Open decisions this plan does not take" (`skill-1-plan/SKILL.md:176`). For a `/skill-1-plan` plan, R5 can never fail. This matches Q3 as written, but the plan should say it so that nobody thinks R5 checks more.

- [R2 in plan mode] In `plan` mode the version file is always dropped before R2 (Step 3). A plan that adds a dependency to the root `package.json` (the version file) and does not list a lockfile reads `fast`. Only the plan-3 guard catches it. Say this in the **Decisions** bullet "R2 is strict".

- [Consistency] `fastLaneOf()` treats `pipeline.fastLane: null` as off, while `checkParams()` refuses it ("must be an object"). `fastLaneOf()` checks only types for `maxFiles`/`maxLines`, not the 1–50 / 1–5000 ranges of `checkParams()`. A hand edit plus `--rehash` skips `checkParams()`. Use the same rules in both, or state the difference.

- [Consistency] Goal step 2 says the lane line goes "under `- **Sprint**:`", but the header template has no Sprint line (`skill-1-plan/SKILL.md:147-156`). Step 7 says "after the Tickets lines". Make the example say the same.

- [Normalization] `contractSource`: also take off a leading `./` (Step 2 takes off only the trailing `/`). Otherwise `./contracts` never matches.

- [Step ordering] Step 10 adds `fastLane` to `references/bootstrap.example.json` after Step 9 runs the test file. The tests that load `EXAMPLE` (`test/bootstrap-project.test.mjs:12`) then do not cover the new example until the full run. Move the example edit into Step 6 or before Step 9.

- [Docs] `docs/roadmap.md:39` still says "plans 2 to 4 are not written yet", while the parent plan (uncommitted edit) says plan 2 is written. Step 12 only writes "built" after the run. When this plan is pushed, the push should change the roadmap line to "written".

### Edge cases the plan should address

- A rename in `diff` mode (`git mv`): the counted files and the line count with `--no-renames`.
- An untracked binary, an untracked folder (embedded repo) and an untracked symlink in `diff` mode.
- A version file that is new or deleted on the branch.
- A version file that is not JSON or TOML: `plan` says `fast`, `diff` says `full`.
- A repo with an unchanged git submodule: it must not count as a changed file.
- An Affected files item with two paths in one item ("`a`, `b`"): only the first counts, so R1 counts too few. Say it, or count each backtick span that looks like a path.
- `merge-base` finds no common commit (an orphan branch): exit 2 is right; add it to the exit 2 list.
- A fast plan becomes full in the last allowed round, or with `--max-rounds 1`: `<max>` comes from `--max-rounds`, so with 1 no second round runs. Say that the status is then `OPEN ITEMS` (or `READY`?), because Codex never ran.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`checkParams()` `render.mjs:119`, the e2ePaths rule `:251-259`, `PLAN_SECTION_SWITCHES` `:89`, `SUITE_MARK_RULE`/`CHECK_SLOT_RULE` `:496-500`, `usageRows` `:624-636`, `allow` `:654-677`, `runExtra` `:700-725`, `migrationHints` `:858`; suite-mark helpers `:82-164`, `e2ePathsOf` `:286`, `normalVersionFile` `:311`; plan-lanes `sectionsOf` `:155`, `waitsForLines` `:172`, `addsMigration` `:517`; conductor `sectionBullets` `:431`, `NO_QUESTION_RE` `:465`, `ownerQuestions` `:471`; the check-slot core-script test `test/bootstrap-project.test.mjs:2187` and the explicit-imports test `:3005`; the checklist rows `:22`, `:77`, `:78`; the contracts rows `:144`, `:165`, `:167`, `:173`, `:176`, `:184`)
- [ ] Reference implementation mirrored, deviations justified. The `--no-renames` rule of `changedPaths()` is not carried over to numstat, and the copy of `changedPaths()` changes without being listed as a deviation.
- [x] Breaking changes for changed symbols listed (consumer search done: `field()` reads only Branch/Base/PR, `plan-lanes.mjs:317-319`; no test compares the whole usage-row list; `verify.mjs` does not name check-slot)
- [x] Wiring & registration matches the code (render copies every template file through `walk()`, `render.mjs:1106-1124`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests per endpoint: no endpoint (N/A)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (`acme-api`, `Ana`)
- [x] Global rules affect every project respected (only `skills/bootstrap-project/` templates; off by default)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the tracked line count and the binary rule have no test that can fail (blocking 2)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(node .claude/scripts/check-slot.mjs *)` are in `.claude/settings.json` `permissions.allow` (lines 25, 36, 38, 46); no deny rule matches

```
Update the plan at .plans/20261210-140356-lane-rules-and-check.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 4 and in Contracts (diff mode), count lines with `git diff --numstat --no-renames -z <mb> --`, the same rename rule as changedPaths(). Add a self-test case: a committed `git mv` of a 200-line file → `full (R1 size: … changed lines, limit 150)`. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:116; git diff detects renames by default and -z rename records have an empty path field)
2. Add diff-mode tests that fail when the tracked lines are not counted: a committed edit of 160 lines → `full (R1 size: 160 changed lines, limit 150)`, and the same for an uncommitted edit. Export diffChange() and assert its exact line counts: a tracked binary = 1, an untracked binary = 1, a 3-line untracked text file = 3. The current "a binary file counts 1 line" case cannot fail, because 0, 1 and NaN all print `fast`. (evidence: plan Tests lines 155-159)

SHOULD FIX:
1. Define the untracked line count: lstat first (folder or symlink → 1 line); a NUL byte in the first 8000 bytes → binary → 1 line; else the line breaks plus 1 when the last line has no break. Make Step 4 say the same as Contracts. (evidence: plan lines 59 and 122)
2. Handle a version file that is new or deleted on the branch: keep it counted, no exit 2. Add a test. (evidence: suite-mark.mjs:203-213 baseEntry pattern)
3. In Step 1, say that the copied changedPaths() leaves out the list of index submodules. Add a test: a repo with an unchanged submodule → fast. (evidence: suite-mark.mjs:118)
4. In skill-auto-validate-plan (Step 8): also run the lane check after step e (Final edits check). When a fast plan becomes full, run the Codex preflight of Step 0 before the next round, and say that a skipped preflight is not a failure. (evidence: templates/core/dot-claude/skills/skill-auto-validate-plan/SKILL.md:38-39, 46, 134, 146-148)
5. Define a fast plan whose Claude validator fails when MOD_CODEX is on: run it again once, then BLOCKED (as the no-Codex render does). Add the text to the render test. (evidence: skill-auto-validate-plan/SKILL.md:43-48, 99)
6. Make globToRegExp() follow the gitignore rules that Claude Code uses for the Edit/Write deny rules: a pattern with no "/" matches at any depth, a leading "/" is the project root. Change the `*.env` test to match `x/a.env`. (evidence: render.mjs:688)
7. Make fastLaneOf() and checkParams() agree: null, and the maxFiles/maxLines ranges.
8. Move the bootstrap.example.json edit into Step 6 (before Step 9 runs the test file). (evidence: test/bootstrap-project.test.mjs:12)
9. Say in Decisions that R5 reads only the `## Questions for the owner` section that lead chats write, and that a /skill-1-plan plan has no such section. Say that plan mode cannot see a dependency change in the version file. (evidence: docs/plans-dashboard.md:692; skill-1-plan/SKILL.md:176)
10. In Goal step 2, place the lane line after the Tickets lines (the header template has no Sprint line). Also take off a leading "./" from contractSource. (evidence: skill-1-plan/SKILL.md:147-156)
11. Name the limit of a version file that is not JSON or TOML (plan mode drops it, diff mode counts it) in Contracts and in the references/contracts.md row. (evidence: suite-mark.mjs:159-164)

ADD THESE EDGE CASES:
- A rename in diff mode, with --no-renames
- An untracked binary, folder or symlink
- A version file that is new or deleted on the branch
- A repo with an unchanged submodule
- An Affected files item with two backtick paths
- No merge base (orphan branch) → exit 2
- A fast plan that becomes full with --max-rounds 1: the final status

Do not change anything the validation did not flag.
```

**Validation round:** 1

## Plan validation: 20261212-004636-codex-step-protected-paths-move-review.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancies / Edge cases] The move gate looks only at committed work, but verify runs before the pipeline's commit. Steps 5 and 7 and Decision "Move gate" define the gate as `git diff --find-renames --name-status <base>...HEAD` plus `git diff --numstat <base>...HEAD`. In a pipeline run, `/skill-4-verify` runs before "one commit for the whole plan" (AGENTS.md Workflow; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:32` "Do not run git add, git commit or git push. The pipeline commits."). The Codex steps never commit either (`codex-step.mjs:306` refuses a moved HEAD). `validate-implementation/SKILL.md:14-22` says the same thing: "before the pipeline's commit, a new file of the plan is untracked, and the diffs above do not show it". skill-4-verify Step 0 (`SKILL.md:39`) lists four sources for that reason, and `test-reviewer.md:16-23` diffs the work tree against the merge base. — Why it breaks: in each pipeline run, `<base>...HEAD` is empty or holds only earlier commits, so the gate says `move check: no move` for every real move. The Claude move check never runs, row 1 shows false evidence, and the validate-implementation "Moves" section skips too. A moved file that is still uncommitted shows up as an unstaged ` D` line plus an untracked new file, so `--find-renames` on the committed range never sees it. — Fix: define the gate on the whole change against the merge base, work tree included. For example: `git diff --find-renames --name-status <merge-base>` and `git diff --numstat <merge-base>`, plus `git ls-files --others --exclude-standard`. A tracked `D` and an untracked new file count as a move, the same as `R`/`D` or `A` + 30 removed lines. In skill-4-verify use `@@BASE_BRANCH@@` (or Step 0's list) instead of `<base>`. Use the same definition in validate-implementation (step 7) and in test-reviewer.md (step 8). Add a rendering assertion that the gate text names the work-tree form.

### Non-blocking concerns

- [Discrepancies] Step 9 rewrites the `rules.protectedPaths[]` row of contracts.md as "Deny `Edit`/`Write` paths; `codex-step.mjs check` refuses a Codex change of them". That row covers two fields (`skills/bootstrap-project/references/contracts.md:227`: "`rules.protectedPaths[]`, `rules.extraAllow[]` | list | no | Deny `Edit`/`Write` paths; extra allow rules (never push/PR)"). As written, the step drops the `extraAllow` text. — Keep "; extra allow rules (never push/PR)" and add only the Codex sentence to the protectedPaths part.
- [Rendering tests] `test/bootstrap-project-run-rules.test.mjs:411` (codexInVerify false: nothing outside the Codex test-review subsection may match `/Codex/`) and `:445` (codex module off: the whole skill-4-verify must not match `/Codex/`) constrain the new `@@IFNOT CODEX_IN_VERIFY@@` move-check text and its row-1 note. The plan's prompt text has no "Codex" word today, but the plan does not state this constraint. — Add to Step 5: the IFNOT variant (section and row-1 How text) must not contain the word "Codex". The How-to-verify run of that test file catches a slip.
- [Edge cases] `protectedPatterns` mirrors fastLaneOf for ENOENT and bad JSON, but not its `if (!answers || typeof answers !== 'object')` guard (`lane-check.mjs:176`). A file with `null` makes `answers.rules` throw a TypeError ("Cannot read properties of null"), so the check exits 2 with an unclear message. — Return `[]` for a non-object, as fastLaneOf does, and add one selftest case (`null` → exit 0 with no globs, or a named exit-2 message if the plan prefers fail closed).
- [Edge cases] The patterns are read from the worktree after Codex ran (Step 2, before takeMark). The worktree's own `.claude/bootstrap.json` is under `.claude/`, so a Codex edit of it is still refused (`isProtected`). The result is safe, but the reason is not written down. — Add one Context line: "Codex cannot widen the list: an edit of `.claude/bootstrap.json` is refused as a `.claude/` path". Optionally add a selftest case: Codex removes the glob from bootstrap.json and writes `src/generated/api.js` → exit 1.
- [Edge cases] The second check after the post-edit lint (`auto-pipeline.sh` template:1052-1084) now also refuses lint rewrites of a protected-glob path (for example a formatter that touches `src/generated/**`). This matches the Claude deny rules, but the Diagnosis says "codex changed", while the lint made the change. — Name it in Contracts or Breaking changes ("the second check after the lint refuses a lint rewrite of a protected glob as well"). The existing chain test at `test/bootstrap-project-codex-steps.test.mjs:217` shows the pattern for one case.
- [Wording] Step 4 adds "the launcher refuses it" to `.codex/skills/test-review/SKILL.md` too. For test-review, the refusal is skill-4-verify Step 2.5 item 5 (`skill-4-verify/SKILL.md:196`), not the launcher. — For test-review, write "the hook check of skill-4-verify refuses it" (or "the hook checks refuse it" for all three).
- [Consistency] `test-reviewer.md:33` says "Ignore renames, doc comments, formatting and docs." The new move sentence in item 1 (Step 8) partly contradicts it. — Write the new sentence as an exception to that line ("A rename itself is no behavior, but when code moved, these are behaviors: …").
- [Scope] Step 5 runs the move check "after the reviewers of the round and before 'When to stop'". The IFNOT variant has no "When to stop" heading: it is "**Stop the loop**" (`skill-4-verify/SKILL.md:100`). Also, the plan does not say whether a move-check fix counts as a behaviour fix for the "No behaviour fix" stop rule (`:82`, `:104`). — Name the anchor of each variant, and say that a move-check fix is judged by the same hunk rule (so it can start round 2).
- [Tests] The isProtected unit case uses `globToRegExp`, but `codex-step.selftest.mjs:8` imports only from `./codex-step.mjs`. — State the new import `import { globToRegExp } from './lane-check.mjs';` in Step 3. The rendered copy has it: both files are core (`references/checklist.md:23` and `:26`).
- [Docs] `docs/roadmap.md:38` names 8a and 8b of the Codex parent plan, but not 8c. — Optional: add "plan 8c (…) is written" to that line in the plan step that updates the parent plan.

### Edge cases the plan should address

- An uncommitted move (` D` + untracked new file) during verify — the main case of every pipeline run (see the blocking issue).
- `.claude/bootstrap.json` that is `null`, an array or a string — must not crash with a TypeError message.
- A Codex edit of `.claude/bootstrap.json` that removes a glob — still refused (state it, optionally test it).
- A lint rewrite of a protected-glob path in the second check — refused, with a Diagnosis that blames "codex".
- A glob that names a folder that git status collapses — not a risk: `statusEntries` uses `--untracked-files=all` (`ship.mjs:11`), so every file path is listed. No change needed.
- A gitignored file under a glob — the plan already accepts this gap (Decision 3).

### Verified facts (no change needed)

- `globToRegExp` is exported at `skills/bootstrap-project/templates/core/dot-claude/scripts/lane-check.mjs:134`. The module has only constant and function definitions at top level, and its `main` runs only behind the `process.argv[1]` guard (`:479`). An import has no side effect.
- lane-check.mjs and codex-step.mjs are both core rows (`skills/bootstrap-project/references/checklist.md:23`, `:26`), so both are rendered into `.claude/scripts/`. The rendered selftest runs from there (`test/codex-step-script.test.mjs:19`).
- `fastLaneOf` uses `protected: strs(answers.rules?.protectedPaths).map(globToRegExp).filter(Boolean)` (`lane-check.mjs:199`), and its ENOENT and bad-JSON rules are at `:171` and `:175`, as the plan says.
- `isProtected(p)` (`codex-step.mjs:75`) and `checkCommand`'s `changed.filter(isProtected)` (`:304`) exist. Step 2's quoted head comment matches `:14`. Main's catch prints `codex-step check: <first line>` (`:377`), so the exit-2 stderr assertion holds.
- The selftest harness (`codex-step.selftest.mjs:25-54`) gives `file`, `git`, `mark`, `check` and `read`, so a case can write and commit `.claude/bootstrap.json` before the mark. The existing case "check refuses a changed .codex file" (`:75`) is the mirror.
- The glob `*.lock.json` becomes `^(?:.*/)?[^/]*\.lock\.json$` (matches `pkg/a.lock.json`). `src/generated/**` becomes `^src/generated/.*$` (does not match `src/generatedx/a.js`).
- The launcher handles exit 2 as fail closed: `FAILED: <phase>` and "the hook check after Codex could not run" (`auto-pipeline.sh` template:1059-1064).
- The Limits line "Never edit a file under `.claude/`, `.vscode/` or `.codex/`." is at pipeline-implement `:44`, pipeline-test `:39` and test-review `:25`. The test that checks it is at `test/bootstrap-project-codex-steps.test.mjs:344`.
- skill-4-verify has the two Step 1 variants (`:52-90` `@@IF CODEX_IN_VERIFY@@` with "### One round" and "### When to stop"; `:91-112` `@@IFNOT@@`), row-1 variants (`:226-231`), the Secrets scan pattern (`:131`) and Step 2.5 item 5 with the quoted "is never allowed" text (`:196`, inside `@@IF MOD_CODEX@@`).
- validate-implementation has "### Discrepancies" (`:62`) and the Output Checklist (`:157`). The Codex test-review skill reads `.claude/agents/test-reviewer.md` (`test-review/SKILL.md:8`). test-reviewer.md has items 1 and 4 (`:33`, `:36`).
- The `docs/plans-dashboard.md:200` sentence that Step 9 quotes exists word for word. render.mjs writes the `Edit(<glob>)`/`Write(<glob>)` deny rules at `skills/bootstrap-project/scripts/render.mjs:737`.
- `.claude/scripts/changelog-validate.mjs` exists. The pattern note `changelog.d/20261209-codex-review-steps.yaml` exists. The three named test files exist.
- Allow rules: `Bash(node --test*)` (`.claude/settings.json:41`) and `Bash(node .claude/scripts/changelog-validate.mjs*)` (`:49`). No deny rule (`:55-70`) matches. The rendered settings allow `git diff*`, `git status*` and `git ls-files*` (`render.mjs:701-702`) for the gate commands.
- No step edits live `.claude/` or `.codex/` files. All edits are templates under `skills/bootstrap-project/`, plus docs, tests and changelog.d. No file under `apps/dashboard/` changes, so no restart is needed.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (missing: the non-object guard of fastLaneOf)
- [x] Breaking changes for changed symbols listed (consumer search done: isProtected only in codex-step.mjs and its selftest)
- [x] Wiring & registration matches the code (both scripts are core rows)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — N/A (no HTTP endpoint)
- [x] Restart after dashboard changes respected (not touched)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (real and allowed, but no command can catch the wrong move-gate range: add a rendering assertion for the work-tree form)

```
Update the plan at .plans/20261212-004636-codex-step-protected-paths-move-review.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Redefine the move gate (Decision "Move gate", Steps 5, 7 and 8) on the whole change against the merge base, uncommitted work included. Verify runs before the pipeline's commit, so `git diff ... <base>...HEAD` is empty in a pipeline run, and the gate would always say "no move". Use `git diff --find-renames --name-status <merge-base>` and `git diff --numstat <merge-base>`, plus `git ls-files --others --exclude-standard`. A tracked deletion together with an untracked new file counts as a move. Use @@BASE_BRANCH@@ in the skill-4-verify template. Add a rendering assertion for this form. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:32 and :39; skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md:14-22; skills/bootstrap-project/templates/modules/test-review/dot-claude/agents/test-reviewer.md:16-23)

SHOULD FIX:
1. In Step 9, keep the extraAllow text of the shared contracts.md row: "Deny `Edit`/`Write` paths (`codex-step.mjs check` refuses a Codex change of them); extra allow rules (never push/PR)". (evidence: skills/bootstrap-project/references/contracts.md:227)
2. In Step 5, state that the @@IFNOT CODEX_IN_VERIFY@@ move-check section and its row-1 How text must not contain the word "Codex". (evidence: test/bootstrap-project-run-rules.test.mjs:411 and :445)
3. In Step 1, return [] when the parsed bootstrap.json is not an object (null, an array, a string), as fastLaneOf does, and add a selftest case for it. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/lane-check.mjs:176)
4. In Step 4, the test-review skill line must not say "the launcher refuses it": the skill-4-verify hook check refuses it. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:196)
5. In Step 8, write the move sentence as an exception to "Ignore renames" in item 1. (evidence: skills/bootstrap-project/templates/modules/test-review/dot-claude/agents/test-reviewer.md:33)
6. In Step 5, name the anchor of the IFNOT variant ("**Stop the loop**", not "When to stop"), and say that a move-check fix is judged by the "No behaviour fix" hunk rule. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:82, :100, :104)
7. In Step 3, name the new selftest import `import { globToRegExp } from './lane-check.mjs';`. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.selftest.mjs:8)
8. In Contracts or Breaking changes, say that the second check after the post-edit lint now also refuses a lint rewrite of a protected-glob path. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1052-1084)

ADD THESE EDGE CASES:
- An uncommitted move (a tracked deletion plus an untracked new file) during verify.
- A bootstrap.json that is null, an array or a string.
- A Codex edit of .claude/bootstrap.json that removes a glob: still refused as a .claude/ path (state it; optionally test it).
- A lint rewrite of a protected-glob path in the second check.

Do not change anything the validation did not flag.
```

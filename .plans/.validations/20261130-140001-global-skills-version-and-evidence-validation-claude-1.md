**Validation round:** 1

## Plan validation: 20261130-140001-global-skills-version-and-evidence.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The references are correct: the files, the sections, `cli()`, `resolve`, `slice(4, 13)`, `VERSION_FILE`, `--skip-required`, the ship rule and plan 4's three examples. The `--no-commit` flow works for a clean merge and for a conflict merge, because `MERGE_HEAD` exists in both cases. Four gaps would give wrong or broken work:
- The plan says to fix the changelog check's version error in Step 3a, but in a "keep" case that fix would invent a version step.
- `evidence: auto` removes the question that the pipeline table answers with "No", so a pipeline run could post on the ticket too.
- Section 7 still tells the skill to ask.
- The new CLI tests break `npm test` in a fresh worktree, which has no ajv.

### Blocking issues

- [Discrepancy / wrong data] Step 4's rule "a version error there is fixed in Step 3a" conflicts with the keep cases. Evidence: `.claude/scripts/changelog-validate.mjs:143`, `:191`, and plan lines 47, 100 and 102. `stepProblem(before, now)` compares the parent's version with the working-tree version. When the branch made no step of its own (`1.4.0/1.4.0/1.5.0` gives keep), the merged tree has `1.5.0`, the same as `origin/<parent>`. The check then FAILs with "the version is still 1.5.0". This is the normal state of a branch that raises the version only at ship time (skill-5-ship template line 149 commits "the version raise" in the ship step). Step 3a says "keep", but Step 4 says to fix a version error in Step 3a ("it is the skill's own edit"). The agent must either loop or invent a step, which gives a wrong version. Fix: in the keep cases, Step 4 reports the version error as "this branch has not raised the version yet; /skill-5-ship or /changelog-entry does it" and does not change the version. Only the step case (the skill's own edit) is fixed again in Step 3a.
- [Unsafe / outward-facing] With `evidence: auto` the question goes away, so the pipeline's "No, not here" answer has nothing to answer. Evidence: `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:115` ("Answer its questions from here, so it never stops") and `:124`/`:127` (the "Post pictures on the ticket" row), and plan line 38. The plan says that "That table answer still wins in a pipeline run", but none of its steps writes that rule. With `auto`, section 9 posts without a question, so the table row never fires. A pipeline browser test in a project with `evidence: auto` can then post on the ticket, and `/skill-5-ship` Step 4 posts again (a double post). In an `@@IFNOT HAS_TICKETS@@` project it posts where the project wants no ticket evidence. Fix: Step 5 adds to section 9: "An instruction from the caller (a pipeline step, a subagent brief) that says not to post wins over `evidence: auto`." Add a text test for this line.
- [Discrepancy / incomplete edit] Section 7 still says to ask. Evidence: `skills/browser-usability-test/SKILL.md:132` ("Then ask whether to upload evidence to GitHub (section 9)."). The plan edits section 0.2, section 8 item 5 and section 9 only (plan lines 74, 107). The section 7 line keeps telling the agent to ask, which goes against Example 2 step 3 ("It asks nothing"). Fix: add section 7 line 132 to the Affected files and to Step 5. Write it as: "Then follow section 9 (ask, or post when `evidence` is `auto`)."
- [Tests / harness] The `set-evidence` CLI tests need ajv, but the plan skips only the schema test. Evidence: `skills/browser-usability-test/scripts/profile.mjs:100-114`, `:182-188`; `skills/browser-usability-test/.gitignore:1` (`node_modules/`); `test/browser-usability-qa-icon.test.mjs:33-35`; plan line 116. `set-evidence auto` writes through `writeProject()`, then `check()`, then `schemaValidators()`. That call throws "ajv is not installed" when the skill's `node_modules` is missing. A pipeline run works in a fresh worktree from `origin/main`, where `node_modules` is gitignored and absent. So the test "`auto` writes `\"evidence\": \"auto\"`" fails there, and `npm test` goes red. Fix: give the `set-evidence` success test (and every test that reads or writes through the schema) the same `{ skip: !hasAjv && … }` guard. Keep the bad-value test unguarded only if `set-evidence` checks the value before the schema runs.

### Non-blocking concerns

- [Contract with plan 4] The plan says it uses "the same cases" as plan 4, but its table drops two of plan 4's error cases. Evidence: `.plans/20261129-085804-keep-auto-prs-updated.md:156` (any side `null`, meaning the file does not parse, gives an error) and `:218` (`undefined/1.5.0/1.6.0` gives an error: the merge base has no version, but both sides do), against plan lines 33 and 100. With the plan's wording, an agent may treat "merge base has none" as "branch made a step" and bump. Suggestion: list the cases in plan 4's order. Keep first (head missing, head = merge base, parent = merge base). Then stop (a file does not parse; the parent has none but the merge base has one; the merge base has none but the head has one; a value is not x.y.z; the branch lowered it). Then step. Add the error example `undefined/1.5.0/1.6.0` to the text test.
- [Wiring / permissions] `skills/merge-parent/SKILL.md:5` `allowed-tools` has no `node` entry. Without it the changelog check (`node .claude/scripts/changelog-validate.mjs …`) prompts in a project that was not bootstrapped. Bootstrapped projects allow it already (`skills/bootstrap-project/scripts/render.mjs:463`). Suggestion: add `Bash(node .claude/scripts/changelog-validate.mjs *)` to `allowed-tools`, and list the change under Breaking changes / Wiring.
- [Command discovery] The rendered changelog command lives in `changelog.d/AGENTS.md` (`templates/modules/changelog/changelog.d/AGENTS.md.tmpl:17`, `@@CHANGELOG_VALIDATE@@`), not in the root AGENTS.md **Commands** table (`render.mjs:425-440` adds no changelog row). A project with a custom `changelog.validateCmd` is then not found and gets "not available". That custom command may also not accept `--skip-required`. Suggestion: read `changelog.d/AGENTS.md` too. Add `--skip-required` only to `changelog-validate.mjs`.
- [Merge flow] In Step 5, `git add` "only the files the merge touched" (`skills/merge-parent/SKILL.md:73`) must also add the version file and `package-lock.json` that Step 3a edited. With `--no-commit`, the incoming files of a clean merge are already staged, but the Step 3a edits are not. Suggestion: say this in Step 5 item 1.
- [Merge flow] Step 4 item 1's parenthetical "(or `HEAD...origin/<parent>` after a clean merge)" (`skills/merge-parent/SKILL.md:67`) is stale after `--no-commit`, because `MERGE_HEAD` now exists for a clean merge too. Suggestion: drop the parenthetical.
- [Ordering] Step 3 item 3 runs the package manager's install on the lockfile. If `package.json` still has a version conflict hunk at that point, the install cannot parse it. Suggestion: resolve the `package.json` version hunk (Step 3a's value) before the lockfile install, or say that Step 3a runs before Step 3 item 3 when `package.json` is in conflict.
- [Non-package.json version file] Plan line 34 says `/merge-parent` edits a non-`package.json` version file "keeping its format". Step 3a only says "Read the version". Suggestion: say to read it as `changelog-validate.mjs` `readVersion()` does (`"version": "…"` in JSON, `version = "…"` in TOML, `changelog-validate.mjs:132-135`). Reject a `VERSION_FILE` path with `..` or a leading `/`, as plan 4 `versionFileOf()` does (plan 4 line 157).
- [Docs: current state] `skills/browser-usability-test/README.md:35` lists the `profile.mjs` commands (`init`, `add-repo`, `add-account`). Add `set-evidence` there; it is not in Affected files.
- [Safety of auto] The ticket in `issues` can come from weak sources, such as a `#435` in a commit message or the plan (`SKILL.md:137`). A wrong guess costs a question with `ask`, but a public comment on the wrong ticket with `auto`. Suggestion: with `auto`, post only when the one ticket came from the user's request, the PR's `closingIssuesReferences` or the branch name. Otherwise ask.
- [Persisted setting from a chat phrase] Step 5 runs `set-evidence <project> auto` when the owner says to post without asking. "You do not need to ask" can mean "this time". Suggestion: post this time. Then save the setting and say in one line that it is saved, and that `set-evidence <project> ask` undoes it.
- [Scope / parent] `docs/roadmap.md:39` still says "Six plans", but the parent lists plan 7 (this plan). This is a sync of the parent and the roadmap, not a defect of this plan.

### Edge cases the plan should address

- The owner runs `/merge-parent` twice, or it runs after plan 4's watcher already gave the step. On the second run, Step 2 item 3 says "Already up to date", so there is no double bump. After a new parent merge the rule gives one more step, which is correct. Say this so the agent does not "fix" a correct version.
- A stop case leaves a merge in progress. The next `/merge-parent` hits Step 1 "A merge or rebase is already in progress" and asks. State that the stop report names `git merge --abort` and the manual version command.
- `evidence: auto` when findings stay open with no fix planned ("report only"). "Post after the last fix is rechecked" never fires. Say when it posts: at the end of the run, with the current pictures.
- `evidence: auto` with a second recheck in the same chat, or a follow-up turn. Without a rule this gives a second comment on the ticket each time. State one comment per run: a later change posts a new comment only when it adds new pictures, and says so.
- `issues` holds a PR URL and its closing issue (two entries). With `auto` this asks, as `ask` does. State which one wins, or keep asking.
- `resolve` with `project: null`: there is no `evidence` key in the output, so the skill must treat it as `ask`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (section 0.2 line 24, section 8 item 5 line 153, section 9 line 161, `cli()`, `resolve`, `slice(4, 13)`, `VERSION_FILE`, `--skip-required`, `stepProblem()`, skill-5-ship line 99, plan 4 `targetVersion()` examples)
- [ ] Reference implementation mirrored, deviations justified (plan 4 error cases "file does not parse" and "merge base has none" are missing)
- [ ] Breaking changes for changed symbols listed (consumer search done: `/merge-parent` is used by `app.js` Fix conflicts, README, contracts.md, render.mjs comment; the `allowed-tools` change and section 7 are not listed)
- [x] Wiring & registration matches the code (schema `properties`, `additionalProperties: false`, export, CLI branch, usage slice, the `npm test` glob `test/*.test.mjs`)
- [x] Scope stays inside the goal; no open decision is taken silently (parent plan 7: "Open decisions: none")
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoints)
- [x] Restart after dashboard changes respected (no dashboard files)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (generic text)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the CLI tests need the ajv skip guard)
- [ ] Docs: current state only respected (skill README.md:35 is not updated)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`node --test …`, `npm test`)

```
Update the plan at .plans/20261130-140001-global-skills-version-and-evidence.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 1 (Step 4 item) and "Decisions taken for the owner" (the changelog check), fix a version error in Step 3a only when Step 3a set a new version (the step case). In the keep cases (branch made no step, branch has no version), report the error as "this branch has not raised the version yet" and do not change the version. (evidence: .claude/scripts/changelog-validate.mjs:143,191; plan lines 47, 102)
2. In Step 5 (section 9), add the rule "An instruction from the caller (a pipeline step, a subagent brief) that says not to post wins over evidence: auto". Add a text test for it. Without it, the skill-3-test table answer "No, not here" has no question to answer, and a pipeline run posts too. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:115,124,127; plan line 38)
3. Add section 7 of skills/browser-usability-test/SKILL.md to Affected files and Step 5: change "Then ask whether to upload evidence to GitHub (section 9)." to follow section 9 (ask, or post when evidence is auto). (evidence: skills/browser-usability-test/SKILL.md:132)
4. Give the set-evidence success test (and every test that writes or reads through the schema) the ajv skip guard of test/browser-usability-qa-icon.test.mjs. writeProject() throws without ajv, and a pipeline worktree has no skill node_modules. (evidence: skills/browser-usability-test/scripts/profile.mjs:100-114,182-188; skills/browser-usability-test/.gitignore:1)

SHOULD FIX:
1. Write the Step 3a table in plan 4's order and with all its cases: add "a file does not parse -> stop" and "the merge base has no version but the head has one (undefined/1.5.0/1.6.0) -> stop". Add that example to the text test. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:156,218)
2. Add Bash(node .claude/scripts/changelog-validate.mjs *) to allowed-tools of skills/merge-parent/SKILL.md, and list it under Breaking changes. (evidence: skills/merge-parent/SKILL.md:5; render.mjs:463)
3. Find the changelog command also in changelog.d/AGENTS.md (the rendered @@CHANGELOG_VALIDATE@@). Add --skip-required only to changelog-validate.mjs. (evidence: templates/modules/changelog/changelog.d/AGENTS.md.tmpl:17; render.mjs:425)
4. In Step 5 item 1 of merge-parent, say to git add the version file and package-lock.json that Step 3a edited. (evidence: skills/merge-parent/SKILL.md:73)
5. Drop the stale "(or HEAD...origin/<parent> after a clean merge)" in Step 4 item 1. (evidence: skills/merge-parent/SKILL.md:67)
6. Resolve a package.json version hunk before the lockfile install of Step 3 item 3. (evidence: skills/merge-parent/SKILL.md:60)
7. For a non-package.json version file, read the version as readVersion() does. Reject a VERSION_FILE path with .. or a leading /. (evidence: .claude/scripts/changelog-validate.mjs:132-135; plan 4 line 157)
8. Add set-evidence to skills/browser-usability-test/README.md:35 and to Affected files.
9. With evidence auto, post only when the one ticket came from the user's request, the PR's closingIssuesReferences or the branch name. Otherwise ask. (evidence: skills/browser-usability-test/SKILL.md:137)
10. When the owner says to post without asking: post this time, save set-evidence auto, and say in one line how to undo it (set-evidence <project> ask).

ADD THESE EDGE CASES:
- /merge-parent run twice, or after the watcher already stepped the version: no double bump. Say so.
- A stop case leaves a merge in progress. The report names git merge --abort and the manual version command.
- evidence auto with findings that stay open ("report only"): say when it posts.
- evidence auto with a second recheck or a follow-up turn: one comment per run, no duplicate posts.
- issues with a PR URL and its closing issue (two entries): say which one wins, or ask.
- resolve with project: null: treat evidence as ask.

Do not change anything the validation did not flag.
```

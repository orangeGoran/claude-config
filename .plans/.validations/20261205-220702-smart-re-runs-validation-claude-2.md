**Validation round:** 2

## Plan validation: 20261205-220702-smart-re-runs.md

**Verdict:** APPROVE WITH CHANGES

The round-1 rewrite holds. `suite-mark.mjs` stays valid JS, and `e2ePathsOf()` reads the answers file when it runs. One ship flow covers both merge outcomes. The both-sides list comes from the merge commit. Every symbol the plan names exists as stated. One blocking gap: `HEAD^2` is not the merge's second parent when a follow-up commit lands before the scoped-tests bullet. The other findings are text gaps.

### Blocking issues

- [Edge case / Discrepancy] `HEAD^1`/`HEAD^2` is not always the merge commit when the scoped-tests bullet runs. Evidence: plan Step 8, third bullet (`git merge-base HEAD^1 HEAD^2` "… The merge commit exists here also after a resumed merge"), and Decisions "no list has to survive between steps". `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:141-143` says: "When a check changes a tracked file … After a merge that brought new commits: stage the changed files by path and commit them as one follow-up commit". The new order runs the refresh command first (Step 8, bullet 1). A refresh that writes a tracked file (a committed generated client, a built package that is committed) leads the model to make the follow-up commit. That commit can land before the scoped-tests bullet. Then `HEAD` is the follow-up commit: `HEAD^2` does not exist (`git merge-base` fails), or `HEAD^1` is the merge commit. An unattended ship then stops (each failure is a stop) or improvises a list. The resumed-merge claim is correct: Step 1 item 2 (`:28`) commits the merge, so `HEAD^2` = `MERGE_HEAD`. A fast-forward also cannot happen after Step 1.6 item 5 (`:70`). Fix: first in the paragraph, before the refresh, run `git rev-parse HEAD` and note the merge commit as `<merge>`. Use `<merge>^1` and `<merge>^2` in the scoped-tests bullet. Or compute the both-sides list before the refresh. Also make the follow-up commit come only after all checks. Update the ship test assertion (`git merge-base HEAD^1 HEAD^2`) to match.

### Non-blocking concerns

- [Edge case / Correctness of the skip] The example path list and the guidance leave out the end-to-end test files and their setup. Evidence: plan Steps 9 and 17 (`["\\.(controller|dto|guard|repository|entity)\\.ts$", "^src/migrations/"]`, "the files that the end-to-end tests reach (… controller, DTO, guard, repository, entity, migration)"). A base commit that changes `test/orders.e2e-spec.ts`, the end-to-end config (`test/jest-e2e.json`), a seed or fixture file, or a dependency (`package.json`, `pnpm-lock.yaml`) matches no listed path. `covers e2e` then exits 0 and ship skips the suite. That is exactly the change most likely to make the suite fail. Suggestion: make the checklist and contracts text say "the end-to-end test files, their config and fixtures, and the files they reach". Add an e2e-spec pattern to the example list, for example `"\\.e2e-spec\\.ts$"`.
- [Contradiction] The `Checks:` line rule does not know the new skipped row. Evidence: `skill-5-ship/SKILL.md:289` ("a ⏭ line and a `not available yet` row count as skipped"). Step 7 says the `skipped — … (suite-mark covers)` row is "counted under skipped in the `Checks:` line", but the rule that builds that line does not name it. Suggestion: add the `skipped — … (suite-mark covers)` Verification row to the `:289` rule in Step 7. Assert it in the ship test.
- [Edge case] A re-run after an earlier ship attempt that already made the merge commit gets "Already up to date". So the refresh and the both-sides scoped tests never run for that merge. Evidence: `skill-5-ship/SKILL.md:78` ("Already up to date" → Step 3). Examples: the earlier attempt stopped at a type check that failed in Step 3, or the owner resolved and committed the conflict by hand. The suite marks still catch the full suites (`check full` exits 1 on the merged files). Only the refresh is lost, so the type check can fail on a stale build. Suggestion: one sentence. After "Already up to date", run the refresh when `HEAD` is a merge commit (`git rev-parse -q --verify HEAD^2`) that this ship has not checked yet. Or name the limit under Harness constraints.
- [Scope / Owner decisions] Step 11 records "the owner's answers to Q1 and Q2" in the parent plan. When the run starts without written answers in the plan, the model has nothing to record and could write the recommended options as owner decisions. Suggestion: copy the answers into the plan (Questions section) before the go. Or say that Step 11 records only answers that the plan holds; with no answer, it leaves the parent's Open decisions as they are and lists them under Open items.
- [Breaking changes wording] The ship-test consumer note is half right. Evidence: `test/bootstrap-project.test.mjs:2161` (the exception-sentence assertion) still holds. `:2165` asserts `'a merge that brought commits, exit 1 or 2) → run the suite'`, and Step 7's new sentence removes that text, so this assertion fails until the test is updated. **Tests** already says to update it. Suggestion: name `:2165` in Breaking changes as an assertion that this plan replaces.
- [Wiring] `bootstrap.example.json` gets `pipeline.e2ePaths` while its `stack.commands.testE2e` is `""` (`references/bootstrap.example.json:25`). Every `bootstrapRepo()` test render then has paths with no end-to-end command. This is harmless, because the flows run only when the plan's checks include "Test (end to end)". It can confuse a reader of the example. Suggestion: one sentence in the contracts row ("used only when `testE2e` is set"), or a `checkParams()` hint.
- [Edge case] Submodule projects never skip in verify. A pipeline worktree with uninitialized submodules gives `160000:uninitialized` for every index submodule (`suite-mark.mjs:85`, `:159`, `ALWAYS_CHANGED` at `:37`). By Step 2 those paths count as covered, so `covers e2e` always exits 1 there. This is safe, and it is the same as plan 1's `check`. Suggestion: one line under Harness constraints, so the Open-point observation does not read a constant exit 1 as a defect.
- [Handoff pilot] `skill-auto-pipeline/SKILL.md:90` lists only `check` results in the handoff file. A `covers` result is not handed over. This is fine for this plan (the pilot changes no default). Mention it only if the pilot plan needs it.

### Edge cases the plan should address

- A follow-up commit (a refresh or a check that changed a tracked file) lands before the scoped-tests bullet. `HEAD^2` is then gone (blocking item above).
- A merge or a fix changes an end-to-end spec, the end-to-end config, a fixture or a dependency manifest that the path list does not name. The suite is then skipped silently.
- A re-run whose merge says "Already up to date" because an earlier attempt already committed the merge: no refresh.
- `pipeline.e2ePaths` with `""` (an empty pattern) matches every path, so nothing is ever skipped. This is safe. `checkParams()` could reject it as a likely mistake.
- A hand edit of `pipeline.e2ePaths` in `.claude/bootstrap.json` takes effect at once (run-time read), but the dashboard shows "bootstrap update" until `--rehash` (`skills/bootstrap-project/SKILL.md:22`). Say this in the contracts row.

### Verified claims (summary)

- `suite-mark.mjs`: the symbols `main` (`:257`), `compare` (`:183`, returns the sorted path list only), `readMark` (`:208`, not exported, `(file, suite, pending)`), `parseArgs` (`:241`), `listPaths` (`:235`), `entryOf(cwd, p, versionFile, base)` (`:145`), `ALWAYS_CHANGED` (`:37`), `USAGE` (`:40`) and the `catch` branch (`:306-313`, `if (a.cmd !== 'check')`) exist as the plan states. In the `parseArgs` else branch at `:252`, `covers` already rejects `--base`/`--version-file`. The usage branch (`:264`) deletes marks only for `start`/`record`, so `covers full` deletes nothing. `e2ePathsOf()` runs inside the `try`, so a bad file or pattern reaches exit 2 through the changed `catch`.
- Template self-test runs directly: the template `suite-mark.mjs` and `suite-mark.selftest.mjs` hold no `@@` (grep count 0), and the self-test imports `./suite-mark.mjs` relatively (`selftest:19`). `repo(extra)` (`selftest:29`) commits extra files in the base commit, so the `.claude/bootstrap.json` fixture is possible.
- `render.mjs`: `checkParams` (`:112`), `strList` (`:131`), the lanes regex rule (`:214-216`), and the command check over `Object.values(p.stack?.commands)` (`:160`, which covers `refresh`). `buildVars` (`:536`), `commandRows` (`:573`), `usageRows` (`:583-588`), `allowCmds` (`:593`), `SUITE_MARK_RULE` (`:459`, in `allow` `:613` and `runExtra` `:645`), `HAS_INSTALL` (`:930`). `git merge-base*` and `git diff*` are in `allow` (`:602-603`).
- `skill-5-ship`: Step 1 item 2 (`:28`), Step 2 outcomes (`:77-81`), "Nothing is pushed … One exception" (`:134`), "Reuse of a green suite" with the "Any other case" sentence (`:139`).
- `skill-auto-pipeline` Phase 3 "Run every command" (`:136`).
- `test/bootstrap-project.test.mjs`: `SUITE_MARK_ROWS` (`:2021`), the core-script test (`:2029`), the regression-gate test (`:2111`, with `runAll = between(..., '\n')`, so the new sentence must stay on the same line) and the ship test (`:2157`).
- `test/handoff-pilot.test.mjs`: copies the template (`:16`, `:49`) and runs `start`/`record`/`check full` only (`:90`, `:197`).
- Consumers of `suite-mark` outside the plan's list: `scripts/handoff-pilot.mjs` (`:218`, which calls `check` only) and `templates/core/AGENTS.md.tmpl:120` ("standard rows Install to Build": the Refresh row falls inside that range). Neither breaks.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `:2165` not named
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (Q1/Q2 stay open; Step 11 needs a guard)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261205-220702-smart-re-runs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 8 (the "After a merge that brought commits" paragraph), pin the merge commit before the refresh: run `git rev-parse HEAD` first and note it as `<merge>`. Use `<merge>^1` and `<merge>^2` (or compute the both-sides list before the refresh) in the scoped-tests bullet. Say that the follow-up commit of changed files comes only after all checks. Update the Decisions line and the ship test assertion (`git merge-base HEAD^1 HEAD^2`) to match. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:141-143. A follow-up commit after the refresh moves HEAD off the merge commit, so HEAD^2 is gone.)

SHOULD FIX:
1. In Step 9 (checklist and contracts text) and the example list in bootstrap.example.json, say that pipeline.e2ePaths must also list the end-to-end test files, their config and fixtures (and, when wanted, the dependency manifest). Add an e2e-spec pattern such as "\\.e2e-spec\\.ts$" to the example. (evidence: plan Step 9 and the Goal example. A changed e2e spec matches no listed path, so ship skips the suite.)
2. In Step 7, also change the Checks-line rule so that a `skipped — … (suite-mark covers)` Verification row counts as skipped, and assert it in the ship test. (evidence: skill-5-ship/SKILL.md:289)
3. In Step 11, record owner answers only when the plan holds them. With no answer, leave the parent's Open decisions as they are and list them under Open items. (evidence: plan Step 11; Questions for the owner)
4. In Breaking changes, name test/bootstrap-project.test.mjs:2165 (`'a merge that brought commits, exit 1 or 2) → run the suite'`) as an assertion that this plan replaces. (evidence: test/bootstrap-project.test.mjs:2165)
5. In the contracts.md row for pipeline.e2ePaths, say that it is used only when "Test (end to end)" is set, and that a hand edit takes effect at once but needs `render.mjs --rehash` for the dashboard. (evidence: references/bootstrap.example.json:25; skills/bootstrap-project/SKILL.md:22)

ADD THESE EDGE CASES:
- A re-run after an earlier attempt already committed the merge sees "Already up to date": no refresh runs. Either run the refresh when HEAD is an unchecked merge commit, or name the limit under Harness constraints.
- A pipeline worktree with uninitialized submodules: covers e2e always exits 1 (ALWAYS_CHANGED). Name it under Harness constraints, so the Open-point observation does not read it as a defect.
- An empty pattern "" in pipeline.e2ePaths matches every path (no skip). Accept it as safe, or reject it in checkParams().

Do not change anything the validation did not flag.
```

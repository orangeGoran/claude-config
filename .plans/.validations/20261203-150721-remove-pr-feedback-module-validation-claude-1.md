**Validation round:** 1

## Plan validation: 20261203-150721-remove-pr-feedback-module.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan is accurate. Every symbol, path and quoted text it names exists as stated, every `pr-feedback` reference in scope is covered by a step, and the retired-file delete logic in `upgrade-run.mjs` is sound. Two things must change: the new tests cannot see the `bootstrap.json` key drop, because the test setup's own `--apply` already removes the key; and the new follow-up rule says "commit it in this turn", which conflicts with the rule that a turn that only answers does not commit or push.

### Blocking issues

- [Tests / verify can fail] The new `bootstrap.json` asserts cannot fail, and the `paramsWrites` path is not tested. — `test/bootstrap-upgrade-run.test.mjs:157-158` (`setup()` writes the edited answers, then runs `render.mjs . --apply new`) together with `render.mjs:1511-1528` (the `--apply` branch, where step 5 adds "delete each `RETIRED_MODULES` key from `answers.modules`"). — After step 5, `setup({ edit: … p.modules['pr-feedback'] = true … })` commits a `bootstrap.json` that already has no `pr-feedback` key. So "the branch's `.claude/bootstrap.json` has no `modules['pr-feedback']`" passes even when the upgrade run does nothing about the key. The new `paramsWrites ||= …RETIRED_MODULES… in ctx.params.modules` line is also never reached with the key present. The `render.mjs <repo> --upgrade --apply new` test in `test/bootstrap-project.test.mjs` has the same trap when its repo is made by a first `--apply`. — Fix: in both tests, put `modules['pr-feedback'] = true` back into `.claude/bootstrap.json` after the first render (edit the file, then `commitPush` in the upgrade-run tests), and assert that the key is in the file before the run or apply. Keep one "retired file alone" case with the key and one without it, so that both the `paramsWrites` path and the `retired.length` checks-before path are tested.

- [Template rule conflict] Step 7's new sentence says "and commit it in this turn", but the same rule says "A turn that only answers skips the tests, the lint, the browser test, the commit and the push". — `skills/bootstrap-project/templates/core/AGENTS.md.tmpl:92`, and `:107` (the `@@IF MOD_DECISION_SHEET@@` bullet). — An owner who unticks a Decided by policy line and says "no, keep the old behaviour" gives a turn that only answers. The agent then either does not commit, so the plan line is lost and a rebuilt sheet ticks the box again, or it commits without a push, so the line is not in the PR. Either way the answer the rule exists to keep is lost. The `/pr-feedback` source rule (`templates/modules/pr-feedback/.../SKILL.md:108`) committed and pushed the line with the fix. — Fix: say that a turn that writes the `Decided by the owner.` line is not "a turn that only answers": it commits the plan file by path and pushes it, after the state check. Also carry over the two guards of the source rule: "add it only when it is not there yet", and "when the branch has no plan in `.plans/done/`, give the answer only in the reply".

### Non-blocking concerns

- [Docs current state] `skills/bootstrap-project/SKILL.md:48` (Step 3a) ends with "Never delete it yourself.", and `skills/bootstrap-project/references/checklist.md:198` says "A removed file names the module that is off; ask, never delete." Step 16 adds a retired-file exception but leaves both absolute sentences. Scope them to "a module that is off" so that the text does not contradict D5.
- [D6 path undefined] The new Codex line says "ask for a Codex review in the plan chat (it runs `/decision-sheet` without `--no-codex`)". But `templates/partials/reporting-rules-after-pr.md:2` says a chat follow-up "does not rebuild the sheet", and no rule says how a sheet rebuilt in a chat goes into the PR body, keeping the ticks. State in the D6 line (or the follow-up rule) that this turn rebuilds the sheet and updates the PR body under the after-PR reporting rules. Otherwise the line points to a path that the rules forbid.
- [Coverage] `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:51` (item d, "(upgrade chat or `/pr-feedback`)") also names the skill. Step 20 changes only phase 4 (line 36) and item f (line 53). Add item d, or say why it stays.
- [Coverage] `skills/bootstrap-project/references/contracts.md:185` (the `task.json` row: `orphans: [path]`) should say that retired rows are left out, because step 15 changes that list. The same applies to `references/unattended.md:14` if it describes the orphans.
- [Tests fail without the change] "The render hash ignores the retired key" compares the hash with and without `modules['pr-feedback']`. With `true` against a missing key, the old code gives the same hash too: `moduleOn()` treats a missing key as on (`render.mjs:379`). So the test passes today. Compare `false` against missing, which differs under the old code. Also, "a retired module name is accepted" passes on today's code, because `MODULES` still has `pr-feedback` (`render.mjs:75`). The plan's claim "the old `checkParams()` refuses the key" is wrong. The test fails only after step 1 without step 2, which is still a useful revert check, so reword the claim.
- [Roadmap] `docs/roadmap.md:41` says "Eight plans, all planned". Step 20 adds "done:" and the new link but should also make it "Nine plans" and name plan 9.
- [Parent done] The plan moves the hands-off parent to `.plans/done/`. Its "Done when" (`.plans/20261127-233245-hands-off-pipeline-parent.md:222-228`) has outcomes in a real target project that this repo cannot show. All 8 child plans are in `.plans/done/` (checked), so the move is reasonable. Say in step 20 that the owner confirmed the parent is done, or keep it open until the owner says so.
- [Step size] Step 15 has about 8 separate edits in one step (retired list, nothing-to-upgrade check, symlink check, `paramsWrites`, checks-before condition, `task.json`, `git rm`, `prBody()` call). Split it into 2 or 3 steps.
- [Collector] D8 keeps `okRel()` strict (`collect-run.mjs:200-204`), so a waiting `collect.json` of an older wave that names a `modules/pr-feedback/…` path now throws for the whole file (`collect-run.mjs:235`), not only for that path. Say that this is wanted, or skip only that entry.

### Edge cases the plan should address

- `bootstrap.json` has `pr-feedback` but the file is already gone, and the hash is current. The run ends "nothing to upgrade" (`upgrade-run.mjs:763`), and the key stays for ever. This is harmless; say that it is accepted.
- The retired file is gone, but the project still has other files in `.claude/skills/pr-feedback/` (a project-added reference). Only `SKILL.md` is deleted, and the folder stays. Say whether that is wanted.
- The same owner answer is given twice in the plan chat (a retry after a failed push). The `Decided by the owner.` line must not be added twice (the "add it only when it is not there yet" guard of the source rule).
- A retired file in the main checkout that is untracked (the interactive Step 3a path). `git add -A -- <path>` covers it; the unattended run cannot meet it, because the worktree is fresh from `origin`.

### Checks done (evidence)

- Symbols confirmed: `MODULES` (`render.mjs:74-75`), `checkParams()` modules loop (`:153-155`), `MODULE_INFO['pr-feedback']` (`:390`), comment lines (`:597-598`), `MOD_PR_FEEDBACK` (`:945`), `renderAll()` orphan rows and the "modules that are off" loop (`:1076-1121`), `plan()` orphan branch spreads `...f` (`:1236`), `renderHash()` hashes path/kind/content of every row, orphans included (`:1269-1275`), `--status` (`:1480-1485`), `--json` row map (`:1533`), `--apply` write of the answers (`:1527-1528`), `setValues()` skips equal orphan rows (`:1373`, `:1376`) and uses `checkParams(nOff)` (`:1360`). `upgrade-run.mjs`: `prBody()` (`:503-607`, the `prFeedback` argument at `:504` and `:544`), `upgradeInWorktree()` (`:744-877`: nothing check `:763`, symlink `:772`, `task.json` orphans `:788`, `paramsWrites` `:813-817`, checks-before `:818`, apply `:826-831`, `git add` `:840`, nothing-to-commit `:841-848`, `prBody()` call `:855-856`), `ctx.params` from the main checkout, checked equal to `origin/<base>` (`:913`, `:923-925`), `moduleOn` still used at `:217`.
- Retired delete logic: a `git rm` after the apply stages the delete, so the `git diff --cached --quiet` check at `:841` sees work, and the commit takes it with the `git add` of `:840`. Verify before still sees the file and verify after does not, which is correct. With `retired.length` in the checks-before condition, the "not expected" path at `:852` (checks before = []) is not reached for a delete-only run.
- Render hash: the retired row is added for every project, and `buildVars()` no longer reads the key, so the hash is the same with or without the key. The dashboard decides "outdated" by `saved !== hash` (`apps/dashboard/server.mjs:1171`), so the 6 projects show "bootstrap update" after the merge because the templates change.
- `verify.mjs:225`, `:234` call `checkParams(answers)` and would fail for every project without step 2. Step 2 covers this.
- Coverage grep: every in-scope hit (`skills/`, `AGENTS.md`, `docs/`, `.github/`, the two parent plans, the tests) is in a step, except fleet-parent item d (above). The `.claude/` copies (`bootstrap.json`, `skills/pr-feedback`, `decision-sheet`, `skill-auto-pipeline`, `test-review`) are the owner's work by hand in step 21. `apps/` has no hit.
- Quoted texts confirmed: `AGENTS.md.tmpl:77-79`, `:92`, `:107`; `skill-auto-pipeline/SKILL.md:351-358`; `skill-5-ship/SKILL.md:330`; `decision-sheet/SKILL.md:4`, `:13`, `:93`, `:123`, `:146`, `:153`, `:171`, `:193`; `skill-6-finish/SKILL.md:118` (and the `issues/comments/<id> --jq .body` line at `:121` for the collector test); `decision-sheet.yml:59` (template) and `:57` (repo); `test-review/SKILL.md:20`; `reporting-rules-after-pr.md:2`; `contracts.md:22`, `:23`, `:135`, `:174`, `:226`; `checklist.md:33`; `bootstrap.example.json:154`; `AGENTS.md:66`; `docs/plans-dashboard.md:386`.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; `verify.mjs` is a `checkParams` consumer, covered by step 2)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (moving the hands-off parent to done: see the concern above)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API: N/A)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (two key-drop asserts cannot fail; see blocking 1)
- [ ] Docs: current state only respected (Step 3a and checklist "never delete" sentences; see concerns)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261203-150721-remove-pr-feedback-module.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the Tests section, make the bootstrap.json key tests able to fail: setup() and the bootstrap-project repo helper run render.mjs --apply, which (after step 5) already drops modules["pr-feedback"]. After the first render, write modules["pr-feedback"] = true back into .claude/bootstrap.json (then commitPush in the upgrade-run tests), and assert that the key is there before the run or apply. Keep one "retired file alone" case with the key (tests the paramsWrites line) and one without it (tests retired.length in the checks-before condition). (evidence: test/bootstrap-upgrade-run.test.mjs:157-158, skills/bootstrap-project/scripts/render.mjs:1511-1528)
2. In step 7, solve the conflict with "A turn that only answers skips … the commit and the push": say that a turn that writes the `Decided by the owner.` plan line commits the plan file by path and pushes it (after the PR state check), so it is not a turn that only answers. Also add the guards of the old /pr-feedback rule: add the line only when it is not there yet, and when the branch has no plan in .plans/done/, give the answer only in the reply. (evidence: skills/bootstrap-project/templates/core/AGENTS.md.tmpl:92, :107; templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:108)

SHOULD FIX:
1. In step 16, also scope "Never delete it yourself." in Step 3a to a module that is off, and change checklist.md "ask, never delete" the same way. (evidence: skills/bootstrap-project/SKILL.md:48, skills/bootstrap-project/references/checklist.md:198)
2. Make the D6 Codex line workable: say that the plan-chat turn rebuilds the sheet and updates the PR body under the after-PR reporting rules, because the partial says a chat follow-up does not rebuild the sheet. (evidence: skills/bootstrap-project/templates/partials/reporting-rules-after-pr.md:2)
3. In step 20, also change item d of the fleet parent ("upgrade chat or `/pr-feedback`"). (evidence: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:51)
4. In step 17, update the task.json row of contracts.md (orphans leave out retired rows), and unattended.md if it describes orphans. (evidence: skills/bootstrap-project/references/contracts.md:185, references/unattended.md:14)
5. In the render-hash test, compare modules["pr-feedback"] = false against a missing key (true against missing gives the same hash on today's code). Reword "the old checkParams() refuses the key": today MODULES still has pr-feedback. (evidence: render.mjs:75, :379)
6. In step 20, change the roadmap line to "Nine plans" and name plan 9; say that the owner confirmed the hands-off parent is done before the move. (evidence: docs/roadmap.md:41, .plans/20261127-233245-hands-off-pipeline-parent.md:222-228)
7. Split step 15 into 2 or 3 smaller steps.
8. Say whether a waiting collect.json that names a modules/pr-feedback/ path may fail as a whole (D8). (evidence: skills/bootstrap-project/scripts/collect-run.mjs:200-204, :235)

ADD THESE EDGE CASES:
- bootstrap.json still names pr-feedback, the file is gone and the hash is current: the run ends "nothing to upgrade" and the key stays (accepted).
- Other project files in .claude/skills/pr-feedback/: only SKILL.md is deleted, and the folder stays.
- The same owner answer is given twice (a retry): the Decided by the owner. line is not added twice.

Do not change anything the validation did not flag.
```

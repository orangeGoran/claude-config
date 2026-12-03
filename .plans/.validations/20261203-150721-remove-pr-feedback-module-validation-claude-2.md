**Validation round:** 2

## Plan validation: 20261203-150721-remove-pr-feedback-module.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are mostly correct against the code. The retired key, the early exit, `paramsWrites` and the `git rm` order in steps 15–17 work in `upgradeInWorktree()`. The step 7 switch syntax renders. Two gaps remain. First, the new owner-answer plan line sits in a step that comes after the commit and the push. Second, the dangling-symlink test passes on the old code as written.

### Blocking issues

- [Ordering / wrong data] Step 7 puts the "add the `Decided by the owner.` line to `.plans/done/<plan file>` … before the commit step" sentence at the end of the `@@IF MOD_DECISION_SHEET@@` bullet "In that edit, tick each box …". That bullet comes after "Commit by path." and "Push" in a list that the rule calls "ends with these steps, in this order". — `skills/bootstrap-project/templates/core/AGENTS.md.tmpl:92` ("ends with these steps, in this order"), `:97` ("- Commit by path."), `:99` (Push), `:105` (Read the live PR body), `:106-108` (the `@@IF MOD_DECISION_SHEET@@` tick bullet). The existing order test confirms that the tick bullet comes after the push (`test/bootstrap-project.test.mjs:3283`). — A session follows the steps in order. It reaches the plan-line instruction only after it has committed and pushed, so the plan line can stay uncommitted or need a second, unplanned commit and push. A later sheet rebuild then loses the owner's answer, and that answer is the reason for D7. — Fix: put the plan-line rule and the "is not an answer-only turn" sentence in a new `@@IF MOD_DECISION_SHEET@@` … `@@END@@` bullet just before `- Commit by path.` (line 97). Example: "- For an answer that picks another option …, or that unticks a Decided by policy line: add the line … (add it only when that question title has none yet). This answer is not an answer-only turn: commit the plan file by path and push it, with the state check before the push. Run the tests, the lint and the browser test only when code changed. A branch with no plan in `.plans/done/` keeps the answer only as the box note." This also removes the need to split line 92 (see the non-blocking items). Extend the test at `test/bootstrap-project.test.mjs:3283` (or the new follow-up test) to check that the new bullet comes before 'Commit by path.'.

- [Test cannot fail] The new test "a dangling symlink at the retired path stops the run" writes `modules['pr-feedback'] = true` (through `retire(t)`). On the old code, that key turns the module on. The old code then renders `.claude/skills/pr-feedback/SKILL.md` as a normal file. `plan()` gives `status: 'new'` because `existsSync()` is false for a dangling link. So the path is in `todo`, and the existing check `symlinkedPath(wt, todo…)` throws the same "is a symlink or lies under one" error before Claude. — `skills/bootstrap-project/scripts/render.mjs:1062` (sources of modules that are on), `:1248` (`if (!existsSync(abs)) return [{ …, status: 'new' }]`), `skills/bootstrap-project/scripts/upgrade-run.mjs:762` and `:772-773`. — The test passes without the change, so the plan's claim "the old run never checks a dangling symlink at the retired path" (Tests, last paragraph) is false. Nothing tests the new D3 check. — Fix: in this test, write `modules['pr-feedback'] = false`. On the old code the module is then off, the orphan row is dropped (`render.mjs:1236`, `existsSync` false), and the run reaches Claude, so the test fails. On the new code, `retiredKey` is true (`Object.hasOwn`) and the check of every retired path fails the run before Claude. Also give `retire(t)` an explicit option for "key only, no file" (for example `retire(t, { value: false, file: false })`). Then mkdir `.claude/skills/pr-feedback` before `symlinkSync`, and assert `noLeftover(t, n)` as the symlink test at `test/bootstrap-upgrade-run.test.mjs:635-651` does.

### Non-blocking concerns

- [Template text / style] Step 7 says to add the `@@IF MOD_DECISION_SHEET@@` sentence "after 'A turn that only answers … PR body edit.'" and "on its own line". The switch syntax works: `renderText()` accepts an indented directive line (`render.mjs:1014`, `^\s*…@@(IF|IFNOT|END)…@@\s*$`), and `MOD_DECISION_SHEET` is already a switch in this file (`AGENTS.md.tmpl:106`). But line 92 is one physical line. Putting the sentence in the middle of it splits the paragraph into 2–3 physical lines (a soft-wrapped paragraph, against the one-line-per-paragraph style), and the plan does not say where the rest of line 92 ("An answer that picks an option …") goes. — The blocking fix above (a separate bullet) removes this problem.
- [Edge case / false failure] Step 15 runs `symlinkedPath(wt, Object.values(RETIRED_MODULES).flat())` on every run, also when the retired file does not exist. A project whose `.claude/skills` (or `.claude`) folder is a symlink and that has no pr-feedback file then fails every upgrade with "is a symlink or lies under one", also a run that today ends "nothing to upgrade". — `render.mjs:1304-1313` (it checks each parent folder). — Suggestion: check a retired path only when `lstatSync()` of the full path succeeds (this still catches a dangling link and a real file under a symlinked folder), or when it is in `retired`.
- [Breaking changes] `checkParams()` changes its behaviour (it accepts a retired name). Its other consumers are not listed: `skills/bootstrap-project/scripts/verify.mjs:225` and `:234`, and `skills/bootstrap-project/scripts/register.mjs:44`. The change is harmless (verify and register stop failing on the old key), but name them in Breaking changes.
- [Test weakness] The follow-up rule test only "drops `'outside \`/pr-feedback\`'` from `want`" (`test/bootstrap-project.test.mjs:3247`). Also assert that the text is absent, so the edit of step 7 is checked.
- [Test clarity] Tests say "`retire(t)` without the file" and "write only the key back (no file)", but the helper as defined always writes the file. Define the helper's options once (see the second blocking fix).
- [Parent plan text] The hands-off parent moves to `.plans/done/` but keeps `/pr-feedback` as current behaviour in lines 45, 99, 101 and 104 (`.plans/20261127-233245-hands-off-pipeline-parent.md`). It is a done plan, so this is acceptable. Optional: one note in the plan 9 entry that the plan chat now does those parts.

Checked and correct (round 1 fixes):
- Step 15: `ctx.params` is the main checkout's `bootstrap.json` (`upgrade-run.mjs:913`, `:940`). The run makes sure it equals `origin/<base>` (`:923-925`), and `upgradeInWorktree()` always starts on a fresh worktree from `baseSha` (`:986-987`), so `retiredKey` matches the worktree file. The early exit at `:763` is the right place, and Claude runs only later (`:776-795`).
- Step 16: `paramsWrites` is set at `:813-817`, and the checks-before condition is at `:818`. The `git rm` right after the merged-copy loop (`:827-831`) comes before the verify after the apply (`:833-836`) and before `git add` / `git diff --cached --quiet` (`:840-841`), so the staged delete prevents "nothing to commit".
- Step 17: the `prBody()` call is at `:855-856`, and `moduleOn` is still used at `:217`.
- Step 5: the `--apply` branch writes the answers at `render.mjs:1527-1528`. The `--json` row map is at `:1533`. `plan()` keeps `retired` and `note` through `{ ...f }` (`:1236`).
- Step 4: the loop "files of modules that are off" is at `render.mjs:1115-1121`, and it iterates `MODULES`, so a missing or `false` retired key no longer changes `renderHash()` (`:1269-1274`). The hash test now compares `false` with a missing key and fails on the old code.
- Quoted texts in steps 7–13, 18–20 and 22 match the files (AGENTS.md.tmpl:77-78, :92; skill-auto-pipeline:355-358; skill-5-ship:330; decision-sheet:4, 13, 93, 123, 146, 153, 171, 193; skill-6-finish:118; decision-sheet.yml:59 and `.github/workflows/decision-sheet.yml:57`; test-review:20; reporting-rules-after-pr.md:2; SKILL.md:3, :48; checklist.md:33, :198; bootstrap.example.json:154; contracts.md:22, 23, 135, 174, 185, 226; AGENTS.md:66; docs/plans-dashboard.md:387; the hands-off parent :207; docs/roadmap.md:41; the fleet parent :36, :51, :53).
- The step cross-references are correct (Breaking changes "steps 3, 7 and 8"; "step 23").
- The collect-run test template line `issues/comments/<id> --jq .body` exists in `skill-6-finish/SKILL.md:121`. `okRel()` uses `MODULES` (`collect-run.mjs:203`), so the new "modules/pr-feedback/ refused" assert fails on the old code.
- Git stores a dangling symlink (the existing symlink tests commit links the same way, `test/bootstrap-upgrade-run.test.mjs:642-643`).

### Edge cases the plan should address

- A project whose `.claude/skills` folder is a symlink and that has no pr-feedback file. With step 15 as written, every upgrade run fails.
- An answer turn that adds the plan line but changes no code: the order of commit, state check, push and body edit must be clear (blocking 1).
- A retired key set to `false` in `bootstrap.json`. It must also count as `retiredKey` and be dropped by `--apply`. The plan's `Object.hasOwn` covers this; a test with `false` covers it too (blocking 2).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `checkParams()` consumers verify.mjs and register.mjs are missing (non-blocking)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no HTTP API)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the dangling-symlink test cannot fail (blocking 2)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261203-150721-remove-pr-feedback-module.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 7, move the owner-answer plan-line rule out of the "In that edit, tick each box …" bullet, and do not split the paragraph of line 92. Add a new `@@IF MOD_DECISION_SHEET@@` … `@@END@@` bullet just before "- Commit by path." with the plan line text, the add-once rule, the "not an answer-only turn: commit the plan file by path and push it, with the state check before the push; tests, lint and browser test only when code changed" sentence, and the no-plan fallback (box note only). In the Tests section, assert that this bullet comes before 'Commit by path.' in the rendered rule. (evidence: skills/bootstrap-project/templates/core/AGENTS.md.tmpl:92, :97, :99, :106-108; test/bootstrap-project.test.mjs:3283)
2. In the test "a dangling symlink at the retired path stops the run", write `modules['pr-feedback'] = false` (not true), so the test fails on the old code: with true, the old run renders the path as a 'new' module file and its existing todo symlink check throws the same error. Give `retire(t)` explicit options (for example `{ value = true, file = true }`), mkdir `.claude/skills/pr-feedback` before `symlinkSync`, and assert `noLeftover(t, n)`. Fix the "fails without the change" sentence. (evidence: skills/bootstrap-project/scripts/render.mjs:1062, :1248, :1236; skills/bootstrap-project/scripts/upgrade-run.mjs:762, :772-773; test/bootstrap-upgrade-run.test.mjs:635-651)

SHOULD FIX:
1. In step 15, run the symlink check on a retired path only when `lstatSync()` of the full path succeeds (or the path is in `retired`), so that a project with a symlinked `.claude/skills` folder and no pr-feedback file does not fail every run. (evidence: skills/bootstrap-project/scripts/render.mjs:1304-1313)
2. In Breaking changes, list the `checkParams()` consumers verify.mjs and register.mjs (they now accept a retired module name). (evidence: skills/bootstrap-project/scripts/verify.mjs:225, :234; skills/bootstrap-project/scripts/register.mjs:44)
3. In the follow-up rule test, assert that 'outside `/pr-feedback`' is absent, in place of only dropping it from `want`. (evidence: test/bootstrap-project.test.mjs:3247)

ADD THESE EDGE CASES:
- A project whose .claude/skills folder is a symlink and that has no pr-feedback file: the run does not fail.
- A retired key with the value false is dropped by --apply and counts as upgrade work.

Do not change anything the validation did not flag.
```

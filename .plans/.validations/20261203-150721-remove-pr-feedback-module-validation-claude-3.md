**Validation round:** 3

## Plan validation: 20261203-150721-remove-pr-feedback-module.md

**Verdict:** APPROVE WITH CHANGES

The round 2 edits hold up against the code. The new step 7 bullet renders, and the order test stays green. The step 15 lstat guard does what it should. Both new symlink tests can fail on a real mutation. D9 is carried through to every place it touches. No blocking issue. Four small points remain (below).

### Blocking issues

None.

### Round 2 edits checked

- **Step 7 bullet inside `@@IF MOD_DECISION_SHEET@@` before "- Commit by path."**: it renders. `renderText()` takes an indented directive (`render.mjs:1014`, regex `^\s*(?:#|\/\/|<!--)?\s*@@(IF|IFNOT|END)...`), and the list already uses indented switches (`AGENTS.md.tmpl:94-96`, `:106-108`). `MOD_DECISION_SHEET` is a defined switch, so no "unknown switch" error. The order test (`test/bootstrap-project.test.mjs:3283`) uses the first `indexOf` of `'`/skill-3-test` Step 2.5'`, `'Commit by path.'`, `'--jq .state'`, `'In that edit, tick'` and so on. The new bullet text has none of these strings ("commits the plan file in the next step" is not "Commit by path."), and it sits between the browser-test bullet (`:95`) and `:97`, so the order holds. The "no sheet" test (`:3291-3299`) is not affected, because the bullet is off there.
- **Step 15 lstat guard**: `symlinkedPath()` checks every prefix of the path with `lstatSync` (`render.mjs:1304-1314`), so a symlinked `.claude/skills` with no retired file would trip it. The guard (check a path only when `lstatSync(full path)` succeeds) stops that. A dangling link at the full path still lstats, so D3 holds. A shared folder behind a symlink that does hold `pr-feedback/SKILL.md` still stops the run, as intended.
- **Dangling-symlink test**: setup() has `change: true`, so `todo` is not empty and the run goes on to Claude. With key `false` and no step-15 check, `plan()` drops the dangling row (`render.mjs:1236`, `existsSync`). The changed-file check only sees `todo` (`upgrade-run.mjs:772`). So the run does not stop with the symlink error, and the test fails without the step 15 code. With the new code it throws inside the same try block as the existing check (`:773`), and the existing symlink test shows that path leaves no worktree or branch (`test/bootstrap-upgrade-run.test.mjs:635-651`). Good.
- **Symlinked-parent test**: `setup({change:false})` renders with `--apply`, which stores `renderHash`. `renderHash()` hashes the `renderAll()` rows (`render.mjs:1269-1274`) and does not read repo files under `.claude/skills`. So `ctx.saved === hash`. Every skill file reads the same through the symlink, so `todo` is empty, and the run ends "nothing to upgrade" (`upgrade-run.mjs:763-770`). Take the guard away and step 15's `symlinkedPath` sees `.claude/skills` as a link and throws before that check. So the test guards the lstat guard. Note: it also passes on today's code (see the non-blocking point below).
- **D9 propagation**: Goal (line 12), D9 (line 38), Affected files (line 90, "modified (not moved, D9)"), step 22 ("The file stays in `.plans/` (D9)") and step 23 (the Open item) all agree. The roadmap text "Nine plans, all done" matches the facts: plans 1–8 are all in `.plans/done/`.
- **Quoted texts**: every text quoted in steps 7–14, 18–20 and 22 matches the current files: `AGENTS.md.tmpl:77-79,92`, `skill-auto-pipeline/SKILL.md:355-358`, `skill-5-ship/SKILL.md:330`, `decision-sheet/SKILL.md:4,13,93,123,146,153,171,193`, `skill-6-finish/SKILL.md:118`, `decision-sheet.yml:59` (template) and `.github/workflows/decision-sheet.yml:57`, `test-review/SKILL.md:20`, `reporting-rules-after-pr.md:2`, `bootstrap-project/SKILL.md:48`, `checklist.md:33,198`, `bootstrap.example.json:154`, `AGENTS.md:66`, `docs/plans-dashboard.md:386` (HEAD), `upgrade-run.mjs:500-504,541,544,856`, `contracts.md:22,23,135,155,174,185,226`, fleet parent `:36,51,53`, hands-off parent `:207`, roadmap `:41`.

### Non-blocking concerns

- [Context / consistency] The hands-off parent still describes `/pr-feedback` as the way to answer, in lines that step 22 does not touch. Evidence: `.plans/20261127-233245-hands-off-pipeline-parent.md:45` ("`/pr-feedback` (module) keeps the owner's ticks…"), `:99` ("the CI check and `/pr-feedback` read them"), `:101`, and `:104` ("Unticking one is still a 'no': the owner comments and runs `/pr-feedback`"). This parent stays open (D9), so a reader takes these as current. Suggestion: in step 22, change `:104` to "the owner says so in the plan chat", and in `:45`, `:99`, `:101` name the follow-up turn / plan chat in place of `/pr-feedback`. Leave the "Files:" lists of the finished plans (`:155`, `:203`) as they are.
- [Tests] The "fails without the change" sentence (plan line 166) does not hold for the new symlinked-parent test. Today's code has no retired check, so that test passes on old code too. It is a guard against a mutation (taking out the lstat guard). Suggestion: say so in the test bullet or in line 166, for example "the symlinked-parent test guards the lstat guard of step 15; it passes on today's code".
- [Error text] D3 / step 15 reuses the changed-file error "… upgrade this file by hand" (`upgrade-run.mjs:773`). For a retired file the owner must delete it, not upgrade it. Suggestion: for the retired check, end the message with "delete this file by hand" (and keep "is a symlink or lies under one", so the test regex still matches).
- [Breaking changes] The plan lists `test/bootstrap-project.test.mjs` as a consumer of `MODULES` (plan line 106), but no test names `MODULES` (`grep -rn MODULES test` has no hit). The real consumers are `render.mjs` and `collect-run.mjs:43,203`. Suggestion: drop the test file from that line, or say the new test imports it.
- [Step 7 wording] The bullet text in step 7 starts "- An answer that picks…". Write it at the list indent (`  - An answer…`) like `:93` and `:97`. A bullet at column 0 would end the indented list in the rendered Markdown. The plan says "indented like the other switches", but that phrase refers to the `@@IF@@` line.

### Edge cases the plan should address

- The owner answers the same question twice in one turn, or a later answer goes back to option A. The rule "replace it, so the newest answer wins" covers the line. Also say what happens to the box tick when the newest answer is option A (the PR's own choice): it is then an answer-only turn plus the plan-line change.
- A project whose `.claude/skills` is a symlink to a shared folder that holds `pr-feedback/SKILL.md` stops on every upgrade run until the owner deletes the file by hand. That is intended (D3). The error text should tell the owner to delete it (see above).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; one wrong consumer named, non-blocking)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected (no file in `apps/` changes)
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
1. In step 22 (and Affected files), also update the hands-off parent lines that still name /pr-feedback as the way to answer: line 104 ("the owner comments and runs `/pr-feedback`" -> the owner says so in the plan chat), and lines 45, 99, 101 (name the follow-up turn or the plan chat). Leave the "Files:" lists of finished plans (lines 155, 203) as they are. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:45,99,101,104)
2. In the Tests section, say that the symlinked-parent test passes on today's code and guards the step 15 lstat guard; fix the "For each new test: it fails without the change" sentence. (evidence: plan lines 161, 166; upgrade-run.mjs:763)
3. In step 15, give the retired symlink check its own error end, "delete this file by hand", and keep the words "is a symlink or lies under one". (evidence: upgrade-run.mjs:773)
4. In Breaking changes, drop test/bootstrap-project.test.mjs as a consumer of MODULES (no test names it), or say that the new test imports it. (evidence: grep -rn MODULES test has no hit; collect-run.mjs:43,203)
5. In step 7, write the new bullet with the list indent ("  - An answer that picks …"), like "  - Commit by path.". (evidence: skills/bootstrap-project/templates/core/AGENTS.md.tmpl:93,97)

ADD THESE EDGE CASES:
- A later owner answer that goes back to the option the PR ships: the plan line is replaced, and the box gets its answered note.

Do not change anything the validation did not flag.
```

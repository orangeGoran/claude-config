**Validation round:** 2

## Plan validation: 20261209-030705-plan-size-check.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in place and they match the source. The CLI guard is the same as the sibling guard (`run-report.mjs:850`). `@@PLAN_CONTEXT@@` renders to `ps.context` (`render.mjs:905`). The Step 7 item goes after the `@@END@@` at `SKILL.md:365`, and the plan tests it with Codex on and off. The `run-report.test.mjs:100` assert change is correct. The measured numbers are correct: `wc -c .plans/done/*.md` gives 77 files, 32 of them above 40,000 bytes, and none of the 32 is a parent plan. `compaction-inside-a-step.md` is 41501 bytes. No blocking issue. The findings below are consistency gaps and edge cases.

### Blocking issues

None.

### Non-blocking concerns

1. [Shared file / test design] The new test asserts the exact full pipeline-row sentence. That repeats the problem that round 1 fixed in `run-report.test.mjs`. Evidence: plan Tests bullet 4 ("holds the exact new pipeline-row sentence of step 7"). Plan 3 (`.plans/20261209-024005-compaction-inside-a-step.md:79,113`) adds "the compact-hooks row" to the same sentence at `templates/core/AGENTS.md.tmpl:120`. If plan 3 merges second, `test/plan-size.test.mjs` fails in plan 3's run, and plan 3 does not list that file. Suggestion: assert only the substring `'the plan-size rows'`, as step 7 now does for `'the run-report rows'`.
2. [Edge case / split target] The split before validation always makes a new `-parent.md`, also when the draft already belongs to a parent plan. Evidence: the Scope rule at `skill-1-plan/SKILL.md:22` ("write the split into a new parent plan"). Plan step 4 rewrites the draft "with the `- **Parent**:` line" of the new parent. A child of an existing parent (for example any child of `pipeline-diet-3-parent.md`) would get a second, nested parent plan, and it would lose its link to the real parent. Plans that are close to the bar are often children of a parent: plan 3 of this parent is 41.5 KB. Suggestion: in step 4, when the draft already has a `- **Parent**:` line, add the new parts as `not written yet` items to that parent plan's ordered list. Do not make a new parent plan, and keep the `- **Parent**:` line.
3. [Edge case / staging after a split] The Step 7 staging command does not hold the new parent plan or the `@@PARENT_PLAN@@` link edit. Evidence: `skill-1-plan/SKILL.md:367-371` gives only `git add -- .plans/<plan-file>.md '.plans/.validations/<plan-base>-*'`. After an automatic split, the owner can push a child plan whose `- **Parent**:` file is not on `main`. This gap existed before for a manual Scope split. This plan makes the split automatic, so the gap now occurs more often. Suggestion: plan step 5 (the Step 7 item) says: "When Step 5 split the work, add the parent plan path (and the `@@PARENT_PLAN@@` file when Step 5 edited it) to the staging command."
4. [Consistency] The "not split" wording differs. **Decisions** "Split in place" says `not split further: <reason>` after 2 splits. Step 4 writes `not split: <reason>` for the same case. Tests bullet 3 asserts `not split:`. The string `not split further:` does not contain `not split:`. Suggestion: use one form (`not split: <reason>`) in Decisions and in step 4.
5. [Consistency] The Goal example and the step use different formats for the line after validation. Goal example step 5 shows `Size after validation: 43.0 KB, 24 planned files — over: size`. Plan step 5 shows `Size after validation: <line>`, and `<line>` is the Contracts line (`size: 43.0 KB (43000 bytes, bar 40 KB); planned files: 24 (bar 40); over: size`). Suggestion: change the Goal example to the real format.
6. [Consistency] The `Size:` template in step 4 (`<n> planned files`) has no form for `planned files: unknown`, which the Decisions allow. Suggestion: add "(or `planned files unknown`)".
7. [Signature] Step 1 gives `measurePlan(text, { maxKb = 40, maxFiles = 40 })`, which throws when the second argument is missing. Suggestion: `{ maxKb = 40, maxFiles = 40 } = {}`.
8. [Hard rules / explicit globals] Step 1 uses `Buffer.byteLength` but imports only `process` and `console`. The sibling comment (`run-report.mjs:41`, "a repo whose ESLint config has no Node globals still lints this file") is the reason for explicit imports. `suite-mark.mjs:163` also uses a bare `Buffer`, so a sibling already does this. Suggestion: `import { Buffer } from 'node:buffer'`, and name it in Hard rules. The Hard rules list also leaves out the self-test modules (`node:test`, `node:assert`, `node:child_process`, `node:os`). They are built-ins, so the rule holds, but the list is not complete.
9. [Tests can pass with misplaced text] Tests bullet 3 checks the strings anywhere in the rendered skill. A `Size after validation:` line put in Step 5, or a Step 5 item put in Step 1, still passes. Suggestion: slice by `## Step 5` / `## Step 6` / `## Step 7`, as `test/bootstrap-project.test.mjs:1466-1473` does. Optional: also check a renamed Context section (`planSections: { context: 'Background' }`, as at `test/bootstrap-project.test.mjs:3876-3879`).
10. [Test that cannot fail] Tests bullet 5 ("`test/run-report.test.mjs` passes with its changed assert") passes with or without this plan, because `'the run-report rows'` is already in `AGENTS.md.tmpl:120`. It is a guard and not a feature test. Keep it, but do not count it as proof of the feature.
11. [Parse edge] `plannedFiles` takes only the first backticked text of each list item. An item such as ``- `a.mjs`, `a.selftest.mjs` — new`` (a common form; see `references/checklist.md:23` for the same style in a table) counts as 1 file. Suggestion: name this limit in Decisions (it counts low), or count every backticked path that is before the ` — `.
12. [Bookkeeping, outside the plan body] The parent plan item 6 still says `not written yet` (`.plans/20261208-161147-pipeline-diet-3-parent.md:112`), but the plan file now exists. The Scope rule (`skill-1-plan/SKILL.md:22`) uses `not written yet` only for a plan that has no file, and the dashboard counts the item as an open child plan. Items 4 and 5 (lines 110-111) are in the same state. Suggestion: the session that wrote this plan names `.plans/20261209-030705-plan-size-check.md` on item 6.

### Edge cases the plan should address

- A draft that already has a `- **Parent**:` line is over the bar. Add the parts to the existing parent and do not nest a new parent (finding 2).
- After an automatic split, the staging command must hold the new parent plan (finding 3).
- An Affected files item names two paths (finding 11).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`RUN_REPORT_RULE` render.mjs:498, `usageRows` 624-635, `allow` 653-675, `runExtra` 698-704, `PLAN_CONTEXT` 905, Step 5 288-341, Step 7 357-376 with `@@IF MOD_CODEX@@` 360-365, AGENTS.md.tmpl:120, run-report.test.mjs:100, checklist.md:23 and :77)
- [x] Reference implementation mirrored, deviations justified (`runExtra` omission is correct: `run_commands()` in auto-pipeline.sh:394-413 does not list it)
- [x] Breaking changes for changed symbols listed (consumer search done: `test/bootstrap-project.test.mjs:2240` asserts only `'the check-slot row'`, which still holds; the skill-1-plan asserts at 1452-1475 and 3856-3880 still hold)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently (the split-before-validation decision was handled in round 1)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (root CLAUDE.md not changed)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; `npm test` picks up `test/*.test.mjs`)

```
Update the plan at .plans/20261209-030705-plan-size-check.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Tests (bullet 4), make test/plan-size.test.mjs assert only the substring 'the plan-size rows' of the pipeline-row sentence, not the exact full sentence, so plan 3's "compact-hooks row" does not break it (evidence: .plans/20261209-024005-compaction-inside-a-step.md:113; templates/core/AGENTS.md.tmpl:120).
2. In step 4 (Step 5 item), say: when the draft already has a "- **Parent**:" line, add the new parts as "not written yet" items to that parent plan's ordered list and keep the Parent line; make a new -parent.md only when the draft has no parent (evidence: skill-1-plan/SKILL.md:22).
3. In step 5 (Step 7 item), add: when Step 5 split the work, the staging command also holds the parent plan path and the @@PARENT_PLAN@@ file when Step 5 edited it (evidence: skill-1-plan/SKILL.md:367-371).
4. Use one wording, "not split: <reason>", in Decisions ("Split in place") and in step 4 (evidence: plan Decisions vs step 4 vs Tests bullet 3).
5. Change Goal example step 5 to the real format "Size after validation: size: 43.0 KB (43000 bytes, bar 40 KB); planned files: 24 (bar 40); over: size".
6. In the step 4 Size template, add the form for "planned files unknown".
7. In step 1, write the signature as measurePlan(text, { maxKb = 40, maxFiles = 40 } = {}).
8. In step 1, import Buffer from 'node:buffer' (the explicit-globals reason at run-report.mjs:41), and complete the Hard rules module list (node:buffer, node:test, node:assert, node:child_process, node:os).
9. In Tests bullet 3, check each text inside its own step (slice by "## Step 1", "## Step 5", "## Step 6", "## Step 7", as test/bootstrap-project.test.mjs:1466-1473 does).
10. In Decisions, name the limit that only the first backticked path of each Affected files item counts, or count every backticked path before " — ".

ADD THESE EDGE CASES:
- A draft that already belongs to a parent plan is over the bar (no nested parent).
- After an automatic split, the staging command holds the new parent plan.
- An Affected files item that names two paths.

Do not change anything the validation did not flag.
```

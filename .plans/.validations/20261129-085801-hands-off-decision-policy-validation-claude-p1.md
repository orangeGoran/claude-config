**Validation round:** p1 (scope: the 2026-11-30 addition only)

## Plan validation: 20261129-085801-hands-off-decision-policy.md

Scope: Context bullet "Added 2026-11-30" (plan line 29), Steps 18a and 18b (lines 325-326), Affected files lines 108-109, Tests bullet "Clear fixes outside the plan are fixed in the loop" (line 342).

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests / template conditionals] The new skill-3-test assertions run against `def = bootstrapRepo()`. The default answers do not render Step 2.5. Step 2.5 sits inside `@@IF HAS_BROWSER_TEST@@` (skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:105-149). `HAS_BROWSER_TEST` is `reg.browserTest === true && reg.role !== 'backend' && Boolean(str(reg.appUrl))` (skills/bootstrap-project/scripts/render.mjs:504, 778), and the example answers have `"role": "backend"` and `"appUrl": ""` (skills/bootstrap-project/references/bootstrap.example.json:176-177). Result: `skillOf(def.repo, 'skill-3-test')` never contains `**Outside the plan, with one clear small fix**` or `too large for this PR`, so the new test fails after a correct implementation. Also, the negative check "no longer contains `do not fix it. List it as a known limit.`" passes today on `def`, so it cannot fail. Fix: render the skill-3-test part with the existing `webUi` helper (test/bootstrap-project.test.mjs:112-115), for example `const web = bootstrapRepo(webUi)`, and run the three skill-3-test assertions on `skillOf(web.repo, 'skill-3-test')`. Optionally also assert that `def` does not contain `Outside the plan` (the block stays off for a backend repo).

- [Contradiction in the same file] Step 18b lists `other repo` as a reason of an open item: "An open item names one reason: `needs a PO decision`, `other repo` or `too large for this PR` (or `no clear fix`)" (plan line 326), and the Codex-off text says the same for "Each deferred finding". The same skill says a defect of another repo "is not an open item for the owner" and is recorded as `F<n>. … — other repo (<owner/repo>)` (skill-4-verify/SKILL.md:31). Plan 1 itself says "A defect of another repo is not an item" on the sheet (plan line 217). With 18b, a run can put an other-repo finding under **Open items**, so it shows twice (Open items and the `Defects in other repos` ticket) and can become a sheet item. Fix: drop `other repo` from the open-item reasons in 18b (both versions), and write that an other-repo finding follows the "A defect of another repo" rule of `## Rules`. In 18a, `other repo` as a reason for the summary is acceptable, because skill-3-test lists it separately (skill-3-test/SKILL.md:145), but better point to that bullet: "`other repo` (see the bullet above)".

### Non-blocking concerns

- [Coverage gap, default config] In the Codex-on Step 1 (the default: `CODEX_IN_VERIFY` is `moduleOn(p, 'codex') && p.pipeline?.codexInVerify !== false`, render.mjs:763), 18b adds the rule only to the Codex sub-item 5 (skill-4-verify/SKILL.md:69). Claude's `/code-review --fix` findings that stay open are recorded in item 3 ("Record Claude's part: findings fixed, findings deferred …", line 59) and get no "fix it now" rule. The Codex-off version gets that rule for the same code-review findings (18b, item 3, line 94). So in the default config, half of the P1 cause stays. Suggestion: add the same sentence after line 59 (Codex-on item 3) as for the Codex-off item 3.

- [Wrong cross-reference] The new Unattended text "Fix rule violations and findings that have one clear fix (Step 1 item 5)." is in `## Rules`, outside any conditional (skill-4-verify/SKILL.md:26-29), so it renders in both versions. In the Codex-off version Step 1 has only items 1-3 (lines 92-94); in the Codex-on version the text is sub-item 5 of item 4 (line 60 "4. **Codex**", line 69 "   5. **Fix the VALID findings.**"), not "item 5". The plan's Context (line 29) and Affected files (line 109) also say "Step 1 item 5". Suggestion: write "(Step 1)" in the rule, and "Step 1 item 4.5" in the Context and Affected files lines.

- [Tests, Codex-off text not checked] The test checks only `also when the defect is older than this branch`, which renders only in the Codex-on version. The Codex-off sentence (18b) has no assertion. Suggestion: add `bootstrapRepo((p) => { p.pipeline.codexInVerify = false; return p; })` and assert that its skill-4-verify contains `A finding that \`--fix\` left open but that has one clear small fix` (the same render shape as test/bootstrap-project.test.mjs:467).

- [Overlap inside skill-3-test item 4] The sibling bullet says "fix it when the plan covers that place; otherwise list it with `file:line`" (skill-3-test/SKILL.md:144). The new outside-the-plan bullet fixes any clear small fix in a file or on a screen that the branch changes. A sibling defect in a changed file outside the plan then has two rules. Suggestion: in 18a also change the sibling bullet's "otherwise" to "otherwise follow the next bullet (outside the plan)".

- [Consistency with the `older defect` policy row] The policy row says "Fix it when the fix is small and in a file that the PR changes; else open a follow-up ticket" (plan line 197). 18a widens the scope to "in a file or on a screen that this branch changes". A screen can be changed while the file of the defect is not. Plan 2 (`.plans/20261129-085803-pipeline-finish-step.md:59`, 151) takes only "small and in a file the PR touches". Suggestion: say "in a file that this branch changes (the file of a changed screen counts only when the branch changes it)", or accept the wider rule and say why.

- [Ambiguous quoting] The replacement texts in 18a and 18b put code spans (`needs a PO decision`, `--fix`, `still failing after 3 rounds`) inside a code span. In Markdown the outer span ends at the first inner backtick, so the exact text to write is ambiguous for the implementer. Suggestion: write each replacement text as a fenced block or as a quote with the inner backticks shown.

- [Breaking changes] The section (plan lines 129-134) does not list the behaviour change of the rendered `skill-3-test` and `skill-4-verify`: after an upgrade, a run fixes outside-the-plan findings and older defects in changed files that it listed before. Suggestion: add one bullet.

- [Summary text] skill-3-test Step 4 "findings listed (sibling, other repo, outside the plan)" (skill-3-test/SKILL.md:185, 188) does not ask for the new reasons. Optional: "outside the plan, with its reason".

### Checked and correct

- Quoted texts exist exactly: `- **Outside the plan:** do not fix it. List it as a known limit.` (skill-3-test/SKILL.md:146); `Findings still open after round 3 go to the summary as open points.` (line 147); `A VALID finding without one clear fix is deferred and goes under **Open items**.` (skill-4-verify/SKILL.md:69); `Record the round: findings fixed, findings deferred, files touched, re-test result.` (line 94); `Fix rule violations that have one clear fix.` (line 29).
- Conditionals: item 4/5 of Step 2.5 are inside `@@IF HAS_BROWSER_TEST@@` (lines 105-149) and outside the `@@IF HAS_TICKETS@@` blocks (lines 138-143), so one edit covers both ticket variants. Line 69 is inside `@@IF CODEX_IN_VERIFY@@` (50-86), line 94 inside `@@IFNOT CODEX_IN_VERIFY@@` (87-108). The new text has no `@@` and needs no new var.
- `needs a PO decision` renders in both skill-4-verify versions with default `def` (Codex on), so that assertion can pass; `also when the defect is older than this branch` renders with default `def` (Codex on by default, render.mjs:763; `"codex": true`, bootstrap.example.json:134).
- No contradiction with `.plans/20261129-085803-pipeline-finish-step.md`: Part 1 fixes only what the loops left open (lines 35, 59); fewer open items do not break it. Loop caps stay (no new round is added).
- AGENTS.md hard rules: no dashboard file (no restart), no npm dependency, template text stays generic, no process stop, a test is added, no doc changed. The templates live under `skills/` (symlinked globally) but render only into projects on `/bootstrap-project --upgrade`.

### Edge cases the plan should address

- A backend-only project (no browser test): Step 2.5 does not render, so the new rule exists only in skill-4-verify. The tests must show both cases (see blocking 1).
- A "clear small fix" in a changed file that breaks another test: say that the fix is reverted and the finding stays open with `no clear fix` (or `still failing after 3 rounds` in skill-3-test), so it does not count against the 2-round cap of verify as a new behaviour fix loop.
- A fix outside the plan that makes "No behaviour fix" false (skill-4-verify/SKILL.md:78, 100): an older-defect fix in round 1 now triggers round 2. Say whether that is intended.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (except "Step 1 item 5" naming, non-blocking)
- [x] Reference implementation mirrored, deviations justified (not in scope)
- [ ] Breaking changes for changed symbols listed (consumer search done): the skill behaviour change is missing
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (owner "go" named in line 29)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the skill-3-test assertion runs on a render without Step 2.5
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`node --test test/bootstrap-project.test.mjs`, `npm test`)

```
Update the plan at .plans/20261129-085801-hands-off-decision-policy.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the Tests bullet "Clear fixes outside the plan are fixed in the loop", run the skill-3-test assertions on a render with the browser test on: `const web = bootstrapRepo(webUi)` and `skillOf(web.repo, 'skill-3-test')`. The default answers have role backend and an empty appUrl, so Step 2.5 (inside @@IF HAS_BROWSER_TEST@@) does not render and the assertions fail; the "no longer contains" check passes today and cannot fail. (evidence: skill-3-test/SKILL.md:105-149, render.mjs:504, bootstrap.example.json:176-177, test/bootstrap-project.test.mjs:112-115)
2. In Step 18b (both Step 1 versions), remove `other repo` from the reasons of an open item or deferred finding, and say that an other-repo finding follows the "A defect of another repo" rule of ## Rules (it is not an open item). (evidence: skill-4-verify/SKILL.md:31, plan line 217)

SHOULD FIX:
1. In Step 18b, add the same "fix it now" sentence to the Codex-on Step 1 item 3 ("Record Claude's part: …"), so Claude's code-review findings in the default config get the rule too. (evidence: skill-4-verify/SKILL.md:59, render.mjs:763)
2. In Step 18b, write the Unattended rule as "Fix rule violations and findings that have one clear fix (Step 1)." and in the Context (line 29) and Affected files (line 109) name the Codex-on place "Step 1 item 4.5". (evidence: skill-4-verify/SKILL.md:26-29, 60, 69, 92-94)
3. Add a Tests assertion for the Codex-off text on `bootstrapRepo((p) => { p.pipeline.codexInVerify = false; return p; })`. (evidence: test/bootstrap-project.test.mjs:467)
4. In Step 18a, change the sibling bullet's "otherwise list it with `file:line`" so it points to the outside-the-plan bullet. (evidence: skill-3-test/SKILL.md:144)
5. Align the scope of 18a ("in a file or on a screen that this branch changes") with the `older defect` row and plan 2 ("in a file that the PR changes"), or say why it is wider. (evidence: plan line 197, .plans/20261129-085803-pipeline-finish-step.md:59)
6. Write the replacement texts of 18a and 18b so the inner code spans are not ambiguous (a fenced block per text).
7. Add a Breaking changes bullet: after an upgrade, rendered skill-3-test and skill-4-verify fix clear small findings outside the plan and older defects in changed files.

ADD THESE EDGE CASES:
- A backend-only project: Step 2.5 does not render; the rule lives only in skill-4-verify.
- A clear small fix that breaks another test: revert it and keep the finding open with `no clear fix`.
- An older-defect fix in verify round 1 counts as a behaviour fix and starts round 2; say whether that is intended.

Do not change anything the validation did not flag.
```

**Validation round:** 1

## Plan validation: 20261129-085802-pr-body-evidence-first.md

**Verdict:** APPROVE WITH CHANGES

The plan is well grounded. Every file, section, quoted line and `@@...@@` var it names exists as stated (checked: `skill-5-ship/SKILL.md` Steps 4, 5, 5.5 and 6.5, `skill-auto-pipeline/SKILL.md` line 80 and commit mode item 1 at line 166, `pr-feedback/SKILL.md` Step 1 line 54, Step 5 lines 118 and 124, Step 6 item 2 line 130, `decision-sheet/SKILL.md` lines 54 and 57, `AGENTS.md.tmpl` line 85, `decision-sheet.yml`, `render.mjs` vars at lines 622 to 696, the test helpers at `test/bootstrap-project.test.mjs` lines 16, 112, 852 and 854). The CI reasoning is correct: the `sed -n '/start/,/end/p'` range in `decision-sheet.yml` prints every start..end range, so two parts work with no workflow change. Three blocking items remain: one "How to verify" command that cannot pass, one consumer of the sheet markers that the plan does not list, and client names written into a public file.

### Blocking issues

- [Commands / verify step cannot pass] How to verify line 4, `grep -rn "Browser test\*\* section" .../skill-5-ship/SKILL.md`, "must print nothing". After the steps it still prints two lines that the plan keeps on purpose: `skill-5-ship/SKILL.md:175` ("When the plan has a **Browser test** section that is not `None`", Step 4 item 1, which Step 1 of the plan extends but does not change) and `skill-5-ship/SKILL.md:271` ("Run it when the plan has a **Browser test** section that is not `None — <reason>`", Step 5.5 intro). The plan's own Breaking changes text says these "other hits are the plan's **Browser test** section (not the body) and stay". So the check fails on correct work. Fix: grep for the body phrase only, for example `grep -rn "PR body's \*\*Browser test\*\* section" skills/bootstrap-project/templates`. Today it prints `skill-5-ship/SKILL.md:278`, `:288` and `decision-sheet/SKILL.md:54`, `:57`. After Steps 3 and 7 it prints nothing.

- [Breaking changes / missed consumer] The dashboard page reads the decision-sheet markers in a PR body: `apps/dashboard/page/app.js:1979-1989` `splitPrBody()` takes the first `<!-- decision-sheet:start` .. `<!-- decision-sheet:end` range and uses the first `## ` heading inside it as the "your decisions" box (`prdec`, line 2062). It returns `dec: ''` when the range has no `## ` heading (line 1985). Plan Step 2 puts the `## Needs you` heading outside part 1, and part 1 holds only the Status line and the items. So after this plan the dashboard PR tab loses its decisions box and opens the full description fold by itself (line 2047). The plan's Breaking changes and Contracts sections do not list this consumer. Fix, with no dashboard change: put the `## Needs you` heading as the first line inside the part 1 markers (`<!-- decision-sheet:start v1 -->`, `## Needs you`, the Status line, the items, `<!-- decision-sheet:end -->`), with no second heading outside. Then `splitPrBody()` shows the Needs you section in the box. Add `apps/dashboard/page/app.js` `splitPrBody()` to Breaking changes as "checked, works with the heading inside part 1", and add a render-test assertion that `## Needs you` comes after `<!-- decision-sheet:start v1 -->` in the sheet variant. This also settles a question the plan leaves open: does part 1 include the sheet's own heading? Today that heading is `## Your decisions — tick each box you agree with` (`decision-sheet/SKILL.md:119`), and plan 1 may rename it.

- [Public repo: no private data] Step 11 and How to verify line 5 write a client name, two other private names and the owner's login into the grep pattern, in plain text. The plan file is committed to the public repo and later moves to `.plans/done/`. The parent plan says "The client data stays out of this public repo" (parent line 24). The repo memory lists that client name as private research. So the plan adds the leak that its own check is meant to catch. Fix: remove the names from the plan. Keep the pattern in a gitignored local file (for example under `.plans/auto-runs/`, which AGENTS.md says is gitignored) and run `grep -rniEf <that file> <files>`. Or drop the name grep and rely on the made-up-data rule (`acme/web`, `ana-po`, `Ana Example`) plus the existing hard-rule audit of `/skill-4-verify`.

### Non-blocking concerns

- [Edge case / lost evidence] Decision "Without a browser test, ... the Done when results go into the collapsed block". But Step 2 puts `### Done when` in the collapsed block only under `@@IFNOT HAS_BROWSER_TEST@@` with `@@IF HAS_TICKETS@@`. In a project that has the browser test, a plan whose **Browser test** section is `None` (for example an API-only change) gets `## Screens` `None: <reason>`, and its Done when results and ticket evidence links appear nowhere in the body. Step 2 says for that case only "The plan's Browser test section is `None`: the one line `None: <the reason of the plan>`". Suggestion: in the `HAS_BROWSER_TEST` and `HAS_TICKETS` variant, add "and the `### Done when` lines go into the collapsed block, as in the no-browser-test variant".
- [Conditional text] Step 6 (`pr-feedback` Step 6 item 2) says "Copy the changelog entry into `## Summary` again", with no `@@IF MOD_CHANGELOG@@`. `pr-feedback` renders without the changelog module too. Also, an older body has no `<!-- changelog-entry: ... -->` line. Suggestion: gate the sentence by `MOD_CHANGELOG`. Add the fallback "no hidden line: take the file from `git diff --name-only --diff-filter=A origin/<base>...HEAD -- changelog.d/`". Add a render assertion with `p.modules.changelog = false`.
- [Parent plan consistency] The parent plan still says Part E is "the Summary, then the blocks ... 'Needs you' comes at the bottom, before Open points" (parent line 124). Entry 2 says "'Needs you' at the bottom" (line 151), and its Files list has no `decision-sheet/SKILL.md` or `AGENTS.md.tmpl` (line 152). The owner input of 2026-11-29 lives only in this child plan. Plan 3 (`20261129-085803-pipeline-finish-step.md` lines 50, 138, 140, 149) and parent Part A (the "Release coupling" row at line 88, and the "write it in the PR body" fallback at line 91) still put text "under Open points", a section this plan removes. Suggestion: add one step that updates parent Part E and entry 2 (scope, Files) to the owner input. In Decisions, name the section for each policy "write it in the PR body" item: the release rule goes to `## After merge` or `## Findings`, and a no-ticket question goes to `## Needs you`. Then plan 3 has a target.
- [Step 6.5 order] Step 3 of the plan changes the three Step 6.5 "write it under Open points" items to "under `## After merge`". But Step 6.5 runs after Step 6 opened the PR (`skill-5-ship/SKILL.md:301-330`), so the line needs a body update (`gh pr edit`), and neither the current text nor the plan says so. Also, the `HAS_REVIEW_GATE` item (line 317) is "the owner decides", which is a question. By the plan's own split rule (Decisions, "a question for the owner goes to `## Needs you`") it does not belong in After merge. Suggestion: say "update the body with `gh pr edit`", and send the line-317 case to `## Needs you`.
- [Gate row d] New row d, "Each `### <k>.` block of `## Screens` links the report page", is always true when there are no blocks. Step 2 says that a plan without a **Tickets** line has "only the report page line and the rounds". Suggestion: "`## Screens` links the report page (in each `### <k>.` block, or in its report page line when there is no block)".
- [Tests anchor] The tests use `between(ship, 'Sections:', ...)`, but Step 2 says "replace the text from `Sections:` to the end of the fenced block". Say that the `Sections:` line stays. For the default render (no browser test, so no `## Step 5.5`), the "No browser test" and "No sheet module" tests need `## Step 6` as the end anchor. Name it.
- [Conditional text] The rule line "The sheet file stays one block ..." below the block must be inside `@@IF MOD_DECISION_SHEET@@`. The plan does not say so.
- [Dashboard rendering] The dashboard's `inline()` escapes HTML (`apps/dashboard/page/app.js:175`), so the PR tab shows `<details>`, `<summary>Checks and details</summary>` and `</details>` as literal text lines. The task-box count stays the same as the server's `taskLines()` (`server.mjs:1911`), so ticking still works. Suggestion: list this under Breaking changes as a known cosmetic effect, or as a follow-up for a dashboard plan (with the restart rule). Not fixed here.
- [Scope] The parent's Files list for plan 2 has no `decision-sheet/SKILL.md` or `AGENTS.md.tmpl`. The plan adds both, with a reason (the heading rename), and the decision-sheet edit is two words on lines 54 and 57. That is acceptable. Record it in the parent (see above).
- [Dependency not verified] Plan 1 does not exist yet (`ls .plans/` shows no `20261129-085801-*`). The part 1 / part 2 split depends on plan 1's sheet layout: where its Status line, its "Needs you" section, its "Decided by policy" and "Decided in the plan" sections and the "Disagree?" line sit. Not verified. The `Waits for` line covers the order. The implementer must re-check Step 2 against the merged sheet format.
- [Step size] Step 2 is one large rewrite (about 13 bullets) and takes more than 5 minutes. Consider splitting it into "Summary + Screens", "Needs you + Findings + Architecture + After merge", "Checks line + collapsed block + rule line".
- [This repo] `claude-config` is itself bootstrapped (`.claude/bootstrap.json`), and its own `.claude/skills/skill-5-ship`, `pr-feedback` and `decision-sheet` keep the old body until an `--upgrade`. That matches the parent ("through `/bootstrap-project --upgrade`"). One line under Breaking changes would make it explicit.

### Edge cases the plan should address

- The branch adds two files under `changelog.d/` (for example a re-run). Which entry does `## Summary` copy? Copy every added entry in file-name order, or the newest one, and name the rule.
- A large diff (for example 150 files) makes the Architecture tree long. Set a cap, for example group by folder with counts after 40 files, so the owner's section stays short.
- A Done when row with an "Other repo part" (a backend PR not merged) gets a Screens block with `Result: Partly`, and the line must match `## After merge` `Refs #<n>`.
- The owner edits the body on GitHub while `/pr-feedback` writes it. Step 6 must start from the live body (`gh pr view --json body`), not the body read in Step 0.
- An old body with a sheet block and `## Open points` lines: the rewrite must move each old Open points line by the split rule, so nothing is lost.
- The `no-changelog` label is added in Step 6 (`skill-5-ship/SKILL.md:306`), after the body is written in Step 5. Step 5 must read the Step 3.5 decision, not the label.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `apps/dashboard/page/app.js` `splitPrBody()` missing
- [x] Wiring & registration matches the code (no new file, no new var; all vars exist in `render.mjs`)
- [ ] Scope stays inside the goal; no open decision is taken silently: the parent Part E and entry 2 are not updated to the owner input
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; N/A)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected: the grep pattern names a client
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail: line 4 cannot pass

```
Update the plan at .plans/20261129-085802-pr-body-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change How to verify line 4 to grep only the body phrase, for example `grep -rn "PR body's \*\*Browser test\*\* section" skills/bootstrap-project/templates`. The current grep also matches the plan-section lines that stay (skill-5-ship/SKILL.md:175 and :271), so it can never print nothing. Fix the Breaking changes sentence to the same pattern. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:175, :271)
2. Put the `## Needs you` heading as the first line inside the part 1 markers (start marker, `## Needs you`, Status line, items, end marker), with no heading outside. List `apps/dashboard/page/app.js` `splitPrBody()` under Breaking changes as a consumer that keeps working this way. Add a render assertion that `## Needs you` comes after `<!-- decision-sheet:start v1 -->` in the sheet variant. Say whether the sheet's own heading goes into part 1. (evidence: apps/dashboard/page/app.js:1979-1989, :2047, :2062; decision-sheet/SKILL.md:119)
3. Remove the client name and the other private names from Step 11 and How to verify line 5. Keep the pattern in a gitignored local file (for example under .plans/auto-runs/) and run `grep -rniEf <file> <files>`, or drop the name grep and rely on the made-up-data rule. (evidence: plan Step 11 and How to verify line 5; parent plan line 24)

SHOULD FIX:
1. In the HAS_BROWSER_TEST + HAS_TICKETS variant, when the plan's Browser test section is None, also write the `### Done when` lines into the collapsed block, so the Done when results and evidence links are not lost. (evidence: plan Step 2, collapsed block bullet; Decisions "Without a browser test")
2. Gate the pr-feedback Step 6 "Copy the changelog entry" sentence by @@IF MOD_CHANGELOG@@. Add the fallback for a body with no `<!-- changelog-entry: -->` line (git diff --diff-filter=A on changelog.d/), and a render assertion with the changelog module off. (evidence: pr-feedback/SKILL.md:130)
3. Add a step that updates the parent plan's Part E and entry 2 (scope and Files) to the owner input of 2026-11-29. In Decisions, name the section for each policy "write it in the PR body" item (release rule, no-ticket question), because parent Part A and plan 3 still say "Open points". (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:88, :91, :124, :151-152; .plans/20261129-085803-pipeline-finish-step.md:50, :140, :149)
4. In Step 3 (Step 6.5 edits), say that a line added after Step 6 needs `gh pr edit`. Send the HAS_REVIEW_GATE "the owner decides" case to `## Needs you`, not `## After merge`. (evidence: skill-5-ship/SKILL.md:301-330, :317)
5. Reword gate row d so that it also passes when Screens has only its report page line (a plan with no Tickets line). (evidence: skill-5-ship/SKILL.md:279; plan Step 2 Screens bullet)
6. In Step 2, say that the `Sections:` line stays. In the Tests, name `## Step 6` as the end anchor for renders with no Step 5.5. (evidence: test/bootstrap-project.test.mjs:854-860; skill-5-ship/SKILL.md:201)
7. Put the "The sheet file stays one block" rule line inside @@IF MOD_DECISION_SHEET@@. (evidence: plan Step 2, last bullet)
8. Under Breaking changes, note that the dashboard PR tab shows the `<details>`/`<summary>` lines as literal text (inline() escapes HTML), as a known cosmetic effect or a follow-up. (evidence: apps/dashboard/page/app.js:175)

ADD THESE EDGE CASES:
- The branch adds two changelog.d entries: say which one Summary copies.
- A large diff: a cap for the Architecture tree.
- A Done when row with an unmerged other-repo part: Screens "Partly" matches the After merge `Refs #<n>` line.
- pr-feedback writes the body from the live body (gh pr view --json body), not from the Step 0 read.
- An old body with `## Open points` lines: each line moves by the split rule.
- The no-changelog decision comes from Step 3.5, not from the label (the label is added in Step 6).

Do not change anything the validation did not flag.
```

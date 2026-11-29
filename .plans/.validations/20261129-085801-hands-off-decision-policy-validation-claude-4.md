**Validation round:** 4

## Plan validation: 20261129-085801-hands-off-decision-policy.md

**Verdict:** APPROVE WITH CHANGES

The fixes from rounds 1 to 3 are consistent across the plan. The `open decision` row comes first; `decided in the plan` needs an explicit answer; the `choice nobody planned` row is narrower; the Security block is collected (Step 1 and the table row); `Decided by the owner.` is in the table, in Step 3 and in pr-feedback Step 5; the notes go into a `<details>` block. Two of the round 3 fixes are incomplete: a failed sheet can still reach the ship (the X4 fix), and the `/pr-feedback` plan edit cannot go into the commit that the plan names (the C1 fix).

### Blocking issues

- [Edge cases / round 3 X4 incomplete] Step 13b blocks the ship only on the item 5.4 "No change" path. A sheet whose `--fix` changed a file and then failed still goes to item 5.5. When the test gate passes, item 5.5 writes `decision sheet: done (…)`, and the run ships with no sheet. Evidence: `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:148` ("Any change (… also from a sheet that failed after it changed a file) → item 5.5 (Test gate)"), `:149` ("Passed → … write `decision sheet: done (…)`"); `templates/core/dot-claude/skills/skill-5-ship/SKILL.md:227` ("Leave it out when no sheet was made."); `templates/modules/decision-sheet/dot-github/workflows/decision-sheet.yml:37` (no markers → the job is skipped, and a skipped job passes). Why it breaks: a run that added a risky change opens a PR with no Needs you item and a green Decision Sheet check, which is the case that 13b must prevent (Q1: "Those items stay unticked and the PR status is red"). Fix: in item 5.5, before the "Passed" branch writes `decision sheet: done`, check the sheet file the same way as 5.4 (the file exists, and it has the markers, `## Needs you` and `## Decided by policy`). If the check fails, write `decision sheet: failed (<reason>; tree: <mark>)`, set `BLOCKED: decision sheet (<reason>)`, and end the session. Add the words to the pipeline test (for example: item 5.5 contains `decision sheet: failed (`).

- [Edge cases / round 3 C1 incomplete] Step 14 adds the plan line `… Decided by the owner.` in pr-feedback Step 5 and says "The plan edit goes into the same commit as the fix." In pr-feedback, the fix commit is Step 3 item 6, then Step 4 merges and commits the check output, then Step 5 rebuilds, then Step 6 pushes. No step after Step 5 commits. Evidence: `templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:101` (Step 3.6 commit), `:105` (Step 4), `:108-118` (Step 5, no commit), `:129` (Step 6 push). Why it breaks: the plan line stays uncommitted in the worktree, so the pushed PR does not have it. The next `/pr-feedback` then commits it as the owner's own edit (`:94`, "`chore(<scope>): reviewer edits`"). Fix: write the `Decided by the owner.` line in Step 3, when the comment is applied and before the Step 3.6 commit. That keeps "the same commit as the fix" true, and Step 5 only rebuilds. Another possible fix: add an explicit commit by path for `.plans/done/<plan-file>` at the end of Step 5, before Step 6.

### Non-blocking concerns

- [Edge cases] A Needs you item that the owner answers with "B" in a comment comes back on the next rebuild. The rebuild now gets `--report` (Step 14), and the report still has the `needs you: <kind>: <title>` Timeline line and the `## Questions` entry. Step 3 collects both. Only "Remove an item that a fix answered" (`pr-feedback/SKILL.md:117`) would stop this, and that depends on the model's judgment. Evidence: plan Step 7 ("each `needs you: ` Timeline line and each question under `## Questions`"), plan Step 14 (`Decided by the owner.` only for "An unticked Decided by policy item"). Suggestion: also write the `Decided by the owner.` line for a Needs you item whose comment this round applied, so the existing "replaces the policy item of the same title" rule also covers it.
- [Discrepancies] The 13b replacement starts at `or \`decision sheet: done (failed: …)\``, but the comma in front of it stays (`SKILL.md:148`: "`…tree: <mark>)`, or `decision sheet: done (failed: …)`"). The result reads "…tree: <mark>)`, . A sheet that fails…". Suggestion: start the quoted text at `, or`.
- [Template gaps] The steps run 13, 14, 13b, 14b, 15. Step 13b edits `skill-auto-pipeline` after Step 14 edited `/pr-feedback`. Suggestion: renumber them in file order (11 to 13 and 13b for the pipeline, then 14 for pr-feedback, then 14b for the workflow).
- [Edge cases] The `policy.backend.labels` regex does not refuse `@`. A label such as `@@X@@` renders into `.claude/decision-policy.md`, and then `renderText()` throws "leftover @@X@@ after render" (`skills/bootstrap-project/scripts/render.mjs:754-755`), or the verify placeholder check fails (`scripts/verify.mjs:194`). The status check already refuses `@@` (plan Step 1). Suggestion: refuse `@@` in labels and in the backend assignee in the same way (the login regex already refuses it for the assignee).
- [Scope / plan 2] The `skill-5-ship` rebuilds of the sheet (`skill-5-ship/SKILL.md:125`, `:192`, `:196`) say "the same `--out` and `--no-codex`" and do not pass `--plan` or `--report` explicitly. The plan's Step 3 rule "keep each old-sheet item whose source is missing" covers this case, so nothing breaks. Suggestion: add one line under "Not changed, checked", so plan 2 passes `--plan` and `--report` when it rewrites that text.
- [Docs: current state only] `docs/roadmap.md:39` still says "Five plans, none written yet; three owner decisions are open in the parent plan". That is not true after Q1 to Q3 (parent plan lines 69-73). The plan says that it does not change the roadmap (Affected files). Suggestion: the owner or the parent plan's edit fixes that line. It is not in this plan's scope.
- [Not verified] I did not check how the dashboard PR tab renders a `<details>` block in the folded rest of the sheet (`apps/dashboard/page/app.js` after `splitPrBody()`, `:1979-1989`). `splitPrBody()` only splits at the first `##` section, so the Needs you section is not affected. To prove it: run a test dashboard with a PR body that has the block.

### Edge cases the plan should address

- The `--fix` of the sheet changed a file, and then the sheet failed (no file, or no sections). Today the test gate makes it `done`, and the PR ships with no sheet.
- The owner answers a Needs you item with "B" in a comment. The `needs you:` Timeline line keeps the item alive on each rebuild.
- `/pr-feedback` runs twice. The first run's uncommitted plan line is committed by the second run as the owner's own edit.
- A label value with `@@…@@`, which breaks the render.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (quoted texts of decision-sheet SKILL.md, skill-auto-pipeline SKILL.md, pr-feedback SKILL.md, decision-sheet.yml, `checkParams()`, `buildVars()` `const board = tickets.board || null;`, `MODULE_INFO`, `str`/`arr`/`code`, the test helpers `bootstrapRepo`, `skillOf`, `between`, `readF` and the codexInVerify reject test were found; the sibling plans may move them, and Context covers that)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `Your decisions` is only in the template; `kind-6` and `kind 5` occur only in the decision-sheet template; no test asserts the MODULE_INFO text)
- [x] Wiring & registration matches the code (`walk()` and `repoPath()` pick up `dot-claude/decision-policy.md`; `renderText()` throws on an unknown var; `checkParams()` runs before `buildVars()`, `render.mjs:1034`)
- [x] Scope stays inside the goal; no open decision is taken silently (the pr-feedback and workflow-comment edits are justified in Decisions taken for the owner)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint); there are reject and pass cases for `policy`
- [x] Restart after dashboard changes respected (no file under apps/dashboard/)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `ana-po`, `acme-co`, `acme/api`)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (for this plan's files; roadmap line 39 is stale, outside scope)
- [x] Contracts respected (no shared contract source; kind names fixed in contracts.md)
- [x] "How to verify" commands are real and can fail (`node --test`, `npm test`, grep, `.claude/scripts/changelog-validate.mjs` exists)
- [ ] Round 3 fixes complete (X4 failed-sheet block, C1 owner-answer line): see the blocking issues

```
Update the plan at .plans/20261129-085801-hands-off-decision-policy.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 13b, also cover item 5.5 (Test gate): before its "Passed" branch writes `decision sheet: done`, check the sheet file in the same way as item 5.4 (the file exists, and it has the markers, `## Needs you` and `## Decided by policy`). If the check fails, write `decision sheet: failed (<reason>; tree: <mark>)`, set `BLOCKED: decision sheet (<reason>)`, put the reason under `## Diagnosis`, and end the session. Add a pipeline test assertion for the item 5.5 text. Today a sheet that failed after its --fix changed a file goes to the test gate, becomes `done`, and ships with no sheet and a skipped (green) CI check. (evidence: templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:148-149; templates/core/dot-claude/skills/skill-5-ship/SKILL.md:227; templates/modules/decision-sheet/dot-github/workflows/decision-sheet.yml:37)
2. In step 14, move the `- <question title>: option <letter> (…), from the owner's PR comment. Decided by the owner.` plan edit to pr-feedback Step 3, before the Step 3 item 6 commit (so that "the same commit as the fix" is true), or add an explicit commit by path of `.plans/done/<plan-file>` at the end of Step 5, before the Step 6 push. Today no step after Step 5 commits. The line stays uncommitted, and the next /pr-feedback commits it as "reviewer edits". (evidence: templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:94, :101, :105, :108-118, :129)

SHOULD FIX:
1. Also write the `Decided by the owner.` line for a Needs you item whose comment this round applied. Otherwise its `needs you:` Timeline line and `## Questions` entry bring it back unticked on every rebuild, because the rebuild now gets --report. (evidence: plan Step 7 item collection, plan Step 14; pr-feedback/SKILL.md:117)
2. In step 13b, start the quoted text at `, or \`decision sheet: done (failed: …` so that the result does not read "`…)`, . A sheet that fails". (evidence: skill-auto-pipeline/SKILL.md:148)
3. Renumber the steps in file order (now 13, 14, 13b, 14b).
4. Refuse `@@` in `policy.backend.labels` (as for status), because a rendered `@@NAME@@` makes renderText throw "leftover". (evidence: scripts/render.mjs:754-755; scripts/verify.mjs:194)
5. Under "Not changed, checked", add that the skill-5-ship sheet rebuilds (skill-5-ship/SKILL.md:125, :192, :196) do not pass --plan or --report, so plan 2 adds them; the Step 3 "keep old-sheet item whose source is missing" rule covers them until then.

ADD THESE EDGE CASES:
- The sheet's --fix changed a file, and then the sheet failed: the run must not ship.
- The owner answers a Needs you item with "B" in a comment: the next rebuild must not bring it back.
- /pr-feedback runs twice: its own plan edit must not be committed as the owner's edit.
- A policy label value with `@@…@@`.

Do not change anything the validation did not flag.
```

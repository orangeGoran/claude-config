**Validation round:** 2

## Plan validation: 20261129-085801-hands-off-decision-policy.md

**Verdict:** APPROVE WITH CHANGES

Base checked: current `main` (the three `Waits for` prerequisites are not merged yet; the plan cites symbols and quoted text and maps them after the merge, Context line 28). Every quoted text that exists on `main` today was found as quoted.

### Blocking issues

- [Edge cases / Q1] A "Needs you" item from the Test or Verify phase in "to PR" mode can be lost, so the PR can turn green without the owner. Step 13 (plan line 296) writes the Timeline line `needs you: <kind>: <question title>` and keeps the question under `## Questions` of the report, then continues "the decision sheet shows it unticked". But the sheet does not read either source: Step 5 (plan line 202) reads only "the Timeline entries whose text starts with `policy: `", and the existing Step 1 reads only the `## Timeline`, `## Code review` and `## Verification` sections (`templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:50`), not `## Questions`. The Step 3 collect list (plan line 213) names "each `policy: ` Timeline line" and nothing for `needs you: `. A `/skill-3-test` question (copied under `## Tests`, `skill-auto-pipeline/SKILL.md:78`) has no path into the sheet at all. The Contracts line (plan line 80) says the decision sheet consumes `needs you: …`, so the plan contradicts itself (the round 1 fix C5 was not carried into the sheet). Why it breaks: Q1 says these items "stay unticked and the PR status is red"; a lost item gives a green sheet and a merge without the decision. Fix: in Step 5 also read the Timeline entries that start with `needs you: ` and the report's `## Questions` section; in Step 3 make each such entry a Needs you item of its kind (with the question text in the owner's format); add `needs you: ` to the "sheet has two sections" test assertions.

- [Edge cases / Q1] A `/pr-feedback` rebuild has no plan and no report, so it drops the items that only those sources give, also Needs you items. `pr-feedback/SKILL.md:111` and `:114` run the decision sheet with `--base <baseRefName>` (and `--no-codex`) only; the sheet's Step 0 says `--plan` is "optional; else the plan named in `--report`, else none" (`decision-sheet/SKILL.md:24`). Without them the rebuild cannot read `## Decisions taken for the owner`, the `policy: ` / `needs you: ` Timeline lines, or the `## Code review` section that the plan makes the only source of `oscillating loop` (plan lines 41, 202, 213). The plan edits `/pr-feedback` Step 5 (Step 14) but not this call. Why it breaks: after one feedback round an `oscillating loop` or Test/Verify Needs you box disappears, the "Decision Sheet" check turns green, and the owner's untick of a policy line (Decisions line 51) is lost with its line. Fix: in Step 14 also change the `/pr-feedback` Step 5 call to pass `--plan .plans/done/<slug>.md` (the slug from `headRefName`, when the file exists); and add to the decision-sheet Step 3 one rule: "An item of the old sheet (Step 1) whose source you cannot read now (no plan, no report) stays, with its tick state, unless a fix answered it." Add an assertion for that text.

### Non-blocking concerns

- [Edge cases] An owner's untick can keep the PR red forever. Decisions line 51 and Step 10 (plan line 279) keep a new line unticked when the old sheet has an unticked line of the same kind and subject. After `/pr-feedback` applies the owner's "no" (for example switches the sort to option B), nothing says what the item becomes; if the rebuild writes the same subject again, the box stays open and the CI check stays red. Suggestion: say that when a fix applied the owner's "no", the item becomes a ticked `Decided by the owner: <choice>.` note (or is removed), and the "keep unticked" rule applies only while no fix answered it.
- [Edge cases] `policy: file missing (.claude/decision-policy.md)` starts with `policy: `, so the sheet's Step 3 ("each `policy: ` Timeline line", plan line 213) would make an item of it. The sheet itself has no fallback when the policy file is missing (only the pipeline has one, plan line 292). Suggestion: Step 3 skips that line; when the file is missing, every item is Needs you (the safe default that Decisions line 44 already takes for the pipeline).
- [Template gaps] Steps 12 and 13 add `@@IF MOD_DECISION_SHEET@@` words inside the middle of long lines (`skill-auto-pipeline/SKILL.md:78` Test line, `:94` Verify line). `renderText()` reads directives only on their own line (`render.mjs:732`). Suggestion: say that the implementer duplicates the whole line into an `@@IF@@` and an `@@IFNOT@@` block.
- [Hard-coded heading] The pipeline text (plan line 294, "make the section after the Context section"), the policy table (plan line 184, "a decision of the Context section") and Step 3 hard-code "Context". Projects can rename it (`rules.planSections.context`, `render.mjs:603` `PLAN_CONTEXT`). Suggestion: use `@@PLAN_CONTEXT@@` in both templates.
- [Tests / verify can fail] The pipeline test asserts that the text contains `open decision` (plan line 324). The template already has "an open decision in `@@PARENT_PLAN@@`" (`skill-auto-pipeline/SKILL.md:40`), so that assertion passes today. Suggestion: assert `` `open decision` `` with the backticks, or `the Needs you kind \`open decision\``.
- [Docs] The dashboard renders every `- [x]` line of the PR body as a checkbox with `aria-label="I agree"` (`apps/dashboard/page/app.js:2102`), now also the Decided by policy lines in the `post` part. This works (untick = "no" fits), and no dashboard change is needed; only a note in the plan's "Not changed, checked" list would make the check visible.
- [Owner decisions rule] `skill-auto-pipeline/SKILL.md:40` rule (3) still says a "behavior" or "schema" choice is "significant: do not guess", while the new policy maps a behavior change for existing users to `product choice` (ship A). Step 11's new paragraph says a Decided by policy question does not stop the run, which resolves it in practice, but rule (3) reads as a contradiction. Suggestion: add "(with the decision policy: see below)" to rule (3) inside `@@IF MOD_DECISION_SHEET@@`, or say in Step 11 that the policy decides which of these choices still stop.

### Edge cases the plan should address

- A `/skill-3-test` open question in "to PR" mode — today it has no path into the sheet (blocking 1).
- A `/pr-feedback` rebuild with no plan and no report (blocking 2).
- The owner's "no" on a policy line after a fix applied it (stuck red CI).
- Policy file missing while the sheet runs (the sheet's own fallback).
- A resume after the pipeline did the skipped Implement steps but before it wrote the plan bullet (the plan says "add the line only when it is not there yet"; the steps themselves need the same "only when not done yet" check against `git diff`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (on `main`; the prerequisite plans' text is mapped by the implementer, Context line 28)
- [x] Reference implementation mirrored, deviations justified (board check, `HAS_BOARD`/`BOARD_*`, module template, codexInVerify reject test)
- [x] Breaking changes for changed symbols listed (consumer search done: `decision-sheet.yml`, `/pr-feedback`, `skill-5-ship`, `splitPrBody()`, `server.mjs` `taskLines`; no test asserts `Your decisions` or the old MODULE_INFO text)
- [x] Wiring & registration matches the code (`walk()`/`repoPath()` pick up the file; orphan listing at `render.mjs:834-838`; `renderText()` throws on an unknown var)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `ana-po`, `acme/web`, `acme-co`)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`npm test`, `node --test`, `changelog-validate.mjs --base` exist; one weak assertion, see concerns)

```
Update the plan at .plans/20261129-085801-hands-off-decision-policy.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the decision sheet read the Needs you items that the pipeline records in "to PR" mode: in Step 5 (the new Step 1 paragraph) also read the Timeline entries that start with `needs you: ` and the report's `## Questions` section; in Step 7 (new Step 3) add them to the collect list as Needs you items of their kind; in Tests ("The sheet has two sections") assert the `needs you: ` text. Today the sheet reads only `policy: ` lines and the Timeline, Code review and Verification sections, so a Test or Verify question is lost and the PR turns green. (evidence: plan lines 202, 213, 296; templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:50; templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:78)
2. Keep the plan and report items on a /pr-feedback rebuild: in Step 14 also change the /pr-feedback Step 5 call to pass `--plan .plans/done/<slug>.md` when the file exists (slug from headRefName), and add to the new decision-sheet Step 3: "An item of the old sheet (Step 1) whose source you cannot read now (no plan, no report) stays, with its tick state, unless a fix answered it." Add a test assertion for both texts. (evidence: templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:111 and :114; decision-sheet/SKILL.md:24)

SHOULD FIX:
1. Say what a Decided by policy line becomes after /pr-feedback applied the owner's "no" (a ticked "Decided by the owner: <choice>." note, or removed), so the CI check does not stay red forever. (evidence: plan lines 51, 279)
2. In the new Step 3, skip the `policy: file missing` Timeline line, and give the sheet its own fallback when `.claude/decision-policy.md` is missing (every item is Needs you). (evidence: plan lines 213, 292)
3. In Steps 12 and 13, state that each changed Test and Verify phase line is duplicated as a whole into an @@IF MOD_DECISION_SHEET@@ and an @@IFNOT@@ block (directives must be on their own line). (evidence: render.mjs:732; skill-auto-pipeline/SKILL.md:78, :94)
4. Use @@PLAN_CONTEXT@@ in place of the fixed word "Context" in the pipeline text and the policy table. (evidence: render.mjs:603; plan lines 184, 294)
5. Change the pipeline test assertion `open decision` to the backticked kind name; the bare text exists today. (evidence: skill-auto-pipeline/SKILL.md:40)
6. Add one line to Owner decisions rule (3), inside @@IF MOD_DECISION_SHEET@@, that the decision policy decides which "behavior" or "schema" questions still stop the run. (evidence: skill-auto-pipeline/SKILL.md:40)

ADD THESE EDGE CASES:
- A /skill-3-test open question in "to PR" mode reaches the sheet.
- A /pr-feedback rebuild with no plan and no report keeps the old items.
- The owner's "no" on a policy line after a fix applied it.
- The policy file is missing while the decision sheet runs.
- A resume after the pipeline did the skipped Implement steps: do each step only when git diff does not show it done yet.

Do not change anything the validation did not flag.
```

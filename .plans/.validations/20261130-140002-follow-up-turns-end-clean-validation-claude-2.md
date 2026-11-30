**Validation round:** 2

## Plan validation: 20261130-140002-follow-up-turns-end-clean.md

**Verdict:** APPROVE WITH CHANGES

All round-1 fixes from `-validation-round-1.md` are in the plan. The quoted template texts exist word for word. The tag syntax works: `renderText()` accepts indented tags and nested blocks (`scripts/render.mjs:832`, `:842`). The tests can be built with `bootstrapRepo()`, `webUi` and the existing overrides. Two of the round-1 fixes (the new pr-feedback Step 5 bullet and the live-read tick rule) cause new problems (blocking items 2 and 3). One gap that round 1 did not see: the browser-test skill's own evidence question (blocking item 1).

### Round-1 fixes: did they land?

| R1 # | Landed | Note |
| --- | --- | --- |
| 1 (Step 6 renumbering) | Yes | Step 5 item 1 of the plan keeps items 2 and 3. Hands-off plan 2 step 6 ("Step 6 item 2", `20261129-085802-pr-body-evidence-first.md:129`) still applies. |
| 2 (tick vs "Remove a question") | Yes, with a regression | The new bullet moves the bullet that hands-off plan 2 names by its position (blocking 3). |
| 3 (fixed order) | Yes | Decisions line 53, Step 1, example items 4 to 8. |
| 4 (answer-only turns) | Yes, partly | An answer-only turn skips the state check but still edits the body (non-blocking 1). |
| 5 (old data, three states) | Yes | Step 6. |
| 6 (ticket evidence cases) | Yes | Step 1 ticket bullet. |
| 7 (changelog) | Yes | Step 8. `KINDS`/`AUDIENCES` accept `changed`/`internal` (`.claude/scripts/changelog-validate.mjs:33-34`). |
| 8 (retake vs new test) | Yes | |
| 9 (order and rebuild tests) | Yes, with one weak assertion | Non-blocking 2. |
| 10 (Waits for 125414) | Yes in the plan | The parent entry still says 230103 (non-blocking 3). |
| 11 ("Do not ask first" vs 140001) | Incomplete | Blocking 1. |
| 12 to 16 | Yes | `<<'EOF'` confirmed (`auto-pipeline.sh:400`). The output goes into `"/compact $(compact_instructions)"` (`:476`), so plain quotes are safe. |
| 18 (concurrent body edit) | Yes, with a regression | "Change no other line" now contradicts the next sub-bullet (blocking 2). |

### Blocking issues

- [Overlap / evidence] The follow-up browser test calls `browser-usability-test`, and that skill asks its own evidence question. The plan does not answer it. — `skills/browser-usability-test/SKILL.md:161` (section 9: "end the chat report with one question: 'Upload evidence to <repo>#<number>?' … Don't post without it."), `:132` (section 7 "Then ask whether to upload evidence"). Plan Context line 46 says "This plan does not use §9", but the Step 1 browser sub-bullet runs the skill, and the skill reaches §9. Plan 140001 line 39 says that `evidence` acts "when nobody answers for the skill (a chat, a follow-up turn)". — Today the turn posts through the ship path and still ends with the skill's "Upload evidence?" question. After 140001, with `evidence: "auto"`, §9 posts too, so the ticket gets two public comments. — Fix: in the browser sub-bullet, answer the skill's questions the way `skill-3-test` Step 2.5 does (`templates/core/dot-claude/skills/skill-3-test/SKILL.md:115-128`): "Post pictures on the ticket → No, not here: the next step posts them. Take one before/after pair for each changed view" (with `HAS_TICKETS`), and "No. This project posts no ticket evidence" (without it). Add a test assertion. Correct the Context sentence on §9.

- [Wrong result / regression of R1 #18] The tick sub-bullet says "Change no other line." The next sub-bullet says "Update the PR body, and the run report: the state of each finding". — Plan Step 1, lines 112 and 113. The Decisions (line 56) say "only the lines of the boxes this turn closed change". — A model that obeys "Change no other line" does not update the Findings state or the other body sections. That is P5 ("Report was updated??"), the problem this plan fixes. With the sheet module off, the tick bullet is not rendered, so the body update also loses the "read the live body right before the edit" rule. — Fix: make the live-body read a rule of the body-update bullet (outside `@@IF MOD_DECISION_SHEET@@`): "Read the live PR body right before the edit; change only the sections this turn changed." In the tick bullet, write "Change no other box." Add assertions for both texts.

- [Overlap: position that another plan uses / regression of R1 #2] The new pr-feedback Step 5 bullet goes right after "Keep the owner's ticks". That moves the "Replace only the part between the two markers…" bullet from second place to third. Hands-off plan 2 names it by position: "Step 5 (`MOD_DECISION_SHEET`) second bullet: …" — `.plans/20261129-085802-pr-body-evidence-first.md:128`; today's file: `templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:117-118`. — When this plan merges first, plan 2 replaces this plan's new bullet ("Boxes a chat follow-up ticked") in place of the markers bullet. The rebuild rule is lost and the old markers text stays. This is the same type of problem as R1 #1. — Fix: put the new bullet after the "Replace only the part between the two markers…" bullet (the last bullet before `@@END@@`, line 119), and change the Context claim (line 42) to "adds a last bullet". The plan 2 positions "first bullet" and "second bullet" then stay correct. The test stays the same.

### Non-blocking concerns

- [Edge / consistency] An answer-only turn ("1A") skips "the checks, the commit and the push". In Step 1, the state check is in the commit/push sub-bullet, so an answer-only turn edits the PR body with no state check. Decisions line 54 says "Not `OPEN` … edit no PR body". — Plan lines 107, 110, 26. — Make the state check a separate sub-bullet that also runs before any GitHub write of an answer-only turn, or read `--json state,body` in the live read.
- [Test can fail] The order assertion "the tests line is lower than the state check" cannot fail. The original rule text already has "Run the scoped tests and the check-only lint for the touched files" before any new text (`templates/core/AGENTS.md.tmpl:90`), so `indexOf` finds the old text. — Search for the new sub-bullet text ("for the touched files (above)") or for the "ends with these steps, in this order" line, and check the order from that line.
- [Parent] The parent plan entry 8 still has `**Waits for:** claude-config plan 20261127-230103-template-updates-collector merged` (`.plans/20261127-233245-hands-off-pipeline-parent.md:205`). The plan now waits for 125414. That wait is stricter, because 125414 waits for 230103 (`.plans/20261125-125414-run-command-allow-rules.md:4`), so there is no contradiction. Update the parent line, or name it as an open item.
- [Sibling defect, P10] `/merge-parent` pushes with no PR state check (`skills/merge-parent/SKILL.md:26` reads only `number,baseRefName,headRefName,url`; `:74` pushes). Plan 140001 does not add one (no `state` or `MERGED` in it). After a merge, a `/merge-parent` in a follow-up chat can make the deleted branch again, the same defect as P10. The plan puts merge-parent out of scope. Name this gap as an open item for the global-skills plan or the parent, so it is not lost (AGENTS.md "Code rules": fix or report a sibling defect).
- [Clarity] For a follow-up, the plan does not say what "before" means in "the new before/after pictures": the base branch (as `skill-5-ship` Step 4 says: "Before = `<base>`", `skill-5-ship/SKILL.md:172`) or the PR head before this turn. The plan also does not say how to start the new code next to the old app (`skill-3-test` Step 2.5 items 1 and 2, `skill-3-test/SKILL.md:113-114`). Name both, for example "as `/skill-3-test` Step 2.5 does; before = the PR head before this turn".
- [Wording after hands-off plan 1] The new bullet says "They are not questions that a fix answered". Plan 1 step 14 changes the term to "item" ("Remove an item that a fix answered", `085801:318`). Use "items", which is correct before and after plan 1.
- [Ambiguity] The partial sentence "A chat follow-up … does not rebuild the sheet" also renders into `pr-feedback` (`test/bootstrap-project.test.mjs:1348`), and the owner runs `pr-feedback` in a chat, where it does rebuild the sheet. Write "A follow-up turn under that rule (not `/pr-feedback`) does not rebuild the sheet".
- [Same anchor] Hands-off plan 3 step 12 adds an `@@IF MOD_DECISION_SHEET@@` block to the "Open pipeline tickets" bullet (`085803:195`). This plan adds three bullets right after the same bullet. Git will show a conflict, but it is easy to resolve. Add one Context line so the second plan to merge keeps plan 3's sentence attached to its bullet.
- [This repo's copies] This repo is bootstrapped too (`.claude/skills/pr-feedback`, `skill-1-plan`, `skill-5-ship`, `.claude/scripts/auto-pipeline.sh`). The plan does not say that these copies get the change only through `/bootstrap-project --upgrade` (owner, by hand). Hands-off plan 1 says this (`085801:117`). Add it under Out of scope or Open items.

### Edge cases the plan should address

- A chat answer "1B" after hands-off plan 1 has merged. Plan 1's `/pr-feedback` writes the answer into the plan as `Decided by the owner.` (`085801:318`, item 2b). A chat answer writes only `answered: 1B` on the box. A later rebuild from the plan (`/pr-feedback` with `--plan`, or `/skill-6-finish`) can show the box as an open Needs you item again. Its text changed, so "keep the tick by text" does not match.
- An answer-only turn on a PR that is merged or closed (non-blocking 1).
- Two chats of the same run that edit the body one after the other. The live read lowers the risk. Each turn must still re-read and must not reuse a body from earlier in the session.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (the skill-3-test §9 answer table is not mirrored: blocking 1)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (no new wiring; existing flags `HAS_BROWSER_TEST`, `HAS_TICKETS`, `MOD_DECISION_SHEET` at `render.mjs:768-780`)
- [ ] Scope stays inside the goal; no open decision is taken silently (one position that plan 2 uses moves: blocking 3)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (N/A: template text, no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (one order assertion cannot fail: non-blocking 2)

```
Update the plan at .plans/20261130-140002-follow-up-turns-end-clean.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 1's browser-test sub-bullet, tell the turn how to answer the browser-usability-test skill's own questions, as skill-3-test Step 2.5 does: with HAS_TICKETS "Post pictures on the ticket: No, not here: the next step posts them; take one before/after pair for each changed view", without it "No. This project posts no ticket evidence". Correct the Context line that says this plan does not use section 9, and add a test assertion. (evidence: skills/browser-usability-test/SKILL.md:161 and :132; templates/core/dot-claude/skills/skill-3-test/SKILL.md:115-128; .plans/20261130-140001-global-skills-version-and-evidence.md:39)
2. Remove the contradiction between "Change no other line" (tick sub-bullet) and "Update the PR body ... the state of each finding". Move "read the live PR body right before the edit; change only the sections this turn changed" into the body-update sub-bullet (outside @@IF MOD_DECISION_SHEET@@), and in the tick sub-bullet write "Change no other box". Update the Decision line and the Tests. (evidence: plan Step 1 lines 112-113, Decisions line 56)
3. Put the new pr-feedback Step 5 bullet "Boxes a chat follow-up ticked" after the bullet "Replace only the part between the two markers ..." (as the last bullet of the MOD_DECISION_SHEET Step 5), not directly after "Keep the owner's ticks". Hands-off plan 2 names that bullet "second bullet". Update the Context claim. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:128; templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:117-119)

SHOULD FIX:
1. Make the PR state check run also before the GitHub writes of an answer-only turn (separate sub-bullet, or read --json state,body in the live read), so that "not OPEN -> edit no PR body" is also true for "1A". (evidence: plan lines 26, 54, 107, 110)
2. Change the order test so that it can fail: find the new sub-bullet text ("for the touched files (above)") or the "ends with these steps, in this order" line, not the old "Run the scoped tests" text at the start of the rule. (evidence: templates/core/AGENTS.md.tmpl:90)
3. Update the parent's entry 8 Waits for line to 20261125-125414-run-command-allow-rules, or list it as an open item. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:205)
4. List under Out of scope / open items: /merge-parent pushes with no PR state check, and plan 140001 does not add one (the same P10 defect). (evidence: skills/merge-parent/SKILL.md:26, :74)
5. In the browser-test and ticket sub-bullets, say what "before" is for a follow-up (the PR head before this turn, or the base) and how to start the new code (as /skill-3-test Step 2.5 items 1-2). (evidence: skill-5-ship/SKILL.md:172; skill-3-test/SKILL.md:113-114)
6. In the new pr-feedback bullet, write "items that a fix answered" in place of "questions", so that the text is correct after hands-off plan 1 step 14. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:318)
7. In the partial sentence, write "A follow-up turn under that rule (not /pr-feedback) does not rebuild the sheet"; the partial also renders into pr-feedback. (evidence: test/bootstrap-project.test.mjs:1348)
8. Add a Context line: hands-off plan 3 step 12 edits the same "Open pipeline tickets" anchor; the second plan to merge keeps plan 3's IF block attached to that bullet. (evidence: .plans/20261129-085803-pipeline-finish-step.md:195)
9. Note that this repo's own rendered copies (.claude/skills/*, .claude/scripts/auto-pipeline.sh) get the change only through /bootstrap-project --upgrade (owner, by hand). (evidence: .plans/20261129-085801-hands-off-decision-policy.md:117)

ADD THESE EDGE CASES:
- A chat answer "1B" after hands-off plan 1: the answer is not written into the plan as "Decided by the owner.", so a later rebuild from the plan can show the box again as an open Needs you item.
- An answer-only turn on a PR that is merged or closed.
- Two chats of one run edit the body one after the other: each turn re-reads the live body and never reuses a body from earlier in the session.

Do not change anything the validation did not flag.
```

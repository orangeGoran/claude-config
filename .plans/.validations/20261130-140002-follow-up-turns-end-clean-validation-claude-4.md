**Validation round:** 4

## Plan validation: 20261130-140002-follow-up-turns-end-clean.md

**Verdict:** APPROVE WITH CHANGES

TLDR: Every round-3 fix landed, and the Goal example, Decisions, Steps and Tests agree with each other. Each string that a test asserts exists in the planned text. The order assertions match the planned sub-bullet order. No test asserts a text that hands-off plans 1 or 2 replace. Two small text defects remain; neither is blocking.

### Round-3 fixes checked (diff pre-round-3 → current)

- Round-3 #2 (push before the browser test): Step 1 replaces "and `git push`." by "and `git push`, in the order of the steps below." The anchor exists: `skills/bootstrap-project/templates/core/AGENTS.md.tmpl:90`. The test asserts the same string. OK.
- Round-3 #6 (an answer-only turn and the state check): the intro line holds "it still runs the state check before its PR body edit", the state check is its own sub-bullet ("or that nothing changed"), and Goal example step 9 matches. OK.
- Round-3 #8 (tick after the live read): the sub-bullet order is tests → browser → "Commit by path." → state check → ticket → live body → "In that edit, tick" → report → block. The test order chain is intro < browser < "Commit by path." < `gh pr view <number> --json state --jq .state` < ticket < live body < "In that edit, tick". That is the same order. Decisions (line 56) and Goal example steps 3 to 7 use the same order. OK.
- No test string collides with an earlier match: `grep` in `AGENTS.md.tmpl` for "Commit by path", "Step 2.5", "Tickets** line", "In that edit", "json body", "follow-up-evidence", "in this order", "Done:" finds nothing today. The template includes no partial. The existing rule has `gh pr view --json number,state`, which is not the asserted state-check command. Hands-off plan 3 (step 13) adds only a Workflow line with none of these strings.
- Round-3 #3 (pr-feedback exception bullet): rendered structure checked in `templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:107-127`. With the sheet module on, the bullets are at lines 117 and 118. Then come a blank line, `@@END@@` (120), the removed `@@IFNOT MOD_DECISION_SHEET@@` block (121-126) and `## Step 6` (127). So a bullet inserted after line 118 is the last bullet before `## Step 6`. With the module off, the bullet is not rendered, and the test uses the example answers (decision-sheet on: `references/bootstrap.example.json:136`, pr-feedback on: `:141`). Hands-off plan 1 step 14 keeps the prefix `**Keep the owner's ticks:**` (`.plans/20261129-085801-hands-off-decision-policy.md:318`), so the prefix-only assertion survives both merge orders. Plan 2 step 5 replaces the second bullet in place (`.plans/20261129-085802-pr-body-evidence-first.md:128`). Its test (`:154`) asserts the absence of "Replace only the part between the two markers", and this plan's tests do not assert that text. OK.
- Round-3 #1 (cross-plan red tests): no test of this plan asserts "(Changes, Verification, Code review, Open points)", the old "Keep the owner's ticks" body, or "Replace only the part between the two markers". The test checks `--body-file <file>` and "This rule overrides", which plan 2 step 8 (`:131`) keeps. The existing test at `test/bootstrap-project.test.mjs:1016-1024` asserts nothing that this plan changes. No test asserts the partial sentences that Step 4 changes (grep for "so it shows the current state", "and update the PR body": no hit in `test/`). OK.
- Round-3 #4, #5, #10, #11: these texts are in Steps 1 and 5, and the Tests section asserts `<!-- follow-up-evidence plan=`, "Before a retry" and "put back a tick". OK.
- Compaction anchors exist: `templates/core/dot-claude/scripts/auto-pipeline.sh:400` (`cat <<'EOF'`), `:411` (item 10 rule), `:412` ("Before answering a follow-up"). The output goes into `"/compact $(compact_instructions)"` at `:476`, and double quotes in a command substitution output are safe. OK.
- Other anchors exist: skill-5-ship `## After the ship` sentence (`skill-5-ship/SKILL.md:354`), the after-PR partial variants (`partials/reporting-rules-after-pr.md:2`, `:5`), skill-1-plan "Open pipeline tickets" (`skill-1-plan/SKILL.md:26`, outside any `@@IF@@`) and the self-check item (`:313`), pr-feedback Step 0 item 1 (`:34`) and Step 6 item 1 (`:129`), skill-3-test Step 2.5 items 1 to 6 and the "Two widths" rule (`skill-3-test/SKILL.md:113-148`, `:134`). The render accepts indented tags (`scripts/render.mjs:832`).

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy] The new pr-feedback Step 5 bullet says that the ticked boxes stay "with their note and their number". The rebuild that pr-feedback runs is the decision-sheet skill, which says "Numbers start at 1 each time you build the sheet again. `/pr-feedback` matches boxes by their text, not their number." (`templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:164`; hands-off plan 1 step 9 keeps that rule, `.plans/20261129-085801-hands-off-decision-policy.md:287`). When the same rebuild removes an earlier box that a fix answered, the kept box cannot keep its number. The implementer then has two rules that disagree. Matching by text also needs a word: the appended note (`fixed in <sha>`, `answered: …`) changes the box text. Suggestion: drop "and their number" from the bullet (keep "with their note"), and say that the bullet matches a box by its text without the appended note. The Decisions reason (line 60) can say that the numbers stay during the chat, not across a rebuild.
- [Template gap] The browser-test sub-bullet of Step 1 is only inside `@@IF HAS_BROWSER_TEST@@`. Its sentence "except the ticket row: the ticket step below posts the pictures" therefore also renders in a project that has the browser test but no tickets. In that project, the ticket sub-bullet is not rendered (it is inside `@@IF HAS_TICKETS@@`), and the skill-3-test row for that case is "No. This project posts no ticket evidence" (`skill-3-test/SKILL.md:126-128`). Such a project gets a pointer to a step that does not exist. Suggestion: put that clause into whole-line `@@IF HAS_TICKETS@@` / `@@IFNOT HAS_TICKETS@@` variants (without tickets: "Answer the skill's questions from the Step 2.5 table."), or add a test for browser test on, tickets off. Context line 46 and Decisions line 63 also describe the ticket-row answer in two different ways ("the way the table does" vs "except the ticket row"). The effect is the same (the skill never posts), but one wording would be clearer.

### Edge cases the plan should address

- A rebuild in the same `/pr-feedback` round that removes one box and keeps a chat-ticked box: which number the kept box shows (see the first concern).
- A web project with the browser test on and tickets off: the rendered follow-up text must not name a ticket step.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no endpoint; render tests cover on/off flags)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `acme-web`)
- [x] Global rules affect every project respected (templates only; generic text)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (render flags exist in `buildVars()`)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-140002-follow-up-turns-end-clean.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Step 5 (pr-feedback Step 5 bullet), drop "and their number" and say that a chat-ticked box is matched by its text without the appended note (`fixed in <sha>` / `answered: …`). In Decisions (the "ticked with a note, not removed" bullet), say that the numbers stay during the chat, and that a rebuild renumbers from 1 as the decision-sheet skill says. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:164)
2. In Step 1, split the browser-test sub-bullet's ticket-row clause into whole-line @@IF HAS_TICKETS@@ / @@IFNOT HAS_TICKETS@@ variants, so a project with the browser test and no tickets does not get "the ticket step below posts the pictures". Without tickets, write "Answer the skill's questions from the Step 2.5 table." Make Context line 46 use the same wording as Decisions line 63. Optionally, add a render test for the browser test on with `git.tickets` empty. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:123-128)

ADD THESE EDGE CASES:
- A /pr-feedback rebuild that removes one box and keeps a chat-ticked box (numbering).
- A browser-test project with no tickets (rendered follow-up text names no ticket step).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

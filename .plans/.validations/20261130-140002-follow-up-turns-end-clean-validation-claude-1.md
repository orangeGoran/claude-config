**Validation round:** 1

## Plan validation: 20261130-140002-follow-up-turns-end-clean.md

**Verdict:** APPROVE WITH CHANGES

The cited texts mostly exist as quoted. The render engine works as the plan expects, and the tests can be written with the existing helpers. Two points need a fix before the run. First, Step 5 renumbers `pr-feedback` Step 6, and that breaks the "Step 6 item 2" reference of hands-off plan 2. Second, the new tick rule conflicts with two texts that the same follow-up session reads: the "rebuild the decision sheet" partial, and the pr-feedback rule "Remove a question that a fix answered".

### Blocking issues

- [Breaking changes / waiting plans] Step 5 inserts the state check "as its own item (renumber the items of Step 6)". Hands-off plan 2 targets `pr-feedback` **Step 6 item 2** by number: `.plans/20261129-085802-pr-body-evidence-first.md:129` ("6. `pr-feedback/SKILL.md` Step 6 item 2: \"Write the new body ...\""), and also at `:88` and `:101`. After this plan's renumbering, item 2 is `git push origin <headRefName>`, so plan 2's run edits the wrong item or must guess. The Context claim at plan line 42 ("edit `pr-feedback` ... but not Step 6 item 1, which this plan changes") misses this. Evidence for today's numbering: `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:129-131`. Fix: do not renumber. Put the check inside item 1, for example "1. `gh pr view <PR#> --json state --jq .state`; not `OPEN` → stop, push nothing, and say so. Else `git push origin <headRefName>` (never `--force`)." The Tests index check (check before push) still works.

- [Discrepancy / conflicting rules] The tick rule (Decisions, plan line 48: a fixed box "is ticked with a note, not removed"; Step 1 sub-bullet: read the live body and tick) has these problems:
  - (a) It contradicts `pr-feedback` Step 5 "**Keep the owner's ticks:** ... Remove a question that a fix answered." (`pr-feedback/SKILL.md:117`). The plan lists that rule as the reference "this plan mirrors" (plan line 72), but the plan does the opposite and gives no reason for the deviation. The two follow-up paths (a chat turn and `/pr-feedback`) then give different sheets for the same fix.
  - (b) The after-PR partial, variant 1, says that after a fix the turn must "rebuild the decision sheet and update the PR body" (`skills/bootstrap-project/templates/partials/reporting-rules-after-pr.md:2`). The continued session ran `skill-5-ship`, so it has this text in its context (`skill-5-ship/SKILL.md:23`). The `decision-sheet` skill has no keep-ticks rule (grep "tick" in `templates/modules/decision-sheet/.../SKILL.md` finds only the heading and "Untick or comment"). A rebuild renumbers or drops boxes, which is the exact complaint the decision tries to fix.
  - (c) Step 4 tells the implementer to leave the tick rule out of the partial, so (b) stays.

  Fix: in Step 4 (variant 1 only), add one pointer such as "A chat follow-up on an open PR does not rebuild the sheet: it ticks boxes as `AGENTS.md`, **Git**, \"Follow-ups on an open PR\" says." In Reference implementation, name the deviation from `pr-feedback:117` with its reason (box numbers stay). Or align `pr-feedback` Step 5 to "tick with `fixed in <sha>`" in the same plan, and list it under Breaking changes. Add a test for whichever text you choose.

### Non-blocking concerns

- [Context: waiting plans] Plan line 38 says "Each starts later from `origin/main`, so it sees this plan's text." That is not true for `20261125-125414-run-command-allow-rules`. It has the same condition, `Waits for: claude-config plan 20261127-230103-template-updates-collector merged` (`.plans/20261125-125414-run-command-allow-rules.md:4`). The watcher starts both on the same tick: up to 4 plans run at once (`docs/plans-dashboard.md:396`). Hands-off plan 1 waits only for 125414 (`.plans/20261129-085801-hands-off-decision-policy.md:5`), so it can also start while this plan runs. Both 125414 and this plan edit `AGENTS.md.tmpl`, `skill-1-plan/SKILL.md` and `test/bootstrap-project.test.mjs`. Two appends at the end of the test file are a likely merge conflict. Suggestion: correct the sentence (say these plans can run at the same time, and the second PR merges `main`), or chain this plan after the last hands-off template plan and update the parent entry (`.plans/20261127-233245-hands-off-pipeline-parent.md:205`).
- [Sibling plan decision] The ticket sub-bullet says "Do not ask first." Plan 7 (`.plans/20261130-140001-global-skills-version-and-evidence.md:11,49`) makes `browser-usability-test` evidence posting a per-project setting, default `"ask`" ("posting on GitHub is outward-facing; a project opts in once"). This plan posts through the `skill-5-ship` Step 4 path, not section 9, and the run already posted on that ticket unattended (`skill-5-ship/SKILL.md:180`). That is a valid reason, but the plan does not state it. Add it to "Decisions taken for the owner" and name plan 7, so a reviewer does not read it as a bypass of the `ask` default.
- [Ticket edge] The ticket sub-bullet does not say what to do when the plan has no **Tickets** line. `skill-5-ship` Step 4 says "skip this step when the plan has none" (`skill-5-ship/SKILL.md:165`). Add the same skip. Also, `HAS_TICKETS` is true with a board only (`render.mjs:518`). That matches Step 4, so it is fine.
- [Render / docs style] Step 6 note (plan line 115) says to "split the sentence" of the **Live data** bullet around `@@IF HAS_BROWSER_TEST@@`. A directive must be on its own line (`render.mjs:832`), so the clause would render as a second physical line of the bullet. That is a hard wrap, against the one-line-per-paragraph rule. Use two whole-bullet variants (`@@IF HAS_BROWSER_TEST@@` / `@@IFNOT HAS_BROWSER_TEST@@`), as the template does elsewhere (for example `AGENTS.md.tmpl:44-49`).
- [Heredoc text] Step 2 writes the new compaction line with `\"Follow-ups on an open PR\"`. In the quoted heredoc (`auto-pipeline.sh:400`, `<<'EOF'`) a backslash is literal, so a copied `\"` would put backslashes into the summary prompt. Say "plain double quotes", as item 10 uses (`auto-pipeline.sh:411`). Backticks are also harmless there: the output goes into `"/compact $(compact_instructions)"` (`:476`) and is not evaluated again.
- [Grammar] Step 4, variant 2 becomes "update the PR body and the run report, so it shows the current state" (`reporting-rules-after-pr.md:5`). Change "so it shows" to "so they show".
- [Run report access] The run report is in the main checkout (`auto-pipeline.sh:43`, `RUNS_DIR="$REPO/.plans/auto-runs"`). A follow-up chat runs in the worktree, so an Edit there may ask for permission until hands-off plan 5 gives chats the run rules (`.plans/20261129-085805-pipeline-permission-gaps.md:71`). Name this under Open items or out of scope.
- [Estimates] "62 continued sessions (22 to 30 Nov 2026)" and the quoted owner messages have no command that measured them (the source is a private report). Name the source command, or mark the numbers as from the follow-up report.
- [Old data check] The **Old data** bullet asks for "a query" as evidence. Add "read-only" (or "the owner runs it"), so the plan step does not tell a session to query production data by itself.
- [Roadmap] `docs/roadmap.md:39` still says "Six plans" for the hands-off parent. The parent now lists plans 7 and 8 (`.plans/20261127-233245-hands-off-pipeline-parent.md:191-205`). This is not a step of this plan, but the planning change should update the roadmap line.
- [Tests] The negative assertion "no `browser-usability-test` in AGENTS.md" for the default render is not verified. I did not render a repo in this review. `render.mjs` puts that word only into run rules and the checklist (`render.mjs:270,508`), so it should hold. The implementer should confirm it on the first run of the test.

### Edge cases the plan should address

- The owner answers a box with the option that was not shipped (for example "1B"). The turn must apply B in code first, then tick with `answered: 1B`. A tick alone would make the Decision Sheet check green for a choice that the code does not have.
- The owner ticks or unticks a box on GitHub between the live `gh pr view --json body` read and `gh pr edit` (`gh pr edit` replaces the whole body). Read the body again right before the edit, and do not hold it across the browser test.
- The state check says `CLOSED` (not merged). The plan's closing text names only `MERGED`. Say what the block reports for `CLOSED`.
- The turn changes only a test or a non-screen file. Then no browser test and no ticket comment run; the `Done:` line should say "browser test: not needed (no screen changed)".
- The plan has no Tickets line (see above).
- A follow-up in a session whose sheet came from the decision-sheet module before hands-off plan 1 (one section), and after it (two sections). Ticked notes must fit both.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (AGENTS.md.tmpl:90 rule text, auto-pipeline.sh:399-414 item 10 quote, skill-5-ship:352-354, pr-feedback Step 0 item 1 :34 and Step 6 :129, partial both variants, skill-1-plan "Open pipeline tickets" :26 and self-check :313, skill-3-test "Two widths" :134, render flags :504/:518/:768/:778/:780)
- [ ] Reference implementation mirrored, deviations justified: the tick rule deviates from pr-feedback:117 with no reason given
- [ ] Breaking changes for changed symbols listed (consumer search done): the pr-feedback Step 6 renumbering breaks plan 2's "Step 6 item 2"
- [x] Wiring & registration matches the code: no new wiring; the partial reaches skill-5-ship, decision-sheet and pr-feedback (contracts.md:173)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent and the roadmap have no open decisions; see the plan 7 note)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up names only; "one web project")
- [x] Global rules affect every project respected (templates only; the root CLAUDE.md and skills/ are not changed)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (render assertions are feasible: `bootstrapRepo()`, `webUi`, `skillOf()`, `between()`, the example has `tickets.evidence: true`, a board, `decision-sheet: true`, `pr-feedback: true`, `role: backend`, `appUrl: ""`; the no-ticket and no-sheet edits exist at test lines 215, 1061, 1391)
- [x] Docs: current state only respected
- [x] Contracts respected (the flags come from `buildVars()`)
- [x] "How to verify" commands are real and can fail (`node --test test/bootstrap-project.test.mjs`, `npm test`)

Render engine notes (verified in `render.mjs:826-857`): directives may be indented (`^\s*`), so `@@IF@@` lines between AGENTS.md sub-bullets work. Nesting uses a stack, and a line is kept only when every open block is true, so `HAS_TICKETS` inside `HAS_BROWSER_TEST` works. `auto-pipeline.sh` is a rendered template (it has 14 `@@` tokens), but this plan adds no directive to the heredoc.

Commands that touched a service or the database: none.

```
Update the plan at /Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 5, do not add a new numbered item to pr-feedback Step 6 and do not renumber. Put the state check at the start of item 1 ("`gh pr view <PR#> --json state --jq .state`; not `OPEN` → stop, push nothing, and say so. Else `git push origin <headRefName>` (never `--force`)."). Hands-off plan 2 edits "Step 6 item 2" by number. Correct the Context line that says plans 1, 2, 3 and 5 do not touch this. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:129, :88, :101; templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:129-131)
2. Resolve the conflict between the new tick rule and the texts that a follow-up session also reads. In Step 4, variant 1, add a pointer that a chat follow-up does not rebuild the sheet but ticks boxes as the AGENTS.md rule says. In Reference implementation, state the deviation from pr-feedback Step 5 "Remove a question that a fix answered" and its reason (or change that line to "tick with `fixed in <sha>`" and list it under Breaking changes). Add a test for the chosen text. (evidence: templates/partials/reporting-rules-after-pr.md:2; pr-feedback/SKILL.md:117; skill-5-ship/SKILL.md:23)

SHOULD FIX:
1. Correct Context line 38. 20261125-125414 waits for the same 230103 merge, and hands-off plan 1 waits only for 125414, so they can run at the same time as this plan. Say so (the second PR merges main), or chain this plan's Waits for and update the parent entry. (evidence: .plans/20261125-125414-run-command-allow-rules.md:4; docs/plans-dashboard.md:396; .plans/20261127-233245-hands-off-pipeline-parent.md:205)
2. Add a decision that explains "Do not ask first" against plan 7's default `ask`: the follow-up posts through the skill-5-ship Step 4 path on the ticket that the run already posted on. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:11,49; skill-5-ship/SKILL.md:180)
3. In the ticket sub-bullet, skip the step when the plan has no Tickets line, as skill-5-ship Step 4 does. (evidence: skill-5-ship/SKILL.md:165)
4. For the Live data bullet, use two whole-bullet variants (@@IF HAS_BROWSER_TEST@@ / @@IFNOT HAS_BROWSER_TEST@@), not a split sentence: a directive is its own line, so a split gives a hard-wrapped bullet. (evidence: scripts/render.mjs:832; AGENTS.md.tmpl:44-49)
5. In Step 2, say "plain double quotes" for "Follow-ups on an open PR" in the quoted heredoc, not `\"`. (evidence: templates/core/dot-claude/scripts/auto-pipeline.sh:400,411)
6. In Step 4, variant 2, write "so they show the current state". (evidence: templates/partials/reporting-rules-after-pr.md:5)
7. Name under Out of scope or Open items that a follow-up chat in the worktree may get a permission prompt to edit the run report in the main checkout, until hands-off plan 5. (evidence: auto-pipeline.sh:43; .plans/20261129-085805-pipeline-permission-gaps.md:71)
8. Give the source of "62 continued sessions" (the command, or "from the follow-up report"). (evidence: plan Goal)
9. In the Old data bullet, say that the evidence query is read-only, or that the owner runs it.

ADD THESE EDGE CASES:
- The owner answers a box with the option that was not shipped ("1B"): apply B in code first, then tick with `answered: 1B`.
- A tick on GitHub between the live body read and `gh pr edit`: read the body again right before the edit.
- The PR state is CLOSED, not MERGED: say what the closing block reports.
- The turn changed no screen file: the Done line says the browser test was not needed.
- The sheet before and after hands-off plan 1 (one section and two sections): the ticked notes fit both.

Do not change anything the validation did not flag.
```

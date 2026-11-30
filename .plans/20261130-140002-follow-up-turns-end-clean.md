# Plan: A follow-up turn on an open PR ends clean

- **Base**: main
- **Parent**: .plans/20261127-233245-hands-off-pipeline-parent.md
- **Waits for**: claude-config plan 20261125-125414-run-command-allow-rules merged

## Goal

When the owner continues a pipeline session after the draft PR opened and asks for a change or answers a box, the turn ends with everything a finished change needs: the scoped tests and lint, a browser test of the changed screens, the evidence on the ticket, a PR state check right before the push, the decision boxes that the turn fixed or answered ticked, the run report and the PR body updated, and one short block that says what is done, what is open and who acts. The plan step also checks three design points that PRs missed: a sibling feature to reuse, live events of the data a screen shows, and old data that a fix-up must handle. The follow-up report of 30 Nov 2026 (P3, P5, P9, P10; 62 continued sessions of one web project, 22 to 30 Nov, counted by that report's four reading agents) shows owner messages such as "tick the pr", "Report was updated??", "you should run browser check always on frontend!" and "we done?", and two pushes to a branch that the owner had merged (the push made the deleted branch again).

Example, end to end (made-up values):

1. The pipeline opened draft PR `example/acme-web#40` for plan `20261201-090000-invoice-filter` (`- **Tickets**: #31`). The decision sheet has box 1 (a behaviour change, for the owner) and box 2 (an open finding F3: the filter chip is cut off at 390 px, `src/invoices/FilterChip.tsx:22`).
2. The owner continues the session in VS Code and writes "fix 2".
3. The assistant fixes `FilterChip.tsx`, runs the scoped tests (`pnpm test -- src/invoices`) and the check-only lint (`pnpm lint:check`), then the browser test of `/invoices` at 1440 px and 390 px. F3 is a browser-test finding, so it retakes F3's shots with `QA_PHASE=after` and runs `compare.mjs` again.
4. It commits by path (`abc1234`). Right before the push it runs `gh pr view 40 --json state --jq .state`: `OPEN`, so it pushes.
5. It posts one new comment on `#31` with the before/after pair of F3.
6. It reads the live PR body again right before the edit, ticks box 2 and appends `fixed in abc1234`, leaves box 1 as it is, and writes the body back with `gh pr edit 40 --body-file <file>`. It updates the run report (`.plans/auto-runs/20261201-090000-invoice-filter.md` of the main checkout: F3 fixed, one Timeline line).
7. It ends with:
   ```
   Done: F3 fixed (abc1234), browser test passed at 1440 and 390 px, pictures on #31, box 2 ticked, pushed.
   Open: box 1 (behaviour change).
   Who acts: you: tick box 1 or reply 1B.
   ```
8. Had the state in step 4 been `MERGED`, the turn would push nothing, post nothing, edit no body, and end with `Done: F3 fixed in abc1234 on the local branch only. Open: PR #40 is merged; the fix needs a new PR. Who acts: you.`
9. Had the owner written "1A" instead (box 1, the option the PR already ships), the turn changes no code: no commit and no push. It runs the state check right before the body edit (`OPEN`), ticks box 1 with `answered: 1A`, updates the report and the body, and ends with the block.

## Context

- Parent plan: `.plans/20261127-233245-hands-off-pipeline-parent.md`. The owner's goal there: "the owner only looks at the generated screens and merges". Its plans 1 to 5 cover the decision policy, the PR body, the finish step, the PR update after a merge and the permission gaps. None of them covers what a continued chat turn must leave behind (P3, P5), the PR state check before a follow-up push (P10), or the three plan checks (P9).
- Owner decision (2026-11-30, in chat): "go" on the split: the P1 root rule goes into hands-off plan 1; the global skills (`merge-parent` version step, `browser-usability-test` evidence setting) are their own plan (`.plans/20261130-140001-global-skills-version-and-evidence.md`); this plan takes P3, P5, P10 and P9 in the templates.
- Today's texts (cited by section):
  - `templates/core/AGENTS.md.tmpl`, **Git**, the rule "Follow-ups on an open PR: commit and push without asking": it checks `gh pr view --json number,state` once, then asks only for "the scoped tests and the check-only lint for the touched files" and a PR body update "When the change makes the PR body wrong (Changes, Verification, Code review, Open points)".
  - `templates/core/dot-claude/scripts/auto-pipeline.sh`, `compact_instructions()`: item 10 keeps word for word a rule to retake a browser-test finding's shots, only "When a later turn fixes a browser-test finding". A code-review fix that changes a screen gets no browser test.
  - `templates/core/dot-claude/skills/skill-5-ship/SKILL.md`, `## After the ship`: points at the AGENTS.md rule. Its `### Rebuild the decision sheet after a merge with conflicts` builds the sheet again.
  - `templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md`: Step 0 item 1 stops when the state is not `OPEN`; Step 6 item 1 pushes with no second check. Step 5 "Keep the owner's ticks" says "Remove a question that a fix answered".
  - `templates/partials/reporting-rules-after-pr.md` (included by skill-5-ship, pr-feedback and decision-sheet): "When the evidence changes after the PR opened … rebuild the decision sheet and update the PR body." It names no run report and no rule for boxes that a chat ticked.
  - `templates/core/dot-claude/skills/skill-1-plan/SKILL.md`: Step 1 explores, Step 1.25 anchors to a reference implementation, Step 5 is the self-check list, and the Question queue asks the owner. No check for a sibling to reuse, for live events, or for old data that a fix-up assumes.
  - Render flags (`scripts/render.mjs`, `buildVars()`): `HAS_BROWSER_TEST` (registry `browserTest`, not `role: backend`, with an `appUrl`), `HAS_TICKETS` (`git.tickets.evidence` or a board), `MOD_DECISION_SHEET`. A template tag (`@@IF …@@`, `@@IFNOT …@@`, `@@END@@`) sits on its own line and may be indented; nested blocks work.
- Waiting plans that edit the same files. This plan keeps every sentence they replace word for word, and adds text next to it:
  - `20261125-125414-run-command-allow-rules` (this plan waits for it): the `AGENTS.md.tmpl` Commands paragraph and the skill-1-plan "Commands must exist" bullet.
  - Hands-off plan 1 (`20261129-085801-hands-off-decision-policy`) also waits for 125414, so the dashboard can run it at the same time as this plan. It replaces the pr-feedback Step 5 bullet "Keep the owner's ticks" by its full text (its step 14), and edits pr-feedback Step 1 and Step 3 and the test file. This plan does not edit that bullet: it adds a new bullet after it. Both plans append `test()` blocks to `test/bootstrap-project.test.mjs`; the second one to merge resolves that conflict with `/merge-parent` (both blocks stay).
  - Hands-off plan 2 (`20261129-085802-pr-body-evidence-first`) replaces "(Changes, Verification, Code review, Open points)" in the follow-up rule (its step 8) and edits pr-feedback "Step 6 item 2" by number. This plan keeps that sentence and does not renumber pr-feedback Step 6: the state check goes at the start of item 1.
  - Hands-off plan 3 (`20261129-085803-pipeline-finish-step`): a Workflow line in `AGENTS.md.tmpl` and the "Open pipeline tickets" bullet of skill-1-plan. This plan adds new bullets after that bullet and does not edit it.
  - Hands-off plan 1 renames the sheet sections (`## Needs you`, `## Decided by policy`). The tick rule of this plan names no section, so it fits the sheet before and after that plan.
- The global-skills plan (`20261130-140001`) makes posting from `browser-usability-test` §9 a profile setting with default "ask". This plan answers the skill's §9 question from the skill-3-test Step 2.5 table, whose ticket row says "No" in both variants (with tickets "No, not here"; without "No. This project posts no ticket evidence"), so §9 never posts and never asks, also with `evidence: "auto"`. With tickets, the turn posts once, through the `/skill-5-ship` Step 4 path, which a project with `HAS_TICKETS` already runs without a question at ship time.
- Hands-off plan 3 step 12 also edits the skill-1-plan "Open pipeline tickets" bullet, the anchor after which this plan adds three bullets. The second plan to merge resolves that git conflict with `/merge-parent` (both texts stay).
- Parent entry for this plan (hands-off parent, entry 8) names `20261127-230103` as the wait; this plan waits for `20261125-125414`, which itself waits for 230103. The parent entry's file list does not name `pr-feedback` and the after-PR partial, which this plan edits too (Affected files is the full list).
- Merge order with hands-off plans 1 and 2 is not fixed. Their texts that this plan does not touch can change before or after it: "(Changes, Verification, Code review, Open points)" (plan 2 step 8), pr-feedback Step 5 first bullet (plan 1 step 14) and second bullet (plan 2 step 5). This plan's tests do not check those texts. When one of those plans merged first, the implementer keeps its replacement text and adds this plan's text next to it.
- A continued chat runs in the run worktree; the run report is in the main checkout. Editing it can ask for a permission until hands-off plan 5 gives chats the run's rules. That is not a failure of the turn.

## Decisions taken for the owner

- **The closing steps live in the AGENTS.md rule, as sub-bullets.** A continued chat reads `AGENTS.md`; it has no skill call. The compaction text, `## After the ship` of skill-5-ship and the after-PR partial point to the rule; they do not copy it. Reason: one text to keep right.
- **The steps cover every turn that changes code or answers a box.** A turn that only answers changes no code: no tests, no lint, no browser test, no commit, no push, no SHA, but it still runs the state check before its body edit. It ticks the box with `answered: <the answer>` and updates the body and the report. When the state check fails, nothing changed on GitHub, and the closing block says so. An answer that picks the option the PR does not ship (for example "1B") is a code change first: the turn builds B, then ticks.
- **The order is fixed:** tests and lint → browser test → commit → state check → push → ticket evidence → PR body (ticks with the real SHA) → run report → closing block. The existing rule sentence that commits and pushes now says "in the order of the steps below", so it does not push before the browser test. Reason: the note needs the real commit SHA, and the state check must come right before the first remote write.
- **A browser-test finding of the turn:** one clear fix inside the turn's change → fix it before the commit and test again; anything else → the `Open:` line, with who acts.
- **The state check comes right before the first remote write** (the push; for an answer-only turn, the PR body edit): `gh pr view <number> --json state --jq .state`. Not `OPEN`, or the command fails → push nothing, post nothing, edit no PR body. Report the local commit. `gh pr view*` is in the shared allow list.
- **A failed remote step stops the later remote steps.** A failed push, ticket post or body edit: do not run the remote steps after it; the `Done:` line names what succeeded, the `Open:` line names what failed and what is still to do. The run report gets the Timeline line `follow-up pending: <short sha> — <steps left>`, and says nothing that did not happen (no "PR body updated" after a failed edit). A retry reads that line, reuses the same commit and SHA (no new commit), and runs only the steps left. When reading the ticket comments fails, the retry posts nothing and keeps the line. Each evidence comment ends with a marker `<!-- follow-up-evidence plan=<slug> sha=<short sha> ticket=<n> -->`; before a retry posts again, read the ticket comments (`gh issue view <n> --comments`) and skip each ticket whose comments already have that exact marker, so only the missing comments are posted.
- **A fixed or answered box is ticked with a note, not removed.** `fixed in <short sha>` or `answered: <the answer>`. Reason: in the chat edit the box numbers stay the numbers the owner used (one complaint was boxes that did not match the question numbers), and the owner sees what closed each box. A rebuild numbers from 1 again (decision-sheet Step 5) and matches boxes by text, so it keeps the box and its note, not its number. A later rebuild (`/pr-feedback` Step 5, the skill-5-ship rebuild after a merge, the after-PR partial) keeps each such box ticked with its note. This plan adds that rule as a new last bullet of pr-feedback Step 5 that says it is an exception to the remove rule above it (in today's text "Remove a question that a fix answered", in hands-off plan 1's text "Remove an item that a fix answered"), and one partial sentence. It does not edit the existing "Keep the owner's ticks" bullet (hands-off plan 1 replaces it by its full text), so the exception holds in both merge orders.
- **Never untick, never tick a box that still needs the owner.** The tick step changes no other box.
- **The PR body is read live right before its edit** (`gh pr view <number> --json body --jq .body`), with or without the sheet module. The turn updates the sections its change made wrong (the verification counts, the findings, the browser-test pictures) and the boxes it closed, and keeps every other line and every tick. `gh pr edit` has no compare-and-set; reading right before the edit keeps the window small but does not close it. After the edit, read the body again: a tick that was there in the read before the edit and is gone now is put back, and the closing block says so. A tick made between the read and the edit cannot be seen; the closing block asks the owner to check the boxes they ticked in that time.
- **The browser test runs skill-3-test Step 2.5 items 1 to 6 on the screens that the changed files render**, also when the plan's Browser test section is `None` or names other screens. The scope comes from this turn, not from the plan: the routes are the routes of the screens that render the changed files, and the siblings are the other screens that use the same changed component (found with Grep). The plan (in `.plans/done/<plan file>` after the run) gives only the account and the test data rules. "Before" is the old code on the app link (the base branch), as in skill-5-ship Step 4; only a retake of a finding's shots shows the fix itself. Its answer table holds; its ticket row says "No" in both variants, so the skill never asks to upload and never posts. With `HAS_TICKETS`, the follow-up's own ticket step posts the pairs. Both widths of skill-3-test (1440 px and 390 px). When it cannot run, the `Done:` line says so and the `Open:` line names it; the turn never says "checked". When the change is about live events (a screen that updates when another user or a job changes the data), the test uses two tabs. Retaking a finding's shots (`QA_PHASE=after`, `items.json`, `compare.mjs`) is only for a fix of an existing browser-test finding; a code-review fix gets a new test of its screens. A turn that changed no screen file says "no browser test: no screen changed" on the Done line. Only with `HAS_BROWSER_TEST`.
- **Ticket evidence follows `/skill-5-ship` Step 4:** one new comment on each ticket of the plan's **Tickets** line, only when a screen changed and the browser test made the pictures. The browser test could not run → post nothing, and the `Open:` line says "no evidence: browser test did not run". No Tickets line → skip it and say so on the Done line. No before picture possible (a new screen) → post the after picture and say why in the comment. A follow-up never edits an older evidence comment. Only with `HAS_TICKETS` and `HAS_BROWSER_TEST`.
- **The closing block has three lines: `Done:`, `Open:`, `Who acts:`.** "Who acts" names the owner, the PO (a product question on the ticket), another repo's ticket, or "nobody: ready to merge".
- **The three plan checks are Step 1 bullets plus self-check items.**
  - Sibling reuse: when a sibling feature already has the component, hook or service, the plan's first step makes it shared, and no step copies it.
  - Live events: when a screen shows data that has events (the contracts, an event source or an existing listener name them), the plan has a step for the listener.
  - Old data, three states: proof that production has such data (a read-only query that finds it, or a released version that wrote that shape) → plan the fix-up; proof that it cannot exist (a constraint since the table was made, a feature that was never released) → no fix-up path, and the plan says why; anything else is unknown (a schema history or a commit shows only that it could exist) → an owner question in the Question queue, with option A "a safe fallback that reads the old shape and rewrites no data". Never a guess. A query against production data is read-only, or the owner runs it.
- **`merge-parent` is out of scope.** It is a global skill; the global-skills plan changes it.
- **`/pr-feedback` keeps its own sequence.** The closing steps are for a chat turn outside `/pr-feedback`; the rule says so, so the two sets of steps never run together. This plan adds to `/pr-feedback` only the state check before its push and the tick exception. Reason: hands-off plans 1, 2, 3 and 5 all edit `/pr-feedback`; its own browser test and ticket evidence are a separate change after them (Out of scope).

## Hard rules

- **Public repo: no private data.** Made-up names only (`acme-web`, `example/acme-web#40`). No client name, label or person in the templates.
- **Global rules affect every project.** These template texts reach a project only through its next upgrade. Keep them generic and short, in the style of the existing rules, ASD-STE100, no em dash in new skill text.
- **Skills run bare shell commands, one per call.** Every command the new text names is bare.
- **Tests for logic changes.** Render assertions in `test/bootstrap-project.test.mjs`.
- **Docs: current state only.** No change history in template text.
- **Changelog.** `/changelog-entry` writes the entry; `node .claude/scripts/changelog-validate.mjs --base origin/main` prints `PASS` (`changelog.d/AGENTS.md`).

## Contracts

None. The project has no shared contract source. The render flags (`HAS_BROWSER_TEST`, `HAS_TICKETS`, `MOD_DECISION_SHEET`) already exist in `buildVars()`.

## Reference implementation

- `templates/core/dot-claude/skills/skill-5-ship/SKILL.md`, Step 4 "Evidence on each ticket": per ticket of the Tickets line, skip when the plan has none. The follow-up evidence step names it.
- `templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md`, Step 0 item 1 (the state stop). Deviation: its Step 5 removes a question that a fix answered; this plan keeps a box that a chat ticked, with its note (reason above), through a new bullet next to it.
- `templates/core/dot-claude/skills/skill-3-test/SKILL.md`, the browser-test rule "Two widths": the widths the follow-up test uses.
- Test pattern: `test('after the ship, follow-ups on an open PR are committed and pushed without asking', …)`, the `webUi()` helper and the no-tickets/no-sheet overrides used by existing tests in `test/bootstrap-project.test.mjs`.

## Affected files

- `skills/bootstrap-project/templates/core/AGENTS.md.tmpl`
- `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh`
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md`
- `skills/bootstrap-project/templates/partials/reporting-rules-after-pr.md`
- `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md`
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md`
- `test/bootstrap-project.test.mjs`
- `changelog.d/<ts>-follow-up-turns-end-clean.yaml` (written by `/changelog-entry`)

## Wiring & registration

None. All files are existing templates; `renderAll()` renders them with the existing flags.

## Breaking changes

None for a contract. Every project's rendered `AGENTS.md`, `auto-pipeline.sh`, `skill-5-ship`, `pr-feedback` (module on), `skill-1-plan` and the skills that include the after-PR partial change on the next upgrade (a `changed` file in the upgrade run). `auto-pipeline.sh` changes only inside the `compact_instructions()` heredoc. This repo's own rendered copies under `.claude/` change only with its own next `/bootstrap-project --upgrade`, not in this plan.

## Steps

1. `templates/core/AGENTS.md.tmpl`, **Git**, rule "Follow-ups on an open PR": keep the existing text word for word (also "(Changes, Verification, Code review, Open points)"). Replace "and `git push`." with "and `git push`, in the order of the steps below." After the rule's last sentence, add one indented line "A follow-up turn outside `/pr-feedback` (which has its own steps) that changes code or answers a decision box ends with these steps, in this order. A turn that only answers skips the tests, the lint, the browser test, the commit and the push; it still runs the state check before its PR body edit." and indented sub-bullets, each a whole line (a tag on its own line):
   - "Run the scoped tests and the check-only lint for the touched files (above)."
   - In `@@IF HAS_BROWSER_TEST@@`: "Run `/skill-3-test` Step 2.5 items 1 to 6 on each screen that the changed files render, also for a code-review fix, and also when the plan's Browser test section is `None` or names other screens. The routes are those screens; the siblings are the other screens that use the same changed component; the plan (in `.plans/done/` after the run) gives only the account and the test data rules. The old code on the app link is before, this tree is after. Answer the skill's questions from the Step 2.5 table, so it never asks to upload. Test at 1440 px and at 390 px. When the change is about live events, use two tabs: change the data in one, check that the other updates. For a fix of a browser-test finding, retake its shots with `QA_PHASE=after` and run `compare.mjs` again. A finding with one clear fix inside this change: fix it and test again before the commit; any other finding goes on the Open line. No screen changed: write \"no browser test: no screen changed\" on the Done line. It cannot run: say so on the Done and Open lines."
   - "Commit by path."
   - "Right before the first remote write (the push; for a turn that only answers, the PR body edit): `gh pr view <number> --json state --jq .state`. Not `OPEN`, or the command fails: push nothing, post nothing, edit no PR body, and report the local commit (or that nothing changed). A push after the merge makes the deleted branch again. A failed push, post or body edit stops the remote steps after it: add the run report Timeline line `follow-up pending: <short sha> — <steps left>`, and say on the Open line what is left. A retry reads that line, reuses that commit (no new commit) and runs only the steps left."
   - In `@@IF HAS_TICKETS@@` inside `@@IF HAS_BROWSER_TEST@@`: "When a screen changed and the browser test made the pictures, post them as one new comment on each ticket of the plan's **Tickets** line, the way `/skill-5-ship` Step 4 does. Do not ask first. End each comment with `<!-- follow-up-evidence plan=<slug> sha=<short sha> ticket=<n> -->`. Before a retry, read the ticket's comments and skip a ticket that has that exact marker; when the read fails, post nothing. No Tickets line: skip it and say so. No before picture possible (a new screen): post the after picture and say why. The browser test did not run: post nothing and put \"no evidence\" on the Open line."
   - "Read the live PR body (`gh pr view <number> --json body --jq .body`) right before you edit it. Update the sections that this turn made wrong (the verification counts, the findings, the browser-test pictures) and keep every other line and every tick. After the edit, read it again: put back a tick that the edit lost, and say so. A tick made between your read and your edit cannot be seen: ask the owner to check the boxes they ticked in that time."
   - In `@@IF MOD_DECISION_SHEET@@`: "In that edit, tick each box that this turn fixed (append `fixed in <short sha>`) or that the owner answered in this chat (append `answered: <the answer>`). Change no other box. Never untick a box, and never tick a box that still needs the owner."
   - "Update the run report (`.plans/auto-runs/<slug>.md` of the main checkout, for an `auto/<slug>` branch): the state of each finding and one Timeline line."
   - "End with one short block: `Done:` (what changed, the commit, the checks), `Open:` (what is still open), `Who acts:` (you, the PO on the ticket, another repo's ticket, or nobody: ready to merge)."
2. `templates/core/dot-claude/scripts/auto-pipeline.sh`, `compact_instructions()`: item 10 keeps its word-for-word rule ("When a later turn fixes a browser-test finding, or the owner says they fixed one, …") unchanged; after the rule's closing quote, add: "A code-review fix that changes a screen gets a new browser test of that screen." After the last line ("Before answering a follow-up, …"), add one line: `A later turn that changes code or answers a decision box ends with the steps of AGENTS.md, Git, "Follow-ups on an open PR".` Use plain double quotes (the heredoc is quoted, `<<'EOF'`, so a backslash would stay in the text) and no backtick.
3. `templates/core/dot-claude/skills/skill-5-ship/SKILL.md`, `## After the ship`: after "commit it by path and push it to this branch without asking." add "End each such turn with the closing steps of that rule."
4. `templates/partials/reporting-rules-after-pr.md`:
   - Variant 1 (`@@IF MOD_DECISION_SHEET@@`): "rebuild the decision sheet and update the PR body." → "rebuild the decision sheet and update the PR body and the run report." Then add: "A rebuild keeps each box that a chat follow-up ticked (`fixed in <sha>` or `answered: …`), ticked, with its note. A chat follow-up outside `/pr-feedback` ticks boxes as `AGENTS.md`, Git, \"Follow-ups on an open PR\" says; it does not rebuild the sheet."
   - Variant 2 (`@@IFNOT MOD_DECISION_SHEET@@`): "update the PR body, so it shows the current state." → "update the PR body and the run report, so they show the current state."
5. `templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md`:
   - Step 6 item 1: put the state check at the start of the item, with no renumbering: "1. `gh pr view <PR#> --json state --jq .state`; not `OPEN` → stop, push nothing, and say so. Then `git push origin <headRefName>` (never `--force`)."
   - Step 5: add one bullet as the last bullet of the Step 5 list, after "Replace only the part between the two markers …" (do not edit or move the two bullets before it: hands-off plan 1 replaces the first by its full text, hands-off plan 2 replaces the second by position): "- **Exception to the remove rule above: boxes a chat follow-up ticked** (with `fixed in <sha>` or `answered: …`) stay ticked, with their note. Do not remove them. Match such a box by its text without the note."
6. `templates/core/dot-claude/skills/skill-1-plan/SKILL.md`:
   - Step 1, after the bullet "Open pipeline tickets" (do not edit it), three bullets:
     - "**Reuse a sibling.** Find the features that do the same thing on another screen or in another module. When one already has the component, hook or service, the plan's first step makes it shared, and no step copies it."
     - Live data, two whole-bullet variants: `@@IF HAS_BROWSER_TEST@@` "**Live data.** When a screen shows data that has events (the contracts, an event source or an existing listener name them), the plan has a step for the listener, and the Browser test section checks the update in a second tab." / `@@IFNOT HAS_BROWSER_TEST@@` the same without ", and the Browser test section checks the update in a second tab".
     - "**Old data.** Plan a fix-up for old data (a backfill, a migration of old rows, a fallback for an old shape) when there is proof that production has such data: a read-only query that finds it, or a released version that wrote that shape. Proof that it cannot exist (a constraint since the table was made, a feature that was never released): plan no fix-up and say why in the Context. Anything else is unknown (a schema history or a commit shows only that it could exist): ask the owner in the Question queue, with option A a safe fallback that reads the old shape and rewrites no data. Never guess. A query against production data is read-only, or the owner runs it."
   - Step 5 self-check, after "Every symbol, path and section was opened …": three items: "[ ] A sibling that already solves this is made shared, not copied", "[ ] Data with events on a changed screen has a listener step", "[ ] Each fix-up for old data has evidence that production has such data, and an unknown is an owner question".
7. `test/bootstrap-project.test.mjs`: new `test()` blocks (see Tests), appended.
8. `/changelog-entry` writes `changelog.d/<ts>-follow-up-turns-end-clean.yaml` (`kind: changed`, `audience: internal`, `scope: bootstrap-project`); then `node .claude/scripts/changelog-validate.mjs --base origin/main` prints `PASS`.

## Tests

- **Follow-up rule, web project with tickets and the sheet** (`bootstrapRepo(webUi)`; the example answers have `tickets.evidence: true` and the decision-sheet module on): `AGENTS.md` has "ends with these steps, in this order", the browser-test line with "two tabs" and "no screen changed", the ticket line with "each ticket of the plan's **Tickets** line" and "No Tickets line", the tick line with "Never untick", the run report line, the state check line `gh pr view <number> --json state --jq .state`, and the `Done:` / `Open:` / `Who acts:` line. The rule has "and `git push`, in the order of the steps below" and "it still runs the state check before its PR body edit". Order: the index of "ends with these steps, in this order" is lower than the browser-test line, which is lower than "Commit by path.", which is lower than the state check, which is lower than the ticket line, which is lower than the live-body line, which is lower than the tick line ("In that edit, tick"). The intro line has "outside `/pr-feedback`". The browser-test line names `/skill-3-test` Step 2.5, "also when the plan's Browser test section is `None` or names other screens" and "the siblings are the other screens that use the same changed component"; the state-check line has `follow-up pending: <short sha>` and "reuses that commit"; the ticket line has `<!-- follow-up-evidence plan=`, "Before a retry" and "when the read fails, post nothing"; the body line has "keep every other line and every tick", "put back a tick" and "cannot be seen". The test does not check texts that hands-off plans 1 and 2 replace (Context); it checks that the rule still has `--body-file <file>` and "This rule overrides".
- **Follow-up rule, no browser test, no tickets, sheet off** (default example with `appUrl` empty; `git.tickets` empty and the decision-sheet module off, as existing tests do): `AGENTS.md` has the tests line, the state check, the live-body line, the report line and the closing block, and has no "Step 2.5", no "follow-up-evidence" and no "In that edit, tick". No `@@` left in `AGENTS.md`.
- **Compaction text**: the rendered `.claude/scripts/auto-pipeline.sh` has "A code-review fix that changes a screen gets a new browser test" and `ends with the steps of AGENTS.md, Git, "Follow-ups on an open PR".` with no backslash before the quotes. `bash -n` on the rendered script passes.
- **skill-5-ship**: `## After the ship` has "closing steps of that rule"; with the sheet module on, the rendered skill has "update the PR body and the run report" and "A rebuild keeps each box that a chat follow-up ticked"; with it off, "so they show the current state".
- **pr-feedback**: Step 6 item 1 has the state check before `git push origin <headRefName>` in the same item (index check), Step 6 still has items `2.` and `3.` as today, and in Step 5 the bullet "Exception to the remove rule above" (with "Match such a box by its text without the note") comes after the bullet that starts `**Keep the owner's ticks:**` (prefix only) and is the last bullet before `## Step 6`.
- **skill-1-plan**: the rendered file has "**Reuse a sibling.**", "**Live data.**", "**Old data.**" with "ask the owner in the Question queue" and "rewrites no data", and the three self-check items; "checks the update in a second tab" only with `webUi`.
- Each test fails without its step (the matched text does not exist today).

## Harness constraints

- Tests render into a temp folder (`bootstrapRepo()`); no network, no real `gh`.
- The tests check rendered instruction text; they cannot check that a chat session follows it. The owner sees that on the next continued session.
- Run shell commands bare, one per call.

## Browser test

None: template text only, no page changes.

## How to verify

- `node --test test/bootstrap-project.test.mjs`, then `npm test`.
- `node .claude/scripts/changelog-validate.mjs --base origin/main` prints `PASS`.

## Out of scope

- `skills/merge-parent/` and `skills/browser-usability-test/` (global skills: `.plans/20261130-140001-global-skills-version-and-evidence.md`). `/merge-parent` also pushes with no PR state check (the same P10 defect); that plan or a later one adds it.
- The P1 root rule in skill-3-test and skill-4-verify (added to hands-off plan 1).
- A browser test and ticket evidence inside `/pr-feedback`. Four hands-off plans edit that skill; adding them there is a separate change after those plans (an open item for the hands-off parent).
- The decision-sheet question format and the "who decides" field (hands-off plan 1), backend tickets (hands-off plan 3), permission rules (hands-off plan 5).
- The `docs/roadmap.md` plan count of the hands-off parent (the parent's owner updates it).
- A follow-up in a project whose rendered files are older: the change arrives with its next upgrade.

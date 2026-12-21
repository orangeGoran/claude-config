---
name: decision-sheet
@@IF MOD_CODEX@@
description: Build the PR decision sheet, with the items that only a person can decide (Needs you, at most 5, in the owner's question format), the items that the decision policy or the plan decided (ticked), and one block of what machines already checked. Optionally runs the Codex implementation review first, and skips it when Codex is missing or out of quota. The output is a checkbox block that /skill-5-ship --unattended puts in the PR body and that the "Decision Sheet" CI check reads. Use in /skill-auto-pipeline before ship, from a follow-up turn on an open PR, or when the owner asks for "the decision sheet" or "what do I need to decide on this branch".
@@IF CODEX_IN_VERIFY@@
argument-hint: "[--base <ref>] [--plan <file>] [--report <pipeline report>] [--test-review <report>] [--out <path>] [--no-codex] [--codex-report <path>] [--fix]"
@@END@@
@@IFNOT CODEX_IN_VERIFY@@
argument-hint: "[--base <ref>] [--plan <file>] [--report <pipeline report>] [--test-review <report>] [--out <path>] [--no-codex] [--fix]"
@@END@@
@@END@@
@@IFNOT MOD_CODEX@@
description: Build the PR decision sheet, with the items that only a person can decide (Needs you, at most 5, in the owner's question format), the items that the decision policy or the plan decided (ticked), and one block of what machines already checked. The output is a checkbox block that /skill-5-ship --unattended puts in the PR body and that the "Decision Sheet" CI check reads. Use in /skill-auto-pipeline before ship, from a follow-up turn on an open PR, or when the owner asks for "the decision sheet" or "what do I need to decide on this branch".
argument-hint: "[--base <ref>] [--plan <file>] [--report <pipeline report>] [--test-review <report>] [--out <path>]"
@@END@@
---

Decision sheet: $ARGUMENTS

The reader opens this on a PR and has about two minutes. The reader does not read the code. The reader must be able to answer each question from the question text alone.

## Step 0 — Arguments

- `--base` (default `@@BASE_BRANCH@@`). A bare `<base>` that starts with `sprint/` becomes `origin/<base>` (a local `sprint/<name>` can be old). A bare `<base>` that starts with `auto/` becomes `origin/<base>` too (a local `auto/<x>` branch of a worktree can be old). Another `<base>` that `git rev-parse --verify --quiet <base>` does not resolve becomes `origin/<base>`. `--plan` (optional; else the plan named in `--report`, else none).
- `--report`: the `/skill-auto-pipeline` run report, when there is one.
- `--test-review`: the `/test-review` report (default `.plans/.test-review/<branch-with-slashes-as-dashes>.md` when it exists).
- `--out` (default `.plans/.decision-sheets/<branch-with-slashes-as-dashes>.md`). Run `mkdir -p .plans/.decision-sheets` when you use the default.
@@IF MOD_CODEX@@
- `--no-codex`: skip Step 2. `--fix`: fix the VALID Codex findings (Step 2, item 4).
@@IF CODEX_IN_VERIFY@@
- `--codex-report <path>`: the Codex report that `/skill-4-verify` (Step 1) wrote for this branch: `.plans/.code-reviews/<branch-with-slashes-as-dashes>-codex.md`, which each round overwrites, so it holds the last round. Do not run Codex again (Step 2, item 0).
@@END@@
@@END@@

Run every shell command bare: one command per call, no pipes, `&&`, redirection or heredocs. Headless runs auto-deny compound commands. Run the commands in this session, never in a subagent.

@@REPORTING_RULES@@
@@REPORTING_RULES_AFTER_PR@@

## Step 1 — Collect the facts

Read, do not guess. Each number in a question must come from one of these facts. Run each command alone:

- `git merge-base <base> HEAD` → `<mb>`
- `git diff --stat <mb>`
- `git diff <mb>`
- `git status --short` (untracked files are new: read them)
- `git log --format=%s <mb>..HEAD`

Also read: the plan; the `changelog.d/` entry of this branch, if the project has `changelog.d/`; the contract changes (contract source: @@CONTRACT_SOURCE@@); the `## Timeline`, `## Code review`, `## Verification`, `## Open items` and `## Defects in other repos` sections of the pipeline report (each one when it is there; the last one gives the count of the sheet's `Defects in other repos` line, and each open item is an item of Step 3 (except the `browser test incomplete: <item>` lines: they are the one Needs you item of the Browser test line, not one item each; and except the `browser test not retested: <finding> (<reason>)` lines: each one is the item of its browser-test finding, so give that finding one item that names the reason, not a second item)); the `## Finish` section of the pipeline report, when there is one; the `## Summary for the PR` section of the test-review report, if there is one.

Also read `.claude/decision-policy.md` (the kinds of Step 3), the plan's `## Decisions taken for the owner` section, the Timeline entries whose text starts with `policy: ` (after the time prefix of the entry), the text of each ticket of the plan's `- **Tickets**:` line (`gh issue view <n>`, with `--repo <owner>/<repo>` when the line names the ticket as `<owner>/<repo>#<n>`, for `ticket against plan`; a ticket that cannot be read is a `no rule` Needs you item "ticket <ref> could not be read", never an agreement), the `needs you: ` and `policy: ` Timeline entries, the `## Questions` section of the pipeline report, and the open questions in its `## Tests` and `## Verification` sections, the `## Code review` section of the pipeline report (an escalated round, an oscillation, "Stop at once", for `oscillating loop`), its **Security: needs validation** block (each item is an `access or security` item), the decisions on the plan's `@@PLAN_CONTEXT@@` line "Decisions taken for this plan", and the old sheet: the sheet in the PR body when a PR is open for this branch (`gh pr view --json body`), else the `--out` file when it exists. When a PR is open, its body wins over the file: the owner ticks and unticks on GitHub. In the PR body, the sheet is in two marked parts (`skill-5-ship` Step 5): read every part between a `<!-- decision-sheet:start` marker and the next `<!-- decision-sheet:end -->` marker. The old sheet tells which Decided by policy lines the owner unticked (Step 5).
@@IF HAS_BROWSER_TEST@@

@@IF HAS_TICKETS@@
Browser test: read the plan's **Browser test** section, the `## Browser test` section of the pipeline report, and the PR body's links line and `### Done when` section when the PR is open (`gh pr view --json body`). Count the tickets of the plan and the tickets whose evidence comment has pictures, and the `incomplete: <k> items not tested` line when there is one. These counts are the sheet's "Browser test" line, and they must match the PR body.
@@END@@
@@IFNOT HAS_TICKETS@@
Browser test: read the plan's **Browser test** section, the `## Browser test` section of the pipeline report, and the PR body's links line and `### Done when` section when the PR is open (`gh pr view --json body`). Note whether the test ran, its rounds, its report page link and its open findings, and the `incomplete: <k> items not tested` line when there is one. These facts are the sheet's "Browser test" line, and they must match the PR body.
@@END@@
@@END@@

@@IF MOD_CODEX@@
## Step 2 — Codex review (optional, never blocking)

Skip it with `--no-codex`. Otherwise:

@@IF CODEX_IN_VERIFY@@
0. **Verify already ran Codex** (`--codex-report <path>`, and the file exists and is not empty): do not run Codex again. Verify checked and fixed its findings; take their status from the verify findings (the `F<n> … (codex)` lines in the `## Code review` section of the pipeline report). A deferred one is a `deferred finding` item (Step 3), as any deferred verify finding. The report's "Present but not planned" list feeds Step 3 (code that the plan does not name is a place where the plan and the code do not match, so the policy table gives it its kind). Write the sheet's Codex line as `✅ Codex: ran in verify, <n> fixed, <n> open`. Then go to Step 3.
@@END@@
1. Find the CLI: `command -v codex`, else `test -x ~/.local/bin/codex` (the Bash tool does not load `~/.zshrc`). Use the one you found as `<codex>`. Write the path exactly as `codex` or `~/.local/bin/codex` (with the `~`, not the expanded home folder): the allow rules match that text. Then run `<codex> login status`. Missing or not logged in → **Codex OFF** ("Codex not available"). A command that the session refuses ("requires approval") is not a missing CLI. Record it as `permission denied: <command>`, so that the allow rule is easy to fix.
2. Run it (background Bash, 10-minute timeout) with the repo's Codex skill as it is:
   ```bash
   <codex> exec --sandbox read-only -o "<out-dir>/<branch>-codex.md" "Use the validate-implementation skill from this repository (.codex/skills/validate-implementation/SKILL.md) and follow it exactly. Base: <base>. Plan: <plan or none>. Read the skill file first. Your final message must be only the report." </dev/null
   ```
   Keep `</dev/null` (without it, `codex exec` waits for input forever). A non-zero exit, a timeout, an empty `-o` file, or output that mentions a quota, a usage limit, a rate limit or billing → **Codex OFF** with that reason in a few words (`quota: usage limit until 14:00`).
3. **Codex OFF never fails this skill.** Record the reason and continue.
4. Codex ON: check each finding against the code as `/apply-validation` does (VALID / PARTIALLY VALID / INVALID with evidence). With `--fix`, fix the VALID findings (max 1 round), then run the scoped tests and lint for the touched files again (AGENTS.md, Commands; a missing command is "not available yet"). A fixed finding is not a question: it is listed on the Codex line with its `file:line`, so the reviewer sees it without a checkbox. Name the files your fixes touched at the end of your output for this skill (the caller reads it; when the pipeline follows this file, continue with its next item), and say whether their scoped tests and lint passed. A VALID finding that you did not fix becomes a `deferred finding` item (Step 3). Its "Present but not planned" list feeds Step 3 (code that the plan does not name is a place where the plan and the code do not match, so the policy table gives it its kind). With `--fix`, never fix a VALID finding whose cause is in another repo: write it under `## Defects in other repos` of the report (when `--report` is given) as `.claude/skills/skill-auto-pipeline/defects.md` says, else list it on the `Defects in other repos` line (Step 5).
@@END@@

## Step 3: Sort the items by the policy

**The plan is already decided.** The owner approved it before the run. A choice that the plan answers is a ticked note, not a question, unless an earlier row of the policy table matches it (for example `ticket against plan`).

**Do not ask about other teams or apps that consume a contract change.** Put each contract change (a new or changed status code, field, route, event or payload) on the `Contract changes` line in "Checked by machines" (Step 5).

Collect the items from the facts: each change of behavior for existing users, each breaking change for a customer, each production impact (read each migration statement), each access change, each Timeline choice where the plan was silent, each merge side the run picked, each `policy: ` Timeline line (not `policy: file missing`, which is a note on the "Checked by machines" block), each `needs you: ` Timeline line and each question under `## Questions`, `## Tests` or `## Verification` of the report, each open finding (verify, test review, Codex, browser test), each place where a ticket's text and the plan say different things, each oscillation in the `## Code review` section, and each bullet of the plan's `## Decisions taken for the owner` section. A bullet that ends with `Decided by policy: <kind>.` is not a separate item: it is the item of its `policy: ` Timeline line, with that kind. Then give each item its kind: the first row of the table in `.claude/decision-policy.md` that matches. A defect of another repo is not an item (it is on the `Defects in other repos` line). When `.claude/decision-policy.md` is missing, every item except a `Decided in the plan` note is a Needs you item (the safe default), and the "Checked by machines" block gets the line `⏭ Decision policy: file missing; run /bootstrap-project --upgrade`. When the sheet is built again and the plan or the report cannot be read now, keep each old-sheet item whose source is missing as it was, with its tick.

- A kind with the section **Needs you** → a Needs you item (Step 5). Order them by risk, highest first.
- A kind with the section **Decided by policy** → a ticked Decided by policy item (Step 5), with the rule of its row and the state of its action.
- A bullet of `## Decisions taken for the owner` (not one that ends with `Decided by policy: <kind>.`), a decision of the `@@PLAN_CONTEXT@@` line "Decisions taken for this plan", and a change that the plan names, → a ticked `Decided in the plan: <choice>` item, one line each (the bullet's bold title, or its first sentence). More than 5 such notes → put them into one `<details><summary>Decided in the plan: <n> notes</summary>` block, with a blank line before and after the list.
- One item per question title: a title that two Timeline lines name (for example after a resume) gives one item.
- A plan line that ends with `Decided by the owner.` (written by a follow-up turn, `.claude/skills/skill-5-ship/follow-ups.md`) replaces the item of the same title (a Decided by policy item, or a Needs you item from a `needs you:` line or `## Questions`): it is a `Decided in the plan` note.
- A `product choice` with no ticket on the plan's `- **Tickets**:` line, or with no PO: the sheet item is the record; it ends with `action: done (no ticket or no PO; this sheet is the record)`.
- A `release coupling` with no ticket on the plan's `- **Tickets**:` line: the sheet item ends with `action: done (no ticket; the release rule is under ## After merge)`.

**More than 5 Needs you items → the PR is too big for a two-minute read.** Keep all of them (to hide one is worse), and set the status to 🔴 with "split suggested". Decided by policy items do not count.

### How to write a Needs you item

Use the owner's question format, in ASD-STE100 (short sentences, active voice, plain words; the technical term in parentheses after the plain words):

- **First the overview table, once**, after the path list and a blank line: `| # | Question, in short | Option A (what the PR does now) | Option B |`, then `| --- | --- | --- | --- |`, then one row per item in item order. Each cell is one short sentence (at most about 15 words, no line break); write a `|` in a cell as `\|`. The owner decides from this table; the folds are only for a question that is not clear.
- **Then the answer line, once**, after a blank line: "✔ Tick a box = keep option A. Nothing else to do. ✘ Option B = write the number and B in the plan chat (💬), for example `1B`. The follow-up changes the code and pushes. Then tick the box." (as in the Step 5 shape).
- The checkbox line: `- [ ] <n>. <Kind>: <short title, at most about 10 words>. Keep it?`. A tick means "yes, keep option A". The details go into the fold, never into the checkbox line.
- Under it, only the fold: a blank line, then the line `<details><summary>Why, with an example</summary>`, a blank line, then the parts in this order, each a paragraph of its own (a blank line between parts), every line indented 2 spaces (GitHub joins lines with no blank line into one paragraph, and shows a 6-space indent after a blank line as a code block): `**The facts.**` 2 to 4 short sentences, what changed and why a person must decide; `**Example, step by step:**` a numbered list with a real role and real values (@@QUESTION_ACTOR@@), **before → after**; `**The options:**` a list of two bullets, `- **A: <name> (recommended).** <what happens at each step of the example; this is what the run built>` and `- **B: <name>.** <the same for the other choice>`; `**Why A:**` a list of 2 or 3 short bullets; then the evidence (`(src/…/items.service.ts:88)`); a blank line, then the line `</details>`. Keep each sentence short and each paragraph at most 3 lines: no wall of text.
- One example for both options. A number that you could not get from the facts stays out: write `row count in production: unknown`, not a guess.
- Never start an indented line with `- [ ]` or `- [x]`: the CI check reads only the checkbox lines.

### How to write a Decided by policy item

- One ticked line: `- [x] <n>. <Kind>: <what, in plain words>. Rule: <the action of its row, short>. <link, or action: done (<what>), or action: open (<what>)>`.
- A `Decided in the plan` item has no rule part: `- [x] <n>. Decided in the plan: <choice>.`
- Add the evidence when there is one (`F3`, `src/…:40`, the Timeline time).

## Step 4: Status

Only the Needs you items count:

- 🟢 no Needs you item, and every check ran;
- 🟡 no Needs you item, and a check was OFF or skipped;
- 🔴 one or more Needs you items (and "split suggested" with more than 5), or a Decided by policy line that the owner unticked (Step 5).

The `Status:` line says the result and the goal in plain words, so the owner sees at once what is left: `Status: 🔴 <n> question(s), then merge` (add `(split suggested)` with more than 5), `Status: 🔴 <n> line(s) that you unticked, then merge` (no Needs you item, an unticked policy line), `Status: 🟢 nothing to answer, ready to merge`, `Status: 🟡 nothing to answer, ready to merge (<check> did not run)`.

Under it, after a blank line, the **path to merge**: the line `Your path to merge:`, then a numbered list (never a checkbox: the CI check counts each box) with only the steps that are left:

1. With Needs you items: `Answer the <n> question(s) below. A tick keeps option A (the recommended one).` With an unticked policy line: `Say why in the plan chat (💬) for each line that you unticked (in Checks and details).`
2. With 1.: `The "Decision Sheet" check turns green by itself after your last tick.`
3. `Merge. Then do the steps in the "After merge" box below.` (`skill-5-ship` Step 5 writes the step count here and the steps into the box.)

With nothing left, the list has one step, `Merge. Then do the steps in the "After merge" box below.`, and an optional step before it: `Optional: open the report page and look at the pictures.` when the PR body has a report page.

## Step 5: Write the sheet

Write the sheet with the Write tool to `<out>.tmp` (the `--out` path with `.tmp` added), in exactly this shape. Then run `node .claude/scripts/run-report.mjs sheet --from <out>.tmp --out <out>`, with `--report <path>` when you have one. It checks the markers and the two headings and renames the file to `--out` in one step, so a compaction never leaves a half or an empty sheet. When `<out>.tmp` is there from an earlier try, read it first (the Write tool writes over a file only after a read). When the `--out` path holds `|`, `'`, a backtick or `$` (the command refuses such a value), write `--out` itself with the Write tool, as before, and with a `--report` path write `decision sheet: written — <file name>` with `run-report.mjs timeline` (the pipeline sheet check needs that line), with each `|`, `'`, backtick and `$` of the file name written as `_` (the command refuses them in a line too). Exit 2 with `renamed … but the Timeline line failed`: the sheet is in place; write `decision sheet: written — <file name>` with `run-report.mjs timeline`. Any other exit 2: read the reason, write `<out>.tmp` again and run the command again; when the second try fails with the same reason (for example a path or a symlink refusal), stop and report that reason: the sheet failed, and the caller never uses the old `--out` file as the new sheet. Apart from that fallback, never write `--out` itself.

The markers and the checkbox format are a contract: the "Decision Sheet" CI check and the follow-up turns read them.

```markdown
<!-- decision-sheet:start v1 -->
## Needs you
Status: 🔴 1 question, then merge

Your path to merge:
1. Answer the 1 question below. A tick keeps option A (the recommended one).
2. The "Decision Sheet" check turns green by itself after your last tick.
3. Merge. Then do the steps in the "After merge" box below.

| # | Question, in short | Option A (what the PR does now) | Option B |
| --- | --- | --- | --- |
| 1 | The run drops the column `invoices.legacy_total` | Drop it; no code reads it since March | Keep the column one more release |

✔ Tick a box = keep option A. Nothing else to do. ✘ Option B = write the number and B in the plan chat (💬), for example `1B`. The follow-up changes the code and pushes. Then tick the box.

- [ ] 1. Production data: drop the column `invoices.legacy_total`. Keep it?

  <details><summary>Why, with an example</summary>

  **The facts.** <2 to 4 short sentences>

  **Example, step by step:**
  1. <actor and real values>
  2. <the event the decision affects, before → after>

  **The options:**
  - **A: <name> (recommended).** <what happens at each step; this is what the run built>
  - **B: <name>.** <what happens at each step>

  **Why A:**
  - <short reason>
  - <short reason>

  (src/…:88)

  </details>

## Decided by policy
- [x] 2. Decided in the plan: <choice>.
- [x] 3. Deferred finding F3 (src/…:40): <gist>. Rule: fix it in one more round. action: open (fix in one more round)
- [x] 4. Product choice: <what>. Rule: ship A, ask the PO in a sub-issue of the ticket. action: open (sub-issue of #<n>)

Untick a line that you do not agree with, and say why in the plan chat (💬).

## Checked by machines
✅ Local gates: <each check that ran, with its counts>
✅ Verify: <n> findings fixed, <n> open
✅ Test review: <the first two lines of its `## Summary for the PR`>
ℹ️ Contract changes: <one short item per change, or "none">
ℹ️ Defects in other repos: <n> (the PR body lists their tickets), or "none"
✅ Finish: <n> deferred findings fixed, <n> PO questions, <n> issues, base <merged n commits | up to date> (or `⏭ Finish: not run yet`)
@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
✅ Browser test: <k> of <n> tickets have before/after pictures; report page <link>
@@END@@
@@IFNOT HAS_TICKETS@@
✅ Browser test: <rounds>, <n> findings fixed, <n> open; report page <link>
@@END@@
@@END@@
@@IF MOD_CODEX@@
⏭ Codex: skipped (<reason>).
@@IF CODEX_IN_VERIFY@@
(or, when Codex ran: `✅ Codex: <n> findings fixed (<file:line> — <one-line gist>, …), <n> open`, or `✅ Codex: ran in verify, <n> fixed, <n> open`)
@@END@@
@@IFNOT CODEX_IN_VERIFY@@
(or, when Codex ran: `✅ Codex: <n> findings fixed (<file:line> — <one-line gist>, …), <n> open`)
@@END@@
@@END@@
<!-- decision-sheet:end -->
```

- In a fast run (the pipeline report has `- **Lane**: fast`): write `⏭ Test review: not run (fast run)` and `⏭ Finish: not run (fast run)`.
@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
  The "Browser test" line says `After pictures` in place of `before/after pictures`.
@@END@@
@@END@@
  The "Defects in other repos" line says `<n> (listed under Findings, no ticket: fast run)`, or "none".
  A `deferred finding` or `older defect` item of a `deferred (pre-existing)` finding gets the action `open (fast run: listed under Findings, no finish step)` in place of the action of its policy row: the finish step does not run, and a fast run opens no new ticket. Compute the status as usual: a ⏭ line can make it 🟡 with no Needs you item.
- No Needs you item → put `Needs you: none.` in place of its list, and keep the rest. No Decided by policy item → put `Nothing decided by policy.` in place of its list. The CI check passes when every box is ticked.
- Each "Checked by machines" line states what really ran. A check that did not run is ⏭ with the reason, never ✅.
- A policy item whose action the finish step did ends with the link from `## Finish` (`action: done (<url>)`), or, for a `backend gap` or `older defect` item, the ticket URL of the report's `D<n>` line that ends with `(item: <the item text>)`, and a finding that Part 1 fixed is a ticked policy item with its commit; a `needs you (<reason>)` line is a Needs you item.
@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
- The "Browser test" line is ✅ only when every ticket has pictures, the PR body links each ticket's evidence comment, and the report's `## Browser test` section has no `incomplete: <k> items not tested` line (the finish line `- browser: needs you (…)` of `## Finish` is its own Needs you item, not a second one of this line; when `## Finish` has the line `- browser: tested on the merged tree (no item not tested)`, the finish rerun tested those items, so the `incomplete` line no longer counts). Otherwise it is 🔴 with the real count ("4 of 6 tickets have pictures"): open findings are a `deferred finding` item; a test that did not run, items not tested (an `incomplete` line), or tickets without pictures, are a `no rule` Needs you item. When the plan says `None — <reason>`, write `⏭ Browser test: none — <reason>`.
@@END@@
@@IFNOT HAS_TICKETS@@
- The "Browser test" line is ✅ only when the test ran, has no open finding, the PR body links its report page, and the report's `## Browser test` section has no `incomplete: <k> items not tested` line (the finish line `- browser: needs you (…)` of `## Finish` is its own Needs you item, not a second one of this line; when `## Finish` has the line `- browser: tested on the merged tree (no item not tested)`, the finish rerun tested those items, so the `incomplete` line no longer counts). A required test that did not run, items not tested, or open findings, make it 🔴 with the real counts: open findings are a `deferred finding` item; a test that did not run, or items not tested (an `incomplete` line), is a `no rule` Needs you item, with the real count. When the plan says `None — <reason>`, write `⏭ Browser test: none — <reason>`.
@@END@@
@@END@@
- Numbers start at 1 each time you build the sheet again, and run across both sections (Needs you first). A rebuild and a follow-up turn match boxes by their text, not their number.
- When the old sheet (Step 1) has an unticked Decided by policy line of the same kind and the same subject (the text before "Rule:"), keep the new line unticked, also when its action text changed: the owner said "no".

Then tell the owner in 3 lines: the status, the number of Needs you items and of Decided by policy items, and the path.

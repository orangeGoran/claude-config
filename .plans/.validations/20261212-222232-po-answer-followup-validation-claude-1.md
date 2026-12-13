**Validation round:** 1

## Plan validation: 20261212-222232-po-answer-followup.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Edge cases / shell quoting] The question text goes unescaped into two double-quoted shell arguments. It lands in the conductor's `dash send <project> --new "…Question: <text> <question>…"` and then in the lead's `gh issue create --title "PO follow-up <id>: <text>"`. Today the text is the `**What:**` line of a member comment (`parseQuestion()` in apps/dashboard/features/checklist/questions.mjs:35-57, kept as Markdown and cut to 300 characters). Step 3 removes only URLs and secrets (`redact`). A run that writes a Markdown question such as ``Default of the `sort` param.`` puts backticks inside double quotes. A `"` or a `$(` does the same kind of damage. In the conductor's Bash call, backticks run as command substitution, a `"` ends the argument early, and a headless permission check can refuse the command. So a common question text can break the follow-up, or run a command that nobody wrote — apps/dashboard/features/watcher/watcher.mjs:109 (today's cleaning), plan D4, Steps 3 and 5 — Fix: in step 3, also remove or replace the shell-active characters (`` ` ``, `$`, `"`, `\`) in `e.text`, for example replace `"` with `'` and drop backticks. Add the rule to D2. Add a unit or watcher test with a text that holds a backtick and a `"`. Or tell the conductor in the intro rule to drop these characters; a cleaned text in code is safer and keeps D3's reason ("code decides it, not the model").

### Non-blocking concerns
- [Breaking changes / overlap] 4b adds new watcher tests in `watcher-questions.test.mjs` ("Sub-issue read, baseline and one event", "No sub-issues on this GitHub (404)", 4b Tests). Each of them makes `po-answer` events. If one of them checks the full event with `deepEqual`, the two new fields break it. This plan updates only "the first test". I cannot check this before 4b merges — Suggestion: in step 4, run `grep -n "po-answer\|poEvents" apps/dashboard/features/watcher/watcher-questions.test.mjs` on the tree after 4b and update every exact event check, not only the first one.
- [Docs] docs/plans-dashboard.md:747 ends with "A click on the notification opens the checklist of the group in the Sprint view, with the "Questions" fold open". That is already out of date: the notification opens `answer.url` (watcher.mjs:112), and the checklist has no Questions box (docs:705). Step 7 rewrites the sentence before it — Suggestion: fix this sentence in the same edit, so the paragraph describes the current state.
- [Tests] The long-value test (conductor-pure-conductor.test.mjs:70-83) builds its events from fixed keys and has no `kind`, `shipped`, `choice`, `ticket` or `by`. Added as written, a `po-answer` entry never reaches the `PO no` branch, which is the only branch that adds a 200-character `id`. I measured the worst case by hand: a long `id` with short `choice`/`shipped` stays at about 1110 characters, so the 1200 limit holds — Suggestion: make the long `po-answer` case set `kind: 'check-after-push'`, `shipped: 'A'`, `choice: 'B'` and the long `id`, so the test covers the longest line.
- [Scope / global rule] D6 sends each follow-up ticket into the existing "plan it when the sprints allow" rule. The global rule says a follow-up ticket that a lead creates is not planned by default. The plan explains the exception (it is a PO product decision), and the parent plan says only "a "no" becomes a follow-up ticket" (.plans/20261123-100855-orchestrator-parent.md:113). No open decision is taken, but this choice spends usage automatically — Suggestion: name this in the run report's decision sheet so the owner sees it.
- [Context] D1 says the split "goes as nested items under 4c". The parent plan already has these items (.plans/20261123-100855-orchestrator-parent.md:103-106, uncommitted in the main checkout). No step and no Affected-files row writes them — Suggestion: say in D1 that the split is already written, so the run does not edit the parent plan again.
- [Wording] The Hard rules line says "The conductor gets the new intro only in a new session (the existing "changed intro sent to a running session" of 3e sends it)". The two halves contradict each other; routes.mjs:117 shows that a changed intro goes to the running session — Suggestion: write "a running conductor gets the changed intro at its next delivery".
- [Simplification] Step 3 computes `textOf(e.id)`, but after step 1 `e.text` already holds `q.text` from the same `items` — Suggestion: clean `e.text` itself; this does the same thing and needs one lookup less.

### Edge cases the plan should address
- The PO changes the answer from B to C (a question with three options). The note key `follow-up: <id> <C>` is new, so a second ticket comes while the B ticket is still open. Say whether that is wanted, or send the C answer to the owner, as D4 does for a confirm that follows a follow-up note.
- GitHub search lag: an issue made seconds ago can be missing from `gh issue list --search`. The `(asked lead)` note covers a repeated delivery. A conductor that is new after a crash between `send` and `note`, or a note that was lost, can still ask twice. One sentence in D4 is enough, because the lead's title search is the second guard.
- A plan's project with no GitHub repo (`repoOf(issuesUrl)` is null, routes.mjs:219-220): the lead has no `gh issue create` allow rule. The intro rule should send this case into the owner message.
- A question text with backticks, quotes or `$`: see the blocking item.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`answerEvents()` questions.mjs:231, the `po-answer` case conductor.mjs:145, `prUpdateText` :165, the tickets-created intro line :330, `leadArgs()` routes.mjs:226-233, step 2b watcher.mjs:97-112, `Bash(gh issue list*)` .claude/settings.json:31)
- [x] Reference implementation mirrored, deviations justified (the exported `poAnswerNote()` is named and has a reason)
- [ ] Breaking changes for changed symbols listed (consumer search done; the 4b watcher tests can only be checked after 4b merges)
- [x] Wiring & registration matches the code (`answerEvents`, `redact` are in `WATCHER_NEEDS`, watcher.mjs:1 and :17)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint is added or changed)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (see the docs:747 suggestion)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` settings.json:38, `Bash(grep *)` :25, `Bash(node .claude/scripts/changelog-validate.mjs*)` :49; no test runner outside the test line)

```
Update the plan at .plans/20261212-222232-po-answer-followup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 3 (and D2), also clean the shell-active characters out of the event `text` (drop backticks, `$` and `\`; replace `"` with `'`). The text goes into the conductor's double-quoted `dash send … "…"` and into the lead's `gh issue create --title "…"`. A Markdown question such as "Default of `sort`." would otherwise run command substitution or break the quoting. Add a test with a text that holds a backtick and a `"`. (evidence: apps/dashboard/features/watcher/watcher.mjs:109; apps/dashboard/features/checklist/questions.mjs:35-57; plan D4)

SHOULD FIX:
1. In step 4, update every exact `po-answer` event check in watcher-questions.test.mjs as 4b leaves it (grep `po-answer` and `poEvents` after 4b merges), not only the first test. (evidence: 4b Tests "Sub-issue read, baseline and one event")
2. In step 7, also fix the out-of-date sentence "A click on the notification opens the checklist … with the "Questions" fold open". (evidence: docs/plans-dashboard.md:747; watcher.mjs:112)
3. Make the long-value `po-answer` case set kind check-after-push, shipped A, choice B and a long id, so it covers the longest branch. (evidence: apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:76-78)
4. In D1, say that the split is already written in the parent plan, so the run does not edit it again. (evidence: .plans/20261123-100855-orchestrator-parent.md:103-106)
5. Fix the Hard rules sentence about the intro: a running conductor gets the changed intro at its next delivery. (evidence: apps/dashboard/features/conductor/routes.mjs:117)

ADD THESE EDGE CASES:
- The PO changes the answer from B to C: a second follow-up ticket, or an owner message?
- GitHub search lag: a new issue can be missing from the title search; the "(asked lead)" note is the main guard.
- A plan's project with no GitHub repo: no gh issue create allow rule; send it to the owner message.

Do not change anything the validation did not flag.
```

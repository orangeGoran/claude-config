**Validation round:** 1

## Plan validation: 20261223-150046-epic-data.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Discrepancies] Open tickets can be in no list at all — plan rule 11 (line 80) and step 8 (`hasParent`, line 174) leave out of `loose` every issue that has a parent, but rule 2 and rule 3 say that a closed parent, a sprint tracking issue and a parent outside the group repos are no epic — an open ticket below such a parent is then in no epic and not in "tickets with no epic". The parent plan asks for "the open tickets with no epic" (`.plans/20261223-143554-global-conductor-parent.md:65`) and says that a person can link a ticket to a sprint issue by hand (line 52) — the owner gets a list that looks complete and is not — save the parent's key (from the issue list) in place of `hasParent`; a ticket is in `loose` when it is in no shown epic, except when its parent is an open parent that is still in `unread`. Add a test for a closed parent, a sprint issue parent and a parent in a repo outside the groups.
- [Edge cases] One repo with a permanent HTTP 403 stops the data of all later repos — step 8 (line 180) stops the whole refresh at each output with `HTTP 403`, and the repos are read in a fixed order — GitHub also answers 403 for a missing permission, not only for a rate limit. If `example/acme-web` always gives 403 for this account, no refresh ever reads `example/acme-api` or any sub-issue — stop only for `rate limit` in the text (primary and secondary) or `HTTP 429`; treat any other 403 as a failed read of that one repo (rule 12). Add a test: 403 without a rate-limit text on repo 1, repo 2 is still read.
- [Discrepancies] A plan that waits for the PO before it starts gets a wrong reason — rule 6 (lines 71 and 75) uses the open blocking PO question only for the step `needs-you`. A plan with an open `<slug>-blocking-q<n>` question has no run, so its step is `planned` (`apps/dashboard/core/groups.mjs:119-132`), and its reason becomes `not started`, or `starts at the next watcher check` from `slotReason()` when its `Waits for:` lines are met (`apps/dashboard/page/js/slot-wait.js:56`). The watcher does not start such a plan (`apps/dashboard/features/watcher/watcher.mjs:408`) — this contradicts parent decision (e): the reason names that it "waits for the PO" (parent plan line 43) — in rule 6 and in `planState()`, for the steps `planned` and `waiting` and for a plan in the launch line, give `waits for the PO` first when `po` is true (after `held by you`). Add a test case for a plan with no run and an open blocking question.

### Non-blocking concerns
- [Contracts] Step 7 names the output fields of the issue `--jq` filter (`total`, `completed`, `parent`, `pr`) but not the GitHub fields. The names (`sub_issues_summary`, `parent_issue_url`) are only in the parent plan (line 53), and no code of the repo uses them. A wrong name gives null, so no epic, with no error, and the plan says that no test proves the filter — write the full filter in step 7, and make a row with no number in `total` a failed read. Not verified here: a read-only `gh api` call of one page proves the names.
- [Contracts] Step 13 does not say what the first line is when `at` is null because one repo never had a good read (`at` is null "when a repo has none", line 105). The text could say `not read yet` while other repos have epics. The `off` line has the same problem when the cache file has data from another dashboard — say that `not read yet` shows only when no repo has a good read, and print the epics in every other case.
- [Contracts] The key case is not stated in step 8. `listSubIssues()` gives `repo` as GitHub writes it (`apps/dashboard/routes/gh-lists.mjs:197`), and the ticket keys of `planRows()` are lower case (`apps/dashboard/core/groups.mjs:59`). A raw key finds no plan, so a ticket shows `no plan yet` — build each key with `ticketKey({ repo, number })`, and test a repo with upper-case letters.
- [Contracts] The order of the `tickets` of an epic is not stated. The Goal example puts `example/acme-api#60` after `#102` and before `#103`, so it is the order of the states, not of the keys, and a test wants the exact text — add the order (state order, then key).
- [Discrepancies] The state column of the example is 16 characters wide, and `closed, not done` is exactly 16 characters, so it joins the key — use two spaces after the longest word, and change the example.
- [Discrepancies] Rule 4 uses `workRows()` only for `done`; rule 5 says "one of its open plans". An open parent plan next to a normal plan can then set the state or the reason — say that rule 5 uses `workRows()` too.
- [Restart after dashboard changes / trust rule] `apps/dashboard/AGENTS.md:53` trusts a GitHub marker only from OWNER, MEMBER or COLLABORATOR, as `readTicket()` does (`gh-lists.mjs:238`). `skipKind()` takes a marker or a title from anybody, so a stranger can hide an own issue in a public repo. The feature acts on nothing, so the risk is low — check `author_association` for the marker, or write the deviation and its reason.
- [Commands] The root `AGENTS.md` table has a row for `dash.mjs ledger <group>`; the plan adds a command that the owner runs by hand and no row — add one row to the Affected files and to step 16. The allow rule `Bash(node apps/dashboard/dash.mjs *)` exists already (`.claude/settings.json:55`).
- [Steps] Steps 3, 5, 8 and 11 are longer than 2 to 5 minutes. They are clear, so this is only a note.
- [Estimates] The numbers of "The GitHub calls of one refresh" name the kind of the calls, but not the command. Not verified here.

### Edge cases the plan should address
- A ticket of an epic is itself an epic (a nested epic) — it shows as `no plan yet` in the upper epic while its own tickets run. Say which state it gets, or give it a note.
- An epic whose tickets are all `dropped` — the text says `0 of 0 done`. Say if it shows.
- The PR list is empty just after a restart — `prsFor()` gives `{}` until the first read ends (`gh-lists.mjs:85-89`), so a plan with an open PR can show as `not started` in the first answer. Say this in the guide, or give a note.
- A dashboard without the watcher lock has no PO question cache (`gh-lists.mjs:302`), so `waits for the PO` shows as `waits for you` there. Say it in the guide.
- A PO question with the state `unclear` (`questions.mjs:194`) — say if it counts as open for `po`.
- An issue closes between two list pages — with page numbers, one issue moves to the page before and is missed. When it is a parent, step 8 removes its `subs` and the epic is gone for 10 minutes. Remove `subs` only after a second good list without the parent.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `listSubIssues` has two callers, `readTicket()` and `conductorAskPo`)
- [x] Wiring & registration matches the code (all keys of `EPICS_NEEDS` are in `CTX`; `KNOWN_USES` pairs match the planned imports)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success and the 500 answer; the endpoint has no input, no login and no 404 case
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected (the GitHub field names of the issue filter are missing)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`; no deny rule matches)
- [x] Release note step present

```
Update the plan at .plans/20261223-150046-epic-data.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rule 11, step 5, step 7: save the parent's key in place of hasParent. A ticket is in `loose` when it is in no shown epic, except when its parent is an open parent that is still in `unread`. Add tests for a closed parent, a sprint issue parent and a parent outside the group repos. (evidence: .plans/20261223-143554-global-conductor-parent.md:52 and :65, plan lines 80 and 174)
2. Step 8: stop the whole refresh only for a rate-limit text or HTTP 429. Treat any other HTTP 403 as a failed read of that one repo or parent. Add a test in which repo 1 gives a plain 403 and repo 2 is still read. (evidence: plan line 180)
3. Rule 6 and step 3: give `waits for the PO` when an open blocking PO question names the plan, also for the steps planned and waiting and for a plan in the launch line (after `held by you`). Add a test for a plan with no run. (evidence: .plans/20261223-143554-global-conductor-parent.md:43, apps/dashboard/page/js/slot-wait.js:56, apps/dashboard/features/watcher/watcher.mjs:408)

SHOULD FIX:
1. Write the full --jq filter of listOpenIssues() with the GitHub field names, and make a row with no number in `total` a failed read. (evidence: .plans/20261223-143554-global-conductor-parent.md:53)
2. Say that `not read yet` shows only when no repo has a good read, and that the epics print in every other case, also with DASH_EPICS_MS=0. (evidence: plan lines 105 and 191)
3. Build each ticket key in lower case with ticketKey(), and test a repo name with upper-case letters. (evidence: apps/dashboard/routes/gh-lists.mjs:197, apps/dashboard/core/groups.mjs:59)
4. State the order of the tickets of an epic: the state order of the example, then the key. (evidence: plan lines 21 to 25)
5. Make the state column wider than `closed, not done` (16 characters). (evidence: plan lines 21 and 193)
6. Use workRows() in rule 5 too. (evidence: apps/dashboard/core/groups.mjs:189)
7. Check author_association for the marker in skipKind(), or write the deviation with its reason. (evidence: apps/dashboard/AGENTS.md:53)
8. Add a row for `dash.mjs epics` to the command table of the root AGENTS.md. (evidence: AGENTS.md, "Read a group's checklist from the CLI")

ADD THESE EDGE CASES:
- A ticket of an epic that is itself an epic
- An epic whose tickets are all dropped
- The empty PR list just after a restart
- A dashboard without the watcher lock has no PO question cache
- A PO question with the state `unclear`
- A parent that is missed because an issue closed between two list pages

Do not change anything the validation did not flag.
```

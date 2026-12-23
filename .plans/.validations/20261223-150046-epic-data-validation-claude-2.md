**Validation round:** 2

## Plan validation: 20261223-150046-epic-data.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Edge cases] A ticket of a shown epic can be in "tickets with no epic", with a false note — rule 11 (plan line 81) puts each open issue that is in no epic *of the answer* into `loose`, and the note says `its parent <key> is not an open epic`. Rule 12 (line 82) keeps the old sub-issue rows after a failed read, and rule 9 (line 79) shows an epic with fewer rows than `total`. In both cases the issue list already gives the ticket the parent `example/acme-web#100`, `#100` is an epic of the answer, but the ticket is not in its rows. Rule 11 has an exception only for a parent in `unread` (line 83), not for a parent that is a shown epic — the owner reads that the ticket has no epic, and that `#100` is not an open epic; plan 3 uses this list to propose links — leave a ticket out of `loose` when its saved `parent` is an epic of the answer (the `missing` or `error` line of that epic already tells that rows are not there), and add a test: `total` 4, 3 rows, the fourth ticket is open in the list with that parent → `missing: 1` and not in `loose`.

### Non-blocking concerns
- [Discrepancies] Rule 6 (line 69) finds "waits for the PO" only from questions that are posted on GitHub. The watcher holds a plan as long as its file has a bullet under `## Questions for the PO` (`apps/dashboard/features/watcher/watcher.mjs:408`), also before `dash ask-po` posts it and after the PO answered but the bullet is still there. For such a plan with met `Waits for` lines and no go record, `slotReason()` ends with `starts at the next watcher check` (`apps/dashboard/page/js/slot-wait.js:56`), which is not true. A go plan is correct, because `go.held` says `waits for the PO` (`apps/dashboard/features/conductor/routes.mjs:653`) — set `po` also when the file of a plan with no run has such a bullet (`poQuestions` is in `CTX`, `apps/dashboard/server.mjs:522`; add it, or a small function from the caller, to the needs), or name the limit in the guide.
- [Discrepancies] Rule 16 (line 86) says that a plan with an open PR "never" shows as `not started`. `refreshPrList()` sets `at` also after a failed read and keeps an empty list (`apps/dashboard/routes/gh-lists.mjs:80-82`). So after a restart with a failed first PR read, the route does not wait again and the PR is not known — change the sentence, and show the PR read error of that project (`prError` is in the `fullState()` rows, `apps/dashboard/routes/project-state.mjs:40`).
- [Contracts] The `gone: true` mark of step 8 (line 187) has no place in the file shape (line 115) or in the saved issue (line 180). The title, `total` and `parent` of an epic come from the saved issue, so the issue itself must stay for that refresh, not only its `subs` — say that the old issue row stays in `issues` with `gone`, and add the field to the Contracts section. Say also that an epic that really closed shows for one more refresh.
- [Estimates] "The sub-issues of an unchanged parent are as fresh as the list" (line 53) needs `completed` to change when a sub-issue is closed as `not_planned` or `duplicate`. Not verified: no code of the repo reads this field, and this review makes no GitHub call. A read-only call on a parent with such a sub-issue proves it. The mark also stays the same when one sub-issue closes and another one opens again between two refreshes.
- [Discrepancies] Line 53 says that only a new title of a *closed* ticket can be late. That is true only when `epicsView()` takes the title and the open state of a ticket from the issue list when the ticket is in it. Step 5 (lines 171 to 176) does not say this, and a ticket in a repo outside the group repos is in no list — add the rule to step 5 (the list wins over the saved row for title and "open"), with a test. This also repairs the reopened case above.
- [Wiring] `features/epics/epics.mjs` imports `slotWaiting()` and `slotReason()` from `page/js/slot-wait.js`. Today only pages and tests import that file; the closest server example is `routes/page.mjs:5` (`page/js/icons.js`). It works, because the file is pure — name the import path `../../page/js/slot-wait.js` and the reason in the Wiring section or the deviations.
- [Contracts] The `pr` of an item of `plans` (line 113) has no shape. `planRows()` gives `{ number, state, url }` or null (`apps/dashboard/core/groups.mjs:211`), but the `pr` of `moved` is a number — write the shape.
- [Steps] Steps 3, 5, 8 and 11 are longer than 2 to 5 minutes. They are clear, so this is only a note.

### Edge cases the plan should address
- All sub-issues of a parent are unlinked, so `total` is 0 and the issue stays open — "parent" is not defined in step 8, and `subs` go only when the parent is not open. If the reader reads only issues with `total` above 0, the old rows stay and the epic shows until it is closed. Remove the `subs` of an open issue with `total` 0, and add a test.
- The first minutes after a restart of the dashboard with the lock — the PO questions are only in memory and the watcher reads them tick by tick, so rule 17 is true there too for a short time. Say it in the guide.
- GitHub gives more rows than `total` (old `total` after a failed list read, new rows) — `missing` must not go below 0.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `listSubIssues` has two callers, `readTicket()` and `conductorAskPo`; `SUB_JQ` is used only in `routes/gh-lists.mjs`)
- [x] Wiring & registration matches the code (all keys of `EPICS_NEEDS` are in `CTX`; the `KNOWN_USES` pairs match the planned imports)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success, the 500 answer and the 403 of a cross-site request; the endpoint has no input and no 404 case
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected (`gone` and the `pr` of a plan item have no shape)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`; `Bash(node apps/dashboard/dash.mjs *)`, line 55; no deny rule matches)
- [x] Release note step present

Round 1: the three blocking findings of the Claude report and the six of the Codex report are fixed in the plan text. The blocking item above is a case that the new rules 11 and 13 leave open.

```
Update the plan at .plans/20261223-150046-epic-data.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rule 11 and step 5: leave a ticket out of `loose` when its saved `parent` is an epic of the answer, also when the ticket is not in the rows of that epic (a failed or incomplete sub-issue read). Add a test: total 4, 3 rows, the fourth ticket is open in the list with that parent, gives missing 1 and is not in `loose`. (evidence: plan lines 79, 81, 82 and 83)

SHOULD FIX:
1. Rule 6: give `waits for the PO` also for a plan with no run whose file has a bullet under `## Questions for the PO`, or name the limit in the guide. (evidence: apps/dashboard/features/watcher/watcher.mjs:408, apps/dashboard/page/js/slot-wait.js:56)
2. Rule 16: do not say "never". A failed first PR read sets `at` and keeps an empty list. Show the PR read error of that project. (evidence: apps/dashboard/routes/gh-lists.mjs:80, apps/dashboard/routes/project-state.mjs:40)
3. Step 7, step 8 and Contracts: say that the old issue row stays in `issues` with `gone: true` for one refresh, and add the field to the file shape. (evidence: plan lines 115, 180 and 187)
4. Step 5: the issue list wins over the saved sub-issue row for the title and the open state of a ticket. Add a test. (evidence: plan lines 53 and 171)
5. Check with one read-only call that `completed` counts a sub-issue that is closed as not planned, or say that such a close can be up to 6 hours late. (evidence: plan line 53)
6. Name the import of `../../page/js/slot-wait.js` in the Wiring section or the deviations. (evidence: apps/dashboard/routes/page.mjs:5)
7. Write the shape of `pr` in the items of `plans`. (evidence: plan line 113, apps/dashboard/core/groups.mjs:211)

ADD THESE EDGE CASES:
- An open parent whose sub-issues are all unlinked (total 0): remove its `subs`, with a test
- The PO questions are not in memory in the first minutes after a restart
- `missing` never goes below 0

Do not change anything the validation did not flag.
```

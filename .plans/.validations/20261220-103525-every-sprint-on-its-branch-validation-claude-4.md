**Validation round:** 4

## Plan validation: 20261220-103525-every-sprint-on-its-branch.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round 3 edits (diff against `-pre-round-3.md`), checked against the code. No blocking defect found. The findings below are small and do not give wrong or unsafe work.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / step 15] A late `ok === true` answer "closes the dialog (when it is still open)". `#boarddlg` is shared: `openBoardForm()` and `openTrustedForm()` write their own form into the same dialog (`apps/dashboard/features/checklist/panel.js:360-375`, `:384-400`). When a second Esc closed the confirm dialog and the owner then opened Board… or PO logins, `D.open` is true again, and the late answer closes the other form. — Suggestion: close only when the confirm form is still the dialog's content (for example keep the form element and check `form.isConnected` / `D.contains(form)`), not on `D.open` alone. The same check guards the "shows nothing more" rule for a late failure.
- [Accuracy / step 15] The shared `post()` already calls `alert()` when the answer has `output` (`apps/dashboard/page/js/main.js:303`), and `answer()` gives `{ ok: false, output }` for a reply that is not JSON (`main.js:292-298`). So a restart during Confirm shows an alert and then the same text in the dialog. The plan text is correct about the shape, but it does not say that the alert also comes. — Suggestion: name the double message as accepted, or note it in the Browser test; no code change is required.
- [Test / dialog fake] The cancel-listener test builds its fake dialog on Node's `EventTarget`. The plan says the function aborts the `AbortController` "when the dialog closes", but not how it learns of the close. If it listens for the `close` event, the fake's `close()` must dispatch `close`; else the abort never runs in the test and the "not prevented after close" assert fails for the wrong reason. — Suggestion: say in step 15 that the function aborts in a `close` listener of the dialog (registered with the same signal), and in the Tests line that the fake's `close()` sets `open = false` and dispatches `close`.
- [Test / file-edit test] "A separate test edits the sprint file inside the git fake": `writeIfUnchanged()` compares size, `mtimeMs` and `ino` (`apps/dashboard/features/conductor/conductor.mjs:755-758`); a same-size in-place write keeps `ino`, so only `mtimeMs` proves the change. The same fake is then used for the second Confirm, which must not edit again. — Suggestion: the fake edits the file only once (on the push call, which the second Confirm does not make: it takes the `exists` path) and the edit changes the size.
- [Test / conductor-pure-conductor] The existing row `[{ type: 'sprint-confirmed', kind: 'long' }, '... (long sprint: branch sprint/lang-demo)']` (`apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:410`) is the one that changes to the legacy text; the plan's test line names `sprint/demo`. Also line 170 lists `'--kind short|long'` among the intro strings. — Suggestion: name these two existing places, so the run edits them and does not add a duplicate row.
- [Test / sprints.test.mjs] "Replace the tests that assert `KINDS`": `KINDS` stays `['short', 'long']` (Context, line 26 of the plan; `sprints.test.mjs:187`), so that assert stays true. — Suggestion: keep the `KINDS` assert and replace only the `sprintText()` kind asserts (`sprints.test.mjs:214-215`).

Checked and correct (round 3 edits):
- Step 4 `mergeDue()`: `mergeDue(repoState, day)` is `!repoState || repoState.day !== day` (`apps/dashboard/features/sprints/sprints.mjs:109-111`); `mergeTick()` calls it for each active long sprint with no errors (`apps/dashboard/features/sprints/sprint-merge.mjs:436-441`), and only in the dashboard that holds the watcher lock (`routes.mjs:690`), which is the only one that can confirm (`ownsConductors = () => ownsWatcher()`, `apps/dashboard/features/conductor/routes.mjs:32`). `fileWait()` holds a `Base: sprint/<x>` plan until the merge (`sprint-merge.mjs:446-464`). The claim is true.
- Step 6: after the move, `setSprintStatus` has no other use in `routes.mjs` (only lines 15 and 430); `writeIfUnchanged` and `redact` stay in use (lines 383, 471, 477, …).
- Step 11: the event line (`conductor.mjs:198-199`), the propose-sprint line (450), the sprint-branch line (451), the sprints sentence (464) and the "only push" sentence (469) exist as quoted. A legacy event of an old long sprint has a file with `- **Kind**: long`, which the new parse reads as branch, so `dash sprint-branch` accepts it.
- Step 15: `#boarddlg` has `aria-labelledby="boarddlgt"` (`apps/dashboard/page/page.html:95`), and both existing forms use `<h3 id="boarddlgt">`. `checklistOperations` gives `byId`, `esc`, `escA`, `post`, `renderChecklist` and `state` (`main.js:758`).
- Step 17: `sprintPlan(sprint, n)` writes `Base: main` (`conductor-helpers.mjs:585`); an optional third argument keeps every current call unchanged.
- Step 19: the bullet at `.plans/20261129-172836-conductor-parent.md:29` starts as quoted; the 3d-4 item (line 53) is the last 3d item, so 3d-5 follows it.
- Tests: `conductor-sprints-b.test.mjs:137-145` confirms on the second dashboard after the main checks; the new order (second dashboard first, then the main one) is needed because `demo` is the same sprint. In `conductor-sprints-a.test.mjs`, the old `sprint/demo` is not moved by an up-to-date daily merge (origin/main is one empty commit), so the second `demo` Confirm gets `exists`. `withEngines()` and the `setSprintEngines()` test exist (`sprints.test.mjs:219`, `:270`). `goodGit()` answers every `gitRaw` call with code 2 (`routes-sprints.test.mjs:263`), so each fresh-check test must override `ls-remote` and `merge-base`, as the plan says.

### Edge cases the plan should address

- A late good answer while the Board or PO logins form is open in the same `#boarddlg` — it must not close that form.
- A Confirm of a new sprint with the same name before the watcher tick has removed the old sprint's state entry (`sprint-state.json`): `mergeDue()` can then be false for today, and the first daily merge waits until the next day; the plan file wait (`fileWait()`) still starts a merge at once, so the plans are not blocked. No change needed; noted for the docs text.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all are the standard "Test (one file)" row through `check-slot.mjs`)

```
Update the plan at .plans/20261220-103525-every-sprint-on-its-branch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 15, close the dialog on a late ok answer only when the confirm form is still the content of #boarddlg (for example form.isConnected), not when D.open is true: the Board and PO logins forms use the same dialog. Use the same check for "shows nothing more" on a late failure. (evidence: apps/dashboard/features/checklist/panel.js:360-375 and 384-400)
2. In step 15, say that the shared post() also shows an alert for an { ok: false, output } answer, and that this double message is accepted (or name it in the Browser test). (evidence: apps/dashboard/page/js/main.js:292-303)
3. In step 15, say that the function aborts its AbortController in a close listener of the dialog; in the dashboard-page-sprints-a test line, say that the EventTarget fake's close() sets open to false and dispatches close. (evidence: plan step 15 and the Tests line of dashboard-page-sprints-a)
4. In the file-edit test line of routes-sprints.test.mjs, say that the git fake edits the sprint file only once, on the push call, and that the edit changes the file size. (evidence: apps/dashboard/features/conductor/conductor.mjs:755-758)
5. In the conductor-pure-conductor test line, name the existing row that changes (the sprint-confirmed row with kind long, conductor-pure-conductor.test.mjs:410, sprint lang-demo) and the '--kind short|long' entry of the intro list (line 170). (evidence: apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:170, 410)
6. In the first sprints.test.mjs line, keep the KINDS assert (the internal values stay short and long) and replace only the sprintText() kind asserts. (evidence: apps/dashboard/features/sprints/sprints.test.mjs:187, 214-215)

ADD THESE EDGE CASES:
- A late good answer while the Board or PO logins form is open in #boarddlg does not close that form.

Do not change anything the validation did not flag.
```

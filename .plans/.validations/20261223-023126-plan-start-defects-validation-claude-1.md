**Validation round:** 1

## Plan validation: 20261223-023126-plan-start-defects.md

**Verdict:** APPROVE WITH CHANGES

The diagnosis is right: none of the three tickets is fixed on `sprint/night-1223` (`26987a12`). `pushCheck()` tests only `cat-file -e` (`apps/dashboard/features/watcher/watcher.mjs:383-384`), and `startFromLine()` checks no sprint, merge or PO hold (`apps/dashboard/features/launch/routes.mjs:544-555`). Review by reading only: no test ran.

### Blocking issues

- [Discrepancy / verify] The "origin newer" half of D1 does not work with Step 4, and its test cannot pass. — `apps/dashboard/features/watcher/watcher.mjs:385-386`, plan Step 4 and the test "origin newer". — Step 4 keeps the fetch inside "when it gives a reason". When another clone pushes a newer text, the checkout's `origin/<base>` ref is still old and equal to the local blob, so there is no reason and no fetch. A `… PR #n merged` condition fetches nothing in the plan's own repo either (only the submodule condition and the stack check fetch, `watcher-conditions.mjs:58,135`, `go-after.mjs:107-110`). The plan starts at once, and the launcher then fetches (`.claude/scripts/auto-pipeline.sh:1830`) and runs a text that differs from the local file. — Fix: in the start step (inside `withStartLock`), run the one fetch per tick (`once(cache, 'fetch <root> <base>')`) before the content check, also when the known ref gives no reason. The per-tick `pushable` loop can keep "fetch only with a reason".
- [Logic, goal not met] A sprint hold that comes after ▶ Launch is ignored when its text equals the text saved at the launch. — plan D3 and Step 6 `now()`; `apps/dashboard/features/conductor/routes.mjs:580-591`. — Two cases: (a) Ana launches while `demo` is paused, resumes `demo`, then pauses it again: the saved text matches, so the plan starts past a new pause. (b) `sprintHold()` returns the Sprint/Base mismatch text first (lines 583-584), so for a plan launched by hand with that mismatch a later pause never shows, and the plan starts. The Goal says that a plan must not start past a hold that came after the launch. — Fix: (a) when a line check sees that the saved sprint hold is gone (null or another text), clear `holds.sprint` in the queue file (only when the item id is the same), so the next hold counts as new. Do the same for `holds.po` when the local file has no question any more. State that a hold that goes and comes back between two checks (for example while the gate is closed) is not seen, or do this check also while the gate is closed. (b) check `sprintPaused()` next to `sprintHold()`, and save it separately at the launch.

### Non-blocking concerns

- [Edge case, error] Step 6 does not say what `check()` gives when the plan file cannot be read, or when `mergeCheck()` or a git call throws. — `routes.mjs:618-624`: a throw ends the whole line check, so one bad plan would stop every plan after it at each check. — Give a reason for an unreadable file and catch a throw per item: hold that plan with a fixed text, log it, and go on.
- [Concurrency] The new git work runs inside `withStartLock()`, one item after another, with a timeout of 120 s for `gitIn` (`routes/worktrees.mjs:128`) and 60 s for `gitRaw` (`server.mjs:423`). ▶ Start now (`routes.mjs:666`), ⏸ Pause all (`features/pause-all/routes.mjs:72`) and the watcher starts wait for the same lock. — With a dead network and several plans in line, Pause all can hang for minutes. Share the PO fetch per repo and base through `cache` (`check()` shares only the `mergeCheck()` fetch today), and name the limit in the plan.
- [Stale copy] In the line, the origin PO read uses the last known ref and fetches only when the copy is unreadable. A question that another clone pushed is not seen, although the launcher reads the fetched copy. — D4 says that such a question "always counts". — Fetch once per repo and base before the read, or limit D4 to the last known ref.
- [Contradiction] D4 says that a question only in the origin copy always counts, but Step 6 skips the origin read when `item.holds.po` is true. — Say which one is right.
- [Docs] `apps/dashboard/AGENTS.md:62` gives `poCheck()` as the example of "A git check reads exit codes". Step 3 moves that code. — Name `readOriginPlan()` there, and add the line check to the example of rule 59.
- [Tests, sprint kind] A sprint test plan with `Base: main` works only with a sprint of kind `short`. `writeSprint()` with no `kind` gives that for `active` and `paused` (`features/sprints/sprints.mjs:303`), but `kind: 'long'` or a `proposed` status gives the base mismatch text and not `the plan's sprint demo is paused`. — Name the kind in the sprint tests and in the Browser test data.
- [Steps] Steps 6 and 9 are longer than 2 to 5 minutes. — Split them (`atLaunch` and `now`, then `check`, then `note` and `reasonOf`).

### Edge cases the plan should address

- Pause, resume, pause again while the plan is in line — see the second blocking issue.
- The plan file goes away between `lineGone()` and the read in `check()` — the check must not stop the line.
- One repo with no connection and several plans in line — the start lock is held for each fetch.
- The gate closes while a plan is held — `reasonOf()` gets old after `GATE_FRESH_MS` and the row shows the gate reason. This is fine, but the docs item should say it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`mergeCheck` is exported in `features/sprints/routes.mjs:767`; all seven new context keys are in `CTX`; `routes.mjs` has 804 lines)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `queuedLaunch()` in `routes/project-runs.mjs:317`, `slotReason()` in `slot-wait.js` and its users)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (#467 is open and holds the hand launch case; D3 agrees with `docs/plans-dashboard.md:1473,1524`)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (commands and rules are fine: `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`; the "origin newer" test cannot pass with Step 4 as written)
- [x] Release note step present

```
Update the plan at .plans/20261223-023126-plan-start-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Step 4: in the start step (inside withStartLock), run the one fetch per tick of origin/<base> BEFORE the content check, also when the known ref gives no reason. With "fetch only when there is a reason", a newer text pushed from another clone is never seen, and the test "origin newer" fails. (evidence: apps/dashboard/features/watcher/watcher.mjs:385-386)
2. D3 and Steps 6 and 9: a sprint hold that is new but has the same text as the one saved at the launch must hold. Clear holds.sprint (and holds.po) in the queue file when a line check sees that the hold is gone, only for the same item id, and state what happens when the hold goes and comes back between two checks. Check sprintPaused() next to sprintHold() and save it separately, because sprintHold() returns the Sprint/Base mismatch first and hides a later pause. Add a unit test for pause, resume, pause and for a mismatch plan that is paused later. (evidence: apps/dashboard/features/conductor/routes.mjs:580-591)

SHOULD FIX:
1. Step 6: say what check() gives for an unreadable plan file and for a throw of mergeCheck() or git: hold that plan, log it, go on with the next item. (evidence: apps/dashboard/features/launch/routes.mjs:618-624)
2. Step 6: share the PO fetch per repo and base through cache, and name in the plan that Start now and Pause all wait for the start lock during this git work. (evidence: apps/dashboard/features/launch/routes.mjs:666, apps/dashboard/features/pause-all/routes.mjs:72, apps/dashboard/routes/worktrees.mjs:128)
3. D4: make the text and Step 6 agree. Either fetch before the origin PO read and read it also when holds.po is true, or limit D4 to the last known ref and to a launch with no question. (evidence: plan D4 and Step 6 check())
4. Step 15: change the example of the rule "A git check reads exit codes" from poCheck() to readOriginPlan(). (evidence: apps/dashboard/AGENTS.md:62)
5. Tests and Browser test: name the sprint kind (Kind base for a plan with Base main), else the hold text is the base mismatch. (evidence: apps/dashboard/features/sprints/sprints.mjs:303, apps/dashboard/features/conductor/routes.mjs:583-584)
6. Split Steps 6 and 9 into smaller steps.

ADD THESE EDGE CASES:
- Pause, resume, pause again while the plan is in line.
- The plan file goes away between lineGone() and the read in check().
- A repo with no connection while several plans are in line.
- The gate closes while a plan is held: the row shows the gate reason after GATE_FRESH_MS.

Do not change anything the validation did not flag.
```

**Validation round:** 3

## Plan validation: 20261220-103525-every-sprint-on-its-branch.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round 2 edits (steps 4, 6, 7, 15, 17, 18, 19, the new test lines, the Browser test data line), checked against the code. Findings that the round 1 and round 2 logs classified INVALID (X2, X5) are not raised again.

### Blocking issues

- [Discrepancy / parent plan] Step 19 adds a child item named `3d-4 — Every sprint on its branch` after the 3d-2 item, but the parent plan already has a `3d-4` item: `.plans/20261129-172836-conductor-parent.md:53` (`- **3d-4 — Ordered merge-back** — .plans/20261212-013252-ordered-merge-back.md`). The edit would give two different child plans the same ID and put the new item between 3d-2 and 3d-3, so the parent plan becomes wrong (the tests and docs also use "plan 3d-4" for merge-back, for example `apps/dashboard/features/sprints/watcher-merge-back.test.mjs:5`). — Fix: give the new item a free ID (for example `3d-5`) and add it after the 3d-4 item (line 53). The 3d-2 text stays as it is.
- [Tests contradict a step] The new test line "the time check after the git work" (plan line 157) says that the git fake changes the file's Deadline line during the push, and that the answer is 409 `the deadline has passed: edit it first`. Step 7 (plan line 127) does the second time check "with a new `Date.now()`" on the sprint that `load()` read before the git work, and then writes with the old stamp. The old `s.sprint.deadline` is still in the future, so the second check passes. Then `writeIfUnchanged()` sees the changed file and gives 409 `sprint changed, try again` (today's write: `apps/dashboard/features/sprints/routes.mjs:431`). The test as written cannot pass with step 7 as written. — Fix: keep the file unchanged in that test and move the clock instead. For example, inside the fake push, set `Date.now` to a time after the deadline (or after the checkpoint), and restore it in a `finally`. Or use `mock.timers` of `node:test` with the `Date` API. Then the second check gives the deadline or checkpoint text, and the file stays proposed.

### Non-blocking concerns

- [Tests list incomplete] `exampleText()` is `sprintText(EXAMPLE)` (`apps/dashboard/features/sprints/sprints.test.mjs:123`). After step 2 it has `- **Kind**: branch` after the Everything else line. `setSprintEngines` puts a new Engines line after the last header line, which is now the Kind line, but `withEngines()` (line 219) puts it before the Kind line. So the test `setSprintEngines: replace, add after the last header line, remove; …` (lines 270–285) fails at line 273 (`added` vs `withEngines(t, …)`) and at line 281 (the fence case). — Name it in Tests. Let `withEngines()` put the line after the Kind line, or build the expected text another way.
- [Tests list incomplete] `dashboard-page-sprints-a.test.mjs:185` asserts the full Confirm button with the old title `Start the sprint: the conductor begins work on its tickets in order.` (step 13 changes it). Line 187 asserts the full `ck-confirm` info line, which gets the new branch sentence from step 13. — Name both in the `dashboard-page-sprints-a.test.mjs` line.
- [Vacuous negatives] Three asserts check `!…includes('data-sprint-act="active"')` to prove that no Confirm shows: `dashboard-page-sprints-a.test.mjs:114`, `:184` and `:202`. After step 13, Confirm uses `data-sprint-act="confirm"`, so these always pass. — Change them to `data-sprint-act="confirm"` so they can still fail. Line 188 (the count of 2) must also use `"confirm"`.
- [Parent plan wording] Step 19 quotes the bullet as "Sprint branches: chosen per sprint, default on the base branch.". The real bullet is bold, has quotes around "on the base branch", and has three more sentences (`.plans/20261129-172836-conductor-parent.md:29`). — Say "replace the whole bullet at line 29 (the bold head and its three sentences)", so that the run does not leave the old sentences.
- [Conductor intro] Step 11 does not touch the closing sentence of the intro: `… plus dash sprint-branch and dash sprint-merge for the branches of a long sprint.` (`apps/dashboard/features/conductor/conductor.mjs:469`). The ended line `(long sprint: run merge-back)` (line 203) and the intro sentence "When a sprint ended event says long sprint" (line 464) still agree with each other, so that part is fine. — Optionally write "of a sprint with a branch" at line 469, or name it under "Not in this plan".
- [e2e helper] Step 17 says that a test with `origin` writes its sprint plans with `Base: sprint/<name>`. `sprintPlan()` always writes `- **Base**: main` (`apps/dashboard/features/conductor/conductor-helpers.mjs:585`). — Name the helper change: a `base` parameter of `sprintPlan()`, or an inline text in the tests.
- [Leftover import] After step 6, `routes.mjs` no longer calls `setSprintStatus` (its only use is line 430, which moves). — Take it out of the import list at line 15 (only a cleanup).
- [conductor-sprints-b order] In `conductor-sprints-b.test.mjs:143`, the second dashboard confirms `demo` today. The plan expects 409 NOT_OWNER there, and a 200 from the main dashboard. The second dashboard's call must come first: after a good Confirm, `demo` is active, and the answer would be `only a proposed sprint can be confirmed`. — Say the order in the test line.

### Edge cases the plan should address

- In Chromium, the browser can stop a second Esc from being prevented (the close-watcher rule for `cancel` events without user activation), so the dialog can close while the post runs. WebKit (Shipyard) behaves differently. — Say what happens when the answer arrives after the dialog closed: a good answer still calls `onDone`, and an error goes to `alert()` when the dialog is no longer open. Otherwise the owner sees no error.
- The cancel listener test (the listener is gone after the close) needs a fake dialog that honours the `signal` option. — Build the fake on Node's `EventTarget` (it supports `{ signal }`) so the test checks the real abort, not a fake that ignores it.
- `conductor-sprints-a.test.mjs`: the new sprint of the same name (line 116) confirms while `sprint/demo` is already on the bare origin. It passes only when `merge-base --is-ancestor` gives 0, that is, when the daily merge did not commit to `sprint/demo`. — Assert `exists` for that Confirm, so a change in the daily merge shows here.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (parent 3d-4 ID clash; the step 19 bullet quote)
- [x] Reference implementation mirrored, deviations justified (`gitRaw` gives `code` — `apps/dashboard/server.mjs:422-426`; `gitIn` does not — `apps/dashboard/routes/worktrees.mjs:125-130`; `fetchBranch()` and both `exists` paths — `sprint-branch.mjs:104,106,114`)
- [x] Breaking changes for changed symbols listed (consumer search done: `setStatus` callers only in `routes-sprints.test.mjs`; `/api/sprint/status` only in conductor-sprints-a/b and the page)
- [x] Wiring & registration matches the code (`SPRINTS_NEEDS` has every key that the new file reads; `byId`, `post`, `esc`, `escA`, `state`, `renderChecklist` are in `checklistOperations`, `page/js/main.js:758`; `#boarddlg` is in `keysOwned()`, `keys.js:119`)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope fine; step 19 makes the parent plan wrong)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no tenant scope; owner and Origin checks covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected (the built-ins import test gets the new file)
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the time-check test contradicts step 7; the setSprintEngines test and two page asserts are missing from the list)
- [x] Docs: current state only respected (step 18 now names the status route paragraph, the sprint merge paragraph and the merge-back paragraph: `docs/plans-dashboard.md:1373,1464,1529`)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38`; the test dashboard start in `RUN_EXTRA_ALLOW`, `auto-pipeline.sh:82`)

Checked and correct (round 2 edits): step 4 (`fresh` on both `exists` paths; the fetch must give `ok`; `ctx.gitRaw` for `merge-base`; `goodGit()` gives code 2 for every `gitRaw` call, so the tests must override `merge-base`, and the test lines do); step 6 (`writeIfUnchanged` from `../conductor/conductor.mjs`, `redact` from `../../core/watch.mjs`, both still used in `routes.mjs`; the NEEDS scan at `routes-sprints.test.mjs:114` and the built-ins test at `:122-126`); step 7 (a fixed log line; the event only under `ctx.holdsLock()` as at `routes.mjs:432`; the root lock refusal text at `sprint-branch.mjs:95`); step 15 (the `AbortController` signal on the shared `#boarddlg`); step 17 (`world()` sets `origin` only with `github`, `conductor-helpers.mjs:438-441`, so the throw guard is right); step 18 (the paragraphs exist at the cited places); the Browser test check that the dashboard is its own (`apps/dashboard/AGENTS.md`).

Commands that touched a service or the database: none.

```
Update the plan at .plans/20261220-103525-every-sprint-on-its-branch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 19, do not name the new child item 3d-4: the parent plan already has "3d-4 — Ordered merge-back" (.plans/20261129-172836-conductor-parent.md:53). Use a free ID (for example 3d-5) and add the item after the 3d-4 item, not after 3d-2. (evidence: .plans/20261129-172836-conductor-parent.md:53)
2. Rewrite the test line "the time check after the git work" so it agrees with step 7. Keep the sprint file unchanged, and move the clock inside the git fake instead: set Date.now (or node:test mock.timers with Date) to a time after the deadline during the push, and restore it in a finally. Then the answer is 409 "the deadline has passed: edit it first" and the file stays proposed; the same for a checkpoint. A file change during the git work gives "sprint changed, try again" by the stamp check of step 7. (evidence: plan Tests line 157 vs step 7; apps/dashboard/features/sprints/routes.mjs:431)

SHOULD FIX:
1. Add to Tests: the sprints.test.mjs test "setSprintEngines: replace, add after the last header line, remove; …" now fails, because exampleText() has the Kind branch line and withEngines() puts the Engines line before it. Make withEngines() put it after the Kind line, or build the expected text another way. (evidence: apps/dashboard/features/sprints/sprints.test.mjs:123,219,270-285)
2. Add to the dashboard-page-sprints-a.test.mjs line: the Confirm button assert with the old title (line 185) and the full info line assert (line 187) take the step 13 texts. (evidence: apps/dashboard/features/sprints/dashboard-page-sprints-a.test.mjs:185,187)
3. Change the "no Confirm" negative asserts from data-sprint-act="active" to "confirm" so they can fail, and change the one-Confirm count to "confirm". (evidence: apps/dashboard/features/sprints/dashboard-page-sprints-a.test.mjs:114,184,188,202)
4. In step 19, say "replace the whole bullet at line 29 (the bold head and its three sentences)". The real bullet is not the quoted short text. (evidence: .plans/20261129-172836-conductor-parent.md:29)
5. In step 17 or Tests, name how the origin-world plans get Base sprint/<name>: sprintPlan() always writes Base main. (evidence: apps/dashboard/features/conductor/conductor-helpers.mjs:585)
6. In the conductor-sprints-b.test.mjs line, say the order: the second dashboard's Confirm (409 NOT_OWNER, the file stays proposed) comes before the main dashboard's Confirm (200). (evidence: apps/dashboard/features/sprints/conductor-sprints-b.test.mjs:143)
7. Optional: in step 11, also change "for the branches of a long sprint" in the intro's closing sentence, or list it under "Not in this plan". (evidence: apps/dashboard/features/conductor/conductor.mjs:469)
8. Optional: in step 6, remove the setSprintStatus import of routes.mjs, which nothing uses after the move. (evidence: apps/dashboard/features/sprints/routes.mjs:15,430)

ADD THESE EDGE CASES:
- An answer that arrives after the dialog closed (Chromium can stop a second Esc from being prevented): a good answer still calls onDone; an error goes to alert() when the dialog is not open.
- The cancel-listener page test uses a fake dialog built on Node's EventTarget, so the { signal } abort is really checked.
- conductor-sprints-a: the Confirm of the new sprint of the same name asserts result "exists" for both repos (sprint/demo is already on the bare origin).

Do not change anything the validation did not flag.
```

.plans/.validations/20261220-103525-every-sprint-on-its-branch-validation-claude-3.md

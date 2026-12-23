**Validation round:** 2

## Plan validation: 20261223-234650-all-groups-page.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes F1 to F5, F9 to F12, F14 to F16, F18 and F19 are in the plan and agree with the code that I read. Two new blocking points are left. Each needs one or two sentences and a test.

### Blocking issues

- [Discrepancy] R1 `upgrade` puts a stale upgrade PR into the merge list, and it says that this is the rule of `bootstrapRunChip()`. It is not. — `apps/dashboard/features/settings/panel.js:126` also needs `run.hash === sp.bootstrapHash`; `panel.js:117-120` gives an OPEN PR with another hash as `STALE — … Start the upgrade again`, and its comment says that a new run closes this PR. — The page would tell the owner to merge a PR that the run strip tells the owner to replace. — Add `bootstrapRun.hash === bootstrapHash` to R1 (both are fields of the `/api/state` project, `apps/dashboard/routes/project-state.mjs`), say what an unknown (null) `bootstrapHash` does, and add a test with an old hash.
- [Edge case] The reload in step 17 can stop for ever. The next timer starts only "after an answer or an error", and it asks only while the page is `groups` and `document.hidden` is false. When the timer fires in a hidden browser tab, there is no request, so no answer and no next timer. — `.plans/20261223-234650-all-groups-page.md:213`; the reference has no such gap, because `apps/dashboard/features/insights/filters.js:94` uses a `setInterval`. — After the owner looks at another browser tab for more than 15 s, the page shows old runs, slots and PRs until he opens it again, and nothing says so. — Say that a tick with no request also sets the next timer (or that `visibilitychange` loads at once), that only one timer exists at a time (opening the page clears the old one), and add a test: hidden at the tick, then visible → a new request.

### Non-blocking concerns

- [References] Step 13 says "every attribute through its quote-safe form" of `esc()` of `page/js/text.js`. That file has no such function: its `esc()` keeps quotes and names `escA()` (`apps/dashboard/page/js/text.js:6-7`). The sibling page modules define it, for example `apps/dashboard/features/insights/top.js:2`. `esc()` also throws for a number that is not 0, because it calls `.replace()` on it. — Name the pattern `const escA = (x) => esc(x).replace(/"/g, '&quot;')`, and say that numbers (PR number, counts) go through `String()`, as `features/checklist/view.js:199` does.
- [Contracts] The `title` of a `sprint` and an `upgrade` merge row is not defined. The merge-back record has only `project`, `base`, `result`, `number`, `url` and `cause` (`apps/dashboard/features/sprints/merge-back-state.mjs:45-46`), and `bootstrapRun` is read for `pr.number` and `pr.url`. — Say: the title of the PR in `allByBranch`, else a fixed text such as `Merge-back of sprint <name>` or `Bootstrap upgrade`.
- [Commands] Step 19 runs `wc -l`. No rule in `.claude/settings.json` or in `auto-pipeline.sh` matches it. Not verified: Claude Code can allow it as a read-only command by itself. — Use `grep -c "" apps/dashboard/page/js/main.js`, which `Bash(grep *)` allows (`.claude/settings.json:25`).
- [Browser test] The start command has a matching rule (`.claude/scripts/auto-pipeline.sh:83`). I found no rule for a run of the own Node script that makes the folders and the fake `gh` (only the scripts of the browser-usability-test skill have one), and none for `kill`. The plan writes no exact command for them, so this is not blocking. Not verified: the owner's user settings and `.claude/settings.local.json` can have the rules. — Say how the run starts the script and stops the PID with an allowed command, or name the user rule that it needs.
- [Edge case] `loadGroups()` returns while a request runs, and the request has no time limit. A request that never ends blocks each later load. — Add a limit (for example `AbortSignal.timeout()`) well above the slow cold build of about 9 s (`apps/dashboard/page/js/shell/state-poll.js:8-10`).

### Edge cases the plan should address

- The reload timer fires in a hidden tab, and the tab shows again later — see the second blocking issue.
- The owner opens Groups, leaves it and opens it again inside 15 s — the old timer and the new load must not give two reload chains.
- An open upgrade PR of older templates — see the first blocking issue.
- A merge-back record with the result `open` before the PR list has the PR — the row needs a title, and `createdAt` is null (sorted last, as R3 says).
- The merge setting per sprint (plan 4 of the parent) lands first — a PR that the dashboard merges by itself is still in the list as a PR that waits for the owner. Say that this plan does not know the setting, or leave it to plan 4.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all but the rule of `bootstrapRunChip()` and the quote-safe form of `esc()`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `TICKET_STATES`, `epics-text.mjs`, `CRASH_FREE_MS`, `pageFromUrl`, `showInsights`, `insightsview`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered); `share-store.mjs` and `gate.mjs` checked in the worktree of the slot shares plan
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (the plan gives the reason for the cases that do not apply)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared source exists; the ticket states come from one words file)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38`); the Browser test has the open point above
- [x] Release note step present (or `no-changelog` justified)

Not verified: whether each test passes after the steps (nothing was run), and the final code of the slot shares plan, which is still work in progress.

```
Update the plan at .plans/20261223-234650-all-groups-page.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In R1 `upgrade`, also require `bootstrapRun.hash === bootstrapHash`, say what a null `bootstrapHash` does, and add a test: an OPEN upgrade PR with an old hash is not in the list (evidence: apps/dashboard/features/settings/panel.js:126 and :117-120)
2. In step 17, make the reload continue after a tick with no request (hidden tab): set the next timer also then, or load on `visibilitychange`; keep only one timer; add a test "hidden at the tick, then visible → a new request" (evidence: .plans/20261223-234650-all-groups-page.md:213, apps/dashboard/features/insights/filters.js:94)

SHOULD FIX:
1. In step 13, name `const escA = (x) => esc(x).replace(/"/g, '&quot;')` for attributes, and put numbers through `String()` before `esc()` (evidence: apps/dashboard/page/js/text.js:6-7, apps/dashboard/features/insights/top.js:2)
2. Define the `title` of a `sprint` and an `upgrade` merge row, with a fixed text when the PR list does not have the PR (evidence: apps/dashboard/features/sprints/merge-back-state.mjs:45-46)
3. In step 19, use `grep -c "" apps/dashboard/page/js/main.js` in place of `wc -l` (evidence: .claude/settings.json:25)
4. In the Browser test, say how the run starts its Node script and stops the PID with an allowed command, or name the user rule that it needs (evidence: .claude/scripts/auto-pipeline.sh:83)
5. In step 17, give the request a time limit well above 9 s (evidence: apps/dashboard/page/js/shell/state-poll.js:8-10)

ADD THESE EDGE CASES:
- The page is opened, left and opened again inside 15 s: one reload chain only
- A merge-back record with the result `open` before the PR list has the PR
- A sprint with the merge setting of plan 4: say that this plan does not know the setting

Do not change anything the validation did not flag.
```

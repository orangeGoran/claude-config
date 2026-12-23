**Validation round:** 1

## Plan validation: 20261223-234650-all-groups-page.md

**Verdict:** APPROVE WITH CHANGES

The structure, the wiring and the reference pattern match the code. Three rules give wrong or missing data as written. Each has a small fix in the plan text.

### Blocking issues

- [Discrepancy: PR shape] R2 (second bullet) and step 4 compare the base of a PR with `head` of the PR object of the state row, as if `head` was a branch name. It is a commit SHA. — `apps/dashboard/routes/gh-lists.mjs:73-75` (`head: p.headRefOid, base: p.baseRefName`); the row takes that object unchanged, `apps/dashboard/routes/project-runs.mjs:252` and `:347`, and no row field has the head branch — A branch name never equals a SHA, so "its own open PR has the head branch of this PR as its base" never counts. A unit test with a made-up `head: 'auto/x'` would pass and hide it. — Give the head branch to `waitersOf()` as its own field, for example from the key of `ctx.prLists[root].allByBranch` whose PR has the same number, and use the real shape (a SHA in `head`) in the tests.
- [Wrong data: R5] A plan with a merged PR that is not archived shows as blocked with the reason "not started". — `apps/dashboard/core/groups.mjs:125` gives it the step `done`; `planState()` is only for "one plan that is not done" (`apps/dashboard/features/epics/epics.mjs:60`) and falls through to `waits('not started')` (`epics.mjs:84-85`). R5 leaves out only archived plans, parent plans and the step `planned`. `ticketState()` removes the `done` rows before it calls `planState()` (`epics.mjs:95`, `:103`). — Leave out the step `done` in R5 and in step 5 (also before the `poHold()` read), and add a test case.
- [Race: reload] `loadGroups()` runs each 10 s and "drops an answer of an older request", with no check for a request that still runs. — `apps/dashboard/page/js/shell/state-poll.js:8-10`: a cold state build "can take ~9s", and the state poll has a guard (`:12-14`) for this reason. — When answers take longer than 10 s, each new request makes the running one old, so no answer paints and the page stays empty while requests pile up. — Skip a timer reload while a request runs (or start the next timer after the answer, as `features/test-line/drawer.js:254` does), and test it.

### Non-blocking concerns

- [Discrepancy: cost] The deviation text says the reload "starts no extra build". The shared build is shared only for 1 s from its start, also while it runs (`apps/dashboard/server.mjs:327-331`, `apps/dashboard/routes/project-state.mjs:98`), and the page polls it each 5 s. A separate 10 s timer mostly starts its own full build. — Start the load right after the page's state request, or correct the sentence and accept the cost.
- [Edge: order] R3 says that the saved orders "always win", but it breaks only circles that a stack rule makes. `readMergeOrder()` does not check the group or repeated PRs (`apps/dashboard/features/conductor/merge-order.mjs:41-46`; only the write path checks, `:21-35`). After a project moves to another group, two saved orders can hold the same two PRs in opposite order. Then no PR has "nothing left before it", and the build never ends or loses rows. — Keep only refs of projects that are in that group now, remove repeats, and leave out any rule that makes a circle.
- [Contracts] `groups[].running` has no rule. R4 counts `used` with a 60 s limit, and `planStep()` says `running` for a plan in the launch line too (`core/groups.mjs:126`). — Say that `running` lists exactly the rows that `used` counts.
- [Key mismatch] The merge list uses the PR URL as its key (R1), and the waiting plans use `<project>#<number>` (step 4). Two projects of the same repo share a URL, so the waits that name the removed project are lost. — Use one key, or map the project key to the URL first.
- [Browser test] No exact start command is given. The allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:83`), so `DASH_PORT=` must be the first word. I found no `chmod` or `kill` rule in `.claude/settings.json` or `auto-pipeline.sh` for the fake `gh` and the stop by PID. Not verified: the owner's user settings and `.claude/settings.local.json` can have them. — Write the command, and say how the run makes `gh` executable and stops the server.
- [Template] Steps 5, 6, 9 and 13 are much longer than 2 to 5 minutes. Step 13 is the whole page module. — Split step 13 into the three sections, the load and the paint.
- [Docs] The comment "one handler for its three paths" (`apps/dashboard/routes/page.mjs:163`) and the text "The five icons" of the icon bar test (`test/dashboard-activity-bar.test.mjs:267`) become wrong. The test file is in the list; `page.mjs` is not.
- [File size] `page/js/main.js` has 782 lines and `server.mjs` 751 (`wc -l`); the limit is about 800 (`apps/dashboard/AGENTS.md:18`). — Keep the `main.js` lines few and measure after step 15.

### Edge cases the plan should address

- The `epics` feature is missing and `dash-page` is `groups`: `/` opens an empty page with a hidden icon. The ⌘K action also clicks the hidden link.
- An upgrade PR whose session is gone: `upgradeChatOf()` gives null (`features/settings/routes.mjs:210-212`), so the PR is not in the list. Name it as a limit.
- A failed PR list (`prError`): the merge list can be old or short. Show the PR errors at the merge list too, also for a project with no group: `prErrors` of the epics has only projects with a group (`features/epics/epics.mjs:298`).
- A saved order with a repeated PR, or two groups with opposite orders.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (`head` is not a branch)
- [x] Reference implementation mirrored, deviations justified (one reason is wrong: the extra build)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the reasons for the missing cases are correct)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38`; the Browser test commands are not written out)
- [x] Release note step present

```
Update the plan at .plans/20261223-234650-all-groups-page.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In R2 and step 4, do not use `pr.head` as a branch: it is the head commit SHA. Pass the head branch as its own field (for example the key of `prLists[root].allByBranch` whose PR has the same number), and use a SHA in `head` in the test data. (evidence: apps/dashboard/routes/gh-lists.mjs:73-75)
2. In R5 and step 5, leave out plans with the step `done` before planState() and poHold(), and add a test: a plan with a merged PR that is not archived is not blocked. (evidence: apps/dashboard/core/groups.mjs:125, apps/dashboard/features/epics/epics.mjs:84-85 and :95)
3. In step 13, skip a timer reload while a request runs (or start the timer after the answer), and add a test with an answer that takes longer than 10 s. (evidence: apps/dashboard/page/js/shell/state-poll.js:8-14)

SHOULD FIX:
1. Correct "it starts no extra build": the build is shared for 1 s from its start only. Load right after the state request, or accept the cost in the text. (evidence: apps/dashboard/server.mjs:327-331, apps/dashboard/routes/project-state.mjs:98)
2. In R3, keep only saved refs of projects that are in the group now, remove repeats, and leave out any rule that makes a circle, so that the order always ends with each PR one time. (evidence: apps/dashboard/features/conductor/merge-order.mjs:41-46)
3. Say that `groups[].running` lists exactly the rows that `used` counts. (evidence: apps/dashboard/core/groups.mjs:126)
4. Use one PR key for R1 and R2, or map `<project>#<number>` to the URL.
5. Write the start command of the test dashboard with `DASH_PORT=` first, and say how the run makes the fake `gh` executable and stops the server by its PID. (evidence: .claude/scripts/auto-pipeline.sh:83)
6. Split step 13 (and 5, 6 and 9 where possible) into short steps.
7. Add apps/dashboard/routes/page.mjs to the affected files: its comment says "three paths". (evidence: apps/dashboard/routes/page.mjs:163)
8. Measure page/js/main.js after step 15: it has 782 lines and the limit is about 800. (evidence: apps/dashboard/AGENTS.md:18)

ADD THESE EDGE CASES:
- The epics feature is missing and the stored page is `groups`: open the Dashboard, and hide the palette action.
- An upgrade PR with no session is not in the list: name it as a limit.
- A failed PR list, also of a project with no group: show the error at the merge list.
- Two groups with opposite saved orders, and a saved order with a repeated PR.

Do not change anything the validation did not flag.
```

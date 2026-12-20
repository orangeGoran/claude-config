# Plan: Make the 6 stale tests of main match the current code (#428)

- **Base**: main
- **Tickets**: #428
- **Sprint**: run-start-fixes
- **Lane**: full (R1 size: 6 files, limit 4)

## Goal

Main is red. Six tests on origin/main fail because commits changed production code and did not update the tests. This plan updates only those six tests, so that each test again proves the current behavior, and a red test on main means a new defect again. The other two failures that the run reports of PR #422, #424 and #425 name (dashboard-router.test.mjs, test-line-guard.test.mjs) are fixed by the open PR #422 and are not in this plan.

## Context

- Parent plan sections: none (a sprint fix of the run-start-fixes sprint; docs/roadmap.md has no section for stale tests).
- Reproduced on origin/main 34095464 with `node .claude/scripts/check-slot.mjs one <the 8 files>`: 50 pass, 8 fail. The 8 failures and their root cause commits:

| Test | Assert | Root cause | Fixed by |
| --- | --- | --- | --- |
| test/run-report.test.mjs, "the finish and ship skills call run-report.mjs…" | leftover @@ in .claude/scripts/review-patch.selftest.mjs | 65b8160c added the template review-patch.selftest.mjs, whose test data holds a real diff hunk header (`@@ -0,0 +1 @@`); the test looks for any `@@` | this plan |
| test/ship-script.test.mjs, "rendered ship instructions cover both optional modules" | same file, same cause | 65b8160c | this plan |
| apps/dashboard/features/conductor/routes-conductor.test.mjs, "route rows have the expected methods and paths" | two more routes | bd5d5223 (Codex shadow conductor) added GET /api/conductor/shadow and POST /api/conductor/shadow/pick | this plan |
| apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs, "the page: the conductor bar posts the validation rounds…" | pickLead regex does not match | e5156ce0 (focus the chat box) made pickLead in features/checklist/panel.js call showDockChat() | this plan |
| apps/dashboard/test/dashboard-scope-page.test.mjs, "project scope wiring…" | the !tab branch regex of showChecklist() | e5156ce0: the !tab branch calls showDockChat() | this plan |
| apps/dashboard/features/chat/dashboard-project-chat.test.mjs, "a project chat: Ask starts a chat…" | the chat entry of /api/state has 5 more fields | 04b283cc (asked), 9d64cf3e and b3702b1e (fromLead, leadRead), e24395bc (pinned), 1d1b38de (ids) in features/chat/project-chat.mjs | this plan |
| apps/dashboard/test/dashboard-router.test.mjs, "GET and POST /api/engines…" | claude-lean label | 65b8160c | PR #422 |
| test/test-line-guard.test.mjs, "CORE_SELFTESTS names every core self-test…" | review-patch missing | 65b8160c | PR #422 |

- The run report of PR #425 names "codex-step.mjs sort" as the cause. That is only the tool of the regression gate that sorts the base failures; it is not the root cause.
- Open pipeline ticket #387 names three of these failures too (dashboard-scope-page, dashboard-page-checklist, dashboard-project-chat) and three chat timing failures of dashboard-chat.test.mjs. This plan fixes its three stale asserts, not its timing failures, so #387 stays open and is not on the Tickets line.
- Ticket #348 names dashboard-scope-page.test.mjs:61 too; its other three tests pass on main today.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- The @@ check: both tests look for a leftover render directive with the same pattern as the renderer (`/@@[A-Z][A-Z0-9_ ]*@@/`, render.mjs `renderText` end check and verify.mjs), and the template self-test keeps its real diff text. Reason: the renderer itself accepts that text; a test that rejects any `@@` would forbid real diff data in every future template.
- The pattern is written inline in the two tests, with a comment that names render.mjs, verify.mjs and upgrade-run.mjs. Reason: run-report.test.mjs does not import test/bootstrap-project-helpers.mjs today, and that module makes a temp folder at import; a one-line regex does not need a shared export.
- The checklist harness cuts the real showDockChat() out of panel.js (as it cuts renderChecklist), not a stub. Reason: the test then also proves that a lead tab paints through showDockChat(); the harness already has ckDrawer, dock.pn.ch and els, so the cut code runs.
- #387 stays open (only its 3 stale asserts are fixed here). Reason: its 3 chat timing failures are a different cause.

## Hard rules

- Restart after dashboard changes: only test files below apps/dashboard/ change; no server or page file. The report lists `npm run restart` under Open items as the rule asks (no effect).
- No npm dependencies: no package is added.
- Public repo: no private data: the tests keep their made-up data (acme, ses-probe, example).
- Global rules affect every project: no file in skills/ or the root CLAUDE.md changes.
- Never stop processes by name: no process is stopped; the server tests use their existing teardown.
- Tests for logic changes: no logic changes; the plan changes only tests.
- Docs: current state only: no doc changes.

## Contracts

None.

## Reference implementation

- Closest existing pattern: commit add4a234 (test: fix the stale tests on main) and the open PR #422 (fix(tests): make the stale tests of main match the current code): each stale assert is updated to the current code and keeps what it proves.
- Files read end to end: the failing test bodies named in Context; apps/dashboard/features/checklist/panel.js (initChecklistPanel, showDockChat, showChecklist); apps/dashboard/features/chat/project-chat.mjs (the chat entry); skills/bootstrap-project/scripts/render.mjs (the leftover check).
- Mirror: the existing `pick(/^async function renderChecklist\(byUser\) \{[\s\S]*?\n\}$/m)` cut of the checklist harness → a new `pick(/^async function showDockChat\(\) \{[\s\S]*?\n\}$/m)` cut.
- Deviations: None.

## Affected files

- `test/run-report.test.mjs` — modified: the leftover check uses the directive pattern.
- `test/ship-script.test.mjs` — modified: the leftover check uses the directive pattern.
- `apps/dashboard/features/conductor/routes-conductor.test.mjs` — modified: the expected route list has the two shadow routes.
- `apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs` — modified: the pickLead regex ends with the showDockChat call, and the harness cuts showDockChat out of panel.js.
- `apps/dashboard/test/dashboard-scope-page.test.mjs` — modified: the !tab branch regex expects the showDockChat call.
- `apps/dashboard/features/chat/dashboard-project-chat.test.mjs` — modified: the expected chat entry has asked, pinned, ids, fromLead and leadRead.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider.

## Breaking changes

None. Only test files change.

## Steps

1. `test/run-report.test.mjs`, test "the finish and ship skills call run-report.mjs, with and without the tickets answers": at the top of the test body (before `bootstrapRepo()`, so it runs once), add a local `const LEFTOVER = /@@[A-Z][A-Z0-9_ ]*@@/;` with one comment line: a render directive is `@@NAME@@`, `@@IF NAME@@`, `@@IFNOT NAME@@` or `@@END@@`; this is the same pattern as the leftover checks of skills/bootstrap-project/scripts/render.mjs (end of renderText()), verify.mjs and upgrade-run.mjs (a change there changes this one); a plain `@@` (a diff hunk in test data) is no directive. Below it, add one assert: `assert.ok(LEFTOVER.test('@@END@@') && LEFTOVER.test('@@IF HAS_TICKETS@@') && !LEFTOVER.test('@@ -0,0 +1 @@') && LEFTOVER.test('@@ -0,0 +1 @@\n@@END@@'))`, so the check still rejects a directive, accepts a diff hunk, and rejects a directive next to a hunk. Replace `!readF(repo, f).includes('@@')` with `!LEFTOVER.test(readF(repo, f))` and keep the message.
2. `test/ship-script.test.mjs`, test "rendered ship instructions cover both optional modules": the same LEFTOVER constant, comment and assert, and the same change in the `renderedFiles(repo)` loop.
3. `apps/dashboard/features/conductor/routes-conductor.test.mjs`, test "route rows have the expected methods and paths": add `'GET /api/conductor/shadow'` and `'POST /api/conductor/shadow/pick'` at the end of the expected list (conductorRoutes() in features/conductor/routes.mjs adds the rows of shadowRoutes() of features/conductor/shadow-run.mjs after its own five rows, in this order).
4. `apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs`, test "the page: the conductor bar posts the validation rounds…": change the pickLead regex to `/pickLead: \(lead\) => \{[^\n]*?showDockChat\(\); \}/`, and add `${pick(/^async function showDockChat\(\) \{[\s\S]*?\n\}$/m)}` next to the renderChecklist cut (a function declaration is hoisted, so pickLead can call it). The asserts after each `t.pickLead(...)` stay as they are.
5. `apps/dashboard/test/dashboard-scope-page.test.mjs`, test "project scope wiring…": change the assert to `/if \(!tab\) \{ renderList\(\); showDockChat\(\); return; \}/` with the same message ('the dock alone does not change the pick').
6. `apps/dashboard/features/chat/dashboard-project-chat.test.mjs`, test "a project chat: Ask starts a chat…": add to the expected object `asked: 'Where does the invoice PDF get its fonts?', pinned: false, ids: ['ses-probe'], fromLead: false, leadRead: false` (the values a new Ask chat has: the first line, no pin, its own session, not opened from Lead history).
7. Later asserts: a test stops at its first failed assert. When a test of steps 3 to 6 fails again at a later assert, read it against the current source; when the source changed in one of the root cause commits of Context and the assert is stale, update it in the same way (keep what it proves). A later failure with another cause is not stale: report it, do not change production code.
8. Consistency sweep: run `grep -rn "includes('@@')" test` and check each hit reads only rendered text that has no real diff data (today they pass); report a hit that reads review-patch.selftest.mjs. No changelog entry: the change is tests only, so the PR carries the `no-changelog` label.

## Tests

### Unit tests

- The six changed tests pass on the branch, and each still fails when its production behavior goes back:
  - run-report / ship-script: the new assert of steps 1 and 2 proves that the LEFTOVER check rejects `@@END@@` and `@@IF HAS_TICKETS@@` and accepts the diff hunk `@@ -0,0 +1 @@`, and rejects a text with both (the edge case). Revert check: the old `includes('@@')` check fails on review-patch.selftest.mjs, as on origin/main.
  - routes-conductor: removing one shadow row of `conductorRoutes()` fails the test.
  - dashboard-page-checklist: pickLead that calls renderChecklist(true) again fails the pick; a showDockChat() that does not paint fails the synced asserts after `t.pickLead`.
  - dashboard-scope-page: the old `renderChecklist(true)` in the !tab branch fails the assert.
  - dashboard-project-chat: a missing or wrong field (for example pinned true) fails the deepEqual.

### End-to-end tests

None — no endpoint changes.

### Harness constraints

None. The checklist harness runs the cut-out showDockChat(); its focus call finds no `cin` element in the fake chat and does nothing (optional chaining).

### AI output

None.

## Browser test

None — only test files change; no screen changes.

## How to verify

Run each line as its own call, one after the other (the server test files run one at a time, apps/dashboard/AGENTS.md). Start each check-slot call in the background and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>` (root AGENTS.md, Commands). Each must end with `[check-slot] done: exit 0`.

```bash
node .claude/scripts/check-slot.mjs one test/run-report.test.mjs test/ship-script.test.mjs apps/dashboard/features/conductor/routes-conductor.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-scope-page.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/dashboard-project-chat.test.mjs
git merge-base origin/main HEAD
git diff --quiet <the hash of the line before> -- . ':(exclude,glob)**/*.test.mjs' ':(exclude).plans'
```

The last line compares with the merge base, not with origin/main (origin/main can move during the run when another PR merges). It exits 1 when the branch changes a tracked file that is not a test file or a plan file (no production code may change). It does not see untracked files; the plan adds no new file.

A full suite run can still show failures that are not from this plan: the chat timing failures of #387 (dashboard-chat.test.mjs) and the two stale tests and the flaky tests that PR #422 fixes, until PR #422 is merged. The run does not count them against this plan and lists them as base failures.

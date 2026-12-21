# Plan: fix the last stale test of #348 (Monaco mount call)

- **Base**: main
- **Tickets**: orangegoran/claude-config#348
- **Sprint**: night-1221
- **Lane**: fast

## Goal

Make the four test files named in #348 pass on main again, with the smallest change, so a red test in a pipeline run means a new defect.

## Context

- Parent plan sections: none (a test fix; `docs/roadmap.md` has no item for it).
- Two earlier commits already fixed most failures that #348 lists: add4a234 (entry `changelog.d/20261217-stale-tests-and-client-name.yaml`) and eb5c241a ("test: make the 6 stale tests of main match the current code", no changelog entry). A run of each file on main (origin/main f89bee96, 2026-12-21, one file at a time with `node .claude/scripts/check-slot.mjs one <file>`) gives:
  - `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`: 48 tests, 47 pass, 1 fail. The fail is the test "Monaco shows one column and no minimap when narrow, and a width redraw keeps the top line" (the last comment of #348). The test "checklist chat tabs read the current fallback slot getter" and the two tests that the PR #438 comment names ("the Pull request tab renders its tabs row through prTabs" and "the PR read and the PR diff send a project name with reserved characters encoded") pass now.
  - `apps/dashboard/test/dashboard-scope-page.test.mjs`: 3 tests, 3 pass.
  - `test/ship-script.test.mjs`: 5 tests, 5 pass (the global git ignore isolation of the ship self-test is on main). Its earlier fails came under load or on a test worker with a global git ignore, not from a stale assert; a fail of it in this run goes under Open items.
  - Two files that later comments of #348 name also pass: `apps/dashboard/features/chat/dashboard-project-chat.test.mjs` (7 of 7) and `apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs` (8 of 8).
- The failing assert: the test reads `apps/dashboard/features/pr/monaco.js` as text and expects `if (showMono) { mountMonaco(cur, keepTop, keepLine, vw);`. Commit b4456c94 ("open the imported file on Cmd+click in the diff view") added a fifth argument `openFile`, and two lines before the call that build it. The code today is, in `drawFilesView()`:
  `if (showMono) {` / `const openFile = (path) => { ctx.prFile[p.key] = path; drawFilesView(p, vw); };` / `openFile.paths = files.map((f) => f.path);` / `mountMonaco(cur, keepTop, keepLine, vw, openFile); diffShown[p.key] = view;`
- Stale side: the test. The code is the newer, intended behavior (a feature commit), and the assert only checks that the kept top line and pixel top go to Monaco; it does not check the Cmd+click.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: none.

## Decisions taken for the owner

- The PR closes #348 (`Closes #348` in the PR body). Reason: after this fix every test that #348 names passes on main.
- Fix the test, not the code: the code change came from a feature commit (b4456c94) and the assert text is older than it. Reason: a code change would remove the Cmd+click file jump.
- Keep the plan to the one failing assert: the other tests that #348 names pass on main today, so the plan changes no other file. Reason: the smallest change; a stale test that comes back later gets its own ticket.
- Add a changelog entry (kind fixed, audience internal, scope tests), as the earlier stale-test fix did. Reason: follow the existing pattern of `changelog.d/20261217-stale-tests-and-client-name.yaml`.

## Hard rules

- Restart after dashboard changes: not touched; only a test file changes, no file that the server or the page loads.
- No npm dependencies: not touched; no package.
- Public repo: no private data: the new text holds no names, paths or secrets.
- Global rules affect every project: not touched; no root CLAUDE.md or skills/ change.
- Never stop processes by name: the plan stops no process.
- Tests for logic changes: no logic changes; the change is a test.
- Docs: current state only: not touched; no doc changes.

## Contracts

None.

## Reference implementation

- Closest existing pattern: the earlier stale-test fix of `changelog.d/20261217-stale-tests-and-client-name.yaml`, which changed stale source asserts to match the current code.
- Files read end to end: the test "Monaco shows one column and no minimap when narrow, and a width redraw keeps the top line" in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`; mountMonaco() and the end of drawFilesView() in `apps/dashboard/features/pr/monaco.js`.
- Mirror: the old assert of the mount call → the same assert with the openFile argument and the lines between `if (showMono) {` and the call.
- Deviations: none.

## Affected files

- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — modified: one assert in the Monaco width test matches the current mount call.
- `changelog.d/20261221-stale-monaco-mount-test.yaml` — new: the changelog entry.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider.

## Breaking changes

None.

## Steps

1. In `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`, in the test "Monaco shows one column and no minimap when narrow, and a width redraw keeps the top line", replace the assert `assert.match(src, /if \(showMono\) \{ mountMonaco\(cur, keepTop, keepLine, vw\);/);` with `assert.match(src, /if \(showMono\) \{\n[^\n]*const openFile = [^\n]*\n[^\n]*openFile\.paths = [^\n]*\n\s*mountMonaco\(cur, keepTop, keepLine, vw, openFile\);/);`. It still proves that the draw gives the kept pixel top and the kept line to Monaco inside the showMono branch. Keep the comment above it.
2. Run `node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs` and check 0 fail.
3. Run the other two files of #348 one at a time (`apps/dashboard/test/dashboard-scope-page.test.mjs`, `test/ship-script.test.mjs`) with `node .claude/scripts/check-slot.mjs one <file>`, and check 0 fail. A new fail there is reported in the run report under Open items, not fixed in this plan.
4. Add `changelog.d/20261221-stale-monaco-mount-test.yaml` with `/changelog-entry`: kind fixed, audience internal, scope tests; summary: the last stale test of #348 passes again; internal: the Monaco mount assert now expects the openFile argument that the Cmd+click file jump added.

## Tests

### Unit tests

- The changed assert passes on the current `monaco.js`, and fails when the mount call loses the keepTop or keepLine argument (revert check: remove `keepLine, ` from the call in `drawFilesView()`; the test must fail).

### End-to-end tests

None: the project has no end-to-end harness, and no endpoint changes.

### Harness constraints

None.

### AI output

None.

## Browser test

None — only a test file changes; no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-scope-page.test.mjs
node .claude/scripts/check-slot.mjs one test/ship-script.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```

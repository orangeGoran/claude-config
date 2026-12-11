# Plan: Move the Ship views (chat, files, pull request, Checklist) to page modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 9)
- **Tickets**: #137
- **Waits for**: plan 6 (the shell modules and the folder serving of `page/js/`)

## Goal

The code of the Ship views moves from `apps/dashboard/page/app.js` to browser modules below `apps/dashboard/page/js/`, one folder per view, as plans 6 to 8 do. Nothing changes on the screen.

Example, end to end:

1. Today a fix to the share picture of a sprint means a search in `app.js` (8,356 lines) for `sprintShareCanvas` inside the 1,450-line Checklist section.
2. After this plan, the share picture is in `page/js/checklist/sprint-share.js` (183 lines). `app.js` is 5,099 lines.

## Decisions taken for the owner

- Move the code only, as the owner chose for plan 8 (2026-12-11, parent plan, Answered decisions): no endpoint, response or screen change.
- Folders one level below `page/js/`, because the server serves only `page/js/<folder>/<file>.js`: `chat/`, `files/`, `pr/`, `checklist/`. The server is not changed.
- The page state (`let ch`, `chatW`, `chatMode`, `checkGroup`, `projScope`, `ckChat`, …) stays in `app.js`. The modules read and write it through getters and setters in one operations object per area (`chatOperations`, `selectedLinesOperations`, `notPushedOperations`, `monacoOperations`, `prOperations`, `checklistOperations`), as `page/js/shell/scope-menu.js` does. No module keeps a copy.
- The five `/*@…*/` fill marks that the server fills by text stay in `app.js`.
- The Checklist (about 1,450 lines) is split into five files, so each file stays under 800 lines.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency, no build step.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/page/app.js` — the sections leave; it imports the modules and calls their init functions before `readUrl(true)`.
- `apps/dashboard/page/js/chat/panel.js` (337 lines), `stream.js` (407), `composer.js` (151) — new: the chat panel, the event stream, the / and @ menu and pasted images.
- `apps/dashboard/page/js/files/selected-lines.js` (308), `not-pushed.js` (152), `monaco.js` (443) — new: the files views.
- `apps/dashboard/page/js/pr/tabs.js` (78), `body-sections.js` (144), `merged-card.js` (118) — new: the pull request tabs.
- `apps/dashboard/page/js/checklist/sprints.js` (537), `sprint-share.js` (183), `jump-card.js` (89), `view.js` (327), `panel.js` (310) — new: the Checklist.
- `apps/dashboard/test/dashboard-chat`, `-header`, `-insights`, `-page-checklist`, `-page-layout`, `-page-pr-modules`, `-page-sprints-a`, `-page-sprints-b`, `-scope-page`, `-sessions-page`, `-tabs` `.test.mjs`, `dashboard-page-helpers.mjs`, `markdown.test.mjs`, `not-ready.test.mjs`, `pr-update.test.mjs` — the harnesses read the moved code from the new files.
- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — new unit tests of the modules.

## Steps

1. Move the chat panel and the event stream. Done.
2. Move the chat composer. Done.
3. Move the selected lines, the not-pushed view and the Monaco views. Done.
4. Move the pull request tabs, the body sections and the merged card. Done.
5. Move the Checklist sprints and the sprint share. Done.
6. Move the rest of the Checklist (jump card, view, panel). Done.
7. Add the unit test file. Done.

## How to verify

- `node --test --test-timeout=600000 apps/dashboard/test/dashboard-*.test.mjs apps/dashboard/test/scope.test.mjs apps/dashboard/test/insights-math.test.mjs apps/dashboard/test/markdown.test.mjs apps/dashboard/test/stats-panels.test.mjs apps/dashboard/test/watch.test.mjs apps/dashboard/test/ship-modules.test.mjs apps/dashboard/test/not-ready.test.mjs apps/dashboard/test/pr-update.test.mjs`: 347 tests, 347 pass.
- `node --test apps/dashboard/test/chat-pr-checklist-modules.test.mjs apps/dashboard/test/dashboard-page-pr-modules.test.mjs`: 33 tests, 33 pass.
- The full suite runs once at the end of the lane.

## Open items

- `app.js` is still 5,099 lines. Plans 11 and 12 (styles, the entry rename) follow; more sections can leave in later plans.

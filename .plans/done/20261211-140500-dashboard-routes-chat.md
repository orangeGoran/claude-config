# Plan: Move the chat base, the live session and the project chats to route modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 3e-2)
- **Tickets**: #132
- **Waits for**: plan 3e-1 (plan usage and the history)

## Goal

The sections chat, the live session, the chat file check and project chats of `apps/dashboard/server.mjs` move to route modules in `apps/dashboard/routes/`, with `<AREA>_NEEDS` and `<area>Routes(ctx)`, as plans 3a to 3e-1 do. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today a fix to the ⏹ Stop button of a plan chat means a search in `server.mjs` (5,706 lines) for `chatStop`, the `chatPost` wrapper and the `/api/chat/stop` row.
2. After this plan, `chatStop`, `chatPost` and the `/api/chat/*` rows are in `apps/dashboard/routes/chat-actions.mjs` (504 lines); `server.mjs` is 4,387 lines.

## Decisions taken for the owner

- Four modules, so each stays under 800 lines:
  - `routes/chat.mjs` (340 lines): the chat state (`chats`, `loadChat`, `saveChat`, `chatFile`, `planSessions`, …) and the chat file check. No route rows.
  - `routes/chat-session.mjs` (429): the first half of the live session, from its start up to `chatAttach`. No route rows.
  - `routes/chat-actions.mjs` (504): the second half (`chatMessage` up to `chatEvents`), the `chatGet` and `chatPost` wrappers and every `/api/chat*` row.
  - `routes/project-chat.mjs` (117): the project chats of the ⌘N sheet and the rows `/api/project-chat`, `/api/project-chat/archive` and `/api/clipboard-image`.
- The chat module is made after `CTX`, so `CTX` reaches its values through getters (`get chats() { return chat.chats; }`) and lazy functions (`chatMessage: (...args) => chatActions.chatMessage(...args)`), never through copies.
- `server.mjs` spreads the module rows into `ROUTES` at the place of the old rows, so the route order stays the same (the GET chat rows, then the project chat rows, then the POST chat rows).

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/server.mjs` — the sections and rows leave; it builds the four modules from `CTX`, checks them with `contextProblems` and spreads their rows into `ROUTES`.
- `apps/dashboard/routes/chat.mjs`, `chat-session.mjs`, `chat-actions.mjs`, `project-chat.mjs` — new.
- `apps/dashboard/test/dashboard-route-modules.test.mjs`, `dashboard-page-pr-modules.test.mjs`, `dashboard-project-chat.test.mjs` — read the moved code from the new files; the `CTX` check reads getters.
- `apps/dashboard/test/routes-chat*.test.mjs`, `routes-project-chat.test.mjs` — new unit tests of the modules.

## Steps

1. Move the chat state and the chat file check to `routes/chat.mjs`. Done.
2. Move the first half of the live session to `routes/chat-session.mjs`. Done.
3. Move the second half, the wrappers and the `/api/chat*` rows to `routes/chat-actions.mjs`. Done.
4. Move the project chats and their rows to `routes/project-chat.mjs`. Done.
5. Add the unit test files. Done.

## How to verify

- `node --test --test-timeout=600000` on the conductor, watcher, routes, dashboard-chat, route-modules, router, state, project-chat, runs and page-pr-modules test files: 498 tests, 498 pass.
- `node --test apps/dashboard/test/routes-chat*.test.mjs apps/dashboard/test/routes-project-chat.test.mjs apps/dashboard/test/dashboard-route-modules.test.mjs`: 18 tests, 18 pass.
- The full suite runs once at the end of the lane.

## Open items

- `server.mjs` is still 4,387 lines; plan 3f (#133) moves the registry, onboarding and the Shipyard rows.

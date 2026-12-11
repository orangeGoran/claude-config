# Plan: Move plan usage and the history to route modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 3e-1)
- **Tickets**: #131
- **Waits for**: plan 2 (the shared server context), merged

## Goal

The sections plan usage and the history of `apps/dashboard/server.mjs` move to route modules in `apps/dashboard/routes/`, with `<AREA>_NEEDS` and `<area>Routes(ctx)`, as plans 3a to 3d do. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today a fix to the chat history pages means a search in `server.mjs` (6,018 lines) for the transcript reader and its callers.
2. After this plan, the transcript reader, the history pages and the chat images are in `apps/dashboard/routes/history.mjs` (224 lines), and plan usage with its `/api/usage` row is in `routes/usage.mjs` (121 lines); `server.mjs` is 5,706 lines.

## Decisions taken for the owner

- Two modules: `routes/usage.mjs` (the plan usage cache, `usageClaudeSave`, `usageClaudeRefresh`, the `/api/usage` row) and `routes/history.mjs` (the transcript reader, `chatHistory`, `chatImage`).
- `routes/history.mjs` has no route rows: the history is served by the chat rows, which move in plan 3e-2 (#132). Its functions are reached through the module object `history.*`, as `sprints.*` and `conductor.*` are.
- The chat state (`chats`, `loadChat`, `planSessions` and the rest of the chat block) stays in `server.mjs` and comes into `history.mjs` through `CTX`; it moves with the live session in plan 3e-2.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/server.mjs` — the two sections and the `/api/usage` row leave; `CTX` gets the keys the modules need; the modules are created and checked with `contextProblems`.
- `apps/dashboard/routes/usage.mjs`, `routes/history.mjs` — new.
- `apps/dashboard/test/routes-usage.test.mjs`, `routes-history.test.mjs` — new unit tests: the `*_NEEDS` lists, the route rows and the moved functions.

## Steps

1. Move plan usage to `routes/usage.mjs`. Done.
2. Move the history to `routes/history.mjs`. Done.
3. Add the unit test files of the two modules. Done.

## How to verify

- `node --test --test-timeout=600000 apps/dashboard/test/conductor-*.test.mjs apps/dashboard/test/watcher-*.test.mjs apps/dashboard/test/routes-*.test.mjs` and the dashboard chat, route module, router, state, project chat and runs tests: 470 tests, 470 pass.
- The full suite runs once at the end of the server lane (after plan 3f).

## Open items

- None.

# Plan: The route table of the dashboard server

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md
- **Tickets**: #60
- **Sprint**: dashboard-split

## Goal

The request handler of `apps/dashboard/server.mjs` (`const server = http.createServer(…)`) finds its endpoint in one long chain of `if (url.pathname === …)` lines: 96 `url.pathname` checks (`grep -c "url.pathname" apps/dashboard/server.mjs`, 2026-12-05). This plan replaces the chain with one route table, `ROUTES` (one row per method and path), and a small pure router module, `apps/dashboard/router.mjs`, that finds the row of a request. The handlers stay in `server.mjs`. This is plan 1 of the parent plan "Split the dashboard monolith". Plans 2 and 3 move rows of this table, with their functions, into their own modules.

No endpoint changes its answer, with one exception (see **Breaking changes**): a request with no row for its method and path answers 404 (some such requests answer 400 or 500 today).

## Context

- Parent plan sections: Goal, Decisions taken by the owner, Plans in order (item 1).
- Decisions taken for this plan: 1A — modules first, no framework; server first; one area at a time (all from the parent plan, 2026-12-05).
- Open decisions this plan does not take: where the route modules live (plan 2), one request or several for the page (plan 4), UI library (after plan 5).

## Hard rules

- **Restart after dashboard changes:** the plan changes `server.mjs`. The run works in a worktree, so it does not restart; the run report lists "after the merge and `git pull`: run `pgrep -fl chat-relay.mjs`; run `npm run restart` only when it shows that the live chats run under the relay" under Open items. The changelog entry says the same.
- **No npm dependencies:** `router.mjs` uses no import at all; `package.json` does not change.
- **Public repo: no private data:** the new files hold code and made-up test values only (`Ana Example`, project `demo`).
- **Global rules affect every project:** not touched; no change to the root `CLAUDE.md`, `skills/` or the bootstrap templates.
- **Never stop processes by name:** the tests start their test dashboards with the existing `start()` / `stop()` helpers of `dashboard.test.mjs` (stop by the child process). The browser test stops its two test dashboards by their PID.
- **Tests for logic changes:** new `apps/dashboard/test/router.test.mjs` for the router; new end-to-end cases in `apps/dashboard/test/dashboard.test.mjs` for the table in the real server; one existing source-text test of `dashboard.test.mjs` changes its start mark (step 9).
- **Docs: current state only:** one sentence in `docs/roadmap.md` (Architecture, Server), the status of plan 1 in its Parent plans line, and one rule in `apps/dashboard/AGENTS.md`, all in ASD-STE100, current state only.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| every `/`, `/insights`, `/dashboard` and `/api/*` endpoint of `server` | unchanged | Unchanged: local only (`BIND` and `LOOPBACK` check) and same-origin only (`crossSiteReason()`), both before the route lookup. No new endpoint. No rate limit (none today). |

## Contracts

None. The project has no shared contract source. The paths, methods, request bodies and answers of the endpoints do not change (except the 404 cases under **Breaking changes**). `apps/dashboard/dash.mjs`, the page (`page/app.js`) and Shipyard (`apps/plans-mac/`) call the same paths as before.

## Reference implementation

- Closest existing pattern: a pure helper module with no side effects that `server.mjs` imports, with its own unit test file. Examples: `apps/dashboard/plan-tree.mjs` (`planParent()`, `planTodo()`, `kidCounts()`; "No imports and no side effects: the server gives the data in, the tests check the result") and its test `apps/dashboard/test/plan-tree.test.mjs`; `apps/dashboard/launch-gate.mjs` and `test/launch-gate.test.mjs`.
- Files read end to end: `apps/dashboard/plan-tree.mjs`; the request handler of `apps/dashboard/server.mjs` (from `const json =` to the end of `const server = http.createServer(…)`), `chatKind()` in `server.mjs`, the `start()`, `stop()`, `get()` and `post()` helpers of `apps/dashboard/test/dashboard.test.mjs`.
- Mirror:
  - `plan-tree.mjs` header comment and doc comments → `router.mjs` header comment ("Pure helpers of the route table (server.mjs, `ROUTES`)") and doc comments.
  - `plan-tree.mjs` → `planTodo()` (pure, gives a value) → `router.mjs` → `findRoute()`, `routeProblems()`.
  - `test/plan-tree.test.mjs` → `test/router.test.mjs`.
  - the `if (url.pathname === …)` chain of `server` → the `ROUTES` array in `server.mjs`, directly above `const server`.
- Deviations: the server checks its own table at startup (`routeProblems(ROUTES)`, exit 1 with a message when it gives a problem) — the table lives in `server.mjs`, which starts listening on import, so a unit test cannot import the real table; the startup check makes every server test check it.

## Affected files

- `apps/dashboard/router.mjs` — new: `ROUTE_METHODS`, `findRoute()`, `routeProblems()`.
- `apps/dashboard/test/router.test.mjs` — new: unit tests of the router.
- `apps/dashboard/server.mjs` — modified: import from `./router.mjs`; the wrappers `planPost()`, `chatPost()`, `chatGet()`; the `ROUTES` table; the request handler uses `findRoute()`; the startup check.
- `apps/dashboard/test/dashboard.test.mjs` — modified: new top-level `test('route table: …')` cases (the file has no `describe` blocks); in the test "the page: the Ship | Stats switch, the Insights section and the page switch wiring", the start mark of `pageBlock(server, "url.pathname === '/api/insights'", 'return res.end(body)')` changes to the text of the new `/api/insights` row.
- `apps/dashboard/AGENTS.md` — modified: one rule "A new endpoint is one row of `ROUTES`".
- `docs/roadmap.md` — modified: the Architecture → Server line names the route table and `router.mjs`; the parent plan line says plan 1 is built.
- `changelog.d/20261205-dashboard-route-table.yaml` — new: internal entry.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `findRoute()`, `routeProblems()`, `ROUTE_METHODS` | `apps/dashboard/router.mjs` | named exports | `server.mjs` (`import { findRoute, routeProblems } from './router.mjs';`, next to the `./plan-tree.mjs` import) and `test/router.test.mjs` | none |
| `ROUTES` | `apps/dashboard/server.mjs`, above `const server` | not exported | the request handler of `server` in the same file | every endpoint of the old chain is one row (or one row per method) |

No new route, module registry, queue or process.

## Breaking changes

- **GET to any `/api/chat…` path with no GET row** (an unknown path such as `GET /api/chat/nope` or `GET /api/chatx`, and a POST-only path such as `GET /api/chat/send`): before, it entered the `url.pathname.startsWith('/api/chat')` block and answered 400 `bad request` when the query was bad, else fell through to 404. After: 404 `not found`. No caller sends such a path (`grep -rn "/api/chat" apps/dashboard/page/app.js apps/dashboard/dash.mjs` shows only the known paths).
- **POST to an unknown path or to a GET-only path** (for example `POST /api/nope`, `POST /api/scout`, `POST /api/app` or `POST /api/chat/history` with `{}`): before, it read the body and answered 400 `bad request` when the body had no valid `project` and `slug` (the `if (!proj || !safeName(b.slug))` check before the per-plan routes), else 404. After: 404 `not found`, and the body is not read (so a JSON `null` body, which gives a 500 today when `b.project` is read, also gives 404). No caller sends such a request: `dash.mjs`, the page and Shipyard (`apps/plans-mac/src/main.swift`) call only known paths with their own method. No existing test expects the old 400 (`get('/api/app/build')` in `dashboard.test.mjs` and the GET to `/api/unqueue` in `watcher.test.mjs` stay 404).
- **The source text of the `/api/insights` handler**: one test reads it by its old start mark (see **Affected files**).
- Every known path keeps its method rule. A path that today answers to any method (no `req.method` check: `/`, `/insights`, `/dashboard`, `/api/usage`, `/api/state`, `/api/lanes`, `/api/lanes-all`, `/api/onboarding`, `/api/scan`, `/api/discover`, `/api/plan`, `/api/log`, `/api/report`, `/api/events`, `/api/pr`, `/api/pr-diff`, `/api/pr-image`, `/api/local`, `/api/local-file`, `/api/pr-file`) gets method `*`. Tightening them to GET is not part of this plan.

## Steps

1. Create `apps/dashboard/router.mjs`, with a header comment as in `plan-tree.mjs` (pure, no imports, no side effects) and doc comments in ASD-STE100:
   - `export const ROUTE_METHODS = ['GET', 'POST', '*'];`
   - `export function findRoute(routes, method, pathname)`: gives the first row of `routes` whose `path` is equal to `pathname` (exact match: no prefix, no trailing-slash match, no pattern) and whose `method` is `'*'` or equal to `method`; else `null`.
   - `export function routeProblems(routes)`: gives an array of problem texts, empty when the table is good. A problem is: a row whose `method` is not in `ROUTE_METHODS`; a `path` that is not a string starting with `/`; a `handler` that is not a function; two rows with the same `method` and `path`; a `'*'` row and another row with the same `path`, in either order (with both, the answer would depend on the row order; the table must not depend on it).
2. Create `apps/dashboard/test/router.test.mjs` with the unit tests of **Tests → Unit tests**. Run `node --test apps/dashboard/test/router.test.mjs`.
3. In `apps/dashboard/server.mjs`, add `import { findRoute, routeProblems } from './router.mjs';` next to the `./plan-tree.mjs` import.
4. In `server.mjs`, directly above `const server = http.createServer`, add the wrappers. Each handler gets one argument `c = { req, res, url, slug, pname, getProj, b, proj }` (`b` and `proj` are null for a row that is not `'POST'`; `slug`, `pname` and `getProj` as the handler computes them today). Each handler is `async` (many bodies use `await`). A handler takes from `c` only the names its body reads (for example `async ({ res, getProj }) => { const proj = getProj(); … }`). It never takes a name that its body declares again: many GET bodies declare `const proj = getProj()`, and two declare a local `body`; a parameter with the same name is a SyntaxError, and the server does not start.
   - `planPost(fn)`: gives a handler that answers 400 `{ error: 'bad request' }` when `!c.proj || !safeName(c.b.slug)`, else returns `fn(c)`. This is the check `if (!proj || !safeName(b.slug))` before the per-plan POST routes today.
   - `chatPost(fn)`: for the paths of today's `CHAT_POSTS`. `const k = chatKind(c.b)`. When `k` is set: `k.bad` → 400 `bad request`; `!ownsConductors()` → 200 `{ ok: false, output: NOT_OWNER }`; else `json(c.res, 200, await fn(k.proj, k.slug, c.b))`. When `k` is null: the `planPost` check, then `json(c.res, 200, await fn(c.proj, c.b.slug, c.b))`. Keep the comment "the delivery fields are never read from a body: chatMessage gets three arguments here".
   - `chatGet(fn)`: for the GET chat paths. The code of today's `startsWith('/api/chat')` block before its first path check (`chatKind({ group, lead, slug })`, the `k.bad` check, `proj = k ? k.proj : getProj()`, the `!proj || !safeName(slug)` check), then `fn(c, proj)`. The function given to `chatGet()` gets `(c, proj)`; the handler that `chatGet()` gives back, as every row handler, takes only `c`.
5. In `server.mjs`, add `const ROUTES = [ … ];` below the wrappers, with the rows of today's chain above `if (req.method === 'POST')`, in the same order. Do it in two parts, and run `node --check apps/dashboard/server.mjs` after each: 5a the rows from `/` to `/api/events`; 5b the rows from `/api/ledger` to `/api/pr-file`. Copy each body as it is (keep its comments); the old chain stays and answers the requests until step 7 deletes it, so the tree builds and the tests pass after each part. Method `'GET'` where the old line checks `req.method === 'GET'`, else `'*'` (the list under **Breaking changes**). `'/'`, `'/insights'` and `'/dashboard'` are three rows with one shared handler (it does not read the path). A body that today branches on `url.pathname` becomes one row per path, each with only its own branch and the shared checks before it: `/api/pr` and `/api/pr-diff`; `/api/local` and `/api/local-file`. No handler reads `url.pathname`. The five GET chat paths (`/api/chat`, `/api/chat/history`, `/api/chat/meta`, `/api/chat/image`, `/api/chat/events`) use `chatGet()`.
6. In `server.mjs`, add the POST rows to `ROUTES`, in the same order as today, in two parts with `node --check apps/dashboard/server.mjs` after each: 6a the rows from `/api/launch` to `/api/conductor/ask`; 6b the `CHAT_POSTS` rows and the `planPost()` rows from `/api/launch-generic` to `/api/pr-action`. Each is `{ method: 'POST', path, handler }`. The rows after today's `if (!proj || !safeName(b.slug))` line use `planPost()`. The seven `CHAT_POSTS` paths use `chatPost()` with `chatMessage`, `chatAnswer`, `chatStop`, `chatSetMode`, `(p, s) => chatRestart(p, s, true)`, `(p, s) => chatRestart(p, s, false)` and `(p, s, b) => chatSwitch(p, s, String(b.id || ''))`. `/api/local-push` and `/api/local-discard` are two `planPost()` rows that each keep the `head` and `sig` check and call `localPush` or `localDiscard` directly (no `url.pathname` ternary). The seven `/api/chat/*` lines of today's per-plan block (after the `if (!proj || !safeName(b.slug))` line) get no row of their own: `chatPost()` already covers the plan chat, and a second row with the same method and path would stop the server at the startup check.
7. In `server.mjs`, keep the lines that compute `url`, `slug`, `pname` and `getProj` above the `try`, as today (inside the `try`, a bad URL would become a 500). Change the body of `try` in the request handler to: `const route = findRoute(ROUTES, req.method, url.pathname)`; no route → `return json(res, 404, { error: 'not found' })`; `let b = null, proj = null;`; a `'POST'` row → `b = await body(req); proj = safeName(b.project) ? projByName(b.project) : null;` (the same two lines as today, so a JSON `null` body still gives the same 500); then `return await route.handler({ req, res, url, slug, pname, getProj, b, proj })`. Keep the two 403 checks, the `changes` lines, the `catch` (500) and the `finally` as they are. Delete the old chain and the `CHAT_POSTS` constant.
8. In `server.mjs`, directly below `ROUTES`, add the startup check: `const routeErrs = routeProblems(ROUTES); if (routeErrs.length) { console.error('Bad route table:\n' + routeErrs.join('\n')); process.exit(1); }`.
9. In `apps/dashboard/test/dashboard.test.mjs`, test "the page: the Ship | Stats switch, the Insights section and the page switch wiring": change only the start mark of `pageBlock(server, "url.pathname === '/api/insights'", 'return res.end(body)')` to the first text of the new `/api/insights` row (for example `path: '/api/insights'`). Keep its two asserts (the body is built before the headers; the read error is a 500 with a fixed message and `redact()`). Then run `node --test apps/dashboard/test/dashboard.test.mjs` (alone, as `apps/dashboard/AGENTS.md` says): every other existing test passes with no change.
10. In `apps/dashboard/test/dashboard.test.mjs`, add top-level `test('route table: …')` cases with the cases of **Tests → End-to-end tests**, using the existing `get()`, `raw()` and `fetch` against `port`. Run the file again. Then write a route inventory into the run report: each `ROUTES` row, one test that calls it over HTTP with that method (find it with `grep` for the path in `apps/dashboard/test/`, then open the match: a path in a comment or a source-text check does not count), and the assert on its answer. A row with no such test gets one case in the route table tests: a read gets a status-code case; a row that writes gets a case with a bad request (400, no write), when the row has such a check. A row that writes and has no safe case is listed under Open items.
11. In `apps/dashboard/AGENTS.md`, add one rule: "**A new endpoint is one row of `ROUTES`.** Add `{ method, path, handler }` to `ROUTES` in `server.mjs`; `findRoute()` in `router.mjs` matches the exact path, and the server does not start when `routeProblems()` finds a duplicate. Use `planPost()` for a POST that needs a project and a plan slug. Examples: the `/api/scout` row (GET); the `/api/archive` row (`planPost()`)."
12. In `docs/roadmap.md`, Architecture → **Server**, add one sentence: "Each endpoint is one row of the route table `ROUTES`; `apps/dashboard/router.mjs` finds the row of a request." In the same file, Parent plans → **Split the dashboard monolith**, change "plan 1 (the route table, `.plans/20261205-210714-dashboard-route-table.md`) is planned" to "plan 1 (the route table, `.plans/done/20261205-210714-dashboard-route-table.md`) is built", as the other parent plan lines name a finished plan.
13. Add the release note with `/changelog-entry`: `changelog.d/20261205-dashboard-route-table.yaml`, `kind: changed`, `audience: internal`, `scope: dashboard`. `internal` because no caller in the repo (the page, `dash.mjs`, Shipyard, the scripts) sends the requests whose answer changes (an unknown path, or a POST to a GET-only path; see **Breaking changes**), and the server answers only local, same-origin requests (`crossSiteReason()`); a caller outside the repo was not checked and is not expected. So nothing changes for any user (`changelog.d/README.md`, "Choose an audience"). The summary says that nothing changes for the user, that those requests now answer 404, and that after the pull the owner runs `pgrep -fl chat-relay.mjs` and restarts the dashboard with `npm run restart` only when the live chats run under the relay.

## Tests

### Unit tests

In `apps/dashboard/test/router.test.mjs` (`node:test`, `node:assert/strict`, as `test/plan-tree.test.mjs`):

- `findRoute` gives the row for an exact `GET` match, and `null` for the same path with `POST` when the table has only a `GET` row.
- `findRoute` gives a `'*'` row for `GET`, `POST` and `HEAD`.
- `findRoute` gives the `GET` row for `GET` and the `POST` row for `POST` when one path has both (as `/api/launch-gate`).
- `findRoute` does not match a prefix, a longer path or a trailing slash: a table with `/api/chat` gives `null` for `/api/chatx`, `/api/chat/nope` and `/api/chat/`.
- `findRoute` gives `null` for an empty table.
- `routeProblems` gives `[]` for a good table.
- `routeProblems` gives one problem each for: method `'PUT'`; path `'api/x'` (no leading `/`); a handler that is not a function; two `GET /api/x` rows; a `'*'` row and a `POST` row with the same path, in both orders (the `'*'` row first, and the `POST` row first).

### End-to-end tests

In `apps/dashboard/test/dashboard.test.mjs`, top-level `test('route table: …')` cases, against the test dashboard of the file:

- `GET /api/scout` → 200; `POST /api/scout` with `{}` → 404 `{ error: 'not found' }` (changed: was 400 `bad request`; a GET-only row takes no POST).
- `POST /api/state` → 200 with the plan list (a row with no method check keeps method `*`).
- `GET /api/launch-gate` → 200; `POST /api/launch-gate` with `{ maxRuns: 0 }` → 400 `maxRuns must be 1 to 50` (two methods on one path).
- `POST /api/archive` with `{ project: 'nope', slug: 'x' }` → 400 `bad request` (the `planPost()` check).
- `POST /api/chat/send` with `{ group: 'nope', slug: 'conductor', text: 'hi' }` → 400 `bad request` (the `chatKind()` branch of `chatPost()`).
- `GET /api/chat/nope` with no query → 404 (changed: was 400 `bad request`).
- `POST /api/archive` with a body that is not JSON (`not json`) → 400 `bad request` (as today: `body()` gives `{}`).
- `POST /api/nope` and `POST /api/launchers` with `Origin: https://evil.example`, sent with the `raw()` helper as the test "refuses requests from other websites and from unknown host names" does → 403 for both (the cross-site check stays before the route lookup, for a known and an unknown path).
- `HEAD /api/state` → 200 (a `'*'` row takes any method).
- `POST /api/state` with the body `null` → 200 (as today: a `'*'` row does not read the body).
- `POST /api/nope` with `{}` → 404 `{ error: 'not found' }` (changed: was 400 `bad request`). This case fails on the old code, so it proves that the table is live.
- `POST /api/nope` with the body `null` → 404 (changed: was 500, because the body is no longer read for an unknown path).
- `GET /api/nope` → 404 `{ error: 'not found' }`.
- The source of `server.mjs` (`readFileSync(SCRIPT, 'utf8')`, as the other source-text tests of the file) has no `url.pathname ===`: the chain is gone and no handler reads the path.
- The whole existing `dashboard.test.mjs` (with the one start mark of step 9), `watcher.test.mjs`, `conductor.test.mjs` and `insights.test.mjs` suites pass: they call most endpoints through HTTP. The route inventory of step 10 shows which rows they cover.

### Harness constraints

- A unit test cannot import the real `ROUTES`: `server.mjs` starts listening when it is imported. The startup check (step 8) makes every test that starts a server check the real table; the unit tests check `routeProblems()` itself.
- The test dashboard runs with `DASH_WATCH_MS: '0'`, so `ownsConductors()` paths of `chatPost()` with a good conductor chat are covered only by the existing conductor tests (`test/conductor.test.mjs`), not by the new block.

### AI output

None. No line is about text an AI model writes.

## Browser test

- Routes: `/dashboard` (the plan list loads, a plan opens with its chat and PR tab), `/insights` (the panels load), the 🔭 Scout and 🚢 Fleet drawers, Settings (open only: the profile notes block a save to `/api/registry`).
- Siblings: the Checklist drawer (`/api/ledger`, `/api/sprint`) and a chat send (`/api/chat/send`), as they use the wrappers. The chat send starts a real `claude` under the relay; with no keychain link it answers "Not logged in". The same answer from both dashboards is a pass. After the test, end each chat process that the send started by its PID.
- Same in every place: None. No line says that one behavior holds in several places.
- Widths: 1440 px only; no screen changes, so 390 px gives nothing new.
- Account and data: follow `~/.claude/browser-usability-test/projects/plans-dashboard/notes.md` (no accounts, no login). The real service on `http://127.0.0.1:4899` has the real registry and allows only read-only clicks, so its data cannot match a fixture: it gets one read-only look at the routes above, as the visual baseline of `/skill-3-test`. The old-vs-new compare runs on made-up data:
  - Make one fixture folder that holds both a HOME (with a registry of one made-up project) and that project (a temporary git repo with two plan files, inside the fixture folder). No real data.
  - Copy the fixture folder twice (`cp -R`), so each dashboard has its own HOME and its own project with the same starting state. Then write the registry of each copy again, so its `root` names the project of that copy (the copied registry still names the project of the fixture folder).
  - Old code: the notes' way for an old version (a `git worktree` of `origin/main`, or `git archive origin/main` unpacked whole into the scratchpad), with `DASH_NO_SUMMARY=1 DASH_NO_OPEN=1 DASH_WATCH_MS=0`, a free `DASH_PORT` and a free `QA_REPORTS_PORT` (the notes name 4911 and 4912; a fixed port can hold a stale test dashboard, so check that each port is free first, as `apps/dashboard/AGENTS.md` says), and the first copy as HOME. New code: this worktree, the same variables on two other free ports, and the second copy as HOME.
  - In every click script, block `POST /api/launch*` and `POST /api/registry` with `page.route`, as the notes say (`GET /api/registry` stays open, so Settings can open). Do the same clicks in the same order on each dashboard, the chat send included. Before the chat send, check that every project root of the dashboard's `/api/state` is in its own copy (`apps/dashboard/AGENTS.md`). Stop both dashboards by their PID.
- What to compare: the old test dashboard against the new one, screen by screen: the same plans, the same drawers, no error line in the page, and the same status code for each request in the browser network log (the server does not log its answers). A `404 { error: 'not found' }` that the new dashboard gives and the old one does not is a failure; a 404 that both give (for example `/api/chat/image` for a missing picture) is not. Nothing must differ.

## How to verify

```bash
node --test apps/dashboard/test/router.test.mjs
node --test apps/dashboard/test/dashboard.test.mjs
node --test apps/dashboard/test/conductor.test.mjs
node --test apps/dashboard/test/watcher.test.mjs
node --test apps/dashboard/test/insights.test.mjs
grep -n "const ROUTES = \[" apps/dashboard/server.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```

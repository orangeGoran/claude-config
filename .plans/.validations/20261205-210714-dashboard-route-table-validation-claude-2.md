**Validation round:** 2

## Plan validation: 20261205-210714-dashboard-route-table.md

**Verdict:** APPROVE WITH CHANGES

All round 1 fixes are in the plan. Every expected status code in Tests → End-to-end tests matches today's code (`apps/dashboard/server.mjs:7658-8166`) and the planned code. No blocking issue. Four small changes are recommended.

### Blocking issues

None.

### Non-blocking concerns

- [Steps / buildability] Step 4 says each handler gets `c = { req, res, url, slug, pname, getProj, b, proj }`, and step 5 says "Move each body as it is". Many GET bodies declare their own `const proj = getProj()` (for example `server.mjs:7696`, `7750`, `7755`, `7845`, `7857`, `7866`, `7874`), and `/api/state` and `/api/insights` declare a local `body` (`7681`, `7687`). A handler written as `({ proj, getProj, ... }) => { const proj = getProj(); ... }` is a SyntaxError ("Identifier 'proj' has already been declared"), so the server does not start. — Suggestion: in step 4 or 5, say that each handler destructures only the fields its body reads, and that a GET handler never destructures `proj` (or that each handler keeps the `c.` prefix).
- [Breaking changes, wording] The first bullet says "GET to an unknown `/api/chat…` path". A GET to a known POST-only chat path also changes: `GET /api/chat/send` with no query enters the `startsWith('/api/chat')` block (`server.mjs:7826`), `getProj()` gives null and the answer is 400 (`7831`); after the change it is 404 (no GET row). — Suggestion: write "a GET to any `/api/chat…` path that has no GET row (an unknown path or a POST-only path such as `/api/chat/send`)".
- [Unit tests / step 1 wording] Step 1 says a `'*'` row and another row with the same path are a problem because "the second one can never match". That is only true when the `'*'` row comes first; when the `'*'` row comes second, the other row matches its own method and the `'*'` row takes the rest. Flagging both orders is a good, stricter rule. — Suggestion: give the reason as "the table must not depend on row order", and add the reversed order (`POST` row first, then `'*'`) to the `routeProblems` unit test.
- [Browser test, verify step that cannot fail] "no 404 in the server log": the request handler does not log a 404 (`server.mjs:8160` writes only the answer). This check can never fail. — Suggestion: check the network log of the page (no 404 or 400 answer on `/api/*`) in both test dashboards.
- [Browser test, edge] A chat send on a throwaway HOME starts a real `claude` under the chat relay. Without the keychain link it says "Not logged in" (`apps/dashboard/AGENTS.md`, "A real claude under a throwaway HOME needs the keychain"), and the relay process outlives the test dashboard, so "Stop both by their PID" leaves it running. — Suggestion: accept the same answer from both dashboards (for example "Not logged in") as the pass, and end each chat process that the test started by its PID (the `chats/<port>/` files under the throwaway HOME give the socket).
- [Steps size] Steps 5 and 6 move about 90 bodies each, far more than 2–5 minutes. They are mechanical, and step 9 runs the full file after them. — Suggestion: split step 5 into "GET rows up to `/api/lead`" and "chat GET rows, PR and local rows", and step 6 into "POST rows before the slug check" and "`planPost()` and `chatPost()` rows", with `node --check apps/dashboard/server.mjs` after each part.

### Status-code check (the points the caller asked for)

- `HEAD /api/state` → 200: `crossSiteReason()` (`server.mjs:189-199`) checks only Host, `Sec-Fetch-Site` and `Origin`; `raw()` (`dashboard.test.mjs:2118-2124`) with `{ Host: '127.0.0.1:<port>' }` passes; `/api/state` has no method check today (`7680`) and is a `'*'` row after; Node sends no body for HEAD; `raw()` resolves on `end` with the status. `changes` is true for HEAD, so the state cache is cleared, as today. Correct.
- `POST /api/archive` with `not json` → 400: `body()` gives `{}` on a parse error (`7654`), `proj` is null (`7886`), not a `CHAT_POSTS` path, the slug check gives 400 (`8110`). After: the `'POST'` row reads the body the same way, `planPost()` gives 400. Correct.
- `POST /api/scout` with `{}` → old 400 (no POST row before `8110`), new 404. Correct, marked "changed".
- `POST /api/state` → 200 today (`7680`, no method check, body not read) and after (`'*'` row, the body is read only for a `'POST'` row). Correct.
- `GET /api/launch-gate` → 200 (`7716-7730`); `POST` with `{ maxRuns: 0 }` → 400 `maxRuns must be 1 to 50` (`7913`). Correct.
- `POST /api/archive` `{ project: 'nope', slug: 'x' }` → 400 (`8110`). Correct.
- `POST /api/chat/send` `{ group: 'nope', slug: 'conductor', text: 'hi' }` → `chatKind()` (`2331-2338`) gives `{ bad: true }` (no group `nope`), 400 (`8098`), before `ownsConductors()`. Correct with `DASH_WATCH_MS: '0'`.
- `GET /api/chat/nope` with no query → old: `chatKind()` null, `getProj()` null, 400 (`7831`); new 404. Correct, and it fails on the old code.
- `POST /api/nope` and `POST /api/launchers` with `Origin: https://evil.example` through `raw()` with `Host: self` → 403 before any lookup (`7662-7663`). Correct (same as today; a guard, not a change).
- `POST /api/nope` `{}` → old 400 (`8110`), new 404. `GET /api/nope` → 404 both. Correct.
- The source check "no `url.pathname ===`": all 96 matches are in the request handler (`7672-8155`); the QA report server below (`8189` on) has none. The new mark `path: '/api/insights'` does not occur anywhere in `server.mjs` today, so step 9's `pageBlock()` finds the new row, and its end mark `return res.end(body)` follows it.

### Breaking changes: consumer search

- Source-text tests of `server.mjs`: only `dashboard.test.mjs:4136` uses a chain mark (`url.pathname === '/api/insights'`); listed. The other source checks (`661`, `667-668`, `2322`, `2327`, `2340`, `3349`, `4226`, `4252-4253`, `5971`) read text that moves unchanged with its body or lives outside the handler.
- HTTP callers: `dash.mjs` (13 POST calls, all to POST rows), `page/app.js` (every `post(`/`fetch(` path has a row with its method), `apps/plans-mac/src/main.swift:388,506,877` (GET `/api/app`, POST `/api/app/build`, POST `/api/chat/answer`), `restart.mjs:54`, `scripts/docs-media.mjs:231`, `state-load.mjs` (GET `/api/state`, `/api/usage`). None sends a request whose answer changes.
- Tests that expect 400 on chat paths (`conductor.test.mjs:1384-1389`, `1860-1873`) use known paths with their own method; unchanged. `watcher.test.mjs:3887` (GET `/api/unqueue` → 404) stays 404.
- `scripts/docs-media.mjs:59` copies the whole `apps/dashboard` folder, so the new `router.mjs` import works in the docs copy. No other file lists the dashboard modules (`grep plan-tree.mjs` outside `apps/dashboard` finds only changelog entries).
- The list is complete, apart from the wording point above.

### Edge cases the plan should address

- A handler that destructures `proj` and declares `const proj` — the server does not start (see the first concern).
- `routeProblems` with the `'*'` row after the other row — the unit test should prove both orders are flagged.
- The relay chat that the browser test starts outlives both test dashboards — it must be ended by PID.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`plan-tree.mjs:2` header, `launch-gate.mjs`, `chatKind()`, `CHAT_POSTS`, `start()`/`stop()`/`get()`/`post()`/`raw()`/`pageBlock()`, the 96 count)
- [x] Reference implementation mirrored, deviations justified (startup check)
- [x] Breaking changes for changed symbols listed (consumer search done; one wording gap)
- [x] Wiring & registration matches the code (`chatMessage` and the other chat functions are declared above the handler, `server.mjs:6266-6547`, so `chatPost(chatMessage)` at table build time has no TDZ error; `PAGE` at `8178` is read only at request time; the startup check runs before `server.listen` at `8531`)
- [x] Scope stays inside the goal; no open decision is taken silently (POST to a GET-only path → 404 goes slightly past the parent's "unknown path" wording, and the plan says so)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no auth or tenants; cross-site 403 covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (the relay chat of the browser test needs a stop step)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (the commands are real and can fail; the browser test's "no 404 in the server log" cannot fail)

```
Update the plan at .plans/20261205-210714-dashboard-route-table.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 4 or step 5, say that each handler destructures only the fields its body reads, and that a GET handler never destructures `proj` or `body` (its moved body declares `const proj = getProj()` or a local `body`; a duplicate name is a SyntaxError and the server does not start). (evidence: apps/dashboard/server.mjs:7696, 7681)
2. In Breaking changes, widen the first bullet to "a GET to any /api/chat… path that has no GET row (an unknown path, or a POST-only path such as GET /api/chat/send)". (evidence: apps/dashboard/server.mjs:7826-7831)
3. In step 1, give the reason for the '*' rule as "the table must not depend on row order", and in Tests → Unit tests add the reversed case (a POST row first, then a '*' row with the same path) to routeProblems. (evidence: plan step 1)
4. In Browser test, replace "no 404 in the server log" with "no 404 or 400 answer on /api/* in the page's network log"; the handler does not log a 404. (evidence: apps/dashboard/server.mjs:8160)
5. In Browser test, accept the same chat-send answer from both dashboards (for example "Not logged in", apps/dashboard/AGENTS.md keychain rule) as the pass, and end each chat process that the test started by its PID; the chat relay outlives the test dashboards.
6. Split step 5 and step 6 into smaller parts, each followed by `node --check apps/dashboard/server.mjs`.

ADD THESE EDGE CASES:
- A '*' row after a GET or POST row with the same path is flagged by routeProblems.
- The relay chat started by the browser test is ended by PID after the test.

Do not change anything the validation did not flag.
```

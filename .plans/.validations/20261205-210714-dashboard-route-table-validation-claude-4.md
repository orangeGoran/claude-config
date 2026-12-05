**Validation round:** 4

## Plan validation: 20261205-210714-dashboard-route-table.md

**Verdict:** APPROVE WITH CHANGES

Focus of this round: the round 3 changes (Goal "one exception", step 4 `async` handlers, step 6 no own row for the seven per-plan `/api/chat/*` lines, step 13 `audience: internal`, `POST /api/state` with a `null` body, the Browser test with two fixture copies). No step, test or section contradicts another one. The findings below are small and none is blocking.

### Blocking issues

None.

### Non-blocking concerns

1. [Browser test / verify can fail for the wrong reason] "What to compare" asks for "no 404 answer in the browser network log" and also "the same status codes as the old dashboard". The server gives real 404 answers for known rows: `GET /api/sprint` → 404 `sprint not found` (apps/dashboard/server.mjs:7808), `GET /api/chat/image` → 404 `image not found` (server.mjs:7838), `GET /api/pr-image` (server.mjs:7861), `POST /api/project-chat/archive` → 404 `not a project chat` (server.mjs:8033). If the page sends one of them during the clicks, the old and the new dashboard both answer 404: the second rule passes and the first rule fails. Suggestion: "no 404 `{ error: 'not found' }` answer (the no-row answer) in the new dashboard that the old one does not give".
2. [Browser test / fixture] "a HOME with a registry of one made-up project (a temporary git repo with two plan files). Copy it twice (`cp -R`)" gives each dashboard its own project only when the git repo is inside the fixture folder. The registry is under HOME (`REG_FILE = path.join(HOME, '.claude', 'pipeline-projects.json')`, server.mjs:68-69), so the HOME copy is isolated, but a repo outside the fixture folder is shared by both dashboards. The pre-write `/api/state` check would catch it, but the plan should say where the repo lives: "put the project repo inside the fixture folder".
3. [Docs: current state only] `docs/roadmap.md:45` says "plan 1 (the route table, `.plans/20261205-210714-dashboard-route-table.md`) is planned". After this plan ships, the plan file moves to `.plans/done/` and the work is built, so that line is wrong (status and link). Step 12 edits only the Architecture → Server line (docs/roadmap.md:16). Other finished entries use the `.plans/done/` path and "is built" (docs/roadmap.md:27). Suggestion: step 12 also changes line 45 to "plan 1 (… `.plans/done/20261205-210714-dashboard-route-table.md`) is built" (and the parent plan's item 1, if the pipeline does not do it).
4. [Clarity, step 4] "Each handler gets one argument `c`" and then `chatGet(fn)` calls `fn(c, proj)`. Not a contradiction (the row's handler is the wrapper result, which takes one argument), but one sentence would avoid a wrong reading: "the function given to `chatGet()` gets `(c, proj)`; the row's handler still takes only `c`".

### Checks done (no finding)

- Goal "one exception": every changed answer in **Breaking changes** is a request with no row for its method and path (GET `/api/chat…` with no GET row: server.mjs:7826-7843; POST to an unknown or GET-only path: server.mjs:8110, 8160; `null` body: server.mjs:7885-7886). No `'*'` path (Breaking changes last bullet) also has a POST row (POST paths server.mjs:7887-8155), so the `'*'`-conflict check of `routeProblems()` does not fire on the real table. PUT/DELETE/HEAD to a GET or POST row: 404 before and after.
- Step 4 `async` and names: every identifier passed directly into a wrapper at `ROUTES` time is declared above `const server` (`chatMessage` 6266, `chatAnswer` 6370, `chatStop` 6400, `chatRestart` 6429, `chatSwitch` 6512, `chatSetMode` 6547, `chatKind` 2331, `ownsConductors` 6666, `NOT_OWNER` 6841), so no TDZ error at startup. `PAGE` (8178) is read only inside a handler body. `chatStop(p, s)` ignores the third argument `b`; `chatMessage` gets three arguments (its fourth `opts` stays default), as the kept comment says. `chatEvents` (6599) is synchronous, so `return await route.handler(…)` does not hold the `finally`.
- Step 6: the seven per-plan `/api/chat/*` lines (server.mjs:8142-8148) are the same calls as the `k`-null branch of `chatPost()`; no own row is right, and a duplicate row would stop the server at step 8.
- `POST /api/state` with `null` → 200: today the `/api/state` line (7680) is before the POST block, so the body is not read; after, step 7 reads the body only for a `'POST'` row. Consistent with step 4 ("`b` and `proj` are null for a row that is not `'POST'`").
- `POST /api/nope` with `null` → 404 (was 500 at server.mjs:7886); `POST /api/scout` with `{}` → 404 (was 400 at 8110); `GET /api/chat/nope` → 404 (was 400 at 7831); `POST /api/chat/send` with `group: 'nope'` → 400 via `chatKind()` `{ bad: true }` (2335-2337); `POST /api/launch-gate` `{ maxRuns: 0 }` → 400 (7913).
- Step 9: the only source-text use of `url.pathname` in the tests is dashboard.test.mjs:4136; the end mark `return res.end(body)` is searched after the start mark (dashboard.test.mjs:397-400), so the new mark works. `raw()` exists (dashboard.test.mjs:2118). Existing 404 asserts (`get('/api/app/build')` dashboard.test.mjs:2183, GET `/api/unqueue` watcher.test.mjs:3887) stay 404.
- Step 13: `kind: changed` and `audience: internal` are valid values (changelog.d/README.md:12-13, 38-46); no `customer` key (changelog.d/AGENTS.md:7). Repo callers (`dash.mjs`, `apps/plans-mac/src/main.swift`, `scripts/docs-media.mjs`) call only known paths with their own method.
- Browser test isolation: chats are per port (`CHAT_DIR = …/chats/<PORT>`, server.mjs:5449-5453), the registry is per HOME (server.mjs:68-69); both dashboards stop by PID.
- Goal count: `grep -c "url.pathname" apps/dashboard/server.mjs` gives 96, as stated.

### Edge cases the plan should address

- A legitimate 404 of a known row during the browser clicks (sprint, image, project chat) — it must not count as a missing row.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (local single-owner server; 403 cross-site covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (docs/roadmap.md:45 stays "is planned" with the pre-move path; non-blocking)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261205-210714-dashboard-route-table.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Browser test, "What to compare": replace "no 404 answer in the browser network log" with "no 404 `{ error: 'not found' }` answer (the no-row answer) from the new dashboard that the old one does not give"; known rows give real 404s (evidence: apps/dashboard/server.mjs:7808, 7838, 7861, 8033).
2. In Browser test, "Account and data": say that the temporary git repo of the made-up project lives inside the fixture folder, so `cp -R` gives each dashboard its own project (evidence: apps/dashboard/server.mjs:68-69 puts only the registry under HOME).
3. In step 12 (and Affected files), also change docs/roadmap.md:45 so it says plan 1 is built and links `.plans/done/20261205-210714-dashboard-route-table.md` (evidence: docs/roadmap.md:45 "is planned", docs/roadmap.md:27 uses the done path for finished work).
4. In step 4, add: "the function given to `chatGet()` gets `(c, proj)`; the row's handler still takes only `c`".

ADD THESE EDGE CASES:
- A legitimate 404 of a known row during the browser clicks (sprint not found, image not found, not a project chat) is not a missing row.

Do not change anything the validation did not flag.
```

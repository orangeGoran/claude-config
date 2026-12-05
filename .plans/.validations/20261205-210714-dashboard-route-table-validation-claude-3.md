**Validation round:** 3

## Plan validation: 20261205-210714-dashboard-route-table.md

**Verdict:** APPROVE WITH CHANGES

TLDR: Each step still builds on the one before it. Steps 3 to 6 add an unused import, wrappers and an unused `ROUTES`, so `node --check` and the old tests stay green. Step 7 makes the table live, step 8 checks it, and step 9 fixes the one source-text test. I found no blocking issue. There are five small points: handlers must be `async`, the browser chat send on a shared HOME, two wording mismatches, and one clarification for step 6b.

Focus of this round: step 4 (handler parameters), steps 5a/5b and 6a/6b, the Breaking changes bullets, the new end-to-end cases and the Browser test.

### Blocking issues

None.

### Non-blocking concerns

- [Steps / buildability] Step 4 does not say that a handler is `async`, and its example `({ res, getProj }) => { const proj = getProj(); … }` is a plain arrow. Many bodies that step 5 copies "as it is" use `await`, for example `/api/usage` (`apps/dashboard/server.mjs:7678`), `/api/state` (`server.mjs:7681`), `/api/lanes` (`server.mjs:7698`) and `/api/pr` (`server.mjs:7848`). An `await` in a function that is not `async` is a SyntaxError. The `node --check` after 5a catches it, so the run does not break, but it costs a fix loop. Suggestion: in step 4, write that each handler and each wrapper result is `async` (for example `async ({ res, getProj }) => …`), and that step 7 `return await route.handler(…)` then works for all of them.
- [Browser test] Both test dashboards use one HOME, and the plan sends a chat in both (`/api/chat/send`). The chat state of a plan lives under that HOME, so the second send goes into the chat that the first send started (busy, or a resumed session). Then "the same answer from both dashboards" can differ for a reason that has nothing to do with the route table. Evidence: the conductor test runs a second dashboard on the same HOME on purpose (`apps/dashboard/test/conductor.test.mjs:1410`), so the two servers share their chat files. Suggestion: send the chat of the old dashboard to plan 1 and the chat of the new dashboard to plan 2 of the made-up project (it has two plan files), or send the second only after the first chat process has ended and was stopped by its PID.
- [Consistency] Goal (plan line 10) names "two exceptions": a GET to an unknown `/api/chat…` path and a POST to an unknown path. **Breaking changes** (plan lines 70–71) also changes a GET to a POST-only chat path (`GET /api/chat/send`) and a POST to a GET-only path (`POST /api/scout`), and a JSON `null` body from 500 to 404. The end-to-end cases test them. Suggestion: change the Goal sentence to "a request with no row for its method and path answers 404 (see **Breaking changes**)".
- [Consistency] Step 10 says the route table cases use "the existing `get()` and `fetch`". The end-to-end case list (plan line 122) uses the `raw()` helper (`apps/dashboard/test/dashboard.test.mjs:2118`), and the "not json" case needs a plain `fetch` because `post()` always calls `JSON.stringify` (`dashboard.test.mjs:230-232`). Suggestion: in step 10, write "`get()`, `fetch` and `raw()`".
- [Steps] Step 6b says "the `planPost()` rows from `/api/launch-generic` to `/api/pr-action`". In that range of today's code there are seven `/api/chat/*` lines (`server.mjs:8142-8148`) between `/api/vscode` and `/api/pr-refresh`. They must not become `planPost()` rows next to the seven `chatPost()` rows: step 8 would then find duplicate rows and the server exits at start. The startup check catches it, so this is only a clarification. Suggestion: in 6b, write "the seven `/api/chat/*` lines between `/api/vscode` and `/api/pr-refresh` get no row of their own: the `chatPost()` rows cover them".

### Checked and correct (round 2 changes)

- Step 4, handler parameters: a destructured parameter and a `const` of the same name in the body is a SyntaxError, and the rule "take only the names the body reads" avoids it. Bodies that declare `const proj = getProj()`: `server.mjs:7696, 7750, 7755, 7763, 7769, 7845, 7857, 7866, 7874`. Bodies that declare `body`: `server.mjs:7681, 7687`. No POST body declares `proj` or `b` again. No body reads a handler-local name other than `req`, `res`, `url`, `slug`, `pname`, `getProj`, `b`, `proj` (and `k` of the chat blocks, which the wrappers replace).
- Steps 4 and 6, TDZ: `chatPost(chatMessage)` and the other wrapper calls run when `ROUTES` is built, so their arguments must already exist. `chatMessage` (`server.mjs:6266`), `chatAnswer` (6370), `chatStop` (6400), `chatRestart` (6429), `chatSwitch` (6512), `chatSetMode` (6547), `chatKind` (2331), `ownsConductors` (6666) and `NOT_OWNER` (6841) are all above `const server` (7658). `PAGE` (8178) is below, but only the `/` handler reads it, at request time. No startup ReferenceError.
- Step 4, `chatPost()` with three arguments keeps "chatMessage gets three arguments" (`server.mjs:8101-8102`; `chatMessage` has a fourth `opts` parameter at 6266). A JSON `null` body still throws in `chatKind(c.b)` (`q.group`, `server.mjs:2332`) or earlier at `b.project` in step 7, so the 500 stays as today for a known path.
- Steps 5a/5b and 6a/6b: the split points exist in the order stated: `/` … `/api/events` (`server.mjs:7672-7791`), `/api/ledger` … `/api/pr-file` (7793-7883), `/api/launch` … `/api/conductor/ask` (7887-8093), `CHAT_POSTS` and `/api/launch-generic` … `/api/pr-action` (8095-8158). While the old chain stays, `ROUTES` is unused, so `node --check` and the tests pass after each part, as the plan says.
- Method list: the `'*'` list in **Breaking changes** (plan line 73) matches every chain line with no `req.method` check (`server.mjs:7672, 7678, 7680, 7695, 7704, 7735, 7744, 7749, 7754, 7762, 7768, 7775, 7844, 7855, 7865, 7872`). No POST path is equal to a `'*'` path, so `routeProblems()` finds no overlap. The paths with two rows (`/api/launch-gate`, `/api/fleet`, `/api/registry`, `/api/sprint`) are GET + POST, which is allowed.
- New end-to-end cases, against today's code: `POST /api/scout {}` → 400 today (`server.mjs:8110`), 404 after; `GET /api/chat/nope` with no query → 400 today (`server.mjs:7830-7831`), 404 after; `POST /api/nope` with `null` → 500 today (`b.project` on `null`, `server.mjs:7886`), 404 after; `POST /api/chat/send` with group `nope` → 400 (`chatKind`, `server.mjs:2335-2337`, `8098`); `POST /api/archive` with `not json` → `body()` gives `{}` (`server.mjs:7654`) → 400. Each changed case can fail on the old code.
- Source-text case: every `url.pathname` in `server.mjs` is inside the request handler (`grep -c "url.pathname"` gives 96; the QA server uses a bare `pathname`, `server.mjs:8475`), so "no `url.pathname ===`" can pass after step 7 and fails before it.
- Step 9: `pageBlock()` takes the first `to` after `from` (`dashboard.test.mjs:397-401`). With the start mark `path: '/api/insights'` (no other match in `server.mjs` today), the next `return res.end(body)` is the one of the insights handler, and the regex at `dashboard.test.mjs:4139` still matches when the handler keeps the name `res`. No other source-text test in `apps/dashboard/test/`, `test/` or `apps/plans-mac/test/` reads a `url.pathname` mark (`grep` gives only `dashboard.test.mjs:4136`).
- Consumers: `conductor.test.mjs:1381-1408` calls all five GET chat paths and all seven POST chat paths with a bad group or slug (400) and with a plan chat (200); these paths keep their rows. `dashboard.test.mjs:2183` (`GET /api/app/build` → 404) stays 404.
- Docs targets exist: `docs/roadmap.md:16` (Architecture → **Server:**), `changelog.d/AGENTS.md`, `.claude/scripts/changelog-validate.mjs`. `package.json:8` runs `apps/*/test/*.test.mjs`, so the new `router.test.mjs` runs under `npm test`.
- Parent plan: no contradiction. Item 1 of `.plans/20261205-210714-dashboard-split-parent.md` says "an unknown path always answers 404"; the plan takes none of its open decisions (route module place, one request or several, UI library).

### Edge cases the plan should address

- A chat send from both test dashboards on one HOME to the same plan — the second answer can differ (see above); use one plan per dashboard.
- An `await` in a copied body of a non-`async` handler — a SyntaxError at 5a; say `async` in step 4.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no auth or tenant: local only; 403 cross-site cases present)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261205-210714-dashboard-route-table.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 4, write that each handler (and the handler that each wrapper gives) is async, and change the example to `async ({ res, getProj }) => { const proj = getProj(); … }`. Many copied bodies use await (evidence: apps/dashboard/server.mjs:7678, 7681, 7698, 7848).
2. In the Browser test, send the chat of the old test dashboard to one plan and the chat of the new test dashboard to the other plan of the made-up project (or send the second only after the first chat process was stopped by its PID), because both dashboards share one HOME and so one chat state (evidence: apps/dashboard/test/conductor.test.mjs:1410).
3. In the Goal, replace "with two exceptions … both answer 404" with "a request with no row for its method and path answers 404 (see **Breaking changes**)", so it matches the four cases of Breaking changes (evidence: plan lines 10 and 70-71).
4. In step 10, write "using the existing `get()`, `fetch` and `raw()`", because the cross-site case uses raw() and the not-JSON case needs a plain fetch (evidence: apps/dashboard/test/dashboard.test.mjs:230-232, 2118).
5. In step 6b, write that the seven `/api/chat/*` lines between `/api/vscode` and `/api/pr-refresh` get no planPost() row: the chatPost() rows cover them (evidence: apps/dashboard/server.mjs:8142-8148).

ADD THESE EDGE CASES:
- A chat send from two test dashboards on one HOME to the same plan.
- An await in a copied body of a handler that is not async.

Do not change anything the validation did not flag.
```

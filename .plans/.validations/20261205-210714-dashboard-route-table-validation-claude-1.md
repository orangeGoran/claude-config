**Validation round:** 1

## Plan validation: 20261205-210714-dashboard-route-table.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancies / Breaking changes] An existing test reads the old chain as source text and will fail. Step 9 says "all existing tests pass with no change", and Tests says the suites "pass unchanged". — `apps/dashboard/test/dashboard.test.mjs:4136` runs `pageBlock(server, "url.pathname === '/api/insights'", 'return res.end(body)')`. `pageBlock()` (`dashboard.test.mjs:397-401`) asserts that the start marker exists. — After step 5 the text `url.pathname === '/api/insights'` is gone from `server.mjs`, because step 5 says that no handler reads `url.pathname`, and the How to verify grep requires that the text is gone. So the test 'the page: the Ship | Stats switch, the Insights section and the page switch wiring' fails at line 4136. Steps 9 and 10 cannot pass as written. — Fix: list `dashboard.test.mjs:4136` under Affected files and Breaking changes. Add a step that changes only the start marker to the text of the new `/api/insights` row (for example `path: '/api/insights'`) and keeps the end marker and the assertions on lines 4137-4140. Change the step 9 text from "with no change" to "with only this marker change". I searched the other source-text readers of `server.mjs` (`dashboard.test.mjs:659-668, 2321-2357, 3348-3355, 4213-4254, 5970-5971`). They read `MUTE_MAX`, `notifyMac(`, `projectChatStart`, `PR_JQ`, `refreshPrList` and `taskLines`, and none of them reads the request chain. Line 4136 is the only one.

### Non-blocking concerns

- [Breaking changes] A third answer changes, and the plan does not list it: a POST to a known path that has only a GET row, or only `'*'`-free GET checks. Examples: `POST /api/scout`, `POST /api/app`, `POST /api/insights`, `POST /api/chat/history`, `POST /api/board`, `POST /api/lead`. — `server.mjs:7676` (`/api/scout` with GET only). Such a POST falls into the POST block (`server.mjs:7884-7886`), matches no path, and reaches `if (!proj || !safeName(b.slug))` at `server.mjs:8110`, so today it answers 400 `bad request` (404 only when the body has a valid project and slug). After the change it answers 404. The plan's e2e case "`POST /api/scout` → 404 (a GET-only row stays GET-only)" presents this as unchanged, but it fails on the old code. — Suggestion: widen the second Breaking changes bullet to "a POST to a path with no POST row (unknown, or GET-only such as `/api/scout`)", and mark the `/api/scout` e2e case "(changed: was 400)". No caller does this: `dash.mjs` and `apps/plans-mac/src/main.swift` use only known paths with their right methods (grep of `/api/` in both).
- [Tests] The case `GET /api/chat/nope?project=<test project>&slug=x` → 404 also passes on the old code. With a good query, the old `startsWith('/api/chat')` block falls through to the final 404 (`server.mjs:7826-7843, 8160`). — Suggestion: also add `GET /api/chat/nope` with no query (old 400 at `server.mjs:7831`, new 404), so the changed case is proved.
- [Steps, ambiguity] Step 7 says "change the body of `try` to: compute `url`, `slug`, `pname`, `getProj` as today". Today these lines are before the `try` (`server.mjs:7667-7670`). If they move into the `try`, a `new URL()` that throws becomes a 500 and the `finally` runs for it. That is a small change of behaviour. — Suggestion: say "keep lines 7667-7670 above the `try`; replace only the chain inside it".
- [Commands] `bash -c '! grep -n "url.pathname ===" apps/dashboard/server.mjs'` is not in `.claude/settings.json` `permissions.allow`, which has `Bash(grep *)` (line 23) but no `bash -c`. The root AGENTS.md also says that headless runs auto-deny compound commands. — Suggestion: use the bare `grep -c "url.pathname" apps/dashboard/server.mjs` and expect `0` (exit 1), or add one source assertion to the new e2e block (`assert.doesNotMatch(readFileSync(SCRIPT,'utf8'), /url\.pathname ===/)`).
- [Steps] Step 7 adds `return await route.handler(...)`, and `chatPost()` uses `await fn(...)`. Today `chatAnswer`, `chatStop`, `chatSetMode`, `chatRestart` and `chatSwitch` are synchronous (`server.mjs:6370, 6400, 6429, 6512, 6547`), so the `await` does not change their JSON. If one of them becomes async later, the `await` is the right behaviour. No action needed. Only note that `chatStop` now gets a third argument (`b`) that it ignores (`server.mjs:6400`).

### Edge cases the plan should address

- A POST with a body to an unknown path now gets 404 before the body is read. Node discards the unread body, and with keep-alive the connection can be closed. No caller does this, but one line in Breaking changes ("the body is not read") already covers it. Keep that line.
- A handler that returns without sending an answer would leave the request open. In the old chain, the `/api/chat` GET block could fall through to the final 404 (`server.mjs:7843`). In the new table every row must end with an answer. Step 5 splits the chat block into one row per path, so each row answers, but the step should say that every handler ends with an answer.
- The order of the rows: `findRoute()` uses exact match and `routeProblems()` rejects duplicates and `'*'` + method on the same path. So the order has no effect. This is correct. The `'*'` paths (step 5 list) and the POST paths have no path in common (checked against `server.mjs:7672-7883` and `7887-8158`).
- TDZ: `chatPost(chatMessage)` and the other functions passed by value are read when `ROUTES` is built. All of them are declared before `const server` (`server.mjs:6266, 6370, 6400, 6429, 6512, 6547`; `localPush` / `localDiscard` at 5300 / 5308). `PAGE` and the other late names are read only inside handlers, at request time. This is correct, and the plan should keep `ROUTES` above `server.listen` (`server.mjs:8531`), so the startup check runs before the port opens.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated. They exist: `chatKind` (2331), `ownsConductors` (6666), `NOT_OWNER` (6841), `CHAT_POSTS` (8095), the gate (8110), `plan-tree.mjs` header (line 2), `start/stop/get/post` (dashboard.test.mjs:180-232), 96 `url.pathname` (`grep -c`, confirmed), `changelog-validate.mjs`. But the "existing tests pass unchanged" claim is false (blocking item).
- [x] Reference implementation mirrored, deviations justified (the startup check has a reason).
- [ ] Breaking changes for changed symbols listed: misses `dashboard.test.mjs:4136` and the POST-to-GET-only-path case.
- [x] Wiring & registration matches the code. The import goes next to `./plan-tree.mjs` at `server.mjs:51`. `npm test` picks up `apps/*/test/*.test.mjs` (package.json:8).
- [x] Scope stays inside the goal; no open decision is taken (route module location, page modules and UI library stay open).
- [x] Tests cover the cases per endpoint. No new endpoint; the access checks (403) run before the lookup and do not change.
- [x] Restart after dashboard changes respected (Open items + changelog).
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected (not touched).
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected.
- [x] Contracts respected (none exist).
- [ ] "How to verify" commands are real and can fail. They can fail, but the `bash -c` line is outside the allow list.

Behaviour check of today's handler (`server.mjs:7658-8166`), as the caller asked:
- Route order: exact-path rows make the order irrelevant. Preserved.
- Routes with no method check: the plan's list of 20 `'*'` paths matches `server.mjs:7672, 7678, 7680, 7695, 7704, 7735, 7744, 7749, 7754, 7762, 7768, 7775, 7844, 7855, 7865, 7872`. Complete.
- POST body read: today only in the POST block, not for `'*'` rows hit by a POST. The plan reads the body only for `'POST'` rows. Preserved.
- `if (!proj || !safeName(b.slug))` gate → `planPost()` for the rows after line 8110, and inside `chatPost()` for the null-`k` branch. Preserved.
- `CHAT_POSTS` / `chatKind()` / `ownsConductors()`: `chatPost()` keeps the order bad → 400, not owner → `NOT_OWNER`, then the call. `fork` → `chatRestart(…, true)`; `new` (the default branch at 8108) → `chatRestart(…, false)`. Preserved.
- `/api/chat` prefix block → `chatGet()` + five exact GET rows. Only the unknown-subpath answer changes (listed).
- `changes` / `finally` invalidation: kept as is (step 7). Preserved.
- Old 400 answers for unknown paths in existing tests: none. I searched `apps/dashboard/test` and `test/` for `/api/nope`-style paths, `'not found'`, 404 assertions, and POSTs to the GET-only paths. Only known paths appear (for example `get('/api/app/build')` → 404 at dashboard.test.mjs:2183 stays 404; `fetch('/api/unqueue')` GET → 404 at watcher.test.mjs:3887 stays 404).

```
Update the plan at .plans/20261205-210714-dashboard-route-table.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add apps/dashboard/test/dashboard.test.mjs line 4136 to Affected files and Breaking changes: it cuts the /api/insights handler out of server.mjs with pageBlock(server, "url.pathname === '/api/insights'", 'return res.end(body)'), and pageBlock asserts that the marker exists, so the test fails after the chain goes. Add a step that changes only that start marker to the text of the new /api/insights row (for example "path: '/api/insights'") and keeps the end marker and the assertions of lines 4137-4140. Change step 9 ("all existing tests pass with no change") and the Tests bullet ("pass unchanged") to say "with only this marker change". (evidence: apps/dashboard/test/dashboard.test.mjs:4136, :397-401; apps/dashboard/server.mjs:7685)

SHOULD FIX:
1. Widen the second Breaking changes bullet to "a POST to a path with no POST row (an unknown path, or a GET-only path such as /api/scout, /api/app, /api/chat/history)": today such a POST reaches the plan gate and answers 400 bad request. Mark the e2e case "POST /api/scout → 404" as "(changed: was 400)". (evidence: apps/dashboard/server.mjs:7676, 7884-7886, 8110)
2. Add the e2e case "GET /api/chat/nope with no query → 404 (changed: was 400)". The listed case with a good project and slug already answered 404 on the old code. (evidence: apps/dashboard/server.mjs:7831, 7843, 8160)
3. In step 7, say that the url, slug, pname and getProj lines stay above the try, where they are today. Only the chain inside the try is replaced. (evidence: apps/dashboard/server.mjs:7667-7671)
4. Replace the verify line bash -c '! grep -n "url.pathname ===" apps/dashboard/server.mjs' with a bare command in the allow list (grep -c "url.pathname" apps/dashboard/server.mjs, expect 0), or with an assertion in the new e2e block. (evidence: .claude/settings.json:23; AGENTS.md "Every skill runs shell commands bare")

ADD THESE EDGE CASES:
- Every ROUTES handler ends with an answer: the old /api/chat GET block could fall through to the final 404, a table row cannot.
- ROUTES and the routeProblems() check stay above server.listen, so a bad table exits before the port opens; the functions passed by value to chatPost() are all declared above const server.

Do not change anything the validation did not flag.
```

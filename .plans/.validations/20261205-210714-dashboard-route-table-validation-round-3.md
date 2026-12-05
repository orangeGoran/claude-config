# Validation round 3: 20261205-210714-dashboard-route-table.md

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-3.md`, APPROVE WITH CHANGES, no blocking issue)

## Regressions from round 2 (step a)

- REGRESSION R1: step 5 said "Move each body" and, from the round 2 split, also "Until step 7, the old chain stays and answers the requests". A moved body leaves the chain, so the two sentences contradicted each other. Fixed: "Copy each body as it is …; the old chain stays and answers the requests until step 7 deletes it".
- Citations, cross-references (steps 5a/5b/6a/6b, "step 7", "step 9", "step 10") and propagation of the round 2 fixes: checked, no other problem.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Handlers must be `async`: many copied bodies use `await` | VALID | `server.mjs` request handler: `/api/usage`, `/api/state`, `/api/lanes`, `/api/pr` bodies use `await` | Step 4: each handler is `async`; the example is `async` |
| F2 | Claude + Codex | The two browser-test dashboards share one HOME, so writes of one change the start of the other | VALID | shared state under HOME (`server.mjs` relay and state folders) | Browser test: one fixture copied twice (`cp -R`), the same clicks in the same order on each |
| F3 | Claude | Goal says "two exceptions"; Breaking changes lists more | VALID | Breaking changes has four cases | Goal: one exception, "a request with no row for its method and path answers 404" |
| F4 | Claude | Step 10 names `get()` and `fetch`, but the cases also use `raw()` | VALID | `raw()` helper in `dashboard.test.mjs` | Step 10 |
| F5 | Claude | Step 6b must say that the seven `/api/chat/*` lines of the per-plan block get no row of their own, else the startup check finds duplicates | VALID | `server.mjs`: `/api/chat/send` … `/api/chat/switch` after the `if (!proj \|\| !safeName(b.slug))` line | Step 6 |
| F6 | Codex | Qualify "no user, script or agent sends these requests": only repo callers were checked | PARTIALLY VALID (RAISED BEFORE in round 1 F5 for the audience; the wording point is new) | `changelog.d/README.md` "Choose an audience" | Step 13 wording: repo callers checked, server local and same-origin only, an outside caller not checked and not expected; audience stays `internal` |
| F7 | Codex | A known `'*'` route with a `null` POST body must keep its answer | VALID | `/api/state` reads no body | New end-to-end case `POST /api/state` with `null` → 200 |

Found by one validator only: F1, F3, F4, F5 (Claude); F6, F7 (Codex).

## Validation response

```text
Round 3 of .plans/20261205-210714-dashboard-route-table.md: no blocking finding. 1 regression from round 2 fixed (move → copy in step 5). 6 findings VALID and 1 PARTIALLY VALID, all applied. No owner decision is needed.
```

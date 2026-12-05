# Validation round 2: 20261205-210714-dashboard-route-table.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-2.md`, APPROVE WITH CHANGES, no blocking issue)

## Regressions from round 1 (step a)

- REGRESSION R1: Hard rules → "Never stop processes by name" still named "the manual check in **How to verify**", but How to verify has no manual check (the stop by PID is in the Browser test). Fixed: "The browser test stops its two test dashboards by their PID."
- REGRESSION R2: the new Browser test starts two test dashboards with one HOME, but both would take the default `QA_REPORTS_PORT` (4898, `QA_PORT` in `server.mjs`). Fixed: a free `QA_REPORTS_PORT` each.
- Citations, cross-references (steps 7–13, "step 9", "step 10") and propagation of round 1 fixes: checked, no other problem.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | A handler that takes `proj` or `body` as a parameter while its body declares `const proj` / a local `body` is a SyntaxError | VALID | GET bodies in `server.mjs` declare `const proj = getProj()`; `/api/insights` and `/api/state` declare `body` | Step 4: take only the names the body reads, never a name it declares again |
| F2 | Claude | `GET /api/chat/send` (a POST-only chat path) also changes 400 → 404 | VALID | today's `startsWith('/api/chat')` block runs for any GET under `/api/chat` | Breaking changes bullet widened |
| F3 | Claude + Codex | The `'*'` overlap reason "the second one can never match" is wrong when `'*'` comes second; test both orders | VALID | `findRoute()` returns the first match | Step 1 reason; unit test in both orders |
| F4 | Claude + Codex | "No 404 in the server log" can never fail: the 404 is not logged | VALID | `json(res, 404, { error: 'not found' })` in the handler logs nothing | Browser test reads the network log: no 404, same status codes as the old dashboard |
| F5 | Claude | The browser chat send starts a real `claude` that says "Not logged in" and outlives the dashboards | VALID | `apps/dashboard/AGENTS.md` "A real claude under a throwaway HOME needs the keychain" | Browser test: same answer from both is a pass; end chat processes by PID |
| F6 | Claude | Steps 5 and 6 are too big for one step | VALID | about 95 handlers move | Steps 5a/5b and 6a/6b with `node --check` after each |
| F7 | Codex | A path found by `grep` is not proof of an HTTP call | VALID | a path can be in a comment or a source-text test | Step 10: open each match; method and assert; safe case for an untested writing row |
| F8 | Codex | An unknown POST with a JSON `null` body changes 500 → 404 | VALID | today `b.project` throws on `null` | Breaking changes; new end-to-end case |
| F9 | Codex | No caller outside the repo is proven; the audience may be `both` | RAISED BEFORE (round 1, F5) | no new evidence; the server is local only and same-origin only (`crossSiteReason()`) | none |

Found by one validator only: F1, F2, F5, F6 (Claude); F7, F8, F9 (Codex).

## Validation response

```text
Round 2 of .plans/20261205-210714-dashboard-route-table.md: no blocking finding. 2 regressions from round 1 fixed. 8 findings VALID and applied; 1 RAISED BEFORE (changelog audience). No owner decision is needed.
```

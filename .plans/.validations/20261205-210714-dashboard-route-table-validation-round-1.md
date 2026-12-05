# Validation round 1: 20261205-210714-dashboard-route-table.md

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | A test reads the `/api/insights` handler by the text `url.pathname === '/api/insights'`; step 9 said the existing tests pass with no change | VALID | `apps/dashboard/test/dashboard.test.mjs` test "the page: the Ship \| Stats switch…", `pageBlock(server, "url.pathname === '/api/insights'", …)`; `pageBlock()` asserts that the mark exists | Affected files, Breaking changes, Hard rules, step 9, Tests |
| F2 | Codex (blocking) | Step 7 declares `b` and `proj` inside the POST branch but uses them after it | VALID | the plan's step 7 text | Step 7: `let b = null, proj = null;` before the POST branch |
| F3 | Codex (blocking) | The restart line leaves out the relay condition | VALID | `AGENTS.md` hard rule "Restart after dashboard changes" | Hard rules, step 13 |
| F4 | Claude (should fix) + Codex (blocking) | `bash -c '! grep …'` is a compound command that headless runs deny | VALID | `AGENTS.md` Workflow: "Headless runs auto-deny compound commands" | Removed from How to verify; a source-text assertion is in the route table tests |
| F5 | Codex (blocking) | The changelog audience must be `both` for changed endpoint answers | PARTIALLY VALID | `changelog.d/README.md` "Choose an audience": `internal` = nothing changes for any user or agent. No caller sends the changed requests (`dash.mjs`, `page/app.js`, `apps/plans-mac/src/main.swift`) | Kept `internal`; step 13 now gives the reason |
| F6 | Claude (should fix) | A POST to a GET-only path (for example `POST /api/scout`) also changes from 400 to 404; the plan's test called it unchanged | VALID | `server.mjs` request handler: a POST that no GET row took reaches `if (!proj \|\| !safeName(b.slug))` and answers 400 | Breaking changes bullet widened; the test case is marked "changed" |
| F7 | Claude (should fix) | The `GET /api/chat/nope?project=…&slug=x` case answered 404 on the old code too, so it proves nothing | VALID | today's `startsWith('/api/chat')` block falls through to 404 for a good query | Test case is now `GET /api/chat/nope` with no query (old 400) |
| F8 | Claude (should fix) | Step 7 must keep `url`, `slug`, `pname`, `getProj` above the `try` | VALID | `server.mjs` request handler: these lines are above `try` | Step 7 |
| F9 | Codex (non-blocking) | The AGENTS.md rule names `/api/scout` as a `planPost()` example, but it is GET-only | VALID | `server.mjs`: `/api/scout` GET row | Step 11 names `/api/archive` for `planPost()` |
| F10 | Codex (non-blocking) | The browser test compares the live dashboard with made-up data; the data differ | VALID | `apps/dashboard/AGENTS.md` "A test dashboard proves it is its own before it writes" | Browser test: two test dashboards (old and new code) on one throwaway HOME, with the project-root check |
| F11 | Codex (non-blocking) | "The existing suites cover almost every endpoint" is not shown | VALID | no inventory in the plan | Step 10: a route inventory in the run report; read rows with no test get a case |
| F12 | Codex (edge cases) | HEAD and POST on `'*'` rows, a bad or `null` body, owned conductor chats, cross-site requests to known and unknown paths | PARTIALLY VALID | the conductor-owner chat paths are covered by `test/conductor.test.mjs` (Harness constraints) | New cases: `HEAD /api/state`, a body that is not JSON, cross-site POST to a known and an unknown path; step 7 notes that a JSON `null` body gives the same 500 as today |

Found by one validator only: F2, F3, F5, F9, F10, F11, F12 (Codex); F6, F7, F8 (Claude).

## Validation response

```text
Round 1 of .plans/20261205-210714-dashboard-route-table.md: 12 findings. 10 VALID and 2 PARTIALLY VALID, all applied to the plan. F5 keeps audience internal, with the reason now in step 13. No owner decision is needed.
```

## Plan validation (codex): 20261205-210714-dashboard-route-table.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] Step 7 declares `b` and `proj` only inside the POST branch but passes them to every handler afterward. Those bindings are out of scope, so a literal implementation throws instead of dispatching requests — `.plans/20261205-210714-dashboard-route-table.md:88` — declare them in the dispatch scope and assign them only for POST rows.
- [Tests] The plan requires the existing dashboard tests to pass unchanged, but one test extracts the Insights handler using the exact text that the plan removes — `apps/dashboard/test/dashboard.test.mjs:4136` — update that test to locate the new route handler while retaining its checks for redacted logging and a fixed 500 response.
- [Project rules] The restart instruction omits the condition that live chats must run under the relay before restarting — `AGENTS.md:9`; `.plans/20261205-210714-dashboard-route-table.md:19` — state that condition in both the run-report instruction and release note.
- [Verification] The negative `bash -c` check is a compound shell command, which headless skill runs auto-deny — `AGENTS.md:68`; `.plans/20261205-210714-dashboard-route-table.md:150` — replace it with a permitted, failing check or explicitly add an approved check command and its required registration.
- [Release note] The plan specifies `audience: internal` while describing changed API responses; the changelog guidance classifies changed endpoint behavior as `both` — `changelog.d/README.md:40` — use the appropriate audience and required customer text, or justify why these responses are inaccessible to customers and their agents.

### Non-blocking concerns

- [Documentation] The proposed rule cites `/api/scout` as an example of a POST needing `planPost()`, but `/api/scout` is GET-only — `apps/dashboard/server.mjs:7676`; use a per-plan POST such as `/api/archive`.
- [Browser test] The plan asks for identical plans on a live dashboard and an isolated dashboard with made-up data, without defining how to produce comparable datasets — `.plans/20261205-210714-dashboard-route-table.md:139` — define an isolated baseline with the same fixtures and verify the test server’s project roots before Save or chat actions, as required by `apps/dashboard/AGENTS.md:8`.
- [Verification] The claim that the existing suites cover almost every endpoint was not verified by reading alone — `.plans/20261205-210714-dashboard-route-table.md:122` — establish a route-to-test coverage inventory during implementation rather than treating suite success as proof of every moved handler.

### Edge cases the plan should address

- Requests to wildcard-method routes, including POST and HEAD — confirm dispatch works without POST-only bindings and preserves the existing response.
- A known POST route with an empty, malformed, or JSON `null` body — compare its behavior with the current body parsing and error handling.
- Valid conductor and lead chat requests when the server owns and does not own conductors — verify each action runs once and preserves the ownership response.
- A cross-site request to a known route and an unknown route — confirm the existing 403 checks remain ahead of dispatch.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [ ] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-210714-dashboard-route-table.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Declare b and proj in the request-dispatch scope and assign them only for POST rows, so every handler call can access the bindings. (evidence: .plans/20261205-210714-dashboard-route-table.md:88)
2. Update the Insights static test to locate the new route handler while retaining its checks for redacted logging and the fixed 500 response; remove the requirement that the existing file passes unchanged. (evidence: apps/dashboard/test/dashboard.test.mjs:4136)
3. State in the run-report instruction and release note that npm run restart runs only when pgrep shows live chats run under the relay. (evidence: AGENTS.md:9; .plans/20261205-210714-dashboard-route-table.md:19)
4. Replace the compound bash -c negative check with a permitted check that can fail, or add an approved check command and its required registration. (evidence: AGENTS.md:68; .plans/20261205-210714-dashboard-route-table.md:150)
5. Use the appropriate changelog audience and required customer text for the changed API responses, or justify why customers and their agents cannot access these responses. (evidence: changelog.d/README.md:40; .plans/20261205-210714-dashboard-route-table.md:94)

SHOULD FIX:
1. Replace /api/scout as the planPost example with a per-plan POST such as /api/archive. (evidence: apps/dashboard/server.mjs:7676; apps/dashboard/server.mjs:8137)
2. Define an isolated browser-test baseline with comparable fixtures and verify the test server's project roots before Save or chat actions. (evidence: .plans/20261205-210714-dashboard-route-table.md:139; apps/dashboard/AGENTS.md:8)
3. Establish a route-to-test coverage inventory during implementation instead of treating existing suite success as proof of every moved handler. (evidence: .plans/20261205-210714-dashboard-route-table.md:122)

ADD THESE EDGE CASES:
- POST and HEAD requests to wildcard-method routes.
- Empty, malformed, and JSON null bodies on known POST routes.
- Valid conductor and lead chat actions when the server owns and does not own conductors, including single execution.
- Cross-site requests to known and unknown routes.

Do not change anything the validation did not flag.
```
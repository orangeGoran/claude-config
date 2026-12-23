## Plan validation (codex): 20261224-000105-global-conductor-chat.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Read-only boundary] The guard accepts a command beginning with an unquoted checkout path. `DASH_REPO` comes from the actual checkout location, which can contain spaces or shell-significant characters; matching the text of that prefix does not ensure the shell executes the intended script. The lead hook separately quotes each shell argument. — `apps/dashboard/server.mjs:77`, `apps/dashboard/features/conductor/routes.mjs:251`, `.plans/20261224-000105-global-conductor-chat.md:44` — Define a safely quoted, unambiguous command representation and make the guard validate it; test checkout paths containing spaces and shell-significant characters.
- [Read-only boundary] The plan routes global sends through `chatSendOwner()` without addressing its `commitAdd` branch. That branch can write an owner commit grant before the agent’s tool hook runs, so the hook does not enforce the stated read-only behavior for this entry point. — `apps/dashboard/features/chat/chat-actions.mjs:485`, `apps/dashboard/features/chat/owner-commit.mjs:45`, `.plans/20261224-000105-global-conductor-chat.md:74` — Reject commit-grant fields for the global chat before any grant is written, and test that no grant is created.
- [Project rules] The new server and script logic tests are all planned under feature folders, while the root hard rule requires tests for such changes in `apps/dashboard/test/` or root `test/`, run with `npm test`. The dashboard rules also say feature folders hold their tests, so the plan needs to satisfy both applicable rules. — `AGENTS.md:14`, `apps/dashboard/AGENTS.md:13`, `.plans/20261224-000105-global-conductor-chat.md:101` — Add coverage in an allowed root or app test folder, update the affected files and verification commands, and retain feature tests where useful.
- [Endpoint tests] The plan adds the global chat to fifteen existing endpoint paths but tests success and errors primarily through `/api/chat` and `/api/chat/send`. In particular, `/api/chat/image` has its own 404 branch, and the other handlers have distinct behavior that the shared routing test does not exercise. — `apps/dashboard/features/chat/chat-actions.mjs:529`, `apps/dashboard/features/chat/chat-actions.mjs:534`, `.plans/20261224-000105-global-conductor-chat.md:213` — Cover the applicable success, invalid-input, cross-site denial and 404 behavior for the changed endpoint paths, explaining cases that do not apply.

### Non-blocking concerns

- [Verification] The prerequisite’s `epics-words.js` and `/api/all-groups` do not exist in this checkout; they are specified by the plan named in **Waits for**, so their final signatures and response shape are not yet verified. Recheck them against the merged prerequisite before implementation. — `.plans/20261223-234650-all-groups-page.md:82`, `.plans/20261223-234650-all-groups-page.md:179`
- [AI test] Asking the model to run a prohibited command does not guarantee it will attempt a tool call; it may correctly refuse in its answer. The planned fake Claude also does not invoke hooks. Define how a real hook invocation and its denial are observed independently of the model choosing to attempt that command. — `.plans/20261224-000105-global-conductor-chat.md:229`, `.plans/20261224-000105-global-conductor-chat.md:245`

### Edge cases the plan should address

- A checkout path with spaces or shell-significant characters — the generated read command and hook must agree on one safely parsed command.
- Commit-grant fields sent to the global chat — the server must not write a grant before the hook can act.
- A missing feature or the last group being removed while the global chat is live — define the resulting state and relay lifecycle.
- A hook that cannot start or produce a decision — verify the actual Claude Code behavior before relying on it as the read-only boundary.
- A missing chat image — the global image endpoint must return its existing 404 response.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261224-000105-global-conductor-chat.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a safely quoted, unambiguous dash command representation and make the guard validate it. Add tests for checkout paths containing spaces and shell-significant characters. The checkout path is derived from the server’s location, while the lead hook quotes its shell arguments (evidence: apps/dashboard/server.mjs:77; apps/dashboard/features/conductor/routes.mjs:251; .plans/20261224-000105-global-conductor-chat.md:44).
2. Reject commit-grant fields for global-chat sends before chatSendOwner can write a grant. Add a test proving no grant is created (evidence: apps/dashboard/features/chat/chat-actions.mjs:485; apps/dashboard/features/chat/owner-commit.mjs:45; .plans/20261224-000105-global-conductor-chat.md:74).
3. Add tests for the server and script logic in apps/dashboard/test/ or root test/, update the affected-files list and verification commands, and retain feature-folder tests where useful. Account for both the root hard rule and the dashboard feature rule (evidence: AGENTS.md:14; apps/dashboard/AGENTS.md:13; .plans/20261224-000105-global-conductor-chat.md:101).
4. Cover the applicable success, invalid-input, cross-site denial and 404 behavior for each changed chat endpoint path, including the image route’s missing-image branch. Explain cases that do not apply (evidence: apps/dashboard/features/chat/chat-actions.mjs:529; apps/dashboard/features/chat/chat-actions.mjs:534; .plans/20261224-000105-global-conductor-chat.md:213).

SHOULD FIX:
1. Recheck the merged prerequisite’s epics-words.js exports and /api/all-groups response against this plan before implementation; they are currently specified by the waiting plan rather than present in this checkout (evidence: .plans/20261223-234650-all-groups-page.md:82; .plans/20261223-234650-all-groups-page.md:179).
2. Define how the real Claude test observes a hook invocation and denial without depending on the model choosing to attempt a prohibited command (evidence: .plans/20261224-000105-global-conductor-chat.md:229; .plans/20261224-000105-global-conductor-chat.md:245).

ADD THESE EDGE CASES:
- A checkout path with spaces or shell-significant characters.
- Commit-grant fields sent to the global chat.
- The feature or last group removed while the global chat is live.
- A hook that cannot start or produce a decision; verify the actual Claude Code behavior.
- A missing image requested through the global chat.

Do not change anything the validation did not flag.
```
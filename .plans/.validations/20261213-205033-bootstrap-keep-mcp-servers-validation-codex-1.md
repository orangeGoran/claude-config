## Plan validation (codex): 20261213-205033-bootstrap-keep-mcp-servers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data preservation] The example answers will contain an empty `rules.enabledMcpServers` list, but the fallback runs only when the field is missing. An adopt flow that starts from those answers will therefore render no MCP key and can drop an existing list. The proposed tests construct the missing-field state by deleting the field, so they do not cover this path — `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:80`, `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:81`, `test/bootstrap-project-helpers.mjs:31` — Preserve the distinction between an unanswered field and an explicit empty list, and test adoption from example answers with an existing repo list.

- [Data preservation] A present `enabledMcpjsonServers` value that is not an array is treated as absent. A subsequent apply can replace the settings file without that value, contrary to the plan’s stated goal of avoiding silent loss — `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:79`, `skills/bootstrap-project/scripts/render.mjs:1679` — Fail clearly on a present invalid value and test it.

- [Restart rule] The plan says no dashboard restart is needed, but a dashboard feature imports the changed renderer directly. The root rule covers files imported by dashboard features — `apps/dashboard/features/fleet/routes.mjs:8`, `AGENTS.md:9`, `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:37` — Require `npm run restart` when the change lands in the main checkout; a worktree run must list it under Open items.

- [Verification command] The changelog validation command is allowed, but it is not a command in the root Commands table or `package.json`, as required for plan verification commands — `AGENTS.md:131`, `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:126`, `changelog.d/AGENTS.md:8` — Add the command to the Commands table and its bootstrap command configuration as required by the repository rules, or use an existing listed command that performs the same check.

### Non-blocking concerns

- [Upgrade integration] The renderer tests do not establish that the unattended upgrade persists the new field when its early “nothing to upgrade” condition is met, or that its pre-apply check decision accounts for the added field — `skills/bootstrap-project/scripts/upgrade-run.mjs:843`, `skills/bootstrap-project/scripts/upgrade-run.mjs:899` — Analyze those paths and add a focused integration test or document why they cannot arise.

### Edge cases the plan should address

- A present MCP value of `null`, a string, or an object — silently treating it as absent can discard existing configuration.
- An example-derived answers file with an empty list and an existing repo list — the plan needs to distinguish an unanswered value from an intentional empty list.
- A settings file that exists but cannot be read — specify a clear failure rather than treating an access error as a missing file.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [ ] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-205033-bootstrap-keep-mcp-servers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve the distinction between an unanswered MCP field and an explicit empty list, and add an adopt test that starts with example-derived answers and an existing repo MCP list. The proposed empty example field prevents the missing-field fallback from running. (evidence: .plans/20261213-205033-bootstrap-keep-mcp-servers.md:80, .plans/20261213-205033-bootstrap-keep-mcp-servers.md:81, test/bootstrap-project-helpers.mjs:31)
2. Fail clearly when enabledMcpjsonServers is present but is not an array, and add tests, so an apply cannot silently discard it. (evidence: .plans/20261213-205033-bootstrap-keep-mcp-servers.md:79, skills/bootstrap-project/scripts/render.mjs:1679)
3. Correct the restart rule: require npm run restart after the change lands in the main checkout, and list it under Open items for a worktree run. The dashboard imports render.mjs. (evidence: apps/dashboard/features/fleet/routes.mjs:8, AGENTS.md:9)
4. Make the changelog validation command a documented project command, including the required bootstrap command configuration, or replace it with an existing listed command that performs the same check. (evidence: AGENTS.md:131, .plans/20261213-205033-bootstrap-keep-mcp-servers.md:126, changelog.d/AGENTS.md:8)

SHOULD FIX:
1. Analyze the unattended upgrade’s early exit and pre-apply check decision when the fallback adds an answers field; add a focused integration test or explain why those paths cannot lose the field. (evidence: skills/bootstrap-project/scripts/upgrade-run.mjs:843, skills/bootstrap-project/scripts/upgrade-run.mjs:899)

ADD THESE EDGE CASES:
- A present enabledMcpjsonServers value of null, a string, or an object.
- Example-derived answers with an empty list and an existing repo list.
- An existing settings file that cannot be read.

Do not change anything the validation did not flag.
```
## Plan validation (codex): 20261213-205033-bootstrap-keep-mcp-servers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data loss] Once `rules.enabledMcpServers` has been saved, the plan makes it authoritative even if the project later enables another server in `.claude/settings.json`. The next upgrade can replace that file with the stale answers list and remove the newly enabled server — `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:87`, `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:88`; `skills/bootstrap-project/scripts/upgrade-run.mjs:914` — this conflicts with the goal that an upgrade must not drop enabled servers. Define how to reconcile later settings changes without silently removing servers, and test that sequence.
- [Integration] The unattended runner accepts a Claude-produced merged file after checking its file type and unresolved placeholders, then copies it into the worktree. The plan relies on the staged list but does not check the final merged `settings.json` — `skills/bootstrap-project/scripts/upgrade-run.mjs:312`, `skills/bootstrap-project/scripts/upgrade-run.mjs:342`, `skills/bootstrap-project/scripts/upgrade-run.mjs:914` — a merge can omit or change the list despite a correct stage. Add a final preservation check before the merged file is accepted, with a test for a merge that omits an enabled server.

### Non-blocking concerns

- [Verification] The plan depends on changes in an unmerged predecessor, so the proposed integration with `--gaps`, `--take`, `--decline` and `--line-free` cannot yet be verified against implementation — `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:27`, `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:35`. Recheck those paths after the prerequisite merges and add coverage for their interaction with the fallback.

### Edge cases the plan should address

- A server is added to `settings.json` after the answers field was first saved; the next upgrade must retain it.
- A changed `settings.json` is merged by the unattended runner and the proposed merged output omits or changes an enabled server.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile, except predecessor functionality that is not yet implemented
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-205033-bootstrap-keep-mcp-servers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define and implement reconciliation that retains servers enabled in settings.json after rules.enabledMcpServers was first saved, and test that sequence through an upgrade. The planned answers-wins behavior can otherwise remove the later addition (evidence: .plans/20261213-205033-bootstrap-keep-mcp-servers.md:87, .plans/20261213-205033-bootstrap-keep-mcp-servers.md:88, skills/bootstrap-project/scripts/upgrade-run.mjs:914).
2. Add a final preservation check for the settings.json produced by an unattended merge before the runner accepts it, and test a merged file that omits an enabled server. The runner currently checks merged files for type and placeholders, then copies them into the worktree (evidence: skills/bootstrap-project/scripts/upgrade-run.mjs:312, skills/bootstrap-project/scripts/upgrade-run.mjs:342, skills/bootstrap-project/scripts/upgrade-run.mjs:914).

SHOULD FIX:
1. Recheck and test the fallback with --gaps, --take, --decline and --line-free after the prerequisite plan merges; those modes are not implemented in the current repository (evidence: .plans/20261213-205033-bootstrap-keep-mcp-servers.md:27, .plans/20261213-205033-bootstrap-keep-mcp-servers.md:35).

ADD THESE EDGE CASES:
- A server is added to settings.json after the answers field was first saved; the next upgrade retains it.
- An unattended merge produces settings.json without an enabled server or with its list changed.

Do not change anything the validation did not flag.
```
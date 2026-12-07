## Plan validation (codex): 20261207-093229-conductor-test-cleanup-per-test.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Cleanup] `killRelay()` resolves 300 ms after sending the kill message; it does not wait for the relay to exit. The fake Claude can delay exit by four seconds, so the proposed hook can unregister a project and start the next test while its relay remains alive. The kill connection also replaces the dashboard’s connection, so the stated reason that the server sees the chat end is not assured. — `../worktrees/claude-config/20261206-151431-server-tests-on-ticks/apps/dashboard/test/conductor.test.mjs:560`, `:763`; `apps/dashboard/chat-relay.mjs:61`, `:74` — Wait for each targeted socket to disappear before unregistering, with a bounded failure that identifies the relay; account for the displaced dashboard connection.
- [Verification] The proposed process count looks for both `chat-relay.mjs` and `conductor-test-`, but the relay command receives a hashed socket path, the Claude command and its arguments; the test directory is the process working directory, not necessarily part of its command line. The count can therefore report zero while test relays remain. — `apps/dashboard/server.mjs:5539`; `../worktrees/claude-config/20261206-151431-server-tests-on-ticks/apps/dashboard/test/conductor.test.mjs:857` — Use a reliable way to associate live relays with the test run and verify that it detects a deliberately retained relay.
- [Verification] The baseline has no required passing condition, yet the after-run requires its pass count plus one. A failed baseline makes that comparison invalid and can prevent a correct after-run from passing. — `.plans/20261207-093229-conductor-test-cleanup-per-test.md:75`, `:81`; `scripts/test-cost.mjs:63` — Require a successful baseline with valid counts, or stop and report it before using its counts.

### Non-blocking concerns

- [Permissions] Step 2’s `ps` command has no visible headless allow rule. The listed verification commands have allow rules, but this additional measurement can be blocked in a run. — `.claude/settings.json:4`; `.claude/scripts/auto-pipeline.sh:71` — Specify an allowed measurement or add the appropriate narrowly scoped rule before the run.
- [Reference] Plan 3’s last test is a proposed implementation, not an existing `watcher.test.mjs` implementation in the current checkout. — `.plans/20261206-233355-watcher-test-projects-cleanup.md:1` — Describe it as a planned reference and recheck its merged form if it lands first.
- [Scope] The last guard checks only the main HOME, although cleanup also covers other HOME directories. — `.plans/20261207-093229-conductor-test-cleanup-per-test.md:31`, `:80` — Add coverage for cleanup in a secondary HOME, including a server already stopped.

### Edge cases the plan should address

- A relay ignores or delays termination, or its socket connection fails — the hook should report the owner and avoid silently carrying it into later tests.
- A registry is missing or malformed — skipping it must not silently discard the cleanup record and hide a leak.
- A baseline test fails or its counts are unavailable — do not use that result as the expected passing count.
- A secondary HOME has live relays after its server stops — verify cleanup without relying on the main HOME guard.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — the target harness is on an unmerged branch; its eventual merged shape is not verified.
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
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
Update the plan at .plans/20261207-093229-conductor-test-cleanup-per-test.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make cleanup wait for each targeted relay socket to disappear before unregistering its projects, with a bounded failure that identifies the relay. Account for the kill connection replacing the dashboard connection; do not assume the server sees the exit. (evidence: ../worktrees/claude-config/20261206-151431-server-tests-on-ticks/apps/dashboard/test/conductor.test.mjs:560, :763; apps/dashboard/chat-relay.mjs:61, :74)
2. Replace the command-line substring count with a reliable way to associate live relays with this test run, and verify that it detects a deliberately retained relay. The relay receives a hashed socket path; the test directory is its working directory and need not appear in its command line. (evidence: apps/dashboard/server.mjs:5539; ../worktrees/claude-config/20261206-151431-server-tests-on-ticks/apps/dashboard/test/conductor.test.mjs:857)
3. Require a successful baseline with valid pass and fail counts before comparing the after-run count; otherwise stop and report the baseline failure. (evidence: .plans/20261207-093229-conductor-test-cleanup-per-test.md:75, :81; scripts/test-cost.mjs:63)

SHOULD FIX:
1. Specify a headless-allowed relay measurement or add a narrowly scoped allow rule before the run. (evidence: .claude/settings.json:4; .claude/scripts/auto-pipeline.sh:71)
2. Describe plan 3's last test as a planned reference and recheck its merged form if it lands first. (evidence: .plans/20261206-233355-watcher-test-projects-cleanup.md:1)
3. Add coverage for cleanup in a secondary HOME whose server has already stopped. (evidence: .plans/20261207-093229-conductor-test-cleanup-per-test.md:31, :80)

ADD THESE EDGE CASES:
- A relay delays or ignores termination, or its socket connection fails; report the owner and prevent a silent leak into later tests.
- A missing or malformed registry must not silently discard the cleanup record and hide a leak.
- A failed baseline or unavailable counts must not become the expected passing count.
- A secondary HOME retains live relays after its server stops.

Do not change anything the validation did not flag.
```
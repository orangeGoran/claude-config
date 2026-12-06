## Plan validation (codex): 20261206-151536-handoff-default.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The launcher can start Verify repeatedly: the proposed phase selector checks only the status and handoff timestamp, while the loop allows three sessions. The proposed test explicitly expects three prompts when every session returns `TESTED`, contradicting the forward-only rule. This can repeat Verify and its side effects. Track the phase already started and reject repeated or backward cuts. — `.plans/20261206-151536-handoff-default.md:39`, `.plans/20261206-151536-handoff-default.md:119`, `.plans/20261206-151536-handoff-default.md:144`

- [Edge case] The cut check can reject a handoff written in the same second as its marker on macOS Bash 3.2. The test deliberately waits one second, but the production instructions have no equivalent guarantee. A fast session can therefore stop at `TESTED` or `VERIFIED` instead of continuing. Use a completion signal that reliably distinguishes the current session’s handoff, and test a same-second write. — `.plans/20261206-151536-handoff-default.md:119`, `.plans/20261206-151536-handoff-default.md:137`

- [Integration] The plan assumes `VERIFIED` keeps the dashboard outcome running between sessions, but the dashboard maps it to `needs-you` when no explicit outcome supersedes it, and detects a live pipeline from a matching process. The gap between processes can expose a false completed state and permit actions that rely on the live check. Define and test a continuous chain-liveness mechanism and its dashboard integration. — `.plans/20261206-151536-handoff-default.md:112`, `apps/dashboard/server.mjs:461`, `apps/dashboard/server.mjs:525`, `apps/dashboard/server.mjs:558`

### Non-blocking concerns

- [Verification] The two negative `grep` checks require exit 1 for success, so their exit codes alone cannot distinguish the intended absence from a failed check in a normal success-means-zero verification flow. Use checks that return zero when the text is absent and nonzero when it is present or the search fails. — `.plans/20261206-151536-handoff-default.md:174`
- [Dependencies] The plan targets the state after the smart re-runs plan merges; its proposed Step 3 pilot clause cannot yet be verified against that future implementation. Recheck the merged file before implementation. — `.plans/20261206-151536-handoff-default.md:28`

### Edge cases the plan should address

- A session rewrites the handoff but exits at the same or an earlier cut — it must not repeat a phase.
- A handoff is written in the same clock second as the session marker — a valid cut must still advance.
- The dashboard polls or a user attempts a resume between chained processes — the run must remain identified as active.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-151536-handoff-default.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Track the phase already started and reject repeated or backward cuts. Change the loop-cap test so a repeated TESTED cut stops instead of starting Verify again. (evidence: .plans/20261206-151536-handoff-default.md:39, .plans/20261206-151536-handoff-default.md:119, .plans/20261206-151536-handoff-default.md:144)
2. Replace or supplement the timestamp comparison with a reliable current-session completion signal, and test a handoff written in the same second as its marker without a test-only delay. (evidence: .plans/20261206-151536-handoff-default.md:119, .plans/20261206-151536-handoff-default.md:137)
3. Define and test continuous chain liveness across the gap between Claude processes, including dashboard outcome and resume or launch guards. VERIFIED maps to needs-you, and pipelineLive checks for a process. (evidence: .plans/20261206-151536-handoff-default.md:112, apps/dashboard/server.mjs:461, apps/dashboard/server.mjs:525, apps/dashboard/server.mjs:558)

SHOULD FIX:
1. Make the negative pilot-text verification checks return success when the text is absent and failure when it is present or the search itself fails. (evidence: .plans/20261206-151536-handoff-default.md:174)
2. Require the implementer to recheck the smart re-runs plan's merged Step 3 before removing its pilot clause; that future code is not yet verifiable. (evidence: .plans/20261206-151536-handoff-default.md:28)

ADD THESE EDGE CASES:
- A session rewrites the handoff but exits at the same or an earlier cut.
- A valid handoff is written in the same clock second as the session marker.
- The dashboard polls or a user attempts a resume between chained processes.

Do not change anything the validation did not flag.
```
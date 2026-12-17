## Plan validation (codex): 20261217-150020-ab-phase-2-two-client-repos.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Verification] Two commands in **How to verify** have no headless allow rule: `node apps/ab-test/ab.mjs targets --check 1` and `node apps/ab-test/ab.mjs status` — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:240`, `.claude/settings.json:5`, `.claude/scripts/auto-pipeline.sh:82` — the pipeline can stop as BLOCKED before completing verification. The proposed targets row is explicitly hand-run only. Replace these with permitted, meaningful checks or add the required command rows and matching headless allow rules.
- [Isolation] The proposed target `env` and `envKeys` can override `HOME`, `AB_RUN`, `CHECK_SLOT_NO_REMOTE`, or `CHECK_SLOT_DIR` — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:67`, `.plans/20261217-150020-ab-phase-2-two-client-repos.md:152`, `apps/ab-test/side-b.mjs:49` — these names pass the secret-name filter, so a target can defeat the fresh-home isolation, change measurement, or allow remote test execution. Reject reserved harness variables in both fields and apply the harness-owned values last; test each invariant.
- [Setup and secrets] Setup and judge commands run with the real `HOME`, which the plan says includes registry configuration — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:65`, `.plans/20261217-150020-ab-phase-2-two-client-repos.md:66` — package lifecycle scripts and test code can read credentials and other private files, while the env-name filter does not protect files in that home. Specify an isolated setup and judge home with only the required non-secret configuration and store access, and test that real-home files are inaccessible.
- [Judge results] JSON output files use only the hidden file’s basename — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:156` — two hidden files in different directories with the same basename share an output path. A failed runner that does not write JSON can then be scored from the previous file’s results. Use a unique path per hidden file, remove any old output before running, and treat missing output or wrapper failure as an explicit failure; test duplicate basenames and a failed second run.

### Non-blocking concerns

- [References] The example uses `targets --check` without the required value, while the wiring and runbook require `--check 1` — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:18`, `.plans/20261217-150020-ab-phase-2-two-client-repos.md:135` — make the examples consistent.
- [Not verified] The private repositories’ commands, candidate commits, dependency requirements, reporter output and service assumptions cannot be established from this repository under the review limits — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:29` — verify them in the authorized hand-run before relying on the resulting comparisons. The phase 1 implementation also remains unverified until it merges.

### Edge cases the plan should address

- A missing targets file returns an empty list — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:148` — ensure `targets --check 1` does not report success when the intended targets are absent.
- A setup command times out after spawning children — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:83` — ensure descendants do not continue changing the sandbox after the command is reported failed.
- A reserve ticket replaces a failed candidate — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:172` — update the target’s ticket list so the report includes the reserve rather than only the failed original.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-150020-ab-phase-2-two-client-repos.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the targets and status commands in How to verify with permitted, meaningful checks, or add the required command rows and matching headless allow rules. The proposed targets row is hand-run only. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:240, .claude/settings.json:5, .claude/scripts/auto-pipeline.sh:82)
2. Reject HOME, AB_RUN, CHECK_SLOT_NO_REMOTE, CHECK_SLOT_DIR and other harness-owned variables in target env and envKeys, apply harness-owned values last, and test the isolation and measurement invariants. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:67, .plans/20261217-150020-ab-phase-2-two-client-repos.md:152, apps/ab-test/side-b.mjs:49)
3. Specify an isolated setup and judge home with only required non-secret configuration and store access; test that setup and test code cannot read real-home files. The current real HOME can expose registry credentials and other private files. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:65, .plans/20261217-150020-ab-phase-2-two-client-repos.md:66)
4. Give each hidden file a unique judge output path, remove stale output before invocation, and treat missing output or wrapper failure as an explicit failure. Test duplicate basenames and a failed second invocation. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:156)

SHOULD FIX:
1. Correct the targets --check example to include its required value. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:18, .plans/20261217-150020-ab-phase-2-two-client-repos.md:135)
2. Require verification of the private repositories’ candidate commits, commands, dependency and service assumptions, and reporter output during the authorized hand-run; reconcile the plan with phase 1 after it merges. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:28, .plans/20261217-150020-ab-phase-2-two-client-repos.md:29)

ADD THESE EDGE CASES:
- A missing targets file must not make the intended preflight succeed with no targets. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:148)
- A timed-out setup command must not leave descendants changing the sandbox. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:83)
- When a reserve replaces a failed candidate, update the ticket list used by the report. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:172)

Do not change anything the validation did not flag.
```
## Plan validation (codex): 20261221-130725-test-worker-snapshot-transport.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] The immediate reservation path does not pass the new snapshot flag to `takeReserved()`. Step 9 specifies passing it for a queued reservation only; the existing immediate call passes five arguments. A dirty run reserved immediately would take the patch branch, and the snapshot job would reject its patch upload. — `.plans/20261221-130725-test-worker-snapshot-transport.md:160`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1556` — Pass `r.snapshot === true` at the immediate call as well, and retain tests for both reservation paths.

- [Correctness] The warm-folder cleanup relies on the previous test’s working-tree `.gitignore`, then leaves entries identified as already in place untouched. A test can change `.gitignore` to hide a file it creates; `git clean -ffdq` then leaves that file in the next job, even when it is absent from the new manifest. Also, `git add -A` in a newly initialized repo does not track manifest files that match an ignore rule, even though the source repo can track them. — `.plans/20261221-130725-test-worker-snapshot-transport.md:162`, `.plans/20261221-130725-test-worker-snapshot-transport.md:163`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:289` — Make cleanup independent of test-modified ignore rules and ensure the new index tracks every manifest entry. Test a modified `.gitignore`, a leftover file, and a tracked-but-ignored manifest file across consecutive jobs.

- [Owner decision] The proposed list uses `ctx.gitRaw`, which has a 64 MB output buffer and a 60-second timeout, while the worker abandons a manifest after five minutes. Large file lists or builds delayed in the single-build queue can therefore refuse a run because of its file count or total work, contrary to the stated no-run-size and no-file-count decision. — `.plans/20261221-130725-test-worker-snapshot-transport.md:154`, `.plans/20261221-130725-test-worker-snapshot-transport.md:155`, `.plans/20261221-130725-test-worker-snapshot-transport.md:162`, `apps/dashboard/server.mjs:423` — Specify streaming or another bounded-memory enumeration without a fixed list-output ceiling, and a queue/build waiting policy consistent with the owner’s decision. Add tests for output beyond the current buffer and for a build waiting longer than the current deadline.

- [Timing] A one-second timeout **per** Git call does not keep the complete root check inside the wrapper’s two-second offer timeout. Several calls and registered projects can consume more than two seconds; the wrapper can time out while the dashboard continues and reserves a job whose answer was never received. — `.plans/20261221-130725-test-worker-snapshot-transport.md:45`, `.plans/20261221-130725-test-worker-snapshot-transport.md:158`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:331` — Set a total deadline for the offer’s added checks, fall back to the patch path within that deadline, and test slow checks and multiple candidate projects.

### Non-blocking concerns

- [Verification] The plan’s real-machine speed and network behavior cannot be verified by reading. Its harness explicitly excludes the real worker and network. — `.plans/20261221-130725-test-worker-snapshot-transport.md:191` — Keep the post-merge measurement and record its result.

### Edge cases the plan should address

- An immediately reserved snapshot job and a queued snapshot job must both skip patch upload.
- A prior test changes or deletes `.gitignore`, leaves a file behind, or changes the ignore status of a tracked manifest file.
- A manifest build waits behind another large build, or Git enumeration exceeds the existing output buffer.
- Root checks approach the overall offer deadline, including when several registered projects share an origin.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261221-130725-test-worker-snapshot-transport.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Pass the snapshot flag from an immediate offer reservation to takeReserved(), as well as from a queued job read. Test that both paths skip patch upload. (Evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:160; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1556)

2. Make warm-folder cleanup independent of a prior test’s modified or deleted .gitignore, and make the new index track every manifest entry, including files tracked by the source repo that match an ignore rule. Test consecutive jobs where a prior test changes .gitignore and leaves a file behind, and where a manifest contains a tracked-but-ignored file. (Evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:162; .plans/20261221-130725-test-worker-snapshot-transport.md:163; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:289)

3. Replace the fixed-buffer Git enumeration and reconcile the worker’s manifest deadline and single-build queue with the owner’s no-run-size and no-file-count decision. Specify bounded-memory enumeration without a fixed list-output ceiling, and test output beyond the current Git buffer and a build waiting longer than the current deadline. (Evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:154; .plans/20261221-130725-test-worker-snapshot-transport.md:155; .plans/20261221-130725-test-worker-snapshot-transport.md:162; apps/dashboard/server.mjs:423)

4. Bound the total added root-check time within the wrapper’s offer deadline, with a timely patch-path fallback, and test slow Git calls and multiple candidate projects. Per-call timeouts do not bound the combined check. (Evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:45; .plans/20261221-130725-test-worker-snapshot-transport.md:158; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:331)

SHOULD FIX:
1. Keep the post-merge real-worker measurement and record its result; the automated harness does not verify real-network speed. (Evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:191)

ADD THESE EDGE CASES:
- Immediate and queued snapshot reservations both skip patch upload.
- A prior test changes or deletes .gitignore, leaves a file behind, or changes the ignore status of a tracked manifest file.
- A manifest build waits behind another large build, or Git enumeration exceeds the existing output buffer.
- Root checks approach the overall offer deadline with several registered projects sharing an origin.

Do not change anything the validation did not flag.
```
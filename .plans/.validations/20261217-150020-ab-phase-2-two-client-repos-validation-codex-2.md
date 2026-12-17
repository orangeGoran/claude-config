## Plan validation (codex): 20261217-150020-ab-phase-2-two-client-repos.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The merge-side judge copy is made with `git archive` but is not initialized as a Git worktree. The planned hidden-test command calls `check-slot.mjs`, which requires `git rev-parse --show-toplevel` to succeed; the merge-side check will therefore exit before running the test. — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:170`, `.claude/scripts/check-slot.mjs:1080` — Initialize an isolated Git worktree for `judge/merge` and test the actual wrapper’s worktree requirement.
- [Signatures] Step 12 specifies positional arguments for `unitFileCount(repo, merge, pattern)`, while phase 1 specifies `unitFileCount({ repo, merge, run })`. Following both plans literally breaks the call and loses the injected runner. — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:167`, `.plans/20261217-145346-ab-round-1-same-plan.md:163` — Add `pattern` to the existing options object and update its callers and tests.
- [Judge integrity] Setup runs before the strip commit, but the judge restores its test command from that commit. Setup can alter or stage `.claude/scripts/` or `.claude/bootstrap.json`, so the restored version is not necessarily the trusted base version. — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:165`, `.plans/20261217-150020-ab-phase-2-two-client-repos.md:170`, `apps/ab-test/sandbox.mjs:303` — Restore the judge command from the original sandbox base commit and test a setup that changes it.

### Non-blocking concerns

- [Verification] Phase 1 has not merged, so its proposed modules, interfaces and control flow cannot yet be verified against code. The private-repository facts and real reporter behavior were also not verified in this read-only review. Revalidate those claims against the merged phase 1 code and target checkouts before running the experiment. — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:7`, `.plans/20261217-150020-ab-phase-2-two-client-repos.md:246`
- [Stop rule] The plan tests a three-row review threshold but does not state whether phase 1’s minimum counted-ticket requirement remains in force. Specify the minimum separately from the review-win threshold so a partial target cannot be mistaken for a complete result. — `.plans/20261217-150020-ab-phase-2-two-client-repos.md:171`, `.plans/20261217-145346-ab-round-1-same-plan.md:249`

### Edge cases the plan should address

- A merge-side test produces no valid JSON or cannot start — keep the B failure unjudged until the baseline result is known.
- Setup changes or stages a tracked test-line script — the judge must still use the base version.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-150020-ab-phase-2-two-client-repos.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Initialize judge/merge as an isolated Git worktree before running hidden tests, and test the actual test-line wrapper’s worktree requirement. An archive alone cannot satisfy it. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:170; .claude/scripts/check-slot.mjs:1080)
2. Add the target pattern to unitFileCount’s existing options object and update its callers and tests; do not replace the phase 1 object signature with positional arguments. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:167; .plans/20261217-145346-ab-round-1-same-plan.md:163)
3. Restore the judge’s test-line scripts and bootstrap configuration from the original sandbox base commit, not the post-setup strip commit, and test setup changing or staging those files. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:165; .plans/20261217-150020-ab-phase-2-two-client-repos.md:170; apps/ab-test/sandbox.mjs:303)

SHOULD FIX:
1. Require revalidation of the proposed phase 1 interfaces against the merged code and of the target-repository and reporter facts before the real runs. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:7; .plans/20261217-150020-ab-phase-2-two-client-repos.md:246)
2. State the minimum counted-ticket requirement separately from the review-win threshold for partial target results. (evidence: .plans/20261217-150020-ab-phase-2-two-client-repos.md:171; .plans/20261217-145346-ab-round-1-same-plan.md:249)

ADD THESE EDGE CASES:
- A merge-side test cannot start or produces no valid JSON: keep the B failure unjudged until its baseline result is known.
- Setup changes or stages a tracked test-line script: the judge still uses the base version.

Do not change anything the validation did not flag.
```
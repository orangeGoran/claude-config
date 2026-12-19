## Plan validation (codex): 20261219-140006-ab-variants-judge3-targets.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] The plan treats the unresolved scratch-file question as option A and instructs the harness to remove and rename files, although the recorded owner rule says never to delete or move anything below the harness root. The runbook does not require the owner to answer before those operations — `.plans/20261219-140006-ab-variants-judge3-targets.md:32`, `:49`, `:54`, `:256`; `AGENTS.md:55` — this can violate the owner’s rule during the smoke ticket. Require the decision before dependent implementation and runs, and specify the selected behavior once the owner answers.
- [Retry data loss] The plan says no log or answer is removed, but its requirement-list retry instructions preserve only `{ status, codex, at }` before another attempt. The existing `makeRequirements()` removes the prior answer, recreates the Codex home, and writes the next session to the same log, which is opened with truncation — `.plans/20261219-140006-ab-variants-judge3-targets.md:33`, `:49`, `:181`; `apps/ab-test/judge2.mjs:90`, `:119`, `:125`; `apps/ab-test/session.mjs:33` — a retry can lose the earlier session evidence even if option A is approved. Specify how each attempt’s log, answer, and home are preserved, consistent with the owner’s decision, and test a failed attempt followed by a successful retry.

### Non-blocking concerns

- [Dependency] The judge v3 implementation, schema, and tests are not present in the current checkout; their signatures and integration cannot yet be verified. The plan explicitly depends on the predecessor merge and calls for reading its merged code — `.plans/20261219-140006-ab-variants-judge3-targets.md:23`, `:172`. Revalidate those references and wiring against the merged implementation before this plan runs.

### Edge cases the plan should address

- A relative missing-module error in a nested test folder — resolve the import relative to the importing file before checking the base tree, so an existing module is not incorrectly dropped as a guessed name.
- A requirements session stopped after producing a partial log or answer — a retry must retain that evidence and count its usage once.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — judge v3 is pending merge.
- [ ] Reference implementation mirrored, deviations justified — final judge v3 integration is pending merge.
- [ ] Breaking changes for changed symbols listed (consumer search done) — final judge v3 consumers are pending merge.
- [ ] Wiring & registration matches the code — final judge v3 wiring is pending merge.
- [x] Restart after dashboard changes respected.
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected.
- [x] Contracts respected.
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run — the judge v3 test file must arrive with its predecessor.
- [x] Release note step present.

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261219-140006-ab-variants-judge3-targets.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require the owner to decide the scope of the no-delete-or-move rule before implementing or running the dependent scratch-removal and rename behavior. Record the chosen behavior once answered; do not assume option A. Gate the smoke ticket on that decision. (Evidence: .plans/20261219-140006-ab-variants-judge3-targets.md:32, :49, :54, :256; AGENTS.md:55.)
2. Specify how each requirements attempt preserves its log, answer, and Codex home across retries, consistent with the owner’s decision, and add a failed-then-successful retry test. The existing code removes the answer and home and truncates the reused log, while the plan says logs and answers are retained. (Evidence: .plans/20261219-140006-ab-variants-judge3-targets.md:33, :49, :181; apps/ab-test/judge2.mjs:90, :119, :125; apps/ab-test/session.mjs:33.)

SHOULD FIX:
1. Revalidate the judge v3 references, signatures, consumers, and wiring against the merged predecessor before this plan runs. (Evidence: .plans/20261219-140006-ab-variants-judge3-targets.md:23, :172.)

ADD THESE EDGE CASES:
- Resolve a relative missing-module error from a nested test relative to the importing file before checking the base tree.
- Preserve partial requirements-session evidence after a stop and count its usage exactly once on retry.

Do not change anything the validation did not flag.
```
## Plan validation (codex): 20261216-101616-stacked-base-launcher.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The plan records the stacked branch as `<base>` but does not update the pipeline’s batched-suite instructions. Those instructions will say the dashboard runs a full suite on `auto/<parent>` after merge, although parent decision D13 says no such suite runs. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:28`, `.plans/20261216-101615-stacked-plans-parent.md:39` — Update the pipeline’s suite reporting for stacked runs, including its other callers, and test that it names the final base accurately.
- [Integration] `--stack-on=` assigns an empty string, which the proposed launch block treats as unset. An explicitly invalid stacked launch can therefore start from the normal base and open a PR against the wrong branch. — `.plans/20261216-101616-stacked-base-launcher.md:85`, `.plans/20261216-101616-stacked-base-launcher.md:86` — Track whether the option was supplied separately from its value, reject an empty value, and test that no worktree or session starts.
- [Parent decision] The manual launcher accepts any qualifying `auto/` branch without checking that its PR targets the plan’s final base. A child can therefore contain work from a different base and later move that work to the wrong branch. — `.plans/20261216-101616-stacked-base-launcher.md:86`, `.plans/20261216-101615-stacked-plans-parent.md:32` — Enforce the parent’s same-base condition for manual launches, or explicitly define a safe verification and refusal path, with tests.
- [Integration] The plan unconditionally gives a valid Final base precedence in `--status`, `--cleanup`, and `plan-lanes`, even when the report Base is a normal branch. That can mark a run landed on a different branch and permit cleanup based on the wrong branch. — `.plans/20261216-101616-stacked-base-launcher.md:88`, `.plans/20261216-101616-stacked-base-launcher.md:89` — Define when the pair of report fields is valid and use Final base only for that case; cover inconsistent and stale field combinations.
- [Reference implementation] The dashboard’s proposed validation omits S1’s `.lock` and own-branch exclusions. It can select an invalid or self-referential Git ref for the no-PR diff even though the launcher rejects it. — `.plans/20261216-101616-stacked-base-launcher.md:25`, `.plans/20261216-101616-stacked-base-launcher.md:91` — Apply the same branch validation in the dashboard and test the rejected values.

### Non-blocking concerns

- [Verification] The PR-body test checks rendered instructions rather than an actual PR; the plan acknowledges this harness limit. The real PR behavior is not verified by this review. — `.plans/20261216-101616-stacked-base-launcher.md:114`, `.plans/20261216-101616-stacked-base-launcher.md:127` — Keep the manual trial as explicit verification evidence.
- [Documentation] The proposed roadmap text says the watcher and PR move already happen, while those are later children. — `.plans/20261216-101616-stacked-base-launcher.md:94`, `.plans/20261216-101615-stacked-plans-parent.md:19` — Describe those behaviors as planned until implemented.
- [Error handling] The parent-PR lookup does not distinguish an absent open PR from a GitHub or network failure. — `.plans/20261216-101616-stacked-base-launcher.md:29` — Specify how each outcome affects the PR text and whether the run continues.

### Edge cases the plan should address

- A supplied empty `--stack-on=` — it must not silently launch against the normal base.
- A parent PR with a different final base — its changes must not be carried into the wrong branch.
- A normal report Base paired with a stale or conflicting Final base — landed detection and cleanup must use the correct branch.
- A stacked report whose branch ends in `.lock` or names its own run — dashboard and launcher validation must agree.
- A parent PR lookup that fails because GitHub is unavailable — distinguish it from a confirmed absence of an open PR.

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
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-101616-stacked-base-launcher.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update the pipeline’s batched-suite instructions and their callers so stacked runs do not claim a suite will run on auto/<parent>; report the final-base coverage accurately and add tests. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:28; .plans/20261216-101615-stacked-plans-parent.md:39)
2. Track whether --stack-on was supplied separately from its value; reject --stack-on= and test that it starts no worktree or session. (evidence: .plans/20261216-101616-stacked-base-launcher.md:85; .plans/20261216-101616-stacked-base-launcher.md:86)
3. Enforce the parent PR’s same-final-base condition for manual stacked launches, with a safe refusal path and tests. (evidence: .plans/20261216-101616-stacked-base-launcher.md:86; .plans/20261216-101615-stacked-plans-parent.md:32)
4. Define valid combinations of Base and Final base, and use Final base for landed detection only when that combination warrants it; test stale and conflicting fields in status, cleanup, and plan-lanes. (evidence: .plans/20261216-101616-stacked-base-launcher.md:88; .plans/20261216-101616-stacked-base-launcher.md:89)
5. Make dashboard stacked-branch validation match the launcher’s .lock and own-branch exclusions, and test the rejected values. (evidence: .plans/20261216-101616-stacked-base-launcher.md:25; .plans/20261216-101616-stacked-base-launcher.md:91)

SHOULD FIX:
1. Keep the manual PR trial as explicit verification evidence for the PR base and Summary, since the harness checks instructions rather than opening a PR. (evidence: .plans/20261216-101616-stacked-base-launcher.md:114; .plans/20261216-101616-stacked-base-launcher.md:127)
2. Describe the watcher and PR move as planned rather than current behavior in the roadmap text. (evidence: .plans/20261216-101616-stacked-base-launcher.md:94; .plans/20261216-101615-stacked-plans-parent.md:19)
3. Specify how the parent-PR lookup distinguishes no open PR from a GitHub or network failure. (evidence: .plans/20261216-101616-stacked-base-launcher.md:29)

ADD THESE EDGE CASES:
- An explicitly supplied empty --stack-on=.
- A parent PR whose base differs from the plan’s final base.
- A normal report Base with a stale or conflicting Final base.
- A stacked report branch ending in .lock or naming its own run.
- A parent-PR lookup failure caused by GitHub being unavailable.

Do not change anything the validation did not flag.
```
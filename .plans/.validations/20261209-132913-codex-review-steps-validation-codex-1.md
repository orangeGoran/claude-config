## Plan validation (codex): 20261209-132913-codex-review-steps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The hook compares status path lists and hashes only production paths already changed before Codex runs. It cannot detect edits to an already-dirty test file under `.claude/` or `.vscode/`, or to an ignored production file that was absent from the initial status. It also does not check `.codex/`, although the proposed skill forbids edits there — `.plans/20261209-132913-codex-review-steps.md:169` and `.plans/20261209-132913-codex-review-steps.md:177` — Codex can leave unauthorized changes while the hook passes — compare before-and-after content and status for protected paths and all relevant production paths, including ignored and previously dirty files; define how deletions and renames are checked.
- [Fallback] The fallback accepts any existing report with the required heading, but the report uses a fixed branch-based path. A failed Codex run can leave a report from an earlier review, or a stale `## Revert check in progress` section that is unrelated to the current run — `.plans/20261209-132913-codex-review-steps.md:171`; the existing skill explicitly treats that section as crash recovery state at `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:22` — the step can accept stale evidence or apply recovery to the wrong state — establish and check report freshness and recover any pre-existing interrupted check before starting Codex.
- [Wiring] The test-review Codex instructions are guarded by `MOD_CODEX`, while the plan requires the test-review engine option to disappear when `CODEX_IN_VERIFY` is false — `.plans/20261209-132913-codex-review-steps.md:165` and `.plans/20261209-132913-codex-review-steps.md:216`. These flags differ: `MOD_CODEX` can be true while `CODEX_IN_VERIFY` is false (`skills/bootstrap-project/scripts/render.mjs:996`) — a supported rendering can contain a Codex test-review branch with no corresponding option, contrary to the plan’s test — define one consistent behavior and guard the option, instructions and tests accordingly.
- [Parent plan] The parent requires the same change in this repository and its templates — `.plans/20261209-132913-codex-per-step-parent.md:18` and `.plans/20261209-132913-codex-per-step-parent.md:23`. The child explicitly excludes this repository’s active launcher and skill copies, leaving their upgrade to a later manual action — `.plans/20261209-132913-codex-review-steps.md:115` — after the plan lands, the dashboard can expose settings that its own active pipeline ignores — include the active copies in the implementation and verification, or obtain an owner decision changing the parent requirement.
- [Owner decision] The sandbox remains an open owner decision, but the implementation steps and tests prescribe option A unconditionally — `.plans/20261209-132913-codex-review-steps.md:47` and `.plans/20261209-132913-codex-review-steps.md:169` — a run can implement an unresolved security decision — make the dependent steps wait for the owner’s answer and specify how both the command and fallback change for option B.

### Non-blocking concerns

- [Reference behavior] The claim that a launcher and its skills are always upgraded together is not established by the plan — `.plans/20261209-132913-codex-review-steps.md:131` — document the upgrade guarantee with evidence or describe behavior for a partial upgrade.
- [Verification] The proposed Codex review is checked by rendered-text tests and a later real run, so sandbox behavior and fallback quality are not verified before delivery — `.plans/20261209-132913-codex-review-steps.md:231` — add a deterministic harness where feasible and retain the real-run check.

### Edge cases the plan should address

- A Codex run times out during a temporary revert edit — recovery must finish before fallback and must stop on a hash mismatch.
- A report already exists from a prior run — it must not count as evidence that the current invocation succeeded.
- A protected file is already modified before Codex starts — further edits must still be detected.
- Codex is enabled as a module while `pipeline.codexInVerify` is false — the rendered options and behavior must agree.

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
Update the plan at .plans/20261209-132913-codex-review-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define before-and-after content and status checks that detect changes to protected paths, including .codex/, and production files even when they were already dirty or ignored; cover deletions and renames. (evidence: .plans/20261209-132913-codex-review-steps.md:169, .plans/20261209-132913-codex-review-steps.md:177)
2. Recover any pre-existing interrupted revert check before starting Codex, and establish report freshness so a previous branch report cannot be accepted as the current run’s result. (evidence: .plans/20261209-132913-codex-review-steps.md:171, skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:22)
3. Choose consistent behavior when MOD_CODEX is true and CODEX_IN_VERIFY is false, and align the rendered option, Step 2.5 instructions and tests with it. (evidence: .plans/20261209-132913-codex-review-steps.md:165, .plans/20261209-132913-codex-review-steps.md:216, skills/bootstrap-project/scripts/render.mjs:996)
4. Include this repository’s active launcher and skill copies in implementation and verification, or obtain an owner decision changing the parent’s same-change requirement. (evidence: .plans/20261209-132913-codex-per-step-parent.md:18, .plans/20261209-132913-codex-per-step-parent.md:23, .plans/20261209-132913-codex-review-steps.md:115)
5. Make the sandbox-dependent implementation wait for the owner’s answer, and specify the command and fallback for each option. (evidence: .plans/20261209-132913-codex-review-steps.md:47, .plans/20261209-132913-codex-review-steps.md:169)

SHOULD FIX:
1. Document evidence for the claim that launcher and skills always upgrade together, or define behavior for a partial upgrade. (evidence: .plans/20261209-132913-codex-review-steps.md:131)
2. Add deterministic coverage for the Codex invocation and fallback where feasible, while keeping the real-run check. (evidence: .plans/20261209-132913-codex-review-steps.md:231)

ADD THESE EDGE CASES:
- Timeout during a temporary revert edit, including recovery and hash mismatch.
- A report left by an earlier run.
- A protected file that was already dirty before Codex starts.
- MOD_CODEX enabled with pipeline.codexInVerify disabled.

Do not change anything the validation did not flag.
```
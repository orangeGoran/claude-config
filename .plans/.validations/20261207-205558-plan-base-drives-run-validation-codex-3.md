## Plan validation (codex): 20261207-205558-plan-base-drives-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The launcher steps leave the between-session suite mark and Codex phases on the repository base. `run_suite_between()` passes `origin/$BASE_BRANCH` to suite marks, while `codex_step()` supplies `$BASE_BRANCH` in its prompt and `origin/$BASE_BRANCH` to its handoff builder — `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:901`, `:1017`, `:1106`; `.claude/scripts/codex-step.mjs:329` — sprint runs can record the wrong suite scope and give Codex and subsequent sessions a wrong diff and base commit. Pass the validated run base through these paths on launch and resume, and test both engine and suite-cut paths.
- [Broken references] Step 9 targets items in `skill-auto-pipeline/SKILL.md`, but the Verify and Document instructions now live in `phase-verify.md` and `phase-document-commit.md` — `.plans/20261207-205558-plan-base-drives-run.md:92`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-verify.md:7`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md:21` — following the listed affected files leaves verification and commit checks using the wrong ref, or cannot carry out the step. Update the actual phase files, their affected-file list and rendered-text tests.
- [Integration] The verify change does not explicitly cover the separate Codex test-review tree mark and invocation, both of which use the default base — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:189` and `:192` — a sprint run using the Codex test-review engine can review and protect the wrong set of files. Make both paths use the supplied ref and add assertions for them.

### Non-blocking concerns

- [Verification] The installed `/code-review` interface is not established by the repository evidence; the plan already calls for checking it during implementation — `.plans/20261207-205558-plan-base-drives-run.md:135` — record the result and any remaining limitation in the run report.

### Edge cases the plan should address

- A sprint run with a suite cut, including a resumed run — the suite mark must use the recorded sprint base.
- Sprint runs with Codex implement, test and test-review engines — prompts, handoffs, tree marks and reviews must all use the same run base.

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
Update the plan at .plans/20261207-205558-plan-base-drives-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Pass the validated run base through the launch and resume paths to the between-session suite mark and Codex phases, including Codex prompts and handoff generation. Add tests for these paths. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:901, :1017, :1106; .claude/scripts/codex-step.mjs:329)
2. Update the actual skill-auto-pipeline phase files for Verify and Document, and include those files and their rendered-text tests in the plan. (evidence: .plans/20261207-205558-plan-base-drives-run.md:92; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-verify.md:7; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md:21)
3. Make the Codex test-review tree mark and invocation use the supplied verify ref, and add assertions for both. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:189 and :192)

SHOULD FIX:
1. Record the installed /code-review interface check and any remaining base-selection limitation in the run report. (evidence: .plans/20261207-205558-plan-base-drives-run.md:135)

ADD THESE EDGE CASES:
- A sprint run with a suite cut, including a resumed run, uses the recorded sprint base for its suite mark.
- Sprint runs with Codex implement, test and test-review engines use the run base in prompts, handoffs, tree marks and reviews.

Do not change anything the validation did not flag.
```
## Plan validation (codex): 20261223-023554-bootstrap-and-resume-settings-defects.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] A direct Codex resume bypasses the pipeline skill’s preflight checks for required services and initialized submodules. The launcher’s resume path ignores submodule-update failure, and `worktree_problem()` does not perform those checks — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:69`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:797`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1727` — Codex can work in an incomplete checkout or proceed while a required service is down. Keep the resume on Claude unless equivalent checks have passed, or add equivalent checks before starting Codex; test both failure cases.
- [Integration] The resume guard overlooks unresolved `codex hook checks: lint errors` lines — `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:111`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-implement-test.md:26` — the existing phase requires those files to be fixed and scoped tests run before continuing, but direct Codex execution bypasses that phase. Keep the resume on Claude while such a line lacks a later `codex lint fixed` line, or preserve the same repair step before Codex; add a regression test.
- [Fallback] The plan treats a `quota or rate limit` fallback as proof that Codex produced no work — `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:35`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1309`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1330` — the launcher records changed files *before* classifying a failed exit as a quota failure, so an earlier Codex session can have modified files and left an incomplete result. A new Codex Test session can bypass the existing `--after-codex` handling of that work. Preserve and process the earlier partial work and result, or keep these resumes on Claude when their absence cannot be established; test a quota exit after file changes.
- [Project rules] The verification command omits the required changelog base — `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:183`, `changelog.d/AGENTS.md:8` — it checks entry format but does not perform the required branch-entry check. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification.

### Non-blocking concerns

- [Harness] The proposed end-to-end resume must explicitly enable fresh sessions: `launchRepo().run()` defaults each invocation to `AUTO_PIPELINE_FRESH_SESSIONS=0` — `test/bootstrap-project-helpers.mjs:270`, `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:155`. Set it to `1` for the resume while leaving the engine variables unset, so the test exercises engine restoration.
- [Resume behavior] A resumed Implement session that finds all necessary work already present and makes no further change falls back as `no change` — `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1339`. Document and test that behavior, or specify how a resumed session can prove completion without weakening the fresh-run guard.

### Edge cases the plan should address

- A required service is down or a submodule remains uninitialized on resume.
- An earlier Codex step left lint errors that have not yet been marked fixed.
- Codex changes files before a quota failure, and Claude stops before completing its fallback.
- Resumed Implement work is already complete and needs no additional file change.
- The end-to-end resume restores engine values while fresh sessions remain enabled.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-023554-bootstrap-and-resume-settings-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve the pipeline preflight checks for required services and initialized submodules before a direct Codex resume, or keep the resume on Claude when those checks cannot be established. Add tests for a down service and an uninitialized submodule. The launcher currently ignores submodule-update failure and its worktree check does not perform the skill’s service and submodule checks. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:69; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:797; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1727)

2. Preserve the existing repair and scoped-test step for unresolved `codex hook checks: lint errors` lines before starting Codex, or keep those resumes on Claude. Add a regression test for an error line without a later `codex lint fixed` line. (evidence: .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:111; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-implement-test.md:26)

3. Do not assume a quota fallback means Codex made no changes. Preserve and process earlier partial work and its result, including Test’s existing after-Codex handling, or keep the resume on Claude when the absence of partial work cannot be established. Add a test where Codex changes a file before exiting for quota. (evidence: .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:35; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1309; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1330; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-implement-test.md:27)

4. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to How to verify, as required by the changelog rules. (evidence: .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:183; changelog.d/AGENTS.md:8)

SHOULD FIX:
1. Set `AUTO_PIPELINE_FRESH_SESSIONS=1` explicitly on the end-to-end resume while leaving the engine variables unset: the helper defaults fresh sessions to `0` on every invocation. (evidence: test/bootstrap-project-helpers.mjs:270; .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:155)
2. Document and test the resumed Implement case where the work is already complete and Codex makes no additional change, or specify a safe completion check that retains the fresh-run guard. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1339)

ADD THESE EDGE CASES:
- A required service is down or a submodule remains uninitialized on resume.
- An earlier Codex step left lint errors that have not yet been marked fixed.
- Codex changes files before a quota failure, and Claude stops before completing its fallback.
- Resumed Implement work is already complete and needs no additional file change.
- The end-to-end resume restores engine values while fresh sessions remain enabled.

Do not change anything the validation did not flag.
```
## Plan validation (codex): 20261225-142703-version-set-by-release.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The no-incoming-commits path can push without checking the parent’s answers. `start()` calls `publish()` before `fieldsAt()` when the parent is already merged, and `publish()` skips the changelog check for sprint branches and branches without a PR — `skills/merge-parent/merge-parent.mjs:308`, `skills/merge-parent/merge-parent.mjs:179` — A damaged answers file can therefore be followed by a push, contrary to the plan’s stop rule. Validate the parent’s setup before any push, including this path, and test a second run with no incoming commits.

- [Validation] The proposed renderer checks that a release-mode version file is present but does not check that its path is safe — `.plans/20261225-142703-version-set-by-release.md:101`, `skills/bootstrap-project/scripts/render.mjs:252` — The existing check accepts paths such as `../x/package.json` and `/x/package.json`, while the planned merge reader rejects them. A render can thus succeed with a configuration that stops both merge paths. Reject unsafe paths during release-mode rendering and test both forms.

- [Integration] Release mode requires a project validator at render time, but the planned runtime reader accepts release answers with only a safe version file, and `publish()` currently proceeds when no changelog command is found — `.plans/20261225-142703-version-set-by-release.md:117`, `skills/merge-parent/merge-parent.mjs:146`, `skills/merge-parent/merge-parent.mjs:183` — A damaged or incomplete setup can push without the required check. Stop when release-mode answers lack the validator or when an applicable PR check has no usable command; test both cases.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- A sprint branch or branch without a PR is ahead, has no incoming parent commits, and the parent’s answers are damaged — the retry path must not bypass setup validation.
- Release-mode answers have a valid version file but no validator, or the validator command cannot be found in the rendered rules — the push must stop.
- Release-mode answers name an absolute path or a path containing `..` — rendering and merge-time validation must agree.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261225-142703-version-set-by-release.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Validate the parent’s setup before every /merge-parent push, including a second run with no incoming parent commits and a sprint branch or branch without a PR. Add tests that damaged answers stop the push. (evidence: skills/merge-parent/merge-parent.mjs:308, skills/merge-parent/merge-parent.mjs:179)

2. Reject unsafe release-mode versionFile paths during rendering, using rules consistent with versionSetupOf; test absolute paths and paths containing `..`. (evidence: .plans/20261225-142703-version-set-by-release.md:101, skills/bootstrap-project/scripts/render.mjs:252)

3. Stop when release-mode answers lack the required validator, and stop an applicable PR push when no usable project changelog command can be found. Add tests for both cases. (evidence: .plans/20261225-142703-version-set-by-release.md:117, skills/merge-parent/merge-parent.mjs:146, skills/merge-parent/merge-parent.mjs:183)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- An ahead sprint branch or branch without a PR has no incoming parent commits and the parent’s answers are damaged.
- Release-mode answers have a valid version file but no validator, or the validator command cannot be found.
- Release-mode answers name an absolute path or a path containing `..`.

Do not change anything the validation did not flag.
```
## Plan validation (codex): 20261225-142703-version-set-by-release.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] Release mode requires a custom validator, but both merge paths still locate the version file through `changelog-validate.mjs`. When that script is absent, `versionFileOf()` defaults to the root `package.json`; `readBase()` also uses that result — `skills/bootstrap-project/scripts/render.mjs:1260`, `apps/dashboard/core/pr-update.mjs:61`, `apps/dashboard/features/watcher/watcher-pr-update.mjs:118`, `apps/dashboard/features/watcher/watcher-pr-update.mjs:299`, `skills/merge-parent/merge-parent.mjs:65`. A configured nested version file can be missed while an unrelated root file is changed. Read and validate `changelog.versionFile` from the same parent commit for release mode in both watcher paths and `/merge-parent`, with tests for nested and unsupported paths.
- [Error handling] The plan treats malformed answers and unknown values as `pr`, and does not specify how the watcher handles a failed answers-file read — `.plans/20261225-142703-version-set-by-release.md:104`, `apps/dashboard/features/watcher/watcher-pr-update.mjs:118`. A damaged or unreadable release-mode configuration can silently select the one-step PR rule and push an invented version. Default only an absent file or absent field to `pr`; stop or retry on read errors and reject malformed or invalid present configuration. Test these cases in both merge paths.
- [Integration] The release-mode return is placed before the existing version-format checks — `.plans/20261225-142703-version-set-by-release.md:106`, `apps/dashboard/core/pr-update.mjs:48`. A malformed parent version can therefore be written over a valid branch version and pushed. Define and validate the supported version format before writing the parent value, and test malformed and missing versions.
- [Integration] `/merge-parent` treats certain validator version failures as an expected missing PR bump when its decision is `keep` — `skills/merge-parent/merge-parent.mjs:153`, `skills/merge-parent/merge-parent.mjs:192`. In release mode that rationale is false, and a custom validator’s version failure can be followed by a push. Define release-mode handling in `publish()` and its retry path so an actual version failure stops the push; test it and preserve the existing PR-mode behavior.
- [Project rules] The plan identifies this as the first of two plans but has no parent-plan header or parent plan — `.plans/20261225-142703-version-set-by-release.md:14`, `AGENTS.md:53`. The repository requires a master plan for work split across several plans. Create and link the parent plan, record the ordered children and decisions, and name it in this plan’s header.
- [Template gap] The planned removal of parent-plan links leaves the generated parent-plan skeleton instructing owners to add the same link — `.plans/20261225-142703-version-set-by-release.md:103`, `skills/bootstrap-project/templates/core/parent-plan.md:5`. The generated instructions will conflict and the planned test that no rendered file asks for the link will fail. Include the skeleton in the affected files and update it and its render tests.

### Non-blocking concerns

- [Wiring] The wiring section calls this “no new wiring,” although the new export must be added to both named import lists — `.plans/20261225-142703-version-set-by-release.md:78`, `skills/merge-parent/merge-parent.mjs:15`, `apps/dashboard/features/watcher/watcher-pr-update.mjs:4`. Name those imports explicitly.
- [Verification] This was a read-only review; the proposed tests and rendered output were not run. Their results require the plan’s implementation run.

### Edge cases the plan should address

- A configured version file is nested, unsafe, unsupported, or differs from an unrelated root `package.json` — the correct file must be selected or the update must stop.
- The answers file is absent, unreadable, malformed, or contains an unknown value — only intentional backward-compatible defaults should select PR mode.
- The parent version is missing or malformed, or the branch alone moved it — the merge must not write an invalid value or discard the branch’s release.
- A custom validator reports a version failure after a merge, including on a retry with an unpushed merge — the failure must not be treated as an expected PR bump.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261225-142703-version-set-by-release.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Read and validate changelog.versionFile from the parent commit for release mode in both watcher paths, including readBase(), and in /merge-parent. Preserve the existing fallback for old PR-mode projects; test nested, unsafe and unsupported paths and an unrelated root package.json. A custom validator removes the rendered validator, whose absence currently selects the root package.json. (evidence: skills/bootstrap-project/scripts/render.mjs:1260; apps/dashboard/core/pr-update.mjs:61; apps/dashboard/features/watcher/watcher-pr-update.mjs:118; apps/dashboard/features/watcher/watcher-pr-update.mjs:299; skills/merge-parent/merge-parent.mjs:65)
2. Default to pr only for an absent answers file or absent versionBy field. Specify stop or retry for a failed read and rejection of malformed JSON or an invalid present value, and test both merge paths, so bad configuration cannot silently cause a PR-mode version bump. (evidence: .plans/20261225-142703-version-set-by-release.md:104; apps/dashboard/features/watcher/watcher-pr-update.mjs:118)
3. Define and validate the supported version format before copying the parent version in release mode. Add tests for malformed and missing versions; the proposed return currently bypasses the format checks. (evidence: .plans/20261225-142703-version-set-by-release.md:106; apps/dashboard/core/pr-update.mjs:48)
4. Specify release-mode handling of custom-validator version failures in /merge-parent publish() and its unpushed-merge retry path. Stop the push for an actual version failure, test that behavior, and preserve the current PR-mode behavior. (evidence: skills/merge-parent/merge-parent.mjs:153; skills/merge-parent/merge-parent.mjs:192)
5. Create a master parent plan for the two ordered plans, record the decisions and remaining child, link it from docs/roadmap.md, and add its Parent header to this plan. (evidence: .plans/20261225-142703-version-set-by-release.md:14; AGENTS.md:53)
6. Add skills/bootstrap-project/templates/core/parent-plan.md to the affected files and remove or revise its instruction to link each big plan under Phases. Include it in the rendered-output tests. (evidence: skills/bootstrap-project/templates/core/parent-plan.md:5; .plans/20261225-142703-version-set-by-release.md:103)

SHOULD FIX:
1. Name the new versionByOf import in both callers in Wiring & registration. (evidence: skills/merge-parent/merge-parent.mjs:15; apps/dashboard/features/watcher/watcher-pr-update.mjs:4)

ADD THESE EDGE CASES:
- A nested, unsafe or unsupported configured version file, including an unrelated root package.json.
- Missing, unreadable, malformed and invalid answers configuration.
- Missing or malformed parent version and a release branch whose version alone changed.
- A custom validator's version failure after a merge and on retry with an unpushed merge.

Do not change anything the validation did not flag.
```
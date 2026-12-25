## Plan validation (codex): 20261225-142703-version-set-by-release.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project rules] The watcher is instructed to distinguish a missing answers file from a failed read by inspecting Git’s error text. Dashboard rules forbid that because Git messages are localized; a missing file can be treated as a retry indefinitely. — `.plans/20261225-142703-version-set-by-release.md:121`, `apps/dashboard/AGENTS.md:64` — Use exit codes and a tree listing, as `readOriginPlan()` does, and test missing paths, unreadable blobs and failed listings. — `apps/dashboard/core/origin-plan.mjs:56`
- [Parent-plan conflict] The release-mode review text treats every version change other than one brought in by a base merge as a finding. The parent plan explicitly requires a release PR that changes only the version, so that legitimate PR would be flagged. The general instruction that a PR does not change the version has the same ambiguity. — `.plans/20261225-142703-version-set-by-release.md:106`, `.plans/20261225-142703-version-set-by-release.md:111`, `.plans/20261225-142702-version-per-release-parent.md:15` — Define the exception for an intentional release PR in the rendered rules and review text, and test it.
- [Error handling] Release mode depends on the project’s validator before pushing, but the existing `publish()` treats output containing `PASS` as success without checking the command’s exit status. A validator that prints `PASS` and then fails can therefore allow a push despite its failure. The proposed changes do not address this path. — `skills/merge-parent/merge-parent.mjs:155`, `skills/merge-parent/merge-parent.mjs:185`, `.plans/20261225-142703-version-set-by-release.md:129` — Require a successful exit for a `PASS` result and test a nonzero exit with `PASS` output, while preserving the explicitly permitted missing-entry behavior.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- A Git read fails under a non-English locale, times out, or finds a tree entry whose blob cannot be read — none should be mistaken for an absent answers file.
- An intentional release PR changes only the version — the rendered rules must distinguish it from an ordinary PR’s version raise.
- A project validator prints `PASS` but exits nonzero — `/merge-parent` must not push on that result.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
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
1. Replace the watcher’s Git error-text matching with exit-code and tree-listing checks. Treat an absent answers path as the default and an unreadable blob, failed listing or timeout as a retry. Add tests for these cases, including localized Git errors. (evidence: .plans/20261225-142703-version-set-by-release.md:121; apps/dashboard/AGENTS.md:64; apps/dashboard/core/origin-plan.mjs:56)
2. Define and test an exception in the release-mode rules and review text for an intentional release PR that changes the version, while retaining the prohibition for ordinary PRs. The parent plan requires such a release PR. (evidence: .plans/20261225-142703-version-set-by-release.md:106; .plans/20261225-142703-version-set-by-release.md:111; .plans/20261225-142702-version-per-release-parent.md:15)
3. Make /merge-parent require a successful validator exit when its output says PASS; add a test for PASS output followed by a nonzero exit. Preserve the explicitly permitted missing-entry behavior. (evidence: skills/merge-parent/merge-parent.mjs:155; skills/merge-parent/merge-parent.mjs:185; .plans/20261225-142703-version-set-by-release.md:129)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- Git read failure under a non-English locale, timeout, or unreadable blob after a tree entry is found.
- An intentional release PR that changes only the version.
- A project validator that prints PASS but exits nonzero.

Do not change anything the validation did not flag.
```
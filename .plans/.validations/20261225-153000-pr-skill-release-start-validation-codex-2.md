## Plan validation (codex): 20261225-153000-pr-skill-release-start.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Control flow] The check branches on whether the source is the release base before the plan determines that base. The `ready` result also does not tell the skill whether to skip the large-range question. — `.plans/20261225-153000-pr-skill-release-start.md:85`, `:90`, `:99` — A wrong version can take the wrong path, and the skill lacks the information needed for its next decision. Resolve the base before the check needs it and return that fact to the skill; cover both `develop` and default-branch fallback.
- [Retry safety] An existing remote branch is reused when its tree matches the proposed commit, without checking its history or resulting PR diff. — `.plans/20261225-153000-pr-skill-release-start.md:91` — A branch with a different ancestry can have the same tree but show unrelated changes in the PR. Verify the branch’s relationship to the checked source and its actual PR diff before reuse; otherwise stop or make a safe update.
- [Repository identity] The script pushes to the clone of `origin` but selects and edits PRs through `gh` in the owner’s checkout without verifying that both refer to the same repository. — `.plans/20261225-153000-pr-skill-release-start.md:82`, `:90` — With multiple remotes or a different GitHub repository selection, it can push a branch to one repository and inspect or edit PRs in another. Bind all GitHub operations to the verified repository for `origin`, and stop if it cannot be identified.
- [Contract enforcement] Comparing parsed JSON permits reformatting or reordering the rest of `package.json`, although the contract permits only the version line to change. — `.plans/20261225-153000-pr-skill-release-start.md:51`, `:89` — A newly created PR can contain changes that the plan says must be excluded. Verify the file-level diff before every push or PR creation and test a command that also reformats the file.
- [Secrets] The plan prints command output and copies it into a PR body without a redaction or safe-output rule. — `.plans/20261225-153000-pr-skill-release-start.md:83`, `:84`, `:96`; `.claude/scripts/auto-pipeline.sh:1970` — Command errors can contain credential-bearing remote URLs, and the PR body can be public. Specify safe diagnostics and PR-body content that do not expose credentials, with tests using fake secret markers.

### Non-blocking concerns

- [Breaking changes] The plan says there are none, but an active staging release uses the remote commit and skips the current-branch push even when local commits exist. — `.plans/20261225-153000-pr-skill-release-start.md:74`, `:99`; `skills/pr/SKILL.md:36`, `:56` — Document this behavior and tell the user when local commits are excluded.
- [Verification] The review is read-only; the proposed new script, its tests, and live GitHub behavior cannot yet be verified. — `.plans/20261225-153000-pr-skill-release-start.md:61` — Prove them in the plan’s test run, including the retry and repository-selection cases above.

### Edge cases the plan should address

- An existing version branch has the expected tree but unrelated or rewritten ancestry — its PR diff can include more than the version change.
- The checkout has multiple remotes or a GitHub repository override — the branch push and PR operations must target the same repository.
- The current source branch has unpushed commits — the user needs to know which commit is being promoted.
- A release command changes JSON formatting while preserving its parsed fields — the version-only contract must still hold.
- Install, Git, or release-command output contains a fake credential marker — it must not appear in the report or PR body.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [ ] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261225-153000-pr-skill-release-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Resolve the release base before the version check branches on it, and return enough information for the skill to decide whether to skip the large-range question. Add tests for develop and the default-branch fallback. (evidence: .plans/20261225-153000-pr-skill-release-start.md:85, :90, :99)
2. Before reusing a remote version branch, verify its relationship to the checked source and its actual PR diff; stop or make a safe update if they do not prove that the PR changes only the version. Test a matching tree with different ancestry. (evidence: .plans/20261225-153000-pr-skill-release-start.md:91)
3. Bind GitHub PR operations to the verified repository for origin and stop when that identity cannot be established. Test a checkout with multiple remotes or a different GitHub repository selection. (evidence: .plans/20261225-153000-pr-skill-release-start.md:82, :90)
4. Verify the file-level package.json diff, not only parsed JSON, before a push or PR creation so only the version line changes. Test a release command that also reformats the file. (evidence: .plans/20261225-153000-pr-skill-release-start.md:51, :89)
5. Specify safe diagnostics and PR-body content that cannot expose credentials from Git, install, or release-command output. Add tests with fake secret markers. (evidence: .plans/20261225-153000-pr-skill-release-start.md:83, :84, :96; .claude/scripts/auto-pipeline.sh:1970)

SHOULD FIX:
1. Document that active staging releases use the remote commit and do not push local commits, and tell the user when local commits are excluded. (evidence: .plans/20261225-153000-pr-skill-release-start.md:74, :99; skills/pr/SKILL.md:36, :56)

ADD THESE EDGE CASES:
- An existing version branch has the expected tree but unrelated or rewritten ancestry.
- The checkout has multiple remotes or a GitHub repository override.
- The current source branch has unpushed commits.
- A release command reformats package.json while preserving its parsed fields.
- Command output contains a fake credential marker.

Do not change anything the validation did not flag.
```
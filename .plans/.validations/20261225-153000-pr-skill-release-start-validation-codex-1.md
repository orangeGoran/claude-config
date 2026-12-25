## Plan validation (codex): 20261225-153000-pr-skill-release-start.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Regression] A staging PR from an unpushed current branch now stops at the script’s mandatory source fetch, even when the project has no release command. The existing skill supports that case by dropping the source from the fetch and pushing it later — `skills/pr/SKILL.md:36`, `skills/pr/SKILL.md:40`, `skills/pr/SKILL.md:56`, `.plans/20261225-153000-pr-skill-release-start.md:74` — preserve the existing inactive-project behavior and test an unpushed source.
- [Integration] The script fetches the source, then separately clones its branch tip, while the skill later uses the checkout’s `origin/<source>`. If the remote moves between those operations, the checked commit can differ from the commit used for the promotion PR — `.plans/20261225-153000-pr-skill-release-start.md:74`, `.plans/20261225-153000-pr-skill-release-start.md:75`, `.plans/20261225-153000-pr-skill-release-start.md:92` — pin the check and subsequent decision to one commit ID, recheck the remote before creating or updating a PR, and stop if it moved.
- [Data safety] The same-version PR branch skips all file checks. It can return a PR that contains unrelated changes, or one whose `package.json` differs from the intended version-only result — `.plans/20261225-153000-pr-skill-release-start.md:82`, `.plans/20261225-153000-pr-skill-release-start.md:85`, `.plans/20261225-153000-pr-skill-release-start.md:86` — validate the complete PR diff and intended package contents before accepting or updating any existing PR; stop on unrelated changes.
- [Contract] The new-version check verifies the changed *path* and the version value, but not that `version` is the only change within `package.json`. A command can change another field and still produce a PR that passes every specified check — `.plans/20261225-153000-pr-skill-release-start.md:46`, `.plans/20261225-153000-pr-skill-release-start.md:82`, `.plans/20261225-142702-version-per-release-parent.md:16` — compare the result with the source package and require a version-only change.
- [Parent plan] The parent says the script works in a temporary clone and never in the owner’s folder, but the child explicitly fetches into the owner checkout’s remote-tracking ref — `.plans/20261225-142702-version-per-release-parent.md:17`, `.plans/20261225-153000-pr-skill-release-start.md:74` — move the script’s fetch and ref updates into its temporary repository, or obtain an owner decision to change the parent constraint.
- [Parent plan] The parent says a wrong version opens a version PR for `/pr <source> staging`; the child instead refuses to do so for every source except `develop` or the default branch — `.plans/20261225-142702-version-per-release-parent.md:15`, `.plans/20261225-153000-pr-skill-release-start.md:27`, `.plans/20261225-153000-pr-skill-release-start.md:79` — reconcile this restriction with the owner and record the decision in the parent and child plans.
- [Retry] If the branch update succeeds but `gh pr edit` fails, the next run sees the new version and skips the edit, leaving the PR title and body stale while reporting success — `.plans/20261225-153000-pr-skill-release-start.md:85`, `.plans/20261225-153000-pr-skill-release-start.md:86` — make metadata reconciliation retryable and test failure after the push.

### Non-blocking concerns

- [Verification] The plan’s claimed test-repository result for the two-parent commit cannot be verified by reading this repository — `.plans/20261225-153000-pr-skill-release-start.md:26` — retain the specified temporary-repository test and verify the actual hosted PR diff during the implementation run.
- [Integration] The plan removes the large-range confirmation for every active staging release, including a non-release-base source — `.plans/20261225-153000-pr-skill-release-start.md:92`, `skills/pr/SKILL.md:45` — document the resulting behavior and test the intended source and destination selection.

### Edge cases the plan should address

- Two release starts run concurrently and both find no open version PR — prevent or detect duplicate PRs and conflicting updates.
- The source or version-PR branch moves after it is read — stop or retry without publishing a result based on stale data.
- The release-base lookup fails because the remote is unavailable — distinguish that from an absent `develop` branch.
- An install, clone, or child command is interrupted — confirm cleanup and report any remote branch already pushed.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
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
1. Preserve the existing staging-PR behavior for an unpushed current source in a project without changelog:release, and add a test for it. The mandatory source fetch currently stops before the existing skill can push the branch. (evidence: skills/pr/SKILL.md:36, skills/pr/SKILL.md:40, skills/pr/SKILL.md:56, .plans/20261225-153000-pr-skill-release-start.md:74)
2. Pin the activation check, clone, version check, and PR decision to the same source commit; recheck the remote before creating or updating a PR and stop if it moved. Add tests for source movement. (evidence: .plans/20261225-153000-pr-skill-release-start.md:74, .plans/20261225-153000-pr-skill-release-start.md:75, .plans/20261225-153000-pr-skill-release-start.md:92)
3. Validate the complete diff and intended package contents of every existing version PR, including the same-version case, before returning it or updating it; stop on unrelated changes. Add tests for unrelated files and package fields. (evidence: .plans/20261225-153000-pr-skill-release-start.md:82, .plans/20261225-153000-pr-skill-release-start.md:85, .plans/20261225-153000-pr-skill-release-start.md:86)
4. Require the new package.json to differ from the source only in its version field, and test a command that also changes another field. (evidence: .plans/20261225-153000-pr-skill-release-start.md:46, .plans/20261225-153000-pr-skill-release-start.md:82, .plans/20261225-142702-version-per-release-parent.md:16)
5. Move the script’s fetch and ref updates into its temporary repository, or obtain an owner decision to change the parent’s constraint that the script works in a temporary clone and never in the owner’s folder. (evidence: .plans/20261225-142702-version-per-release-parent.md:17, .plans/20261225-153000-pr-skill-release-start.md:74)
6. Ask the owner to reconcile the child’s release-base-only restriction with the parent’s instruction to open a version PR when the source version is wrong, and record the decision in both plans. (evidence: .plans/20261225-142702-version-per-release-parent.md:15, .plans/20261225-153000-pr-skill-release-start.md:27, .plans/20261225-153000-pr-skill-release-start.md:79)
7. Make PR title and body reconciliation retryable after a successful branch push followed by a failed gh pr edit, and add a test for that failure and retry. (evidence: .plans/20261225-153000-pr-skill-release-start.md:85, .plans/20261225-153000-pr-skill-release-start.md:86)

SHOULD FIX:
1. Verify the hosted PR diff for the two-parent update during the implementation run; the earlier test-repository claim cannot be verified from this repository. (evidence: .plans/20261225-153000-pr-skill-release-start.md:26)
2. Document and test the removal of the large-range confirmation for active staging releases, including non-release-base sources. (evidence: .plans/20261225-153000-pr-skill-release-start.md:92, skills/pr/SKILL.md:45)

ADD THESE EDGE CASES:
- Concurrent release starts that both find no open version PR.
- Source or version-PR branch movement after it is read.
- A failed release-base lookup versus an absent develop branch.
- An interrupted install, clone, or child command, including cleanup and reporting a branch already pushed.

Do not change anything the validation did not flag.
```
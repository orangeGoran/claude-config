## Plan validation (codex): 20261225-153000-pr-skill-release-start.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [PR creation] The specified `gh pr create` command supplies neither the title nor the body, although the script must create both without interaction — [.plans/20261225-153000-pr-skill-release-start.md:95](/Users/gorantubic/Workspace/claude-config/.plans/20261225-153000-pr-skill-release-start.md:95), [.plans/20261225-153000-pr-skill-release-start.md:100](/Users/gorantubic/Workspace/claude-config/.plans/20261225-153000-pr-skill-release-start.md:100) — The new-PR path can prompt or fail in the noninteractive script. Pass the generated title and body explicitly and test their values.
- [Release gate] The inactive path reads the fetched `origin/<source>` and returns before comparing it with the current remote tip — [.plans/20261225-153000-pr-skill-release-start.md:81](/Users/gorantubic/Workspace/claude-config/.plans/20261225-153000-pr-skill-release-start.md:81), [.plans/20261225-153000-pr-skill-release-start.md:89](/Users/gorantubic/Workspace/claude-config/.plans/20261225-153000-pr-skill-release-start.md:89) — If the source moves after fetch and the new commit adds `changelog:release`, the script reports `not-active` and the skill can open a promotion PR for the unchecked branch. Compare the remote tip before returning `not-active`, and test this transition.
- [Release gate] The last source-tip check occurs inside the script, before the skill analyzes the range and drafts the promotion PR — [.plans/20261225-153000-pr-skill-release-start.md:89](/Users/gorantubic/Workspace/claude-config/.plans/20261225-153000-pr-skill-release-start.md:89), [skills/pr/SKILL.md:43](/Users/gorantubic/Workspace/claude-config/skills/pr/SKILL.md:43) — The source can move during that work, and `gh pr create --head <source>` then targets the new, unchecked tip. Recheck the remote tip against the checked commit immediately before PR creation and stop on a mismatch. Document the remaining race between that check and creation.
- [Retry and concurrency] An existing version PR with matching package bytes skips both the push and the `gh pr view` check, then reports that the PR exists — [.plans/20261225-153000-pr-skill-release-start.md:96](/Users/gorantubic/Workspace/claude-config/.plans/20261225-153000-pr-skill-release-start.md:96) — If the PR closes or its head changes after the list call, the script can return `version-pr` for a closed or different PR. Recheck its state and head before reporting success, including the no-push path, and test both changes.
- [Process cleanup] The signal procedure waits for the direct child to close before cleanup, but a descendant can ignore SIGTERM and survive after that child exits — [.plans/20261225-153000-pr-skill-release-start.md:86](/Users/gorantubic/Workspace/claude-config/.plans/20261225-153000-pr-skill-release-start.md:86), [.plans/20261225-153000-pr-skill-release-start.md:142](/Users/gorantubic/Workspace/claude-config/.plans/20261225-153000-pr-skill-release-start.md:142) — The release command can continue after the script reports a stop and removes its clone. Specify how the process group is terminated after the grace period even if its leader has exited, and test a surviving descendant.

### Non-blocking concerns

- [Verification] The actual `gh pr list` response shape and live PR creation were not verified: this review permits reading only. The plan’s fake `gh` tests should assert the requested fields and creation arguments; a permitted integration check against GitHub would verify the live interface.

### Edge cases the plan should address

- A source gains `changelog:release` after `/pr` fetches it — the inactive shortcut must not bypass the release check.
- The source moves while the promotion PR is drafted — the PR must not knowingly target a different commit.
- An existing version PR closes or changes head when no push is needed — the result must not claim that the original PR is ready.
- A child process exits while a descendant ignores SIGTERM and closes its inherited output streams — cleanup must still terminate the process group.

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
Update the plan at .plans/20261225-153000-pr-skill-release-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Pass the generated title and body explicitly to noninteractive gh pr create, and test both arguments. The specified create command omits them. (evidence: .plans/20261225-153000-pr-skill-release-start.md:95, .plans/20261225-153000-pr-skill-release-start.md:100)
2. Compare the fetched source commit with the current remote tip before returning not-active. Stop if it moved, and test a move that adds changelog:release. (evidence: .plans/20261225-153000-pr-skill-release-start.md:81, .plans/20261225-153000-pr-skill-release-start.md:89)
3. Recheck the remote source tip against the checked commit immediately before promotion PR creation, stop on a mismatch, and document the remaining race between that check and creation. Test a move during range analysis or drafting. (evidence: .plans/20261225-153000-pr-skill-release-start.md:89, skills/pr/SKILL.md:43)
4. Recheck an existing version PR's state and head before reporting version-pr, including when its package bytes match and no push is needed. Test a PR that closes and one whose head changes after the list call. (evidence: .plans/20261225-153000-pr-skill-release-start.md:96)
5. Specify process-group cleanup that still terminates descendants after the grace period if the direct child has already exited. Test a descendant that ignores SIGTERM and closes inherited output streams. (evidence: .plans/20261225-153000-pr-skill-release-start.md:86, .plans/20261225-153000-pr-skill-release-start.md:142)

SHOULD FIX:
1. Make the fake gh tests assert the requested list fields and the title and body passed on creation. The live GitHub response shape and PR creation were not verified in the read-only review. (evidence: .plans/20261225-153000-pr-skill-release-start.md:94, .plans/20261225-153000-pr-skill-release-start.md:119)

ADD THESE EDGE CASES:
- The source gains changelog:release after the fetch.
- The source moves during promotion PR drafting.
- An existing version PR closes or changes head when no push is needed.
- The direct child exits while a descendant ignores SIGTERM and closes its inherited output streams.

Do not change anything the validation did not flag.
```
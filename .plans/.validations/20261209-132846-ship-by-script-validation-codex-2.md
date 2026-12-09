## Plan validation (codex): 20261209-132846-ship-by-script.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Contract] The proposed tree mark hashes symlink text through `git hash-object --stdin`, but the required `git()` helper connects stdin to `ignore` — [plan:87](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132846-ship-by-script.md:87), [run-report.mjs:73](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:73) — the helper cannot supply the link text, so symlink marks cannot meet the contract — add a no-shell invocation that accepts stdin and test a changed link target.
- [Staging] The commit contract compares every staged path and blob with the status-derived set and work hashes, including deletions, renames and submodules — [plan:87](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132846-ship-by-script.md:87), [plan:88](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132846-ship-by-script.md:88) — deleted paths have no index blob, rename detection can represent two paths as one change, and a submodule index entry is a commit hash rather than `dir`; valid plan commits can be refused — specify comparison by index entries and change type, including deletions, renames and gitlinks, and test each.
- [Data safety] On a post-stage mismatch, the plan runs `git restore --staged` over the paths even when some were staged before the command — [plan:88](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132846-ship-by-script.md:88) — this discards the caller’s pre-existing staged versions, contrary to the promised refusal without changes — preserve and restore the original index, or refuse a nonempty index before staging; test a mismatch with a previously staged file.
- [Recovery] The new Step 1 consumes `merge in progress` and follows the existing instruction to resolve and commit the merge before Step 2, but the new Step 3 requires `both changed:` from the `ship.mjs merge` output — [plan:156](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132846-ship-by-script.md:156), [plan:158](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132846-ship-by-script.md:158), [skill-5-ship/SKILL.md:32](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:32) — that recovery route can reach the checks without the required output and skip the duplicate check — define one explicit recovery path that captures both sides before committing and carries the result into Step 3; test that path.
- [Parent plan] The parent assigns push and PR creation to the script, while this plan leaves both to the model and presents the choice as still open — [parent plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261208-161147-pipeline-diet-3-parent.md:127), [plan:68](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132846-ship-by-script.md:68) — the child contradicts its parent on scope — obtain the owner’s decision and align the parent and child before implementing the dependent scope.

### Non-blocking concerns

- [Verification] The claimed reduction in model turns is not verifiable from the proposed text assertions alone — [plan:195](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132846-ship-by-script.md:195) — retain the specified after-merge measurement and report its result when two runs are available.

### Edge cases the plan should address

- A tracked file has a staged version and a different working version when a later staging check fails — preserve the original staged content.
- A resumed run starts with `MERGE_HEAD` present — retain the two-sided file list through conflict resolution and the checks.
- A changed submodule, deletion, rename or symlink is included in the plan commit — validate each using its actual git representation.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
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
Update the plan at .plans/20261209-132846-ship-by-script.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify a no-shell git invocation that can pass symlink text on stdin, and test a changed link target; the required run-report git() helper ignores stdin (evidence: .plans/20261209-132846-ship-by-script.md:87; skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:73).
2. Define post-stage validation by git change type and index entries, including deleted paths, renames and submodule gitlinks, and add tests for each (evidence: .plans/20261209-132846-ship-by-script.md:87; .plans/20261209-132846-ship-by-script.md:88).
3. Preserve the original index on a post-stage mismatch, or refuse a nonempty index before staging; test a mismatch with a previously staged file (evidence: .plans/20261209-132846-ship-by-script.md:88).
4. Define the existing-MERGE_HEAD recovery route so it captures both changed-file lists before the merge commit and carries them into Step 3; test that route (evidence: .plans/20261209-132846-ship-by-script.md:156; .plans/20261209-132846-ship-by-script.md:158; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:32).
5. Obtain the owner's decision on scripted push and PR creation, then align this plan with the parent before implementing the dependent scope (evidence: .plans/20261208-161147-pipeline-diet-3-parent.md:127; .plans/20261209-132846-ship-by-script.md:68).

SHOULD FIX:
1. Keep the two-run after-merge measurement and report the observed turn reduction when it is available (evidence: .plans/20261209-132846-ship-by-script.md:195).

ADD THESE EDGE CASES:
- A staged version differs from the working version when post-stage validation fails.
- A resumed run starts with MERGE_HEAD present.
- A plan commit includes a changed submodule, deletion, rename or symlink.

Do not change anything the validation did not flag.
```
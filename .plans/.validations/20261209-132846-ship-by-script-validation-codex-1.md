## Plan validation (codex): 20261209-132846-ship-by-script.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] `commit` excludes paths from `git add`, but does not remove or reject excluded paths already in the index. `git commit -m` commits the whole index, so a staged `.env.local`, local settings file, or unrelated plan can enter the commit despite the stated exclusion — `.plans/20261209-132846-ship-by-script.md:78`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:65` — require an index check before committing and refuse unexpected or excluded staged paths; test this with staged excluded files.
- [Error recovery] The plan sends every exit 2 from `commit` to the manual commit path, although it explicitly allows a failed commit to leave paths staged. An error after a successful commit but before the Timeline write can also leave a commit in place. Blind fallback can commit an unintended staged set or create a second commit — `.plans/20261209-132846-ship-by-script.md:78`, `.plans/20261209-132846-ship-by-script.md:138` — distinguish failures before and after the commit, inspect HEAD and the index before recovery, and make Timeline recording recoverable without repeating the commit.
- [Integration] The plan reuses Step 1’s `changelog entry:` and `pr:` facts at Steps 3.5 and 6, after the base fetch, merge, checks, and possible elapsed time. The changelog comparison can change when `origin/<base>` advances; a PR can also be opened or closed in the meantime — `.plans/20261209-132846-ship-by-script.md:76`, `.plans/20261209-132846-ship-by-script.md:142`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:73`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:156` — refresh each fact at the step that acts on it, and test a changed base and PR state.
- [Reference implementation] The proposed tree format requires each porcelain status entry’s `XY` and rename relationship, but the specified `statusPaths()` helper returns only a sorted set of paths and discards both — `.plans/20261209-132846-ship-by-script.md:77`, `.plans/20261209-132846-ship-by-script.md:133`; `skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:221` — specify a separate NUL-delimited status parser that preserves status and both rename paths, and test staged and unstaged status changes.
- [Recovery and merge] The generic exit-2 fallback says to do the merge by hand, but the script can encounter an error after Git has started or completed the merge, such as while computing output or writing the Timeline. Repeating the hand path without rechecking state can skip conflict handling or lose the evidence needed for retry — `.plans/20261209-132846-ship-by-script.md:79`, `.plans/20261209-132846-ship-by-script.md:140`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:73` — define recovery from each mutation boundary using `MERGE_HEAD` and HEAD, and test failures after merge and before report recording.

### Non-blocking concerns

- [Verification] The before-measurement’s `node -e` command is a placeholder rather than a reproducible command, and the after-measurement refers back to it — `.plans/20261209-132846-ship-by-script.md:35`, `.plans/20261209-132846-ship-by-script.md:204` — record the exact read-only listing procedure so the comparison can be reproduced.
- [Verification] The reported historical run counts and open-ticket inventory were not independently verified within this read-only review. The underlying run logs and a current read-only issue listing would substantiate those claims.

### Edge cases the plan should address

- A path changes after the mark check but before staging — the approved mark may no longer describe what the commit contains.
- A file has different staged and working-tree contents — hashing only the working file does not describe the index that Git will commit.
- A changed file is a symlink, submodule, or has a newline in its name — hashing and line-oriented output must preserve its Git state and identify the path unambiguously.
- A merge completes but report writing fails, or a commit succeeds before report writing fails — a retry must recover without repeating the side effect.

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
Update the plan at .plans/20261209-132846-ship-by-script.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require an index check before commit that refuses excluded or unexpected staged paths, and test staged secrets and unrelated plans. `git commit` includes the whole index, not only paths named in the preceding `git add`. (evidence: .plans/20261209-132846-ship-by-script.md:78; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:65)
2. Replace blind manual fallback after a commit error with recovery that inspects HEAD and the index, distinguishes failure before and after the commit, and records the Timeline without repeating the commit. Test both a failed hook and failure after a successful commit. (evidence: .plans/20261209-132846-ship-by-script.md:78, .plans/20261209-132846-ship-by-script.md:138)
3. Refresh the changelog comparison and PR state at the steps that act on them, instead of reusing preflight facts across the fetch, merge and checks. Test a changed base and PR state. (evidence: .plans/20261209-132846-ship-by-script.md:76, .plans/20261209-132846-ship-by-script.md:142; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:73, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:156)
4. Specify a NUL-delimited status parser that preserves XY status and both rename paths; `statusPaths()` returns only paths. Test staged and unstaged status changes and renames. (evidence: .plans/20261209-132846-ship-by-script.md:77, .plans/20261209-132846-ship-by-script.md:133; skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:221)
5. Define merge recovery for errors after Git starts or completes a merge, checking MERGE_HEAD and HEAD before any fallback. Test failures after the merge and before Timeline recording. (evidence: .plans/20261209-132846-ship-by-script.md:79, .plans/20261209-132846-ship-by-script.md:140; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:73)

SHOULD FIX:
1. Record the exact read-only tool-call listing procedure for the before and after measurements, in place of the placeholder one-liner. (evidence: .plans/20261209-132846-ship-by-script.md:35, .plans/20261209-132846-ship-by-script.md:204)

ADD THESE EDGE CASES:
- A path changes between the mark check and staging.
- A file has different staged and working-tree contents.
- Changed paths include symlinks, submodules, or newline characters.
- A commit or merge succeeds but Timeline recording fails; retry must not repeat the side effect.

Do not change anything the validation did not flag.
```
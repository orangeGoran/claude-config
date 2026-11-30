**Validation round:** 4

## Plan validation: 20261130-140001-global-skills-version-and-evidence.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round 3 edits (diff of `-pre-round-3.md` against the plan). Step 2a, the four passes of Step 3, the keep rule for missing values, the evidence key and dry run cases c and d agree across the Decisions, Steps, Breaking changes, Tests and How to verify sections. One real defect is in the new HEAD^1 comparison of the changelog check.

### Blocking issues

- [Logic / changelog check] The HEAD^1 comparison judges by the exit status only. In every step case (the case this plan is about), HEAD^1 always fails the version check, so any failure of the merge commit is treated as "not caused by the merge" and pushed. Plan line 52: "run the same command on `HEAD^1` … when it fails there too … the merge did not cause it: report it and push." Evidence: `skills/bootstrap-project/templates/modules/changelog/dot-claude/scripts/changelog-validate.mjs:242-248` reads `before` from `--base` (`origin/<parent>`, which already has the parent's new version) and `now` from the checkout (HEAD^1 has the branch's pre-merge version). Example 1: parent `1.5.0`, HEAD^1 `1.5.0`, so HEAD^1 fails with "the version is still 1.5.0" (`:199`). Example with plan 4's third case: parent `1.5.0`, HEAD^1 `1.4.1`, so it fails with "1.5.0 -> 1.4.1 is not one step" (`:200`). So when Step 3a writes a wrong value (or does not write it), the merge commit fails, HEAD^1 also fails, and the skill pushes the wrong version with only a report. The check gives no protection in exactly the case it exists for. The opposite also happens: a keep case where the branch made no step fails on the merge commit with "still 1.5.0" and on HEAD^1 with "1.5.0 -> 1.4.0 is not one step". With a line comparison these are different lines, so the plan's own example ("the version is still the parent's in a keep case … report it and push") only works because the comparison is by exit code. Fix: compare the `x` lines, not the exit code. A non-version `x` line on the merge commit that HEAD^1 also prints (for example "The branch adds no file under changelog.d/") → not from the merge: report and push. The `<VERSION_FILE>:` line follows Step 3a's result, not HEAD^1. Step case: any version line blocks the push (Step 3a set the value, so it must pass). Keep case: the version line is expected: report it and push. Any other `x` line that only the merge commit prints → do not push. Add this to the decision "The changelog check" and to Step 5 in Steps.

### Non-blocking concerns

- [Step 2a / git error text] "A `git show` error that says the path does not exist → `package.json`" (plan line 50). When the branch has `.claude/scripts/changelog-validate.mjs` and the parent does not, git says "path '…' exists on disk, but not in 'origin/<parent>'" (the `--no-commit` merge leaves the file in the work tree). That text has no "does not exist", so the rule stops. Suggestion: name both git messages ("does not exist in" and "exists on disk, but not in") as the fallback case.
- [Step 3 pass 1 / wording] "the version-line hunk goes to the parent's side for the moment" (plan line 51). Git can join the version line and a nearby change into one conflict region. Dry run case c is likely that shape: `"homepage"` and `"license"` go right after `"description"`, which is next to `"version"`. Taking the parent's side of the whole hunk drops `"homepage"`. Suggestion: "the version line takes the parent's value; every other line of that hunk and every other hunk follow the normal rules".
- [Evidence key / resume] The key is computed from "`body.md` without the marker" (plan line 58), but after the first write `body.md` holds the marker line. A resumed session that "reuses the saved … `body.md`" and hashes it again gets a new key, and the double-post check misses. Suggestion: on a resume, take the key from the marker line in `body.md`, or remove the marker line before the hash.
- [Changelog check / "Already up to date" path] The check runs before the push of Step 2 item 3 too. There HEAD can be a normal commit of the user (the branch is ahead of its remote with no new merge), so "HEAD^1 = the branch before the merge" is not true. Suggestion: use the HEAD^1 comparison only when HEAD is a merge commit whose second parent is in `origin/<parent>`. Else report a failure and push, as the skill does today.
- [Changelog check / HEAD^1 worktree] (a) HEAD^1 can have no `changelog-validate.mjs` (the parent added it). Then "the same command" cannot run there. Say what happens: the failure counts as from the merge, or is reported only. (b) The fallback commands (the `changelog.d/AGENTS.md` line, a Commands row such as an npm script) need the worktree as the working folder. A bare call cannot `cd` there, and the new worktree has no `node_modules`. Suggestion: use the HEAD^1 run only for the `node .claude/scripts/changelog-validate.mjs` form, which finds its repo from its own path (`changelog-validate.mjs:25`), as `node <worktree>/.claude/scripts/changelog-validate.mjs --base origin/<parent>`. Note that this path does not match the new `allowed-tools` rule `Bash(node .claude/scripts/changelog-validate.mjs*)`, so a chat asks for permission once for it. Accept that, or add a second rule.
- [Consistency / refused push] Decision line 52 says the check runs before "a retry after a refused push", but Step 5 item 3 (plan line 117) now stops on a refused push and does no retry. Suggestion: write "before the push of a later run" to match Step 5 item 3.
- [How to verify / case d] "nothing pushed (`git rev-parse d` equals the pushed hash before the run)" (plan line 158) checks the local branch, which does not move when no commit is made. This check cannot fail. Suggestion: compare `git rev-parse origin/d` after a `git fetch`, or use `git ls-remote origin d`.
- [Report wording] `version: kept <v>` has no form for a keep case with no value (the parent removed the field, or no side has one). Suggestion: `version: none (kept as merged)`.

### Edge cases the plan should address

- A merge commit that fails the changelog check only because the parent has a broken entry file (HEAD^1 does not have it). The plan blocks the push. That differs from Step 4 item 3 ("also fails on `origin/<parent>` alone → report"). State which rule wins.
- A re-run after a blocked push: Step 2 item 3 ("Already up to date") finds the local merge commit. The check fails again and the run stops again. The report should tell the user the one fix (for example the version edit, or `/changelog-entry`). The skill does not amend.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`changelog-validate.mjs:140-145`/`:165` match the repo copy and the template, `profile.mjs:357` `slice(4, 13)`, `SKILL.md:132`/`:161`, `profile.md` last line, `browser-usability-qa-icon.test.mjs:32-33`, plan 4 `t.keep` line 180)
- [x] Reference implementation mirrored, deviations justified (keep-with-conflict difference named)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoints; CLI and text tests)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (the client path in `profile.md` is replaced)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (case d "nothing pushed" check cannot fail)

```
Update the plan at .plans/20261130-140001-global-skills-version-and-evidence.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the decision "The changelog check" and in Step 5 of Steps, compare the "x" lines of the check, not only the exit code. A non-version line that HEAD^1 also prints means the merge did not cause it: report it and push. The VERSION_FILE line follows Step 3a and not HEAD^1. In a step case any version line blocks the push. In a keep case it is expected: report it and push. Any other line that only the merge commit prints: do not push. Reason: HEAD^1 checked against origin/<parent> always fails the version step when the parent moved the version, so a wrong Step 3a value would be pushed. (evidence: skills/bootstrap-project/templates/modules/changelog/dot-claude/scripts/changelog-validate.mjs:242-248, :199-200; plan line 52)

SHOULD FIX:
1. Step 2a: treat both git messages "does not exist in" and "exists on disk, but not in" as "no script" (fallback package.json). (evidence: plan line 50)
2. Step 3 pass 1: say "the version line takes the parent's value; every other line of that hunk and every other hunk follow the normal rules", so a joined conflict region does not drop the other key (dry run case c). (evidence: plan lines 51, 157)
3. Evidence key: on a resume, take the key from the marker line in body.md, or remove the marker line before the hash. (evidence: plan line 58)
4. Use the HEAD^1 comparison only when HEAD is a merge commit whose second parent is in origin/<parent>. Otherwise (the "Already up to date" push of the user's own commits) report a failure and push, as today. (evidence: plan line 52; skills/merge-parent/SKILL.md:44)
5. Say what happens when HEAD^1 has no changelog-validate.mjs. Run HEAD^1 only in the form node <worktree>/.claude/scripts/changelog-validate.mjs --base origin/<parent> (the script finds its repo from its own path, changelog-validate.mjs:25). Accept the one permission prompt, or add an allowed-tools rule. (evidence: plan lines 52-53)
6. Replace "a retry after a refused push" with "the push of a later run", to match Step 5 item 3. (evidence: plan lines 52, 117)
7. Dry run case d: check "nothing pushed" with git ls-remote origin d (or git rev-parse origin/d after a fetch), not the local branch. (evidence: plan line 158)
8. Report: add a form for a keep case with no value, for example "version: none (kept as merged)". (evidence: plan line 118)

ADD THESE EDGE CASES:
- A parent entry file that is broken fails the merge commit but not HEAD^1: say whether that blocks the push or is reported as the parent's problem (Step 4 item 3).
- A re-run after a blocked push stops again in the "Already up to date" path: the report names the one fix.

Do not change anything the validation did not flag.
```

**Validation round:** 3

## Plan validation: 20261130-140001-global-skills-version-and-evidence.md

**Verdict:** APPROVE WITH CHANGES

The round 2 edits landed. The Goal example, the Decisions, the Steps, the Tests, the Breaking changes and How to verify agree on `--no-commit`, the Step 3a exits, the changelog check after the commit and before the push, the issue-over-PR rule, and the full-marker match. The case order matches plan 4's `targetVersion()` (plan 4 line 156): parse error, then keep, then "base has no version", then "not x.y.z" or lowered, then step. The path and "package.json only" stops come first, as plan 4's `versionFields()` runs before `targetVersion()` (plan 4 lines 157-158, 172). The three examples and `1.4.0/1.3.0/1.4.0` give the same result as in plan 4. Two problems are left. Step 3 is a per-file loop, so the planned order (version file, then lockfile install, then Step 3a once, then the marker check) does not hold as the Steps write it. The dry run conflict case `c` expects a result that the skill cannot give.

### Blocking issues

- [Discrepancy / control flow] The Steps put the new version-file item and "Run Step 3a first" inside Step 3's per-file loop, so the order that the decision "Order with conflicts" needs does not hold. — `skills/merge-parent/SKILL.md:50` ("`git diff --name-only --diff-filter=U` lists the files. For each one:" then items 1 to 4); plan line 111 ("a new first item for the version file only … Before item 4: 'Run Step 3a first.'"); plan line 50 ("the install and the marker check need a file with no markers"). — In the common version conflict (branch `1.4.1`, parent `1.5.0`), both `package.json` and `package-lock.json` conflict. `git diff --name-only` sorts the paths bytewise, and `package-lock.json` comes before `package.json` (`-` 0x2D is lower than `.` 0x2E). The loop therefore runs item 3 (take the parent's lock, then `npm install`) while `package.json` still has conflict markers, and npm fails with a JSON parse error. Step 3a then also runs once per conflict file, and on the first pass it writes into a version file that still has markers. — Write Step 3 as passes, not as per-file items: (a) resolve every conflict file that is not a lockfile or a generated file (the version file's version-line hunk to the parent's side for now, the other hunks by the normal rules); (b) then the lockfiles and generated files (item 3: take the parent's lockfile, run the install); (c) then Step 3a once; (d) then the marker check (item 4) on every conflict file; (e) then Step 4. Make the Step 3a exit line say "go to Step 3 pass (d)".

- [How to verify / not executable as written] Dry run conflict case `c` expects "both description changes kept as the normal rules say", but `c` and `main` both change the same `"description"` value. — plan line 152 ("a branch `c` whose `package.json` also changes `"description"` next to its version … commit on `main` a change of `"description"`"), plan line 154; `skills/merge-parent/SKILL.md:63` ("Stop and ask when both sides changed the same behavior in ways that do not fit together"). — A JSON key holds one value, so the skill cannot keep both changes. The correct skill must stop and ask, so the check fails for a correct implementation and is not a meaningful test. The case also does not test a version-line conflict, which is the main conflict path of this plan. — Make `c` set the version to `1.4.1` (a patch step) in `package.json` and in both root fields of `package-lock.json`, and add a new key (for example `"keywords": ["demo"]`) on the line next to `"description"` that `main` changes. Expect `1.5.1` in `package.json` and in both lock fields (plan 4's third example), `"keywords"` and main's new `"description"` both present, one merge commit, and no conflict marker in either file. This case also tests the pass order of the first blocking issue (lockfile plus install after `package.json`).

### Non-blocking concerns

- [Control flow / changelog] The "Already up to date" path can push a merge commit that failed the changelog check in an earlier run. — `skills/merge-parent/SKILL.md:44` ("skip to Step 5 (push only if the branch is ahead of its remote)"); plan line 114 (the check runs "between the commit and the push"). — Run 1 commits the merge, the check fails, and nothing is pushed. Run 2 finds 0 new parent commits, skips to Step 5 and pushes, because the branch is ahead and there was no commit in this run. Say that the changelog check runs before every push of Step 5, also on the up-to-date path when the branch is ahead of its remote.
- [Behaviour change] A changelog failure that the merge did not cause now blocks the push. — plan line 51 ("Any failure → do not push"); `.claude/scripts/changelog-validate.mjs:182` ("The branch adds no file under …"). — A work-in-progress branch with no entry yet, or a branch in a keep case that has not raised its version, can no longer get its conflict fix pushed. That is the main reason to run `/merge-parent` from the **Fix conflicts** button. Consider the pattern of Step 4 item 3 (`SKILL.md:69`): when the same check also fails on `HEAD^1` (the branch before the merge), the failure is not from the merge, so report it and push. If the plan keeps "no push" for every failure, say this effect in Breaking changes in plain words.
- [Public repo] `references/profile.md` (an Affected file) ends with a line that names a real client project and its profile path. The plan sees this line (plan line 63) and keeps it. — `skills/browser-usability-test/references/profile.md` (last line). — AGENTS.md "Public repo: no private data" says that files hold no client names. The plan edits this file, so replace the line with a generic example (for example `~/.claude/browser-usability-test/projects/<project>/project.json`), or state why it stays.
- [How to verify] The dry run does not test the changelog check: the scratchpad repo has no `.claude/scripts/changelog-validate.mjs`, so each case reports "changelog check: not available". — plan lines 51, 152. — Optional: copy the template script into the scratchpad repo with `VERSION_FILE = 'package.json'`, add a `changelog.d/` entry on `b`, and expect `PASS` with `package.json: 1.5.0 -> 1.6.0`. Or write in How to verify that the dry run does not test the check.
- [Edge] Stop case `d` (`1.4.0-beta`) gives a version-line conflict too (main changed `1.4.0` to `1.5.0`), so it tests the stop on the conflict path, not on the clean path. — plan line 155. — This is acceptable. State it in the plan, or add a note that the clean-path stop is tested only by reading the text.

### Edge cases the plan should address

- Screenshots retaken in a resumed session are not byte-identical (anti-aliasing, a clock, a cursor), so the SHA-256 key changes and the same view can be posted twice. — The "No double post" decision covers "the same pictures" only. Write it down as an accepted limit next to the same-second limit, or also match an existing marker comment on the same ticket and commit.
- Push refused after the merge commit (`SKILL.md:75`, back to Step 2 point 2): the `--ff-only` merge of the remote branch fails because the local merge commit is not on the remote. — This happened before this plan. Because the plan now leaves a local commit on a check failure, say what the user does next (report, no reset).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`SKILL.md:132`, `:161`, `report.md:57-59`, `changelog-validate.mjs:140-145`, `:165`, `profile.mjs` `slice(4, 13)` at line 357, `add-account` "No project" at line 354, qa-icon test lines 32-33)
- [x] Reference implementation mirrored, deviations justified (keep-with-conflict difference named)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no endpoint; CLI success, bad value, unknown project, broken profile covered)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (an existing client name stays in an edited file)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (dry run case `c` cannot pass for a correct skill)

```
Update the plan at .plans/20261130-140001-global-skills-version-and-evidence.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the Step 3 bullet in Steps item 1 (and the "Order with conflicts" decision) as ordered passes over all conflict files, not as items in the per-file loop: (a) resolve every non-lock, non-generated conflict file (the version file's version-line hunk goes to the parent's side for now); (b) then the lockfiles and generated files (item 3: the parent's lockfile, then the install); (c) then Step 3a once; (d) then the marker check on every conflict file; (e) then Step 4. Make the Step 3a exit line point to pass (d). Reason: `git diff --name-only` lists package-lock.json before package.json, so the per-file loop runs npm install on a package.json with markers. (evidence: skills/merge-parent/SKILL.md:50,60; plan lines 50, 111)
2. Change dry run case `c` in How to verify: `c` sets version 1.4.1 in package.json and in both root fields of package-lock.json, and adds a new key (for example "keywords") on the line next to the "description" that main changes. Expect 1.5.1 in package.json and both lock fields, both key changes present, one merge commit, no conflict marker. Reason: two different values of the same "description" key cannot both be kept; the skill must stop and ask. (evidence: skills/merge-parent/SKILL.md:63; plan lines 152, 154)

SHOULD FIX:
1. Say that the changelog check runs before every push of Step 5, also on the "Already up to date" path when the branch is ahead of its remote, so a merge commit that failed the check in an earlier run is not pushed by the next run. (evidence: skills/merge-parent/SKILL.md:44; plan line 114)
2. Decide whether a changelog failure that the merge did not cause (for example "adds no file under changelog.d/", or "the version is still <v>" in a keep case) blocks the push. Either mirror Step 4 item 3 (the check also fails on HEAD^1 → report it and push) or name in Breaking changes that a branch with no entry can no longer push a conflict fix. (evidence: .claude/scripts/changelog-validate.mjs:182; skills/merge-parent/SKILL.md:69; plan line 51)
3. In Step 4 (references/profile.md), replace the last line that names a real client project's profile path with a generic `<project>` example, or state why it stays. (evidence: skills/browser-usability-test/references/profile.md last line; AGENTS.md "Public repo: no private data")
4. In How to verify, either add the changelog check to the dry run (copy the template script with VERSION_FILE = 'package.json' and an entry on b, expect PASS and "package.json: 1.5.0 -> 1.6.0"), or say that the dry run does not test it. (evidence: plan lines 51, 152)

ADD THESE EDGE CASES:
- Retaken screenshots are not byte-identical, so the SHA-256 marker key changes and a resumed session can post the same view twice: name it as an accepted limit, or also match a marker of the same ticket and commit.
- After a changelog failure leaves a local merge commit, a refused push or a rerun goes back to Step 2 point 2, where --ff-only fails: say what the user does next.
- Stop case d tests the stop on the conflict path only; say so.

Do not change anything the validation did not flag.
```

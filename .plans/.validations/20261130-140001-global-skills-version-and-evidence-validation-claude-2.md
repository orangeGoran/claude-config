**Validation round:** 2

## Plan validation: 20261130-140001-global-skills-version-and-evidence.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes checked: F1 (keep-case changelog failure is reported, not fixed), F2 (caller's answer wins), F3 (sections 7, 8 item 5 and report.md:57-59 covered), F4 (ajv skip guard), F5 (order with conflicts), F7, F8, F9, F11, F12, F13, F17, F18, F20 (`slice(4, 14)` is right: profile.mjs:5-13 are the usage lines today, one new line moves the Env line to 14) all landed. Two of them brought new problems (B1, B2 below).

### Blocking issues

- [Tests / self-contradiction] The merge-parent text test says "Step 3a has no 'ask' (case-insensitive) in its text", but Step 1 of the plan tells the implementer to write "Never ask the owner in the keep and step cases" into Step 3a — plan line 134 vs plan line 110 — the test fails against the text the plan asks for. A plain substring check also matches "task", "asked", "mask" — Fix: test that Step 3a contains "Never ask the owner" and has no question ("?" or "Stop and ask"), with a word-bounded regex.
- [Discrepancy / lockfile rule] "Order with conflicts" (plan line 49) says that in the version file *and its lock file*, the other hunks are resolved "by the normal rules (both changes kept)". For `package-lock.json` the rule in the skill is the opposite: take the parent's whole file, then run the install — `skills/merge-parent/SKILL.md:60` and the exception at `:15` — the implementer may write text that hand-merges lockfile hunks, which gives a broken lock. Fix: say that the lock file follows Step 3 item 3 as today (parent's file, then install), and only the version file gets the "version line to the parent's side for the moment, other hunks kept both" rule; Step 3a then sets the lock fields.

### Non-blocking concerns

- [Reference implementation / order] Plan 4 evaluates in a fixed order: parse error → keep → base has no version → not x.y.z / stepKind null → step (`.plans/20261129-085804-keep-auto-prs-updated.md:156`). The plan's stop list (line 47) puts "the branch lowered the version" and "not x.y.z" next to the keep cases with no order. Example: `1.4.0/1.3.0/1.4.0`: plan 4 keeps (`base === mergeBase`), this plan may stop. Write the order into the Step 3a table so "same result as plan 4" holds.
- [Reference implementation / silent deviation] Plan 4 stops on a version conflict in a keep case ("A version conflict with `t.keep` → `merge --abort` → stopped", plan 4 line 180). This plan resolves it to the side that moved (line 48). That is a reasonable choice for a chat skill, but Context line 33 says "the same cases". Name it as a deviation with its reason.
- [Changelog check / wrong base] The command from `changelog.d/AGENTS.md` comes first, but bootstrap renders it with the project's base fixed: `node .claude/scripts/changelog-validate.mjs --base origin/${base}` (`skills/bootstrap-project/scripts/render.mjs:425`; this repo: `changelog.d/AGENTS.md:8` has `origin/main`). When `/merge-parent` merges another parent (an argument, a stacked branch), the check compares with the wrong branch. Say: replace the `--base` value with `origin/<parent>`, or use the script form when the named command has another base.
- [Changelog check during `--no-commit`] The script collects "added" entries also from `git diff --cached --diff-filter=A` (`.claude/scripts/changelog-validate.mjs:165`). During an uncommitted merge, the parent's new entries are staged as added, so "the branch adds no file" (`:182`) can pass when the branch has no entry, and the parent's entries get the `summary` check. Note this in the skill (run the check after the commit and before the push, or read the "New:" line and report when it names only parent files).
- [Evidence / marker key] The marker `<!-- browser-usability-test evidence working tree -->` is the same for every uncommitted run on that ticket, so a second, real post (new pictures after more fixes) is silently skipped as "already posted". Use a key that is unique per post content (the short hash plus a digest of the picture files, or the hash only and an ask in the working-tree case).
- [Evidence / ticket count] `issues` holds both the PR and the issues it tests (`skills/browser-usability-test/SKILL.md:137`: "the full GitHub URLs of the issues and PRs"). With "more than one → ask" (plan line 55), `auto` asks in the common case (PR + its closing issue). Say which one wins (the one issue; the PR only when there is no issue).
- [How to verify / which skill runs] `~/.claude/skills/merge-parent` is a symlink to the main checkout (`ls -la` shows `-> /Users/.../claude-config/skills/merge-parent`). A dry run from a pipeline worktree with `/merge-parent main` loads the old SKILL.md, not the edited one. Say: follow the worktree's `skills/merge-parent/SKILL.md` by path, or run the dry run after the merge, and list it under Open items in a pipeline run.
- [Steps / flow] Step 3a has two entries (clean merge from Step 2 item 5; conflict path after the install) but the plan does not say where it goes next: Step 4 for a clean merge, Step 3 item 4 (marker check) for the conflict path.
- [Tests / harness] The pattern in `test/browser-usability-qa-icon.test.mjs:32-35` is `hasPackages` via `createRequire(...).resolve`; the plan names `hasAjv` (fine, but say "the same `createRequire` check for `ajv`"). The test's `project.json` must have `repos` with at least one item (`profile.schema.json`: `required: ["repos"]`, `minItems: 1`), and the `resolve` child process needs `QA_HOME` too, not only `QA_PROJECT`.

### Edge cases the plan should address

- Keep case with a conflicted lock file: after "parent's lock + install", Step 3a must still make the lock fields equal the kept value (the branch's value when the parent did not move).
- `/merge-parent` with no PR (no `labels`): `--skip-required` is never added; say so.
- `evidence: auto` and the comment read (`gh api …/comments --paginate`) fails (offline, no access): do not post; ask, as in `ask` mode.
- Two chats posting evidence on the same ticket at the same time: the marker read is not atomic; accept and say it, or post only once per ticket per run.
- `set-evidence` on a profile that already fails the schema: `writeProject()` throws with the schema lines; the skill should report that, not retry.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (SKILL.md:132, :161, report.md:57-59, changelog-validate.mjs:140-145, skill-5-ship Step 2 line 99, profile.mjs `cli()`/`writeProject()`/`missing()`)
- [ ] Reference implementation mirrored, deviations justified (evaluation order and keep-with-conflict deviation from plan 4 not named)
- [x] Breaking changes for changed symbols listed (consumer search: `apps/dashboard/page/app.js:1403,1512`, `docs/plans-dashboard.md:304`, `skills/bootstrap-project/references/contracts.md:18`; none depends on a clean merge committing at once)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoints; CLI cases: good value, bad value, unknown project)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (B1: the text test contradicts the planned text)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (the dry run loads the main checkout's skill)

```
Update the plan at .plans/20261130-140001-global-skills-version-and-evidence.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the merge-parent text test match the planned text: Step 3a says "Never ask the owner in the keep and step cases", so do not test "no 'ask' in Step 3a". Test that Step 3a contains "Never ask the owner" and has no question mark and no "Stop and ask", with word-bounded regexes (a plain "ask" substring also matches "task"). (evidence: plan lines 110 and 134)
2. In the decision "Order with conflicts" and Step 1's Step 3 bullet, keep the lockfile rule as it is: package-lock.json takes the parent's whole file and then the install runs (Step 3 item 3); only the version file gets "version line to the parent's side for the moment, every other hunk kept from both sides". Step 3a then writes the lock fields. (evidence: skills/merge-parent/SKILL.md:15 and :60; plan line 49)

SHOULD FIX:
1. Write plan 4's evaluation order into the Step 3a table: parse error -> keep -> parent has no version -> not x.y.z / lowered / merge base missing -> step. Example: 1.4.0/1.3.0/1.4.0 is keep, as in plan 4. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:156)
2. Name the deviation from plan 4 for a version conflict in a keep case (plan 4 stops, this skill takes the side that moved) with its reason. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:180; plan line 48)
3. Changelog command: when the command from changelog.d/AGENTS.md has a --base value other than origin/<parent>, run it with origin/<parent> (bootstrap renders the project base into it). (evidence: skills/bootstrap-project/scripts/render.mjs:425; changelog.d/AGENTS.md:8)
4. Say how the changelog check treats the uncommitted merge: the staged parent entries count as "added" (changelog-validate.mjs:165), so the "adds an entry" check can pass falsely. Run it after the commit and before the push, or report when the "New:" line names only parent files. (evidence: .claude/scripts/changelog-validate.mjs:165,182)
5. Make the no-double-post marker unique per post content (short hash plus a digest of the picture files, or ask in the working-tree case), so a later real post is not skipped. (evidence: plan line 56)
6. Say which ticket wins for evidence: auto when issues holds the PR and one issue: the issue wins; the PR only when there is no issue. (evidence: skills/browser-usability-test/SKILL.md:137; plan line 55)
7. How to verify: ~/.claude/skills/merge-parent links to the main checkout, so the dry run must follow the worktree's skills/merge-parent/SKILL.md by path, or run after the merge (pipeline: list it under Open items). (evidence: ls -la ~/.claude/skills/merge-parent)
8. Say where Step 3a goes next: Step 4 after a clean merge, Step 3 item 4 on the conflict path. (evidence: plan lines 108-110)
9. Tests: use the createRequire check of test/browser-usability-qa-icon.test.mjs:32-33 for ajv; the test project.json needs repos with one item (schema required + minItems 1); pass QA_HOME to the resolve child too. (evidence: skills/browser-usability-test/references/profile.schema.json "required": ["repos"])

ADD THESE EDGE CASES:
- Keep case with a conflicted lock file: Step 3a sets the lock fields to the kept value.
- No PR (no labels): --skip-required is never added.
- evidence auto and the comments read fails: do not post; ask.
- Two chats posting on the same ticket at once: say the marker read is not atomic.
- set-evidence on a profile that already fails the schema: report the schema lines.

Do not change anything the validation did not flag.
```

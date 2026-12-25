**Validation round:** 3

## Plan validation: 20261225-153000-pr-skill-release-start.md

**Verdict:** APPROVE WITH CHANGES

No blocking issue is left. The fixes of round 2 (F1 to F10) are in the plan and agree with the parent plan. The concerns below are small, and the plan can take them with one sentence each.

### Blocking issues

None.

### Non-blocking concerns

- [Git detail] The "only parent" check needs the raw commit — plan line 95 fetches the tip of the version branch with `--depth 1`, then compares its parents. A fetch with a depth makes that commit a shallow border, and `git log --format=%P`, `git rev-list --parents` and `<commit>^` then show no parent. A script that uses them stops each time, so the retry after a failed PR step never works. The test on plan line 129 finds this. From git knowledge; I did not run it — name `git cat-file commit <id>`, which shows the real parents.
- [Secrets] The URL rule is written only for `://<user>:<password>@` (plan line 100), and the test (line 131) checks only that form. A token can also be the user part alone: `https://sk-test-0000@example.test/x` — hide everything between `://` and `@` in the host part, with or without a colon, and test both forms.
- [Edge case] `mergeable` can be `UNKNOWN` (plan line 96). GitHub calculates it after the base moves, so the first read can give `UNKNOWN`. The plan reads that as "no conflict" and tells the user to merge a PR that has a conflict. A later run repairs it — read it again a few times with a short wait, and when it stays `UNKNOWN`, say so in the output. Add a test.
- [Vague step] The skill text (plan lines 101-105) has no case for a run with no `RESULT:` line, for example when the 10 minute timeout stops the script or the script crashes — add: no `RESULT:` line, or another exit code, means stop, report the output, and make no promotion PR.
- [Reference implementation] Step 2 stops the process group of the child (plan line 86), but the mirrored `.claude/scripts/revert-checks.mjs` stops only the child itself (`child.kill('SIGTERM')` in `onSignal`) and starts it with no `detached`. Without `detached: true` the child has no group of its own — name `detached: true` and `process.kill(-child.pid, …)` in the deviations (line 57).

### Edge cases the plan should address

- A child that ignores SIGTERM — "wait until the child is closed" (line 86) then never ends, and the clone stays. Send SIGKILL to the group after a few seconds.

### Checked and correct

- `parseVersion(v)` and `setVersion(text, version, keys)` are exported by `apps/dashboard/core/pr-update.mjs:9` and `:173`. `setVersion(<text>, <version>, [[]])` is the right call for the root field, as in `skills/merge-parent/merge-parent.mjs:109`. It returns null when there is no version field, so the comparison then fails and the script stops.
- Child plan 1 changes `pr-update.mjs`, but not these two functions (its line 94 lists `targetVersion()`), and its list of files (its lines 54-84) has none of this plan's files.
- `run()`, `stop()`, `must()`, `say()` and the `RESULT:` line exist (`merge-parent.mjs:22-36`, `:379`). The async `spawn()` with a kept child exists in `revert-checks.mjs` (`runSlot()`, `runChecks()`).
- `gh pr list` has each JSON field of step 6: number, url, title, headRefName, isCrossRepository, mergeable, files (`gh pr list --help`).
- `~/.claude/skills/pr` links to the whole `skills/pr/` folder. The allow rules have the form of `skills/merge-parent/SKILL.md:5`.
- The steps that the plan names in `skills/pr/SKILL.md` are right: the fetch is step 3 (`:40`), the large-range question is step 4 (`:45`), the push is step 7 (`:56`). The `/pr` row is at `README.md:100`.
- The lane reason R6 is right: `riskyPaths` has `^skills/` (`.claude/bootstrap.json:255`).
- `VERSION_FILE` is empty (`.claude/scripts/changelog-validate.mjs:32`), so no version raise is right.
- `.claude/settings.json` allows `check-slot.mjs` and `changelog-validate.mjs`, and no deny rule matches the verify commands.

### Not verified

- That GitHub shows only `package.json` in the PR after the commit of two parents. One real version PR proves it. The `file://` tests prove the push.
- That the real `pnpm run` gives the exit code of the script (1 or 2) to the caller. The tests use a fake pnpm. One run with the real pnpm proves it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (one detail to name: `detached`)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint)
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

```
Update the plan at .plans/20261225-153000-pr-skill-release-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 6 (None), read the parents of the fetched tip with `git cat-file commit <id>`: after a fetch with --depth 1, git log, git rev-list and <commit>^ show no parent. (evidence: plan line 95)
2. In step 7, hide everything between :// and @ in the host part of a URL, with or without a colon, and test a URL with only a token as well. (evidence: plan lines 100, 131)
3. In step 6 (One), handle mergeable UNKNOWN: read it again a few times with a short wait, and say so when it stays UNKNOWN. Add a test. (evidence: plan line 96)
4. In step 8, add the case of no RESULT line or another exit code (timeout, crash): stop, report the output, make no promotion PR. (evidence: plan lines 101-105)
5. Name `detached: true` and the kill of the group in the deviations; revert-checks.mjs stops only the child. (evidence: plan lines 57, 86; .claude/scripts/revert-checks.mjs, onSignal and runSlot)

ADD THESE EDGE CASES:
- A child that ignores SIGTERM: send SIGKILL to the group after a few seconds, then delete the folder

Do not change anything the validation did not flag.
```

**Validation round:** 6

## Plan validation: 20261217-090858-stacked-pr-final-base.md

**Verdict:** APPROVE WITH CHANGES

Checked against today's main (`origin/main` = `16322b8c`, the same commit as the local `main`). No blocking issue. Every quote that round 5 added matches today's files word for word. Step 9a works as written. The guard still holds after the report scan, and the tests prove it. Four small gaps in the plan's own consistency remain (non-blocking).

### Blocking issues

None.

### Non-blocking concerns

- [Template gaps / consistency] In "Affected files", the `docs/plans-dashboard.md` bullet names only "the stack-on paragraph and the 'Start a plan after another plan' item". Step 12 also changes a third place: the stack step paragraph (docs/plans-dashboard.md:1044). — Evidence: plan line 80 vs plan line 124. — Suggestion: add "the stack step paragraph" to the Affected files bullet.
- [Template gaps / consistency] The Hard rules "Tests for logic changes" bullet lists the new stack-hold test file, the routes-github cases and the bootstrap test. It does not name the step 9a changes in `apps/dashboard/features/pr/dashboard-github.test.mjs` and `apps/dashboard/test/dashboard-helpers.mjs`. — Evidence: plan line 48 vs plan lines 77–78 and 119. — Suggestion: add one clause to that bullet.
- [Contracts / consistency] The Contracts section says the contracts.md rows "Stacked on" and "--stack-on" change. Step 11 also changes the `- **Final base**:` row (new readers) and the `- **Stacked on**:` writer text. — Evidence: plan line 55 vs plan line 121; contracts.md:19–21. — Suggestion: name the Final base row in Contracts too.
- [Tests / harness] `fakeCtx()` sets `pullRoot: never('pullRoot')` (routes-github.test.mjs:62), and `runPrAction()` always calls `ctx.pullRoot(proj, base)` after a good merge (routes.mjs:386). The plan says "pullRoot is a stub" only for the "head has the merge commit" case (plan line 138). The cases where "the merge runs with no parent read" (plan line 141) also reach `pullRoot`, so they need the stub as well. — Suggestion: say "every case where the merge runs stubs `pullRoot` (and answers the after-merge read)".

### Verified facts (round 5 edits)

- docs/plans-dashboard.md:109: the quotes "and the draft PR goes to `auto/<slug>`" and "Merge the parent PR first; the watcher then moves the stacked PR to its final base and merges that base in." match exactly.
- docs/plans-dashboard.md:1044: the paragraph starts with "A stacked PR (an open `auto/` PR whose base is the branch of another `auto/` PR, see `--stack-on`)". It holds the `already-moved` sentence that the plan's new sentence builds on.
- docs/plans-dashboard.md:1210: "its PR goes to the parent's branch" and both last sentences ("Merge the parent PR first: the watcher then moves … A parent PR whose own base is another `auto/` branch holds the plan until the watcher moves that PR to the base after its own parent merges.") match exactly.
- contracts.md:18: the Base row has "after the parent PR merged (`auto/<slug>` → the Final base)". contracts.md:20: the Stacked on row has "removed by the dashboard watcher (`watcher-stack.mjs`) when it moves the PR after the parent merge". contracts.md:21: the stack-on row has "the plans dashboard does not pass it yet". All match.
- go-after.mjs:49: the comment "a parent that is stacked itself (its PR goes to auto/<x>): the watcher's stack step moves it to the base after that merge" matches. It sits right above `if (pr.base !== base)` at go-after.mjs:50.
- dashboard-github.test.mjs:305–311: the case comment "the merge with a failed read of the merged PR says why the branch stays" matches, and the case turns on `fail-pr`. The `finally` at dashboard-github.test.mjs:313–314 removes `fail-open-list` and `fail-pr`.
- dashboard-helpers.mjs:54–56: the switch comment above `FAKE_GH` exists, and `fail-pr` is at dashboard-helpers.mjs:64.
- auto-pipeline.sh template: the usage text at line 27 and the comments at lines 1648, 1748–1749 and 1836 match. conductor.mjs:166 matches.
- skill-5-ship/SKILL.md: the Step 3 sentence at line 139, the Step 5 paragraph at line 240 and Step 6 item 2 at line 406 match. phase-document-commit.md: line 60 (the paragraph), line 87 (the hand-off sentence) and line 96 (the gh pr create line) match. unit-suite.md:28 matches.
- test/bootstrap-project-stacked-base.test.mjs:289–311: `para`, the Step 3 check and the unit-suite check match what step 10 says.

### Step 9a works

- The after-merge read is `ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n, '--jq', '{baseRefName: .base.ref, headRefName: .head.ref}'])` (routes.mjs:371). `ghLists.gh` (routes/gh-lists.mjs:16–19) passes the args unchanged to `execFile('gh', args)`. In the fake (`a = process.argv.slice(2)`), `a[0]` is `api`, `a[1]` is the path and `a[3]` is that jq text. So "fails only when its `--jq` value is …" can be a check on `a[3]`. It does not hit the guard's head read (STACK_HEAD_JQ) or the close read `{headRefName: .head.ref}` (routes.mjs:354).
- The fake writes the call to calls.log before the switch check (dashboard-helpers.mjs:60 vs 62). So the new `fail-pr` check sees the `api … pulls/7` line and no `pr merge` line. `/api/pr-action` answers `r` unchanged when `!r.ok` (routes.mjs:718), so `deepEqual({ ok: false, output: 'Cannot read PR #7: try the merge again.' })` can pass.
- With `fail-pr-after-merge`, the guard's head read gets `{ body, baseRefName: 'main', headRefName: 'auto/demo-plan' }` with no repo fields (dashboard-helpers.mjs:66–67), which counts as a fork, so there is no hold. The after-merge read fails, so `head` is null, `keepNote(null)` gives UNREAD and the result is `ok: true` with `notes[0] === UNREAD`. These are the same checks as today.
- No other test turns on `fail-pr` around a merge. The grep finds `fail-pr` only at dashboard-github.test.mjs:289–314. The loop at line 289 runs only `close`, and the close read does not go through the guard. The watcher fake has `fail-pr-<n>` (features/watcher/fake-gh.mjs:89), but watcher-waits.test.mjs:79 is a Waits-for read, not a merge. The merge cases at watcher-watcher.test.mjs:173 and 181 read `pr-7.json` and `pr-8.json`, which `setPrs()` (watcher-helpers.mjs:159–160) writes with no repo fields, so there is no hold. The `fail-merge` case still fails at the merge.

### The guard after the report scan rewrite

- `movedReport()` (core/pr-update.mjs:230–243) rewrites only the Base line and removes the Stacked on line. The Final base line stays. The C7 scan (watcher-stack.mjs:183–218) acts on a report whose Final base equals the parent's base and whose PR is open on that base, so a new child PR gets this rewrite. After it, `stackedOnOf()` gives null and `bodyStackedOn()` gives the parent number, so the hold and the base-merge check still apply. Tests at plan lines 140 and 143 cover this, with the exact report shape that the scan leaves (backticked Base `sprint/demo`, Final base kept, no Stacked on line).
- `keepNote()` and `liveStackedRun()` (routes.mjs:319–345) act only after the merge or on close. The guard goes before `ctx.buttonMerged.set` (routes.mjs:368). They do not overlap.

### Edge cases the plan should address

- A PR body that is written again after the report scan — after the parent merges, the report has no Stacked on line. A later `/skill-6-finish` run or an open-PR follow-up turn that writes the body again from the template (skill-5-ship/SKILL.md:240: the paragraph appears "only when the report has a `- **Stacked on**:` line") drops the Stacked on paragraph. The guard then has no source, and the check "does not have that merge yet" stops working while the PR update is still queued or stopped on a conflict. Add it to the Known limits of step 7, or say in steps 2–3 that a body update keeps an existing Stacked on paragraph.
- A parent that a rebase merge closed — `merge_commit_sha` is then the last rebased commit. The compare logic still holds after the PR update merges the base. No change is needed, but the unit test can name it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no new endpoint; the merge action cases cover success, refusal and failed reads)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38 and in RUN_EXTRA_ALLOW of .claude/scripts/auto-pipeline.sh:82; no deny rule matches)

Other checks: routes.mjs has 722 lines today, so about 35 new lines keep it under the 800-line rule. The new module is in the same feature folder as routes.mjs, so it needs no KNOWN_USES entry. `ctx.safeName` is already in GITHUB_NEEDS (routes.mjs:17).

```
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Affected files, make the docs/plans-dashboard.md bullet also name "the stack step paragraph" (step 12 changes it). (evidence: plan line 80 vs line 124; docs/plans-dashboard.md:1044)
2. In Hard rules "Tests for logic changes", also name the step 9a changes in apps/dashboard/features/pr/dashboard-github.test.mjs and apps/dashboard/test/dashboard-helpers.mjs. (evidence: plan line 48 vs lines 77-78, 119)
3. In Contracts, also name the contracts.md `- **Final base**:` row that step 11 changes. (evidence: plan line 55 vs line 121; skills/bootstrap-project/references/contracts.md:19)
4. In Tests, say that every routes-github case where the merge runs stubs ctx.pullRoot and answers the after-merge read, because fakeCtx() has pullRoot: never('pullRoot'). (evidence: apps/dashboard/features/pr/routes-github.test.mjs:62; apps/dashboard/features/pr/routes.mjs:371, 386)

ADD THESE EDGE CASES:
- After the report scan removed the Stacked on line, a body update (a /skill-6-finish run or an open-PR follow-up) writes the Summary without the Stacked on paragraph (skill-5-ship/SKILL.md:240), and the guard then sees no parent. Add it to the Known limits of step 7, or make steps 2-3 keep an existing Stacked on paragraph on a body update.

Do not change anything the validation did not flag.
```

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261217-090858-stacked-pr-final-base-validation-claude-6.md

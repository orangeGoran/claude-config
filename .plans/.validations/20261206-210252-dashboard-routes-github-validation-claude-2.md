**Validation round:** 2

## Plan validation: 20261206-210252-dashboard-routes-github.md

**Verdict:** APPROVE WITH CHANGES

All round 1 fixes are in the plan. F1: step 6 keeps `localLocks`, and step 7 checks that it is still declared. F2: step 6 changes the Push/Discard row test before its `route table` run. F3: the new source-text test checks the exact path with the closing quote. F4: the browser fixture is built twice and checked with `--git-common-dir`. F5: a refused fixture command is reported. F6: the board case uses `parseRef(...)`. F7: step 7 changes the `board.mjs:1` and `pr-images.mjs:1` headers. F8: there is a Decisions line that says why the plan waits for 3a.

I found no blocking issue. There are three small gaps. The biggest one: the copy instruction for `readBoard()` names the pre-3a call, and the grep that guards the copy cannot see the post-3a call.

### Blocking issues
None.

### Non-blocking concerns
- [Discrepancy / plan 3a interface] Step 2 says `ctx.sprintsLoad(group)` goes "in place of `loadSprints(group)`". This plan waits for 3a. After 3a merges, `readBoard()` calls `sprints.load(group)`, not `loadSprints(group)` (plan 3a step 4, `.plans/20261206-160714-dashboard-routes-sprints.md:112`; today `server.mjs:3044`). The step 2 grep only checks that no hit is `loadSprints`, and `sprints` is not in its list. So a copied `sprints.load(group)` passes the grep and the `GITHUB_NEEDS` completeness test, which only reads `ctx.<name>`. It fails only at run time, with a ReferenceError on a board column read. The unit board case and the conductor `dash board` overlap tests would catch it, so the result is not wrong, but the instruction is. Suggestion: write "in place of `sprints.load(group)` (plan 3a; `loadSprints(group)` before 3a)", and add `sprints` to the step 2 grep, or add "no hit is `sprints.load`".
- [Parent plan consistency] Parent item 3 (`.plans/20261205-210714-dashboard-split-parent.md:30`) says each child "waits for plan 2 …, not for the other child plans". This plan waits for 3a (plan line 7). The Decisions line gives a good reason (`sprintsLoad`, and the same `CTX`/`ROUTES` edits), but the parent's 3b line (`:32`) does not say it. This planning session already edits the parent (git status shows it modified). Suggestion: add "Waits for 3a (`readBoard()` reads `sprints.load`)" to the item 3b line, so the parent does not contradict the child.
- [Browser test fixture] The fixture text leaves out three things the local changes view needs:
  - The view reads the worktree only when `proj.hasPipeline` is true. That needs `<root>/.claude/scripts/auto-pipeline.sh` (`server.mjs:258`, `:267`, `:5234`).
  - The run worktree must be at `<parent of root>/worktrees/<repo name>/demo-plan` (`server.mjs:269`, `:564-567`).
  - In each folder, `list.json` must give PR #7 a `headRefOid` that is the real sha of that folder's worktree commit (`server.mjs:5279`, `:5285`, `:5318-5319`). Otherwise the view shows "The PR head … is not in …" and Discard is refused, the same way on both dashboards. The compare then matches but proves nothing.

  The two folders also give different shas, so "the same local changes text" must not compare the sha text. The sibling "PR tab of a plan with no PR yet" also needs a second plan file and a worktree with no PR in the fixture. Suggestion: point to the fixture of the e2e test "Files of a run with no PR yet" (`test/dashboard.test.mjs:3053`) and name these three needs.
- [Step 6 comments] Two comment blocks need a clear instruction:
  - Above `SHA` (`server.mjs:5190-5195`) is the "Files changed from the local repo …" comment. It belongs to `localPrDiff` (it moves), but `SHA` stays.
  - The `GIT_OPTIONAL_LOCKS=0` reason starts in the middle of line 5183 of the section head comment.

  Step 6 says "keep the `GIT_OPTIONAL_LOCKS=0` reason line above `gitRaw`", but that line does not exist on its own. Suggestion: say that the 5190-5195 comment moves with `localPrDiff`, and that the reason is rewritten as its own comment line above `gitRaw`.
- [Unit test imports] The unit cases call `contextProblems` and `routeProblems`, and the plan does not say where they come from. Suggestion: one line, "imports `contextProblems` and `routeProblems` from `../router.mjs`" (plan 2 adds `contextProblems` there).

### Edge cases the plan should address
- The fixture HEAD sha differs per folder. The old-vs-new compare must ignore sha text in the local changes view and the PR tab, or both folders must give the same sha. If neither, the compare shows a false difference.
- Shared state identity is fine as planned: `prLists` (`server.mjs:2738`), `localLocks` (`:5226`), `buttonMerged` (`:3457`) and `chats` (`:5475`) are `const` objects. The server and the module mutate the same object through `CTX`, so the Push/Discard lock still blocks the chat send (`:6304`) and the PR update (`:3921`). No change needed; a reviewer should keep it so: never reassign these in the module.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (section heads at `server.mjs:2732`, `:2968`, `:3054`, `:5179`; the twelve rows at `:7884-8229`; the 19 key declarations at `:239`-`:5475`, all above `const ROUTES` at `:7742`; the test names at `dashboard.test.mjs:2192`, `:2211`, `:6039`; nine `e2e: dash board:` tests in `conductor.test.mjs`). One exception: the `loadSprints` wording in step 2, see above.
- [x] Reference implementation mirrored, deviations justified (plans 2 and 3a, not merged, checked against their files)
- [x] Breaking changes for changed symbols listed (consumer search done: only `server.mjs`, `test/dashboard.test.mjs`, `page/app.js` and `skills/bootstrap-project/scripts/verify.mjs`; the last two are other names)
- [x] Wiring & registration matches the code (import, `CTX` keys, context check, `const github`, `...github.routes`; no other `github` or `sprintsLoad` name in `server.mjs`)
- [x] Scope stays inside the goal; no open decision is taken silently (the wait for 3a has a reason; the parent text should say it)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; local-only server; cross-site 403 asserts added; existing e2e tests cover every row)
- [x] Restart after dashboard changes respected (Open items line plus the changelog text; this matches the current root rule)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test*`, `grep *`, `node .claude/scripts/changelog-validate.mjs*`, `npm test*` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261206-210252-dashboard-routes-github.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 2, write that ctx.sprintsLoad(group) replaces sprints.load(group) (plan 3a's call in readBoard; loadSprints(group) only before 3a), and add `sprints` to the step 2 grep, or add "no hit is sprints.load" (evidence: .plans/20261206-160714-dashboard-routes-sprints.md:112; apps/dashboard/server.mjs:3044).
2. In the parent plan's item 3b line, say that 3b waits for 3a because readBoard() reads sprints.load; item 3 says each child waits only for plan 2 (evidence: .plans/20261205-210714-dashboard-split-parent.md:30, :32).
3. In the Browser test fixture, name what the local changes view needs: <root>/.claude/scripts/auto-pipeline.sh (hasPipeline), the run worktree at <parent>/worktrees/<repo>/demo-plan, and list.json in each folder with PR #7 headRefOid = that folder's real worktree commit sha. Add the second plan and worktree for the "no PR yet" sibling, or point to the fixture of the test "Files of a run with no PR yet" (evidence: apps/dashboard/server.mjs:258, :267, :564-567, :5234, :5279, :5318; apps/dashboard/test/dashboard.test.mjs:3053).
4. In step 6, say that the comment at server.mjs:5190-5195 ("Files changed from the local repo …") moves with localPrDiff, not with SHA, and that the GIT_OPTIONAL_LOCKS=0 reason (now in the middle of server.mjs:5183-5184) becomes its own comment line above gitRaw (evidence: apps/dashboard/server.mjs:5179-5196).
5. In Tests → Unit tests, say that contextProblems and routeProblems are imported from ../router.mjs (evidence: plan 2 step 1, .plans/20261206-155243-dashboard-server-context.md:106).

ADD THESE EDGE CASES:
- The fixture commit sha differs per folder: the old-vs-new compare ignores sha text in the local changes view and the PR tab.

Do not change anything the validation did not flag.
```

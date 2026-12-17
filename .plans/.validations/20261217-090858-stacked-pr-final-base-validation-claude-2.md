**Validation round:** 2

## Plan validation: 20261217-090858-stacked-pr-final-base.md

**Verdict:** APPROVE WITH CHANGES

The round-1 edits hold. Every cited file, line and quoted text exists. The existing merge tests pass with the guard. Each new text check of step 10 fails without the change. I found no blocking issue. Four small items are left: three stale or incomplete texts, and one consumer that the plan does not name.

### Blocking issues

None.

### Checked round-1 edits (evidence)

- Commit-mode hand-off: `phase-document-commit.md:87` has the exact anchor text "append the hand-off with the real worktree path, base, commit title and PR body path". `:96` has `gh pr create --draft --base <base> …`. Step 3 adds one sentence and keeps the block. That is correct: `<base>` in the block is a placeholder that the sentence makes concrete. The step 10 check for this sentence fails before the change.
- `stackHoldText(number, parent, finalBase)` mirrors `afterVerdict()`/`goAfterCheck()`: the state is lowercased at `go-after.mjs:80`. The D4 text matches the parent plan, D4 (`stacked-plans-parent.md:32`).
- `STACK_HEAD_JQ`: `.head.repo.full_name` gives null for a deleted fork, and the plan counts null as a fork. `(.body // "")` is the same form as `routes.mjs:345`. `headRefName` is the same key name as the post-merge read at `routes.mjs:331`.
- Body fallback in step 7: a same-repo PR body can be edited only by users with write access, and the body can only add a hold. This is acceptable under the dashboard rule "GitHub text is trusted only from a person with write access". The fork check comes first, so a fork body never counts.
- `dashboard-github.test.mjs:164-208` uses the fake gh at `apps/dashboard/test/dashboard-helpers.mjs:62-63`. For `api repos/{owner}/{repo}/pulls/7` that fake answers `{ body, baseRefName: 'main', headRefName: 'auto/demo-plan' }` and ignores `--jq`. JSON.parse works and headRefName is a string. headRepo and baseRepo are undefined, so the PR counts as a fork and gets no hold, and `pr merge 7 …` runs as before (`:182`). The method and head checks at `:193-194` return before the guard (`routes.mjs:323-324`). The claim is verified.
- `routes-github.test.mjs`: the default `fakeCtx().gh` gives `{ ok: false }` (`:43`). The only existing merge case (`:153`, bad method) returns before the guard, so nothing old breaks. The new "merged parent" case needs a fake gh that tells the head read (`STACK_HEAD_JQ`) from the post-merge read (`routes.mjs:331`) by their `--jq` argument, plus a `pullRoot` stub (the default throws, `:61`).
- Step 10 checks: the old `para` (`test/bootstrap-project-stacked-base.test.mjs:292`) becomes the new text. The new text is absent from the templates today (`skill-5-ship/SKILL.md:240`, `phase-document-commit.md:60`), so the check fails without step 2/3. The unit-suite check (`:306`) fails without step 4 (`unit-suite.md:28`). The Step 1 and hand-off sentence checks fail without steps 1 and 3. The "no `this PR moves to` / `PR moves there`" check fails today on `SKILL.md:139,240`, `phase-document-commit.md:60` and `unit-suite.md:28`, and no other line of those three files matches it (`SKILL.md:423` "A ticket moves to" does not match). The `!line.includes('gh ')` check at `:297` stays true, because the step 1 sentence is on a different line (`SKILL.md:406`).
- Cited texts that exist: `auto-pipeline.sh:27` ("its PR goes to that branch"), `:1648` ("its PR goes to the stacked branch"), `conductor.mjs:166`, `go-after.mjs:49-50`, `docs/plans-dashboard.md:109` and `:1195`, `contracts.md:20-21`, `docs/roadmap.md:44`.
- How to verify: all five commands are "Test (one file)" rows through `check-slot.mjs`, and they match `.claude/settings.json:38` `Bash(node .claude/scripts/check-slot.mjs *)`. `apps/dashboard/test/features.test.mjs` exists. `stack-hold.mjs` is in the same feature folder, so it needs no KNOWN_USES pair. `routes.mjs` has 676 lines, so the guard keeps it under 800.

### Non-blocking concerns

- [Breaking changes] A third merge consumer is not named: `apps/dashboard/features/watcher/watcher-watcher.test.mjs:167-188` ("a button merge is not pulled twice") posts `/api/pr-action` merge. Its fake gh (`apps/dashboard/features/watcher/fake-gh.mjs:62-66`) answers `pr-<n>.json` `{ merged_at, baseRefName, headRefName: 'auto/pr-7' }` with no repo fields, so it reads as a fork and passes unchanged. Suggestion: name it in Breaking changes next to `dashboard-github.test.mjs`. A run of it is optional; it is a watcher server test, so run it alone.
- [Stale comment] `auto-pipeline.sh:1748-1749` says "a stacked run (--stack-on): the worktree and the PR use the branch of an open PR on the plan base". After this change the PR does not use that branch. Suggestion: add to step 5: "the worktree uses the branch of an open PR on the plan base; the PR goes to the plan base".
- [Contracts] `skills/bootstrap-project/references/contracts.md:19` (the `- **Final base**:` row) lists its readers, and this plan adds three: skill-5-ship Step 6 (the PR base), the `phase-document-commit.md` hand-off, and `stack-hold.mjs` `finalBaseOf()`. Step 11 updates only the Stacked on and `--stack-on` rows. Suggestion: add these readers to the Final base row as well.
- [Estimates vs measurements] Line 6 says "R1 size: 14 files", but Affected files lists 15 (`conductor.mjs` was added in round 1). Suggestion: run `node .claude/scripts/lane-check.mjs plan <plan>` again and copy its count.

### Edge cases the plan should address

- A mixed chain (an old PR that goes to `auto/<grandparent>`, with a new child on the final base): the parent's `merged_at` is set when it merges into the grandparent branch, so the child's guard lets it merge. The child PR then brings the grandparent's change into the final base too. This affects only the old data that the plan names under "Old data". One sentence there is enough.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): watcher-watcher.test.mjs not named (it passes)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint; the guard cases cover hold, pass, fallback, fork, read failure)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (one row incomplete, non-blocking)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Name apps/dashboard/features/watcher/watcher-watcher.test.mjs (test "a button merge is not pulled twice") under Breaking changes as a merge consumer: its fake gh (features/watcher/fake-gh.mjs:62-66) answers with no repo fields, so the guard sees a fork and the test passes unchanged. (evidence: watcher-watcher.test.mjs:173, fake-gh.mjs:66)
2. In step 5, also change the comment at skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1748-1749 ("the worktree and the PR use the branch of an open PR on the plan base"): the worktree uses that branch, and the PR goes to the plan base. (evidence: auto-pipeline.sh:1748)
3. In step 11, also add the new readers to the `- **Final base**:` row of skills/bootstrap-project/references/contracts.md: skill-5-ship Step 6 (PR base), the phase-document-commit.md hand-off, and apps/dashboard/features/pr/stack-hold.mjs finalBaseOf(). (evidence: contracts.md:19)
4. Measure the Lane line again with node .claude/scripts/lane-check.mjs plan <plan>: Affected files now lists 15 files, and the line says 14. (evidence: plan line 6)

ADD THESE EDGE CASES:
- Under "Old data": an old parent PR that goes to auto/<grandparent> gets merged_at when it merges into that branch, so the guard lets a new child merge, and the child then brings the grandparent's change into the final base. Accepted for old PRs only.

Do not change anything the validation did not flag.
```

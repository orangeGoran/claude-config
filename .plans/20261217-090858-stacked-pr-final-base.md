# Plan: Stacked PRs target the final base (stacked plans 2)

- **Base**: main
- **Parent**: `.plans/20261216-101615-stacked-plans-parent.md`
- **Tickets**: [#343](https://github.com/orangeGoran/claude-config/issues/343)
- **Lane**: full (R1 size: 14 files, limit 4)

## Goal

The draft PR of a stacked run (`auto-pipeline.sh --stack-on=auto/<parent>`) goes to the plan's final base (`main` or `sprint/<name>`), never to `auto/<parent>`. The worktree still starts from `origin/auto/<parent>`. The dashboard's Merge button refuses a stacked PR while its parent PR is not merged. This is child 2 of the parent plan, under the owner decision D15 (2026-12-17). It replaces the old child 2 (`.plans/20261216-230333-stacked-prs-follow-parent.md`, draft PR #363).

Why: today the PR of a stacked run goes to the parent branch. The next plan of a chain then cannot stack, because `afterVerdict()` (`apps/dashboard/features/watcher/go-after.mjs`) and `stack_pr_of()` (`auto-pipeline.sh`) need a parent PR that goes to the plan's base. Real case: in the web repo, #1237 went to the branch of #1233, so the third plan of a chain of 8 waited, and the 5 plans after it waited too.

Example (made-up slugs and numbers): plan A opens draft PR #400 (`auto/20261217-a` → `sprint/demo`).

1. Plan B starts with `--stack-on=auto/20261217-a`. Its worktree starts from `origin/auto/20261217-a`; its review compares with that branch. Ship opens draft PR #401 with `--base sprint/demo`. The PR body starts with: ``Stacked on `auto/20261217-a` (#400): merge #400 first. Until then, this diff also shows the change of #400.``
2. Plan C starts with `--stack-on=auto/20261217-b`: #401 goes to `sprint/demo`, so `afterVerdict()` and `stack_pr_of()` pass. Draft PR #402 goes to `sprint/demo`.
3. The owner clicks Merge on #401 in the dashboard. The answer is `Merge PR #400 first: this PR is stacked on it, and its diff holds the change of #400.` Nothing merges. After #400 merges, #401 stays refused until the PR update merged the base (with the squash commit of #400) into it.
4. The owner merges #400. The existing PR update merges `origin/sprint/demo` into #401 and #402. The owner merges #401, then #402.

## Context

- Parent plan sections: `## Goal`; `## Child plans, in order` item 2; `## Decisions taken for the owner` D4, D5, D7, D12, D15.
- Decisions taken for this plan: D15 (1A in the chat, 2026-12-17: the PR goes to the final base); D5 (no depth cap); D4 and D7 (the Merge button refuses while the parent PR is not merged); D12 (no move after the parent merge).
- Open decisions this plan does not take: None.
- Facts read in this session:
  - The run's PR base comes from two texts: skill-5-ship Step 6 item 2 (`gh pr create --draft --base <base> …`, "to PR" mode) and the commit-mode hand-off of `phase-document-commit.md` item 3 (`gh pr create --draft --base <base> …`, which the owner copies). `phase-ship-finish.md` item 7 passes `--base <base>`, the report Base, which is `auto/<parent>` in a stacked run. No script opens the PR (`ship.mjs`: "The push and `gh pr create` stay your own calls").
  - Interactive use has no run report: an interactive `/skill-5-ship` in a stacked worktree needs `--base <final base>` from the owner, and an interactive `/skill-6-finish` takes `--base` from the PR's `baseRefName` (the final base now), so its merge, sheet and body then cover the parent's change too. Known limits; step 1 adds one sentence for the interactive ship.
  - `auto-pipeline.sh` writes the report lines `- **Base**: auto/<parent>`, `- **Final base**: <plan base>` and `- **Stacked on**: #<n>` (the template block after the comment "a stacked run: the Final base and Stacked on lines come right after the Base line"). `stack_pr_of()` refuses a parent PR whose base is not the final base. With D15 every PR of a chain goes to the final base, so this check passes at every depth and needs no change.
  - `afterVerdict()` in `apps/dashboard/features/watcher/go-after.mjs` has the same check (`pr.base !== base` → wait). It needs no logic change; its comment "a parent that is stacked itself (its PR goes to auto/<x>): GitHub moves it to the base after that merge" describes only old PRs after this change.
  - The PR update after a merge: `watchProject()` queues `prBases[<base>]` for each `pr-merged` event, and `updateQueuedPrs()` merges `origin/<base>` into each open same-repo `auto/` PR on that base. A child PR on the final base is in that list, so it is updated after its parent merges (D12). No code change.
  - The only server path that merges a PR is `runPrAction()` `merge` in `apps/dashboard/features/pr/routes.mjs` (`gh pr merge <n> --<method> --match-head-commit <sha>`). `features/conductor/merge-order.mjs` saves an order only; it merges nothing.
  - The PR body tree, the decision sheet and the `pr-body` script compare with `origin/<base>` (the run base), so the body still lists only the run's own files. This is wanted: the reviewer reads the own change in the body and the parent change in GitHub's diff.
  - `/skill-6-finish` Part 3 merges `<base>` (the run base `auto/<parent>`) when GitHub says the PR conflicts. A conflict of the child with the final base that the parent does not have stays after that merge; the owner clicks `/merge-parent` (the PR base). Known limit, no change.
  - This repo's own `.claude/` copies are rendered from `skills/bootstrap-project/templates/`. A headless run cannot write `.claude/`. They get the change at the next bootstrap upgrade (owner, by hand), as in `.plans/done/20261216-101616-stacked-base-launcher.md`.
- Old data: PRs that a stacked run opened before this change go to `auto/<parent>` (for example web #1237). They keep the old way: merge the parent with "delete branch" and GitHub moves them. No fix-up: the PR base is GitHub data, and the owner can move such a PR by hand. Such old PRs (a PR base that starts with `auto/`) get no hold from the new guard (step 7): their Merge button merges into the parent branch, as today, and the owner moves them to the base by hand or merges the parent with "delete branch" first.

## Hard rules

- Restart after dashboard changes: the change touches `apps/dashboard/features/pr/routes.mjs` and a new module it imports. The run is in a worktree, so the report lists `npm run restart` under Open items.
- No npm dependencies: only Node built-ins; the new module has no imports.
- Public repo: no private data: tests use made-up slugs (`20261217-a`), PR numbers (#400) and `sprint/demo`; the templates stay generic. The real case in the Goal names only PR numbers of a repo, no client name.
- Global rules affect every project: the change is in `skills/bootstrap-project/templates/` (each project gets it at its next upgrade). Without `--stack-on`, every run behaves as today. No root `CLAUDE.md` change.
- Never stop processes by name: no process is started or stopped; the tests use a fake context.
- Tests for logic changes: a new test file for the pure module, new cases in `apps/dashboard/features/pr/routes-github.test.mjs`, and changed text checks in `test/bootstrap-project-stacked-base.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md`, `docs/roadmap.md` and `skills/bootstrap-project/references/contracts.md` describe the new state, one line per paragraph.

## Contracts

- Run report line `- **Stacked on**: #<n>`: a new reader, the dashboard Merge guard (`stackedOnOf()`). The line format does not change. The guard also reads the `- **Final base**:` line (for the closed-parent text) and, when the report is missing, the Stacked on paragraph of the PR body (`` Stacked on `auto/<slug>` (#<n>) ``).
- PR body Summary paragraph of a stacked run (skill-5-ship Step 5, `phase-document-commit.md`): new second sentence.
- `skills/bootstrap-project/references/contracts.md` rows `- **Stacked on**:` and `--stack-on` name the new reader and the PR base.

## Reference implementation

- Closest existing pattern: `apps/dashboard/features/watcher/go-after.mjs` (pure verdict function over a fresh GitHub read of a parent PR, with an IO part) and the `merge` branch of `runPrAction()` in `apps/dashboard/features/pr/routes.mjs`.
- Files read end to end: `apps/dashboard/features/watcher/go-after.mjs`; `runPrAction()` and `runBase()` of `apps/dashboard/features/pr/routes.mjs`; `fakeCtx()` and the `prAction` tests of `apps/dashboard/features/pr/routes-github.test.mjs`; the test `rendered skills: the Stacked on paragraph …` of `test/bootstrap-project-stacked-base.test.mjs`.
- Mirror: `afterVerdict()` (pure, gives `{ wait }` text) → `stackHoldText()` (pure, gives the refusal text or null); `PARENT_PR_JQ` → `STACK_PR_JQ`; the report line read of `runBase()` (`/^- \*\*Final base\*\*:…$/m`) → `stackedOnOf()` for `- **Stacked on**:`.
- Deviations: the guard reads the PR head with a fresh `gh api` call, not from the cached PR list — apps/dashboard/AGENTS.md "A PR found by its branch name can come from a fork" and "A watcher event never comes from a cached value that can be old" (a merge is an action on GitHub).

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md` — modified: Step 6 item 2 uses the final base as the PR base in a stacked run; the Step 5 Summary paragraph gets the second sentence; the Step 3 batched-suite sentence says "after this PR merges there".
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md` — modified: the same Summary paragraph text; the commit-mode hand-off uses the final base in its gh pr create line of a stacked run.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md` — modified: the Batched suite row ends with "after this PR merges there".
- `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` — modified: the usage line of the stack-on option and the comment above the stacked-launch check say that the PR goes to the plan base.
- `apps/dashboard/features/conductor/conductor.mjs` — modified: the comment of the auto-launch event text (no text change).
- `skills/bootstrap-project/references/contracts.md` — modified: the Stacked on and stack-on rows.
- `test/bootstrap-project-stacked-base.test.mjs` — modified: the rendered-skills test reads the new texts and the PR base rule.
- `apps/dashboard/features/pr/stack-hold.mjs` — new: stackedOnOf(), finalBaseOf(), bodyStackedOn(), stackHoldText(), baseMergeText(), STACK_PR_JQ, STACK_HEAD_JQ, STACK_COMPARE_JQ.
- `apps/dashboard/features/pr/stack-hold.test.mjs` — new: unit tests of the pure functions.
- `apps/dashboard/features/pr/routes.mjs` — modified: runPrAction() merge calls the guard first.
- `apps/dashboard/features/pr/routes-github.test.mjs` — modified: merge guard cases.
- `apps/dashboard/features/watcher/go-after.mjs` — modified: the comment above the parent-base check.
- `docs/plans-dashboard.md` — modified: the stack-on paragraph and the "Start a plan after another plan" item.
- `docs/roadmap.md` — modified: the Stacked plans line.
- `changelog.d/20261217-stacked-pr-final-base.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| stackedOnOf(), finalBaseOf(), bodyStackedOn(), stackHoldText(), baseMergeText(), STACK_PR_JQ, STACK_HEAD_JQ, STACK_COMPARE_JQ | `apps/dashboard/features/pr/stack-hold.mjs` | named exports | `apps/dashboard/features/pr/routes.mjs` (same feature folder: no KNOWN_USES entry) | None: no route, no CTX key (the guard uses the existing ctx.gh and proj.autoRunsDir) |

## Breaking changes

- `runPrAction()` `merge`: a stacked PR whose parent PR is not merged is refused (new `{ ok: false, output }`). Consumers: `prAction()` (the PR tab Merge button through `POST` of the PR action route); the merge tests of `apps/dashboard/features/pr/dashboard-github.test.mjs` (their fake gh ignores --jq and answers headRefName auto/demo-plan with no repo fields, which counts as a fork, so the guard gives no hold and they pass unchanged; How to verify runs them); the merge case of `apps/dashboard/features/watcher/watcher-watcher.test.mjs` (its fake gh, `features/watcher/fake-gh.mjs`, also gives no repo fields: no hold; How to verify runs it). A stacked PR whose parent merged is also refused until its head has the parent's merge commit (the PR update merged the base in). Every merge now makes one more `gh api` read first (a stacked PR makes more: the PR, then one parent read and one compare read per parent number); when the first read fails, the merge is refused with "Cannot read PR #<n>: try the merge again." (the merge call would need the same GitHub connection).
- The commit-mode hand-off of the run (`phase-document-commit.md` item 3): the gh pr create line of a stacked run uses the final base. Consumer: the owner, who copies it.
- skill-5-ship Step 6 PR base: a stacked run's PR goes to the final base. Consumers: `afterVerdict()` and `stack_pr_of()` (now pass for the next plan of a chain); `runBase()` and `localTarget()` (a run with a PR reads the PR base, so Files changed shows the parent's files too until the parent merges — accepted under D15).

## Steps

1. In `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md` Step 6 item 2, add after the `gh pr create` sentence: "In a stacked run (the report has a `- **Final base**:` line), `--base` here is that final base, not `<base>`: the PR of a stacked run always goes to the final base. Interactive, in a worktree that started from an `auto/` branch, the owner passes the final base as `--base`, and the Summary starts with the Stacked on paragraph of Step 5, with `<base>` the `auto/` branch and `<n>` its open PR, so the dashboard's Merge guard sees the parent." Keep every existing sentence word for word.
2. Same file, Step 5 `## Summary` template, the Stacked on paragraph: replace the quoted text `` Stacked on \`<base>\` (#<n>): merge #<n> first. After that merge, this PR moves to \`<final base>\`. `` with `` Stacked on \`<base>\` (#<n>): merge #<n> first. Until then, this diff also shows the change of #<n>. `` Keep the rest of the paragraph (the condition, "with no GitHub call"), but its sentence about the values becomes "`<base>` and `<n>` come from the report lines (`- **Base**:`, `- **Stacked on**:`)", because the new text has no `<final base>`. In Step 3, replace "after this PR moves there and merges" with "after this PR merges there".
3. In `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md` (the Stacked on item of commit mode), make the same text change as step 2. In item 3 (the hand-off), add after "append the hand-off with the real worktree path, base, commit title and PR body path": "In a stacked run (the report has a `- **Final base**:` line), the base of the gh pr create line is that final base." Keep the hand-off block as it is.
4. In `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md` (Batched suite item), replace `after this PR moves there and merges` with `after this PR merges there`.
5. In `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` usage block, replace "its PR goes to that branch" with "its PR goes to the plan base". One line, so the line range of usage() stays the same. In the comment "a stacked launch: a value, and one plan (its PR goes to the stacked branch)", replace "the stacked branch" with "the plan base". In the comment "a stacked run (--stack-on): the worktree and the PR use the branch of an open PR on the plan base; the plan base stays the final base, where the work lands after that PR merges", change it to "a stacked run (--stack-on): the worktree starts from the branch of an open PR on the plan base; the PR goes to the plan base (the final base)". In `apps/dashboard/features/conductor/conductor.mjs` (case auto-launch), change the comment "its PR goes to the parent's branch, so the owner merges the parent first" to "its PR holds the parent's change until the parent merges, so the owner merges the parent first"; the event text stays.
6. Create `apps/dashboard/features/pr/stack-hold.mjs` (no imports, doc comments in ASD-STE100):
   - `STACK_PR_JQ = '{merged_at, state, merge_commit_sha}'`, `STACK_COMPARE_JQ = '{status}'` and `STACK_HEAD_JQ = '{headRefName: .head.ref, baseRefName: .base.ref, headRepo: .head.repo.full_name, baseRepo: .base.repo.full_name, body: (.body // "")}'`.
   - `stackedOnOf(text)` gives the number of the first `- **Stacked on**: #<n>` line (backticks allowed, `[ \t]` only, as `runBase()` reads Final base; n from 1 to 9999999), else null.
   - `finalBaseOf(text)` gives the value of the first `- **Final base**:` line (same rules), else null.
   - `bodyStackedOn(body)` gives n of the first `` Stacked on `auto/<x>` (#<n>) `` in the PR body, else null.
   - `stackHoldText(number, parent, finalBase)`: `parent` is the parsed parent answer or null; the state is read lowercased (as `goAfterCheck()`). A string merged_at → null (the caller then checks the base merge, below). State `open` → `Merge PR #<number> first: this PR is stacked on it, and its diff holds the change of #<number>.` State `closed` with no merged_at → `PR #<number> was closed with no merge, and this PR holds its code: run the plan again from <finalBase>.` (`from its base` when finalBase is null). Null, or any other shape or state → `Cannot read the parent PR #<number>: try the merge again.`
   - `baseMergeText(number, compare)`: `compare` is the parsed answer of the GitHub compare of the parent's merge commit with the head the owner reviewed, or null when the read failed or gave bad JSON. Status `ahead` or `identical` (the head has the merge commit) → null. Null → `Cannot check that this PR has the merge of PR #<number>: try the merge again.` Any other answer → `PR #<number> merged, but this PR does not have that merge yet: wait for the PR update, or click /merge-parent.` Reason: until the base with the parent's squash commit is merged into this PR, a merge here can bring back the parent's old code (for example a line that a later fix of the parent took out). This covers a PR update that is still queued, failed or stopped on a conflict.
7. In `apps/dashboard/features/pr/routes.mjs`, add `stackHold(proj, n, head)` inside `githubRoutes()` (`head` is the reviewed head commit that runPrAction() checked as 40 hex):
   - Read the PR fresh with `ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n, '--jq', STACK_HEAD_JQ])`. A failed read, bad JSON or a non-string headRefName → `Cannot read PR #<n>: try the merge again.`
   - A head that is not `auto/<slug>` with ctx.safeName(slug), a head repo that is not the base repo (case-insensitive; a missing value counts as a fork), or a PR base that starts with `auto/` (an old stacked PR from before D15: its merge goes into the parent branch, as today) → null (no hold).
   - Read the report `<proj.autoRunsDir>/<slug>.md` inside a try, as `runBase()` does (no autoRunsDir or a failed read → empty text). The parent numbers: stackedOnOf() of the report text and bodyStackedOn() of the PR body (one number, or two when they differ, for example a report of an older run of the slug). None → null. Each number can only add a hold, never remove one: check each number m as below, in that order, and give the first text.
   - For each m, read the parent with `ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + m, '--jq', STACK_PR_JQ])` and give `stackHoldText(m, <parsed answer or null>, finalBaseOf(<report text>))` when it is a text. When the parent merged: a merge_commit_sha that is not 40 hex characters → `baseMergeText(m, {})` (the "does not have that merge yet" text; no compare read); else read `ctx.gh(proj, ['api', 'repos/{owner}/{repo}/compare/' + <merge_commit_sha> + '...' + head, '--jq', STACK_COMPARE_JQ])` (the same compare form as `behindBy` in `prDetail()`) and give baseMergeText(m, <parsed answer, or null for a failed read or bad JSON>).
   - In runPrAction() `merge`, after the method and head checks and before `ctx.buttonMerged.set`, call `stackHold(proj, n, b.head)`; a text → `return { ok: false, output: text }`. Doc comment in ASD-STE100.
   - Known limits: a stacked PR with no report and a body with no Stacked on paragraph (the owner removed it) is not seen; accepted, the owner removed the only marks by hand. A compare read that always fails (for example a 404) gives "try the merge again" each time; the owner then merges on GitHub. A fork PR gets no hold, and its merge works as today: the Merge button acts only on the owner's click on a PR the owner reviewed.
8. In `apps/dashboard/features/watcher/go-after.mjs`, change the comment above `if (pr.base !== base)` to: "an old stacked parent whose PR goes to auto/<x> (opened before D15): GitHub moves it to the base after that merge". No logic change.
9. Write `apps/dashboard/features/pr/stack-hold.test.mjs` and the new cases of `apps/dashboard/features/pr/routes-github.test.mjs` (see Tests).
10. Update `test/bootstrap-project-stacked-base.test.mjs`, test `rendered skills: …`: `para` becomes `(#<n>): merge #<n> first. Until then, this diff also shows the change of #<n>.`; the unit-suite check reads `after this PR merges there`; the Step 3 check keeps its first part and reads `after this PR merges there`; add a check that skill-5-ship has the sentence of step 1; add a check that `phase-document-commit.md` has the hand-off sentence of step 3; add a check that none of the rendered skill-5-ship, phase-document-commit.md and unit-suite.md texts has `this PR moves to` or `PR moves there`.
11. Update `skills/bootstrap-project/references/contracts.md`: the `- **Stacked on**:` row adds the reader `apps/dashboard/features/pr/stack-hold.mjs` (the Merge button refuses while the parent PR is not merged, and after its merge until the PR has the parent's merge commit); the `--stack-on` row says the run's PR goes to the plan base (the final base), and its text "the plans dashboard does not pass it yet" becomes "the dashboard passes it for `dash launch --after`"; the `- **Final base**:` row adds the readers skill-5-ship Step 6 (the PR base), the commit-mode hand-off of `phase-document-commit.md` and `stack-hold.mjs` finalBaseOf().
12. Update `docs/plans-dashboard.md`: in the stack-on paragraph, the draft PR goes to the plan base, not `auto/<slug>`; its diff shows the parent's change until the parent merges; the Merge button refuses it while the parent PR is not merged, and after that until the PR update merged the base into it (the texts of step 6); after the parent merges, the PR update merges the base into it (with `autoUpdatePrs` off, the owner clicks /merge-parent). Replace "move the stacked PR to its final base by hand" with one sentence for old PRs: "An older stacked PR whose base is an `auto/` branch gets no hold: its Merge button merges into that branch." In "Start a plan after another plan", replace "its PR goes to the parent's branch" with "its PR goes to the plan's base", and replace the last two sentences with: "Merge the parent PR first; the PR update then merges the base into the stacked PR. A chain has no depth limit, because each PR goes to the plan's base. An older stacked PR whose base is an `auto/` branch holds the next plan until GitHub moves that PR to the base (merge its parent with the branch deleted)."
13. Update `docs/roadmap.md`, the Stacked plans line (it already says that the PR goes to the real base): plan 2 is built.
14. Add the release note `changelog.d/20261217-stacked-pr-final-base.yaml` with `/changelog-entry` (that skill runs the changelog validator itself, as `changelog.d/AGENTS.md` asks).
15. (owner, by hand, after the merge) Run `/bootstrap-project --upgrade` in this repo and in each project that uses stacked runs, so `.claude/skills/skill-5-ship/SKILL.md` and the other copies get the change; then close draft PR #363 with no merge, and move `.plans/20261216-230333-stacked-prs-follow-parent.md` out of `.plans/`. The report lists this under Open items, with `npm run restart`.

## Tests

### Unit tests

- `stack-hold.test.mjs` — stackedOnOf(): `- **Stacked on**: #400` and `` - **Stacked on**: `#400` `` give 400; no line, `#0`, `#abc` and a value on the next line give null; the first of two lines wins. finalBaseOf(): `` - **Final base**: `sprint/demo` `` gives `sprint/demo`; no line gives null. bodyStackedOn(): `` Stacked on `auto/20261217-a` (#400): merge #400 first. `` gives 400; a body with no such text gives null.
- `stack-hold.test.mjs` — stackHoldText(400, …): `{ merged_at: '2026-12-17T10:00:00Z', state: 'closed' }` gives null; `state: 'open'` and `state: 'OPEN'` give the "Merge PR #400 first" text; `state: 'closed'` with no merged_at and finalBase `sprint/demo` gives the text that ends `run the plan again from sprint/demo.`, and with finalBase null `from its base.`; null, `{}` and `{ state: 'weird' }` give the "Cannot read the parent PR #400" text.
- `routes-github.test.mjs` — merge of a stacked PR with an open parent: fake gh answers the head read with `auto/20261217-b` (same repo), the report in a temp autoRunsDir has `- **Stacked on**: #400`, the parent read answers `{ "merged_at": null, "state": "open" }` → `{ ok: false, output: 'Merge PR #400 first: …' }`, no `pr merge` call, `buttonMerged` stays empty.
- `stack-hold.test.mjs` — baseMergeText(400, …): `{ status: 'ahead' }` and `{ status: 'identical' }` give null; `{ status: 'behind' }`, `{ status: 'diverged' }`, and `{}` give the "PR #400 merged, but this PR does not have that merge yet" text; null gives the "Cannot check that this PR has the merge of PR #400" text.
- `routes-github.test.mjs` — merge of a stacked PR whose parent merged and whose head has the merge commit: the fake gh tells the reads apart by their path and `--jq` (head read, parent read with merged_at and a 40-hex merge_commit_sha, compare read `{ "status": "ahead" }`) → the `pr merge` call runs, and `pullRoot` is a stub. The test checks the exact compare path `repos/{owner}/{repo}/compare/<merge_commit_sha>...<the head of the merge request>` (merge commit first), so swapped sides fail it.
- `routes-github.test.mjs` — the parent merged, but the compare answers `behind` (the PR update has not run, or stopped on a conflict), or the parent's merge_commit_sha is null or not 40 hex → refused with the "does not have that merge yet" text, no `pr merge` call (and no compare read for a bad sha); the compare read fails → refused with the "Cannot check that this PR has the merge of PR #400" text.
- `routes-github.test.mjs` — no report, and a PR body with the Stacked on paragraph of #400 (open) → refused with the "Merge PR #400 first" text (the body fallback); the same with a report that has no Stacked on line; and a report with `#399` (merged, head has its merge commit) next to a body with `#400` (open) → refused with the #400 text.
- `routes-github.test.mjs` — no report and no body paragraph, a project with no autoRunsDir (`PROJ`), a head that is not `auto/`, a fork head, and a PR base `auto/20261217-a` with a report Stacked on line (an old stacked PR): the merge runs with no parent read.
- `routes-github.test.mjs` — the head read fails, or answers bad JSON → refused with `Cannot read PR #401: try the merge again.`, no `pr merge` call; the parent read fails, or answers `{}` → refused with `Cannot read the parent PR #400: …`.
- `test/bootstrap-project-stacked-base.test.mjs` — the rendered texts of step 10. Each case fails without the change: the old paragraph text and the missing Step 6 sentence fail the checks.

### End-to-end tests

- None: the project has no end-to-end suite ("Test (end to end)" is not available yet), and no endpoint changes its shape.

### Harness constraints

- The launch tests use the fake `claude` and `gh` of `launchRepo()`, so no real session opens a PR. The PR base of a stacked run is proven by the rendered skill text (step 10), not by a real PR. The owner's first stacked run after the upgrade is the evidence for the real PR base.

### AI output

None.

## Browser test

None — the Merge button and the PR tab do not change; a refusal shows in the existing error line of the PR tab ("When GitHub refuses an action, its message shows at the top of the tab"), the same as a GitHub refusal today.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/pr/stack-hold.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/pr/routes-github.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-stacked-base.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/pr/dashboard-github.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-watcher.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
```

The "no old text" check lives in `test/bootstrap-project-stacked-base.test.mjs` (step 10), so each command exits 0 only on the wanted state.

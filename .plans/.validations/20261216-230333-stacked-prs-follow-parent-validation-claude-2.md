**Validation round:** 2

## Plan validation: 20261216-230333-stacked-prs-follow-parent.md

**Verdict:** APPROVE WITH CHANGES

The design holds. C1 to C10 match the code paths they name, the wiring table matches `server.mjs`, `features/watcher/index.mjs` and the NEEDS tests, and the round-1 fixes are in. Two existing tests break and the plan does not list them. The plan says one of them "keeps passing". A few test-harness details are also missing, and without them the new server tests cannot pass as written. None of this needs a redesign.

### Blocking issues

1. [Breaking changes / Tests] Adding `listOpenPrs` to `GITHUB_NEEDS` breaks `features/pr/routes-github.test.mjs`, and the plan does not list that file. — `apps/dashboard/features/pr/routes-github.test.mjs:28-66` (the `fakeCtx()` object has no `listOpenPrs` key), `:83` (`contextProblems(fakeCtx(), GITHUB_NEEDS)` must be `[]`) and `:85` (it expects exactly `['github needs prUpdateHeld']`). — Step 8 adds `listOpenPrs` to `GITHUB_NEEDS` (`apps/dashboard/features/pr/routes.mjs:17`). Both asserts then fail with `github needs listOpenPrs`, so `check-slot.mjs full` is red. — Fix: add `features/pr/routes-github.test.mjs` to Affected files, Breaking changes and step 8. Add `listOpenPrs: never('listOpenPrs')` to `fakeCtx()`, or a fake that returns `{ ok: true, prs: [] }`. Optionally add unit cases for the C1 close path there: this file already calls `g.runPrAction()` directly (`:149`).

2. [Breaking changes] The plan says the existing `dashboard-github.test.mjs` asserts keep passing, but the close assert breaks when `close` always returns `notes`. — `apps/dashboard/features/pr/dashboard-github.test.mjs:38` has `assert.deepEqual(await act({ action: 'close', deleteBranch: true }), { ok: true })`. The route answers `{ ok: true, notes: r.notes }` (`apps/dashboard/features/pr/routes.mjs:624`). Today `notes` is undefined and JSON drops it. With C1's `{ ...result, notes }` and an empty array, the answer is `{ ok: true, notes: [] }` and `deepEqual` fails. — The Breaking changes bullet for `runPrAction()` is wrong as written. — Fix: either set `notes` only when it has an item (then the answer stays `{ ok: true }` when the branch is deleted), or change the assert at `:38` and say so in Breaking changes and step 8.

### Non-blocking concerns

1. [Tests: harness] The stacked PR's `pr-<n>.json` needs the C6 shape too, not only the parent's. — `features/watcher/watcher-helpers.mjs:159-160`: `setPrs()` writes only `{ merged_at, baseRefName, headRefName }` for every row. The C6 step 3 read of #41 then has no `state`, `headRepo` or `baseRepo`, so it reads as "not open, or a fork", gets `done['#41'] = 'gone'`, and no PATCH happens. The "Move", "Move with autoUpdatePrs false", "Idempotency" and "Chain" tests then fail. The Tests text calls `parentPr()` only for #40 (and for #41 only in "Owner change"). — Suggestion: in the Tests intro, say that every stacked PR also gets `parentPr(w, <n>, 'auto/st-b', { base: 'auto/st-a', state: 'open' })` after each `setPrs()`. Also say that after the fake PATCH, a later `setPrs()` must keep `baseRefName: 'main'` for B, because `setPrs()` rewrites `list.json` and `pr-<n>.json`.

2. [Tests: harness] No helper pushes a new commit to a non-main branch. — `prBranch()` resets the branch from `origin/main` (`watcher-helpers.mjs:451`), so a second push to `auto/st-a` is not a fast-forward. `commitOnMain()` (`:468`) covers only `main`. — Suggestion: in step 4, say that `stackedBranch(w, 'auto/st-a', 'auto/st-a')` is the "new parent head" step of the D3, Old data and Fork head tests. Also say that each test then calls `setPrs()` with `headOf(w, branch)` as the new `headRefOid`. The fake gh does not follow git heads, so the Chain test must also do this for B after the PR update pushes into B.

3. [Edge case: C6/C7] The case where the report's Base is not the parent branch is not covered. — C6 step 2 checks only the Final base line. When `movedReport()` returns null at step 5 (the owner or a later run changed the Base line), the PATCH has already run, yet the plan writes `done['report:<slug>'] = 'rewritten'` and the event says `report: 'rewritten'`. — Suggestion: in step 2, run `movedReport()` before the PATCH. If it gives null, keep the PATCH but write `report: 'none'` and `done['report:<slug>'] = 'none'`, or treat it as `failed`. Add one test line.

4. [Edge case: C7] The C7 recovery path rewrites a run report with no busy check. — C6 step 1 waits on `prUpdateBusy()` and `prUpdateHeld()`. The C7 "already-moved" path (a PR that GitHub moved, then a report rewrite and a queued PR update) does not wait. A follow-up run or chat turn of B can write the same report at the same time. — Suggestion: apply the C6 step 1 wait in C7 too, and write the report atomically (a temp file, then rename).

5. [Edge case: C4 expiry] The expiry path does not say what happens when the stacked PR list cannot be read, or what a `closed` entry gives. — C4 emits "one `stack-moved` `failed` per stacked PR that is not in `done`". When `listOpenPrs(proj, branch)` fails at expiry, the plan does not say which PRs get events. For `kind: 'closed'`, a `stack-moved` event is the wrong type. — Suggestion: on a failed read at expiry, remove the entry with no event (or one event with `number: null`). For a `closed` entry, emit `stack-parent-closed` with `comment: 'failed: not posted for 24 hours'`.

6. [Docs: current state] Two doc places that C1 and C6 make wrong are not in step 11. — `docs/plans-dashboard.md:854` says **Merge into <base>** "can delete the branch on GitHub". C1 now keeps the branch while an open PR uses it as its base. Also, the main checkout has uncommitted work (not on `origin/main`) that adds a "Start a plan after another plan" paragraph (`docs/plans-dashboard.md:1194` in the working tree). That paragraph says "Merge the parent PR first, with its branch deleted: GitHub then moves the stacked PR…", which C1 contradicts. — Suggestion: step 11 adds the kept-branch sentence at `:854`. Also say that if the `--after` work is on `origin/main` when this plan runs, its sentence changes to "the watcher moves the stacked PR" (C6).

7. [Scope / coordination] Uncommitted work in the main checkout touches the same files. — `git status` shows changes to `features/watcher/watcher.mjs`, `features/conductor/conductor.mjs`, `features/conductor/conductor-pure-conductor.test.mjs` and `docs/plans-dashboard.md`, plus new `features/watcher/go-after.mjs` (a stacked start through `dash launch --after`, with a `watch.json` key `stackWaits`, `watcher.mjs:237` in the working tree). The plan measured `conductor.mjs` at 801 lines with that work included; `HEAD` has 798 (`git diff --numstat`: +4 −1). — Suggestion: name the overlap in Context, keep the new `watch.json` key name apart from `stackWaits`, and expect a merge in C9's `eventLine` area. Not a defect of the plan itself.

8. [Reference implementation] `watcher-stack.mjs` gets no context-contract unit test, unlike its mirror. — `features/watcher/routes-watcher-pr-update.test.mjs:15-25` checks that the keys the module reads equal `WATCHER_PR_UPDATE_NEEDS`, and `test/routes-watcher.test.mjs:15-19` does the same for `watcher.mjs`. — Suggestion: add `features/watcher/routes-watcher-stack.test.mjs`, which reads the `ctx` keys of `watcher-stack.mjs` and compares them with `WATCHER_STACK_NEEDS`. It can also hold a quick unit case of `followStacks()` with a fake `listOpenPrs`.

9. [Safety] C6 builds a report path from the head branch name with no `safeName()` check. — `updateOnePr()` checks `safeName(slug)` before it uses a slug as a path (`watcher-pr-update.mjs:70`). `<proj.autoRunsDir>/<slug>.md` in C6 step 2 and C7 uses `headRefName.slice(5)` from GitHub. A same-repo branch such as `auto/team/x` gives a nested path. — Suggestion: add `safeName` to `WATCHER_STACK_NEEDS`. A slug that fails the check gets `done['#<n>'] = 'failed'` with `reason: 'not a plan branch'`.

10. [Discrepancy] The C9 "no imports" comments are not where the plan says. — The comments are at `features/conductor/conductor.mjs:2` (file head), `:111` (`resetWhen`) and `:246` (the `poAnswerNote` doc). The plan says they are near `val` and `eventLine`. — Suggestion: name lines 2, 111 and 246.

11. [Breaking changes: consumer list] `WATCH_PR_JQ` has one more consumer than the plan says. — `features/insights/dashboard-insights.test.mjs:516` cuts the `^const WATCH_PR_JQ = .*$` line and asserts that it has no `createdAt`. A one-line `.replace()` that adds `headRepo` and `baseRepo` keeps it green. — Suggestion: name it in Breaking changes and keep `WATCH_PR_JQ` on one line.

12. [File size] `features/watcher/watcher-helpers.mjs` is at 754 lines (`grep -c ""`). Two new helpers (`stackedBranch`, `parentPr`) take it near the 800-line rule of `apps/dashboard/AGENTS.md`. — Suggestion: add the same "keep under 800 lines" check to step 4 that step 7 has for `watcher.mjs`.

13. [Cost / noise] A head move on a project whose version file is not `package.json` repeats a stop. — Each new head of an `auto/` PR with a stacked PR queues `prBases['auto/<x>']`. When `origin/auto/<x>` has a version file that the update cannot handle, `baseStop()` (`watcher-pr-update.mjs:271-280`) sends one `pr-update` stop event and one notification per push. — Suggestion: name it under the known limits, or skip head-move bases in `baseStop()` when the parent head is the only cause.

### Edge cases the plan should address

- GitHub's open-PR list lags right after the PATCH. — `updateQueuedPrs()` step 3 drops a queued PR with no event when `listOpenPrs(main)` does not list it yet (`watcher-pr-update.mjs:340-341`). The `stack-moved` event then says `update: 'queued'`, but no update follows. Name it as a known limit, or have C6 keep a short retry.
- A person's PR (head not `auto/`) on base `auto/<x>`. — C1 keeps the branch for it, but `prsToUpdate()` leaves it out of C6 and C8, so it is never moved and the owner gets no message. Say this in the known limits.
- Report path with no Base line, but a good Final base line. — `movedReport()` returns null, so C6 must not record `rewritten` (see non-blocking 3).
- Expiry while the list read fails, and expiry of a `closed` entry (see non-blocking 5).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (minor: comment locations, item 10)
- [x] Reference implementation mirrored, deviations justified (no contract unit test for the new module, item 8)
- [ ] Breaking changes for changed symbols listed (consumer search done): `routes-github.test.mjs` `fakeCtx()` and `dashboard-github.test.mjs:38` are missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the watcher cases cover success, failure, fork, busy, expiry and idempotency)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (two places missing, item 6)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(grep *)` in `.claude/settings.json` allow; no deny rule matches)

```
Update the plan at .plans/20261216-230333-stacked-prs-follow-parent.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add apps/dashboard/features/pr/routes-github.test.mjs to Affected files, Breaking changes and step 8: its fakeCtx() must get a listOpenPrs key (never('listOpenPrs') or a fake that answers { ok: true, prs: [] }), because GITHUB_NEEDS gets listOpenPrs and the asserts at :83 and :85 then fail with "github needs listOpenPrs". (evidence: apps/dashboard/features/pr/routes-github.test.mjs:28-66, :83, :85)
2. Fix the Breaking changes claim for runPrAction close: dashboard-github.test.mjs:38 deepEquals the answer to { ok: true }. Either set notes only when it has an item, or change that assert and list the change in step 8. (evidence: apps/dashboard/features/pr/dashboard-github.test.mjs:38, apps/dashboard/features/pr/routes.mjs:624)

SHOULD FIX:
1. In the Tests intro, say that every stacked PR (#41, #42, C) also gets parentPr(w, n, 'auto/<x>', { base, state: 'open' }) after each setPrs(), and that a setPrs() after the fake PATCH keeps baseRefName 'main' for the moved PR; else the C6 step 3 read sees no state or headRepo and marks the PR 'gone'. (evidence: features/watcher/watcher-helpers.mjs:159-160)
2. In step 4, name the step that adds a new commit to a parent branch: stackedBranch(w, 'auto/st-a', 'auto/st-a'), then setPrs() with headOf(w, branch). Do the same in the Chain test for B after the PR update. (evidence: features/watcher/watcher-helpers.mjs:449-457)
3. In C6 step 2, run movedReport() before the PATCH. When it gives null, record report 'none' (or failed), never 'rewritten'. Add one test line. (evidence: C6 step 5, C7)
4. Apply the C6 step 1 busy and held wait to the C7 already-moved rewrite, and write the report through a temp file and a rename. (evidence: C7)
5. Say what C4 expiry does when listOpenPrs fails (remove with no event), and give a closed entry a stack-parent-closed event, not stack-moved. (evidence: C4)
6. In step 11, update docs/plans-dashboard.md:854 (Merge "can delete the branch on GitHub") with the C1 kept-branch rule. If the uncommitted "Start a plan after another plan" paragraph (dash launch --after) is on origin/main by then, change its sentence "Merge the parent PR first, with its branch deleted: GitHub then moves the stacked PR" to the C6 move. (evidence: docs/plans-dashboard.md:854; working-tree :1194)
7. In Context, name the uncommitted --after work in the main checkout (go-after.mjs, watcher.mjs, conductor.mjs, conductor-pure-conductor.test.mjs, docs) as an overlap; keep the new watch.json key apart from stackWaits; give the HEAD line count of conductor.mjs (798) next to the measured 801. (evidence: git status, git diff --numstat)
8. Add features/watcher/routes-watcher-stack.test.mjs: the ctx keys that watcher-stack.mjs reads equal WATCHER_STACK_NEEDS, as routes-watcher-pr-update.test.mjs does. (evidence: features/watcher/routes-watcher-pr-update.test.mjs:15-25)
9. Add safeName to WATCHER_STACK_NEEDS and check the slug before C6 and C7 build <proj.autoRunsDir>/<slug>.md; a bad slug gives failed with 'not a plan branch'. (evidence: features/watcher/watcher-pr-update.mjs:70)
10. In C9, name the "no imports" comments by line: conductor.mjs:2, :111 and :246. (evidence: features/conductor/conductor.mjs:2,111,246)
11. Name features/insights/dashboard-insights.test.mjs:516 as a reader of the WATCH_PR_JQ line, and keep that const on one line. (evidence: features/insights/dashboard-insights.test.mjs:516)
12. Add a "keep under 800 lines" check for features/watcher/watcher-helpers.mjs (754 lines today) to step 4. (evidence: grep -c "" features/watcher/watcher-helpers.mjs)

ADD THESE EDGE CASES:
- GitHub's open-PR list lags after the PATCH: updateQueuedPrs() drops the queued PR with no event (watcher-pr-update.mjs:340-341). Name it as a known limit, or retry.
- A person's PR (head not auto/) on base auto/<x>: C1 keeps the branch, C6 and C8 skip it. Name it as a known limit.
- A head move on a project whose version file is not package.json repeats a baseStop() event and notification per push (watcher-pr-update.mjs:271-280).

Do not change anything the validation did not flag.
```

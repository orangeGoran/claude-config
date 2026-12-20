**Validation round:** 2

## Plan validation: 20261220-103525-every-sprint-on-its-branch.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in place and mostly correct. One gap breaks a hard rule: the docs step misses two paragraphs that quote texts this plan changes. The rest are precision gaps: the git call for the ancestor check is not named, the fresh check has two holes, and about a dozen assertions that break or stop testing anything are not named.

### Blocking issues

- [Docs: current state only] Step 18 lists the doc places to update, but it misses two paragraphs that quote texts that steps 9 and 10 change. — `docs/plans-dashboard.md:1462` (the sprint merge paragraph quotes `sprint <name> is short: only a long sprint has a branch to merge`) and `docs/plans-dashboard.md:1527` (the merge-back paragraph quotes `sprint <name> is short: only a long sprint merges back` and says the end event has `kind: "long"`). Also `docs/plans-dashboard.md:1355` (the field list: `the Kind line is not short or long`) changes with step 1; step 18 names "its field list", so that line is covered. — After the change these docs quote refusal texts that the code no longer gives, and they do not say that End of a proposed sprint sends no kind. — Add the merge paragraph (`POST /api/sprint/merge`, line 1462) and the merge-back paragraph (`POST /api/sprint/merge-back`, line 1527) to step 18. Each one gets the new `runs on the base branch: only a sprint with a branch …` text and the rule "End of a proposed sprint has no kind and no merge-back".

### Non-blocking concerns

- [References and signatures] Step 4 asks for "exit 0 / exit 1 / any other exit" of `git merge-base --is-ancestor`, but it does not name the function to call. — `ctx.gitIn` (`apps/dashboard/routes/worktrees.mjs:125-129`) resolves `{ ok, out, err }` with no exit code. `ctx.gitRaw` (`apps/dashboard/server.mjs:420-424`) resolves `{ ok, code, out, err }`. Only `gitRaw` can tell exit 1 (own commits) from exit 128 (a ref is missing). The unit fake `goodGit()` (`routes-sprints.test.mjs:263`) returns `code: 2` for every `gitRaw` call, so the Confirm tests need a `merge-base` override. — Write "with `ctx.gitRaw` (exit code in `code`)" in step 4, and say that the Confirm tests override `merge-base` in `goodGit()`.
- [Edge case: the fresh check, X1 incomplete] The fresh check relies on `refs/remotes/origin/<branch>`, but `fetchBranch()` ignores its own result (`sprint-branch.mjs:104,106`). The base ref is fine: the fetch at line 99 must succeed first. But when the branch fetch fails, an older local `refs/remotes/origin/sprint/<name>` can stay. That old ref can be an ancestor of base while the branch on origin now has its own commits, so the check gives `exists` and the sprint reuses a branch with foreign work. — With `fresh`, check that the branch fetch is `ok` before the ancestor check. A failed fetch gives `failed` with `cannot read <branch> of <project>`.
- [Edge case: the fresh check, race path] `oneRepo()` has a second `exists` return: a refused push, after which `ls-remote` finds the branch (`sprint-branch.mjs:114`). Step 4 says the check runs "after the fetch of the branch", which can be read as the first path only (line 106). — Say that the fresh check runs on both `exists` paths.
- [Wiring] Step 6 moves `sprintStatus` into `sprint-status.mjs`, but it does not list that file's imports. The moved code calls `redact` (`routes.mjs:439`), `writeIfUnchanged` (`routes.mjs:431`), `setSprintStatus`, `safeSprintName`, `LIVE_STATUSES` and `sprintBranchName`. Step 7 adds `setSprintKind` and `makeSprintBranches`. `routes.mjs` imports `redact` from `../../core/watch.mjs` (line 30) and `writeIfUnchanged` from `../conductor/conductor.mjs` (line 29). Neither import carries over to a new module. `routes.mjs` must keep its own `redact` import: it still uses it at lines 477, 536, 573, 612 and 697-710. — List these imports in step 6. Also add the new file to the "imports only Node built-ins" test (`routes-sprints.test.mjs:122-126`), next to the NEEDS scan.
- [Breaking changes: unnamed tests] These assertions break, or stop testing anything, but the Tests section does not name them. They are all in files the plan already lists:
  - `routes-sprints.test.mjs:288-291` and `:473-476`, the "typo" tests. `.replace('- **Kind**: long', '- **Kind**: lng')` no longer matches, because `sprintText()` now writes `branch`. The file stays valid, so the branch test reaches git and the fake throws. The expected text `the Kind line is not short or long` also changes.
  - `routes-sprints.test.mjs:690`, the PR body line `Merge-back of the long sprint demo` (step 10).
  - `conductor-sprints-a.test.mjs:82`. After the Confirm, `demo` is a branch sprint, so the `dash ledger` line gets `, branch sprint/demo` and the regex `…deadline \S+ \S+, 1\/1 tickets done\n` fails. The plan names only lines 99-100.
  - `dashboard-page-sprints-a.test.mjs:185,187,188` and `dashboard-page-sprints-b.test.mjs:40,54`: the Confirm button is `data-sprint-act="active"` with the old title or sentence.
  - `dashboard-page-sprints-a.test.mjs:114,184,202` and `dashboard-page-sprints-b.test.mjs:45,53`: negative checks on `data-sprint-act="active"` or on `It is a long sprint`. After the change they pass vacuously and can never fail. They must check the new `confirm` act and the new sentence.
  - `watcher-sprints.test.mjs:4-23`, the `proposed` loop. Plan `zzz` has `Base: main` and `Sprint: s1`, and `s1` is proposed with no Kind line. Under the new rule `s1` is a branch sprint, so `sprintBaseProblem()` holds `zzz` and "the second start" never comes. Line 55 is not the only proposed fixture.
  - `watcher-sprints.test.mjs:257`: the second `is short` assert (`/dash: 409 sprint quick is short/`). The plan says "the `is short` assert", singular.
  - Fix: name each of them in Tests.
- [Page harness] The bindSprintBox test cuts out only `function bindSprintBox` and passes only `post, confirm, alert, renderChecklist, ckSprintTab` (`dashboard-page-sprints-a.test.mjs:508-514`). `openSprintConfirm()` is a separate function that needs `byId`, `esc`, `escA` and `state`. Also keep the first lines of the `data-sprint-act` handler as they are: the source-shape regex at `dashboard-page-sprints-a.test.mjs:504` requires `if (e) e.preventDefault();` as its second line. — Say that the harness cuts out `openSprintConfirm` too and gives it those globals, and that the `confirm` branch goes after `preventDefault()`.
- [Page dialog] `#boarddlg` is shared with `openBoardForm()` and `openTrustedForm()` (`features/checklist/panel.js:359-399`). Those functions replace only its `innerHTML`. A `cancel` listener that `openSprintConfirm()` adds on the `<dialog>` itself stays after the dialog closes, and one more is added at each open. — Put the busy flag in a closure that a `close` resets, or add the listener with `{ once: true }` or remove it. Otherwise a later Board… or PO-logins form could not close with Esc.
- [Wiring: `world()`] `world()` already has a `github` option that adds a GitHub `origin` remote (`conductor-helpers.mjs:438-441`). The new `origin` option adds a second `origin`. — Say that the two options are exclusive, or that `origin` wins.
- [Scope: parent plan] Step 19 replaces the decision bullet. It does not add this plan to the parent's child list, and the 3d-2 item still says the conductor proposes the kind (`.plans/20261129-172836-conductor-parent.md:29,48`). — Add one child-list line for this plan, and update the 3d-2 sentence on the kind.
- [Consistency] The conductor intro keeps "long sprint" in the merge-back rule and the dash-command lines (`conductor.mjs:453,464,469`), and the `sprint-ended` event line keeps `(long sprint: run merge-back)` (`conductor.mjs:203`). After this change the intro no longer explains "long". This works, because the event still says `long sprint`. — Optional: name it in "Not in this plan", next to the `sprintBaseProblem()` texts.

### Edge cases the plan should address

- The daily sprint merge in the e2e worlds. After a Confirm, `demo` is an active long sprint with no `sprint-merge.json` entry. `mergeDue()` is then true (`sprints.mjs:109-111`), so the next watcher tick starts `mergeRepo(…, 'daily')` and `syncTick()` (`sprint-merge.mjs:429-444`) in the test repos: a sprint worktree and the `merge-parent.mjs` script. A `stopped` result sends a `sprint-merge-stopped` event and a notification titled `cd-sp · sprint demo`, which would break the exact count of 2 at `conductor-sprints-a.test.mjs:50-51`. Not verified: what `merge-parent.mjs` gives in a one-commit repo with a bare origin. — Add it to Harness constraints: the test either expects `up-to-date` with no event, or filters the notification count.
- The plan files in the e2e worlds name a sprint that becomes a branch sprint. `sprintPlan('demo', 41)` writes `Base: main` (`conductor-helpers.mjs:585`). After the Confirm, `sprintBaseProblem()` holds `pr-7` and `pr-8`. The checkpoint tests only merge fake PRs, so this probably does not matter, but it is not verified. — Say so, or give those plans `Base: sprint/demo`.
- A slow or down network. Each `gitIn` call has a 120 s timeout (`routes/worktrees.mjs:128`). The repos run one after the other, and each repo does several calls, so a Confirm can wait for minutes while Esc is blocked in the dialog. — Define what the dialog shows, and whether the page can give up while the server goes on. The server can still write `active` after the page shows a thrown-post error.
- A hand edit from `active` back to `proposed` on a legacy file, as in `conductor-sprints-b.test.mjs:25`. While it is proposed, the file reads as a branch sprint; this is intended by the 1A rule. — Name it in the docs as the rule.
- The second dashboard in the browser test. It runs with `DASH_WATCH_MS=0` and `DASH_CLAUDE_DIR=<tmp>/claude`, so `ownsWatcher()` says yes (`features/watcher/watcher.mjs:755-761`, lock in `CENTRAL`). The Confirm works there, but with no event, because `holdsLock()` is false. — Say in the browser test that no `sprint-confirmed` event is expected.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (line counts 797/797/802 measured; `json(res, 500, { error: String(e) })` at `server.mjs:707`; `#boarddlg` in `keysOwned()` at `keys.js:119`; `.ck-sprint-ask` 600 px rules at `cards.css:74-75`)
- [ ] Reference implementation mirrored, deviations justified (the git call for the ancestor check is not named; the new module's imports are not listed)
- [ ] Breaking changes for changed symbols listed (consumer search done: about a dozen breaking or vacuous assertions unnamed, see above)
- [x] Wiring & registration matches the code (`/api/sprint/status` row `routes.mjs:776`, `setStatus` key `routes.mjs:793`, `BRANCH_SRC` scan `routes-sprints.test.mjs:19,114`; every ctx key that `sprint-status.mjs` reads is in `SPRINTS_NEEDS`)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent "Open decisions" list has none open; roadmap has no sprint decision open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (Confirm: success, 409 repo failure, 409 own commits, 500 throw, 409 not owner, 409 no pipeline, deadline; Origin 403 kept in `conductor-sprints-b`)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (lines 1462 and 1527 are missing from step 18)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW`; browser test server matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`)

```
Update the plan at .plans/20261220-103525-every-sprint-on-its-branch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 18, also name the sprint merge paragraph (POST /api/sprint/merge) and the merge-back paragraph (POST /api/sprint/merge-back) of docs/plans-dashboard.md. Both quote the old "is short: only a long sprint ..." refusal texts. Give them the new "runs on the base branch: only a sprint with a branch ..." texts, and say that End of a proposed sprint sends no kind and starts no merge-back. (evidence: docs/plans-dashboard.md:1462, docs/plans-dashboard.md:1527)

SHOULD FIX:
1. In step 4, name ctx.gitRaw for "git merge-base --is-ancestor" (ctx.gitIn gives no exit code), and say that the Confirm tests override "merge-base" in goodGit(), which gives code 2 for every gitRaw call. (evidence: apps/dashboard/routes/worktrees.mjs:125-129, apps/dashboard/server.mjs:420-424, routes-sprints.test.mjs:263)
2. In step 4, with fresh: check that the fetch of the branch is ok before the ancestor check (a failed fetch gives failed "cannot read <branch> of <project>"), and run the fresh check on both "exists" paths of oneRepo(), also after a refused push. (evidence: apps/dashboard/features/sprints/sprint-branch.mjs:104,106,114)
3. In step 6, list the imports of sprint-status.mjs: redact from ../../core/watch.mjs, writeIfUnchanged from ../conductor/conductor.mjs, setSprintStatus, setSprintKind, safeSprintName, LIVE_STATUSES and sprintBranchName from ./sprints.mjs, and makeSprintBranches from ./sprint-branch.mjs. routes.mjs keeps its redact import. Add the new file to the "imports only Node built-ins" test too. (evidence: routes.mjs:29-30,431,439; routes-sprints.test.mjs:122-126)
4. In Tests, name these assertions that break or become vacuous: routes-sprints.test.mjs:288-291 and :473-476 (the typo tests: the "Kind: long" replace and the new error text); routes-sprints.test.mjs:690 (the PR body); conductor-sprints-a.test.mjs:82 (the dash ledger line of demo now has ", branch sprint/demo"); dashboard-page-sprints-a.test.mjs:185,187,188 and dashboard-page-sprints-b.test.mjs:40,54 (the Confirm act and the sentence); dashboard-page-sprints-a.test.mjs:114,184,202 and dashboard-page-sprints-b.test.mjs:45,53 (the negative checks must use data-sprint-act="confirm" and the new sentence); watcher-sprints.test.mjs:4-23 (the "proposed" loop needs "- **Kind**: base" or a sprint/s1 base); watcher-sprints.test.mjs:257 (the second "is short" assert).
5. In the page test, say that the harness also cuts out openSprintConfirm and gives it byId, esc, escA and state, and that the confirm branch goes after "if (e) e.preventDefault();", so the source regex still matches. (evidence: dashboard-page-sprints-a.test.mjs:504,508-514)
6. In step 15, say how the cancel guard on #boarddlg ends: a closure flag that "close" resets, or a listener that is removed. The Board and PO-logins forms reuse the same dialog element. (evidence: apps/dashboard/features/checklist/panel.js:359-399)
7. In step 17, say that the origin and github options of world() are exclusive (or that origin wins). (evidence: conductor-helpers.mjs:438-441)
8. In step 19, also add this plan to the child-plan list of the parent plan and update the 3d-2 sentence about the kind. (evidence: .plans/20261129-172836-conductor-parent.md:48)

ADD THESE EDGE CASES:
- After an e2e Confirm, the next watcher tick starts the daily sprint merge and the sync count in the test repos (mergeDue() is true with no state). A "stopped" result sends a notification "cd-sp · sprint demo", which breaks the count of 2 at conductor-sprints-a.test.mjs:50-51. Put this in Harness constraints and say what the test expects.
- The e2e plan files pr-7 and pr-8 have "Base: main" and name demo. After the Confirm, sprintBaseProblem() holds them. Say that the checkpoint tests do not depend on this, or give them "Base: sprint/demo".
- A slow or down network: each git call can take 120 s and the repos run one after the other, while Esc is blocked in the dialog. Say what the dialog shows, and that the server can still write active after a thrown post.
- A legacy active file edited by hand back to proposed reads as a branch sprint while it is proposed. Write this rule in the docs.
- The browser test dashboard owns the conductors (no live lock holder) but does not hold the lock, so the Confirm writes no sprint-confirmed event. Say so in the browser test.

Do not change anything the validation did not flag.
```

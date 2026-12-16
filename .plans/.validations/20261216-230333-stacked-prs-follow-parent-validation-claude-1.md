**Validation round:** 1

## Plan validation: 20261216-230333-stacked-prs-follow-parent.md

**Verdict:** APPROVE WITH CHANGES

Most of the plan's references are correct: `prMap()`/`prEvents()` (core/watch.mjs:45-78), `prsToUpdate()` (core/pr-update.mjs:207-216), `updateQueuedPrs()`/`updateOnePr()` (watcher-pr-update.mjs:64-374), `listOpenPrs()` and `OPEN_PR_JQ` (routes/gh-lists.mjs:46-63), the `runPrAction()` close/merge code (features/pr/routes.mjs:315-342), `prUpdateText()` (conductor.mjs:222-234, not exported), the `loadWatch()` blank (watcher-notify.mjs:19-20), step 1 and step 8 of `watchProject()` (watcher.mjs:37-61, 543-548), the forwarder pattern (server.mjs:373-374) and the CTX keys `gh`, `ghProblem`, `listOpenPrs`, `SHA`, `fence`, `pipelineLive`, `prUpdateHeld`, `updateQueuedPrs` (server.mjs:517-521). The version example also checks out: `targetVersion({ mergeBase: '1.4.0', head: '1.6.0', base: '1.5.0' })` gives 1.6.0 (pr-update.mjs:43-54). Four problems block the plan as written.

### Blocking issues

1. [Breaking changes / Tests] C9 and step 3 add an `import` to `conductor.mjs`, but an existing test makes sure that file has no imports. — `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:5-8` (`assert.doesNotMatch(src, /^\s*import\s/m)`); `conductor.mjs:2` ("No imports and no side effects"), also `:111` and `:244` ("this file has no imports"). — Step 3 runs that same test file, so it fails, and the plan does not list the change under Breaking changes. — Fix: say how the rule changes. For example, the test allows exactly one import, `from './event-pr.mjs'`, and a new assert checks that `event-pr.mjs` has no imports. Update the three comments in `conductor.mjs`, and add the test change to Breaking changes, Affected files and step 3.

2. [Edge case / AGENTS rule "a watcher event never comes from a cached value"] The `already-moved` path (C7, step 5: "the reports in `proj.autoRunsDir` whose Base is the branch and whose PR was not listed") does not say where the PR number of the event comes from, and it does not check that PR's state. — The run report has no PR-number line (auto-pipeline.sh:354 writes only a `Link` line). The only easy source is the cached `prLists` (routes/gh-lists.mjs:15), and apps/dashboard/AGENTS.md forbids a watcher event from such a value. — What goes wrong: if B (stacked on A) was merged on GitHub into `auto/st-a` before A merged, B's report still says Base `auto/st-a`. When A merges, the scan rewrites B's report to `main` and writes `stack-moved result: 'already-moved'` for a PR that was merged, not moved. — Fix: name a fresh read, for example `listOpenPrs(proj, <final base>)` and find the row with head `auto/<slug>` that passes the `prsToUpdate`-style same-repo check. Rewrite the report and write the event only when that PR is open on the final base. With no such PR, leave the report and write no event. Add a test for "B was merged into the parent first".

3. [Idempotency] A `stacks` entry can stay for several ticks (a live run, a held PR update, a PATCH failure, C4's 24 hours), and every tick runs the same work again. Nothing records which stacked PRs and reports are already done. — C6 says "wait (keep the entry)"; C7 says a report whose `Final base` does not match is left as it is (`report: 'kept: …'`). Watcher order rule: watcher.mjs:511 ("a crash can lose an event, never repeat one"). — What goes wrong: with two stacked PRs on `auto/x`, where PR 1 moved and PR 2 waits for its live run, every tick scans the reports again. PR 1's kept report (Base still `auto/x`) gives a new `already-moved`/`kept` event on each tick until the entry ends. — Fix: keep `done: [<number>…]` (or `reports: { <slug>: 'rewritten' | 'kept' }`) in the `stacks` entry, save it before each event, and skip finished PRs and reports. Add a test: a two-PR stack where one PR waits for a live run gives exactly one `stack-moved` event per PR over three ticks.

4. [Affected files / Tests] The C1 test "with the open list failing" (Tests → dashboard-github) cannot be written with the files the plan lists. `dashboard-github.test.mjs` uses the fake gh of `test/dashboard-helpers.mjs`, not `features/watcher/fake-gh.mjs`. — `apps/dashboard/test/dashboard-helpers.mjs:61` answers every `pulls?` query with `list.json`: it ignores `base=` and `state=` and has no way to fail. A broken `list.json` would also break the shared server's PR list for the later tests in the file. — Fix: add `apps/dashboard/test/dashboard-helpers.mjs` to Affected files. Give its fake gh a `fail-open-list` file that fails only the `state=open` list (as watcher fake-gh.mjs:57 does). Say that the test writes back `list.json` and removes the file in a `finally`, because the server is shared (dashboard-github.test.mjs:20-22).

### Non-blocking concerns

1. [Discrepancy] C7 gives `movedReport(text, base)`; step 2 gives `movedReport(text, parentBranch, base)`. C7's own "returns null when … not `auto/<x>` of the queued parent" needs the parent branch. — Use the 3-argument form everywhere.
2. [Hard rules] The "Global rules affect every project" line says "no change … to `skills/`", but Affected files and step 10 change `skills/bootstrap-project/references/contracts.md`, which is under the symlinked `skills/` folder. — Correct the line: one contract row changes in a reference file, with no change to skill behaviour.
3. [Discrepancy] Contracts says the new events reach "the conductor and Telegram … through `eventLine()`". Telegram does not use `eventLine()`: `grep eventLine apps/dashboard/features/telegram` finds nothing, and `features/telegram/rules.mjs:102` handles only rule-matched event types. — Drop the Telegram claim, or name a Telegram rule (that would be scope creep).
4. [UI gap] The C1 note of a `close` never shows on the page. `features/pr/view.js:73` draws `notes` only when `d.state === 'MERGED'`, and `runPrAction` `close` returns the raw gh result today (routes.mjs:320-321), so the plan must also build `{ ok: true, notes }` for close. — Say that the close note is in the API answer only (so no Browser test is needed), or add the page change with a Browser test. Otherwise the owner who clicked "delete branch" does not learn that the branch was kept.
5. [Commands] Step 7 and Context use `wc -l`. No allow rule matches it: there is none in `.claude/settings.json` `permissions.allow` (lines 4-53), in `RUN_EXTRA_ALLOW` (auto-pipeline.sh:82) or in the fixed run rules. A headless run would stop on it. — Use the Read tool, or `grep -c "" <file>` (allowed by `Bash(grep *)`).
6. [Reference deviation] Parent D12 says `gh pr edit <child> --base`, and the parent's child-2 scope line repeats it. The plan uses REST `PATCH pulls/<n>` with no stated reason, and it writes the report before the update merge (parent order: edit, merge, report). — Add the reasons: REST because GitHub can refuse GraphQL (routes/gh-lists.mjs:28-29), and the report first so a resume reads the new base (already in C6).
7. [Fork rows in C2] The `readUpdatedPrs()` rows have no `headRepo` (WATCH_PR_JQ = PR_JQ + updatedAt, watcher-conditions.mjs:14; PR_JQ at gh-lists.mjs:31-33). So a new head on a fork PR named `auto/<x>` queues `prBases['auto/<x>']`. The update then merges the project's own `origin/auto/<x>`, so no fork code gets in, but it costs a fetch and a list call. — Write this down in C3, or add `headRepo`/`baseRepo` to WATCH_PR_JQ and skip fork rows in `headMoves`.
8. [Race] C6 waits only on `pipelineLive` and `prUpdateHeld`. `prUpdateBusy()` (watcher-pr-update.mjs:52-57) also counts a busy chat, a parked working chat and `localLocks` (Push/Discard). A follow-up chat turn on B can run `/skill-5-ship` and read the report's Base while the watcher rewrites it. — Use the same busy check as `prUpdateBusy()` before the PATCH and the rewrite.
9. [Tests that pass without the feature] "Parent head with no stacked PR" (no event, empty `prBases`) and "Fork parent" (no PATCH, no comment, entry gone) also pass when the feature does nothing. — Also assert the gh log has the `pulls?state=open&base=auto/st-a` call (head-move test) and the `pulls/40` C5 read (fork test, with B open on `auto/st-a` so that the read happens).
10. [Test harness] `setPrs()` writes `pr-<n>.json` again as `{ merged_at, baseRefName, headRefName }` (watcher-helpers.mjs:156-161). That overwrites a `parentPr()` file, and with no file the single-PR answer defaults to `baseRefName: 'main'` (fake-gh.mjs:66), so `updateOnePr()` skips B in the D3 test (watcher-pr-update.mjs:203). — Say in Tests that `parentPr()` runs after `setPrs()`, and that B's `pr-41.json` has `baseRefName: 'auto/st-a'` before the PATCH.
11. [Test gap] No test covers the C4 expiry (`STACK_MAX_MS`: `failed` events and one notification). — Add one with a `stacks` entry whose `at` is older than 24 hours, written into watch.json.
12. [Docs] docs/plans-dashboard.md:1059 says the `pr-update` field `after` is "the merged PR". For a head-move update it is the parent PR, which is not merged. — Update that cell in step 10. Also, docs/roadmap.md:44 still says "plans 2 to 4 are not written yet". Update it when this plan lands.
13. [Chain edge] B is merged into `auto/st-a` on GitHub (child 4 is not built yet, so nothing refuses that). C then moves to `auto/st-a`, and C's report is kept (Final base `main` ≠ `auto/st-a`). When A merges, C moves to `main`, but `movedReport` returns null, because C's Base is `auto/st-b`, not `auto/st-a`. The report keeps a wrong Base. — Accept this and say so, or let C7 also rewrite a report whose Base is any `auto/` branch when its PR was just moved to its Final base.
14. [GitHub behaviour not verified] D3 depends on GitHub raising a PR's `updated_at` when its head gets a push; otherwise `readUpdatedPrs()` (watcher-conditions.mjs:312-325) does not return the row. — Add it to the owner's try in step 12 and to the Harness constraints.
15. [C1 gaps] (a) In the close path, step 8 adds a head read (`pulls/<n> --jq '{headRefName}'`), but the plan does not say what happens when that read fails. Keep the branch and add the read-failure note. (b) A kept branch is never deleted later, so it stays on GitHub after the move. Name this as an open item or a follow-up.
16. [Parent scope wording] The parent's child-2 scope says a closed parent "gives a hold". The plan has no hold, only "stays on its base". — Say that "hold" means the PR is not moved, or ask the parent to change the word.

### Edge cases the plan should address

- A stacked PR merged into the parent branch before the parent merged: no `already-moved` event and no report rewrite for it (blocking 2).
- A `stacks` entry with one PR done and one PR waiting: no repeated events (blocking 3).
- A crash between the PATCH and the save: the next tick sees B only through the report scan. Say that `prBases['main']` (saved in step 1) still queues B's update. With `autoUpdatePrs` off, the owner gets the `already-moved` event.
- A parent closed outside the dashboard with its branch deleted: GitHub closes B too. A's `pr-closed` entry then finds no open stacked PR, so there is no `stack-parent-closed` event, no comment and no notification. Accept this and document it, or find B's report.
- A parent reopened before the tick: C5 drops the entry (state open) with no event. Good; add one test line.
- A head-read failure in the C1 close path (non-blocking 15).
- A fork PR with an `auto/` head that gets pushes (non-blocking 7).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (C7/step 2 signature mismatch; the Telegram claim is false)
- [x] Reference implementation mirrored, deviations justified (except the REST-vs-`gh pr edit` reason)
- [ ] Breaking changes for changed symbols listed (consumer search done): the conductor.mjs no-import test is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: no new endpoint; the fake gh support for the C1 failure test is missing; two tests pass without the feature
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected (the Hard rules line says no change to skills/, but contracts.md changes)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (check-slot rows: settings.json:38; `grep`: settings.json:25). The `wc -l` in step 7 has no rule.

```
Update the plan at .plans/20261216-230333-stacked-prs-follow-parent.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. C9/step 3 add an import to conductor.mjs, which breaks the test "conductor.mjs has no imports". Say how the test changes: allow only the import from './event-pr.mjs' and add an assert that event-pr.mjs has no imports. Update the "no imports" comments in conductor.mjs (lines 2, 111, 244). List the test change under Breaking changes, Affected files and step 3. (evidence: apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:5-8, conductor.mjs:2)
2. For the C7 "already-moved" report scan, name a fresh source for the PR number and state: for example listOpenPrs(proj, <final base>), the row with head auto/<slug>, same repo. Rewrite the report and write the event only when that PR is open on the final base; else leave the report with no event. Never use the cached prLists. Add a test: B merged into auto/st-a before A merges gives no stack-moved event and B's report is unchanged. (evidence: auto-pipeline.sh:354 writes no PR number into the report; apps/dashboard/AGENTS.md "A watcher event never comes from a cached value")
3. Make followStacks idempotent across ticks: keep the finished PR numbers and reports in the stacks entry (for example done: [...], reports: { slug: 'rewritten'|'kept' }), save before each event, and skip them on later ticks. Add a test: a two-PR stack where one PR waits for a live run gives exactly one stack-moved event per PR over three ticks. (evidence: watcher.mjs:511 order rule; C6 "wait (keep the entry)"; C7 kept reports keep Base auto/<x>)
4. Add apps/dashboard/test/dashboard-helpers.mjs to Affected files: its FAKE_GH answers every pulls? query with list.json and cannot fail. Add a fail-open-list switch for state=open lists (as watcher fake-gh.mjs:57 does), and say that the C1 tests write back list.json and remove the switch in a finally, because the server is shared. (evidence: apps/dashboard/test/dashboard-helpers.mjs:61, dashboard-github.test.mjs:20-22)

SHOULD FIX:
1. Use one movedReport signature: movedReport(text, parentBranch, base) in C7 and step 2. (evidence: plan C7 vs step 2)
2. Correct the "Global rules affect every project" hard-rule line: skills/bootstrap-project/references/contracts.md changes (a contract row only). (evidence: plan Hard rules vs Affected files)
3. Remove "and Telegram" from Contracts: Telegram does not use eventLine(). (evidence: features/telegram/rules.mjs:102; no eventLine in features/telegram)
4. Say that the C1 close note is in the API answer only, or add the page change and a Browser test. view.js shows notes only for MERGED, and close returns the raw gh result today. (evidence: features/pr/view.js:73, features/pr/routes.mjs:320-321)
5. Replace `wc -l` in step 7 and Context with the Read tool or `grep -c "" <file>`: no allow rule matches wc. (evidence: .claude/settings.json:4-53, auto-pipeline.sh:82)
6. Give the reasons for the REST PATCH instead of parent D12's `gh pr edit` (GraphQL refusals, gh-lists.mjs:28-29) and for writing the report before the update merge.
7. In C3, say that fork PR rows with an auto/ head also queue a head move (WATCH_PR_JQ has no headRepo), or add headRepo/baseRepo to WATCH_PR_JQ and skip fork rows in headMoves. (evidence: watcher-conditions.mjs:14, gh-lists.mjs:31-33)
8. Before the PATCH and the report rewrite, use the same busy check as prUpdateBusy() (chat busy, parked working chat, localLocks), not only pipelineLive/prUpdateHeld. (evidence: watcher-pr-update.mjs:52-57)
9. Make the "no stacked PR" and "fork parent" tests able to fail: assert the gh log call `pulls?state=open&base=auto/st-a`, and the `pulls/40` C5 read with B open on auto/st-a.
10. In Tests, say that parentPr() runs after setPrs() (setPrs writes pr-<n>.json again), and that B's pr-41.json has baseRefName auto/st-a before the PATCH. (evidence: watcher-helpers.mjs:156-161, fake-gh.mjs:66, watcher-pr-update.mjs:203)
11. Add a test of the C4 24-hour expiry (failed events and one notification), using an old `at` written into watch.json.
12. In step 10, update the pr-update `after` cell in docs/plans-dashboard.md:1059 (for a head-move update it is the parent PR, not a merged PR), and update docs/roadmap.md:44 ("plans 2 to 4 are not written yet").
13. Add to step 12 (the owner's try) and to Harness constraints: GitHub raises a PR's updated_at on a head push (D3 depends on it; readUpdatedPrs reads only updated rows).
14. C1: say that a failed head read in the close path keeps the branch with the read-failure note. List the kept branch, which is never deleted later, as an open item or follow-up.

ADD THESE EDGE CASES:
- A stacked PR merged into the parent branch before the parent merged (no event, no rewrite).
- A crash between the PATCH and the save: prBases['main'] from step 1 still queues the update; with autoUpdatePrs off, only the already-moved event.
- A parent closed outside the dashboard with its branch deleted: GitHub closes B too; say what the owner sees (no stack-parent-closed today).
- A parent reopened before the tick: the entry goes with no event (one test line).
- Chain: B merged into auto/st-a, then A merges: C's report keeps Base auto/st-b (accept and document, or rewrite any auto/ Base of a PR that was just moved).

Do not change anything the validation did not flag.
```

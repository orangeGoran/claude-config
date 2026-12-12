**Validation round:** 1

## Plan validation: 20261212-222204-po-review-handoff.md

**Verdict:** APPROVE WITH CHANGES

The 3h-1 symbols (`sprint-issue.mjs`, `issue-sync.mjs`, `fake-gh.mjs`, `prsKnown`, `safeText`, `sprintIssueBody`, `sprintIssueSync`, the 3h-1 SPRINTS_NEEDS keys) were checked against the text of `.plans/20261212-210942-sprint-tracking-issue.md`, not against the tree. Every other reference was checked in the tree.

### Blocking issues

1. [Edge cases / design] One reviewer that is not a collaborator blocks the review request for every reviewer. — `docs/plans-dashboard.md:749` says that the trusted logins exist for people GitHub does not list as collaborators ("An answer from such a login counts whatever GitHub shows for it (for example `CONTRIBUTOR` or `NONE` ..."). The plan's step 5 sends all `send` logins in one `POST .../requested_reviewers`. GitHub refuses the whole request with 422 "Reviews may only be requested from collaborators" when one login is not a collaborator. The plan's own test uses that exact text (Tests, "GitHub refuses"). — In the setup this list is made for (`["ana-po" (member), "ext-po" (not a collaborator)]`), nobody gets a review request, ever: the record retries every 10 minutes (`RETRY_MS`) and fails each time. This breaks the acceptance criterion "request one review from the configured PO". — Fix: when the POST of several logins fails with an HTTP 422, send one POST per login (inside `POST_MAX`). Save the logins that GitHub took in `requested` and the refused logins with their error, for example `error: 'ext-po: Reviews may only be requested from collaborators.'`. Or make a different rule and write it down as a decision. Add a unit test: two trusted logins, the 2-login POST fails with 422, one login is accepted → `requested: ['ana-po']`, and the record shows the error for `ext-po`. In the "PO review handoff" docs, say that a login gets a review request only when it is a collaborator of the repo.

### Non-blocking concerns

1. [Reference implementation] Deviation 2 (a broken `po-review.json` counts as "no records") is justified by "D4 stops a second request". That is not fully true. GitHub removes a reviewer from `requested_reviewers` after that reviewer submits a review, so a lost record plus a PO who already reviewed gives a second request. That breaks D3 ("one request per PR, for ever"). — `.plans/20261212-210942-sprint-tracking-issue.md` D11 stops the sync on a broken file. — Suggestion: mirror 3h-1 D11. A broken file stops the step and gives one log line. Drop the deviation.
2. [Edge cases] Records with an error stay on the card and in the issue section after the PR is merged or closed. `reviewsOf()` (step 5) gives every record of the sprint, whatever the PR state is. So `PO review: #7 no PO is set` stays on the active sprint card after #7 merges. — Suggestion: `reviewsOf()` and `reviewSection()` show an error only while the PR is still open (from the plan rows or the PR list), or `step()` clears the error of a record whose PR is not `OPEN`.
3. [Edge cases] The "no PO" record is saved again at each tick. Step 5 says "no trusted login → save `error: NO_PO`" with no "only when it changed". With `at: <now>` in the record, this is a fenced file write every 60 s for each such PR. — Suggestion: save only when the record changes. Write `at` only when the record changes.
4. [Edge cases] A failed request (403/422) is tried again every 10 minutes for ever: a PR read plus a POST, about 144 calls a day for each PR. — Suggestion: retry a 4xx only when the trusted logins changed, or use a longer backoff. Keep the 10 minutes for 5xx and network errors.
5. [Edge cases] The PR read gets no `state`. A PR that was merged after the last PR list read (the list can be up to PR_TTL old, `routes/gh-lists.mjs` `PR_TTL = 60000`) still gets a POST. — Suggestion: add `state` to `PR_READ_JQ` (`{author: .user.login, state, requested: [...]}`). Make no POST when it is not `open`.
6. [Wiring] Import cycle: `po-review.mjs` imports `safeText` from `sprint-issue.mjs` (step 3), and `sprint-issue.mjs` imports `reviewSection` from `po-review.mjs` (Wiring table, step 7). This works in ESM only while neither module uses the other at its top level. — Suggestion: `issue-sync.mjs` calls `reviewSection()` and passes the text to `sprintIssueBody()`. Or move `safeText` into a small leaf module.
7. [Breaking changes] `sprintIssueSync(ctx, { …, reviewsOf })` gets a new option, but the 3h-1 tests (`issue-sync.test.mjs`) build it without that option. The plan does not say that the option has a default. Breaking changes and How to verify do not name `issue-sync.test.mjs` or `watcher-sprint-issue.test.mjs`. — Suggestion: say `reviewsOf = () => []`. List both 3h-1 test files under Breaking changes and add them to How to verify.
8. [Plan consistency] Step 5's returned object (`{ step, reviewsOf }`, also in the Reference implementation "Mirror" line) leaves out `recordsOf`, which step 8 then adds. The name `reviewsOf` is used both for the API shape (`reviews.reviewsOf`) and for the `sprintIssueSync` option that gets the raw records. — Suggestion: name `recordsOf` in step 5 and in the Mirror line. Name the `sprintIssueSync` option `recordsOf` too.
9. [Contracts] The Contracts section says `requested` holds "the logins GitHub lists after the request". Step 5 saves `[...have, ...send]` and does not read it back. — Suggestion: change the contract text to "the logins sent or already listed".
10. [Follow existing pattern] The new helper `writeRunReport(root, slug, { status, finish })` is almost the same as the existing `report(root, slug, status)` (`features/watcher/watcher-helpers.mjs:226`). — Suggestion: give `report()` an optional 4th argument (a list of Timeline lines). Do not add a second helper.
11. [Harness] `setPrs()` writes `pr-<n>.json` as `{ merged_at, baseRefName, headRefName }` (`watcher-helpers.mjs:203`). The plan's watcher test writes `pr-7.json` as `{ author, requested }` over it. Other `pulls/<n>` readers (`watcher-conditions.mjs:39`, `watcher-pr-update.mjs:195`) read the same file, because the fake gh ignores `--jq`. — Suggestion: the test merges `author` and `requested` into the file that `setPrs()` writes. The POST branch merges into the file and keeps the other keys.
12. [UI] The class `ck-sp-rv` is new, and `features/sprints/sprints.css` is not in Affected files. — Suggestion: reuse an existing card line class, or add the rule to `sprints.css` and list that file.
13. [Docs] Step 13 says "the new event in the conductor event list when it has one". The list exists (`docs/plans-dashboard.md:687`, the row of `sprint-checkpoint-missed`). — Suggestion: tell step 13 to add the row `sprint-po-review` | `sprint`, `pull`, `error`.
14. [Scope / parent] The parent plan's item 3h-2 (`.plans/20261129-172836-conductor-parent.md:56`) says "Decided (lead ...)" and then still lists the same three questions under "Open decisions:". The plan says "Open decisions this plan does not take: None". This plan follows the "Decided" text, so it is no finding against the plan. But the parent line contradicts itself and should drop its "Open decisions:" part (that file is outside this plan; it has local changes in git status).
15. [Performance] `sprintsState()` runs for each `/api/state` (Chats side view, `liveOnly`). `reviews.reviewsOf(group, s.name)` reads `po-review.json` again for each sprint item. — Suggestion: read the file once for each `sprintsState()` call.
16. [Parent coordination] Orchestrator 4b (`.plans/20261207-210433-po-questions-sub-issues.md`, written, not built) changes where the PO questions are posted. `reviewSection()` reads the `questionsState()` item shape (`id`, `url`, `state`, `answer.choice`). — Suggestion: name 4b in Context as a plan that can change this input.

### Edge cases the plan should address

- A trusted list that mixes collaborators and non-collaborators: one 422 stops every request (Blocking 1).
- A PO who already reviewed, and then the record is lost: GitHub no longer lists the PO in `requested_reviewers`, so a second request goes out (Non-blocking 1).
- A PR that merges or closes while it has an error record: the card and the issue line go stale (Non-blocking 2).
- A PR that merges between the PR list read and the POST (Non-blocking 5).
- More than `POST_MAX` ready PRs whose read finds the reviewers already listed: those PR reads have no cap per tick. Count the reads under the cap too, or give them their own cap.
- A plan whose `- **Sprint**:` line changes after its record exists: the record keeps the old `sprint`, so it shows under the old sprint. Say which sprint wins.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (tree: `pipelineRunInfo()` at `features/plans/project-plans.mjs:188`, `SPRINTS_NEEDS`, `sprintTick()`, `sprintsState()` and the `missing` entry in `features/sprints/routes.mjs`, `loadQuestionSettings()` at `features/checklist/routes.mjs:43`, `eventLine()` and `val()` in `features/conductor/conductor.mjs`, `sprintBoxHtml()` in `sprints.js`, `redact` at `core/watch.mjs:197`, `repoOf` in `core/groups.mjs`, `gh(proj, args, input)` and `ghProblem` in `routes/gh-lists.mjs`, the plan row fields `run`, `live`, `pr` (with `title`), `sprint` in `routes/project-runs.mjs`, the state project `root` and `issuesUrl` in `routes/project-state.mjs:30-36`, skill-6-finish Part 4 items 7 and 8; 3h-1 symbols checked against the 3h-1 plan text)
- [ ] Reference implementation mirrored, deviations justified (Deviation 2 justification incomplete)
- [ ] Breaking changes for changed symbols listed (the 3h-1 test files are not named)
- [x] Wiring & registration matches the code (the cycle is a concern, not a break)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint; the watcher and stub tests cover success, no PO, refusal, lock loss, unknown data, cap)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the `requested` wording needs a fix)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in `.claude/settings.json`; the browser test start matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` of `auto-pipeline.sh:81`; no deny rule matches)

```
Update the plan at .plans/20261212-222204-po-review-handoff.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Handle a trusted list that mixes collaborators and non-collaborators. GitHub refuses the whole requested_reviewers POST with HTTP 422 when one login is not a collaborator, and the trusted logins exist for such people. When the POST of several logins fails with 422, send one POST per login (inside POST_MAX). Save the accepted logins in `requested` and the refused logins with their error. Add a po-review-sync unit test for it. In the "PO review handoff" docs, say that a login gets a review request only when it is a repo collaborator. (evidence: docs/plans-dashboard.md:749; plan step 5 and Tests "GitHub refuses")

SHOULD FIX:
1. Drop Deviation 2. Mirror 3h-1 D11: a broken po-review.json stops the step with one log line. GitHub removes a reviewer from requested_reviewers after that reviewer submits a review, so D4 does not stop a second request. (evidence: .plans/20261212-210942-sprint-tracking-issue.md D11)
2. Show or keep a record's error only while its PR is open (or clear it in step() when the PR is not OPEN), so merged PRs do not keep "PO review: #7 ..." on the card and in the issue section. (evidence: plan step 5 reviewsOf, step 9)
3. Save a record only when it changes, and write `at` only then (the "no PO" path saves at each tick now). (evidence: plan step 5)
4. Do not retry a 4xx refusal every 10 minutes for ever: retry it only after the trusted logins change, or use a longer backoff. Keep RETRY_MS for 5xx and network errors. (evidence: plan D5, step 5)
5. Add `state` to PR_READ_JQ and make no POST when the PR is not open. (evidence: routes/gh-lists.mjs PR_TTL; plan step 3)
6. Break the import cycle po-review.mjs <-> sprint-issue.mjs: issue-sync.mjs calls reviewSection() and passes the text to sprintIssueBody(), or move safeText into a leaf module. (evidence: plan step 3, step 7, Wiring table)
7. Give the new sprintIssueSync option a default (`() => []`). List issue-sync.test.mjs and watcher-sprint-issue.test.mjs under Breaking changes, and add them to How to verify. (evidence: plan step 7, step 8; 3h-1 plan step 8)
8. Name `recordsOf` in step 5 and in the Reference implementation Mirror line, and name the sprintIssueSync option `recordsOf`, not `reviewsOf`. (evidence: plan step 5, step 8)
9. Change the Contracts text of `requested` to "the logins sent or already listed", to match step 5. (evidence: plan Contracts, step 5)
10. Extend the existing `report(root, slug, status)` helper with optional Timeline lines, and do not add writeRunReport. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:226)
11. In the watcher test and in the fake POST branch, merge `author` and `requested` into the pr-<n>.json that setPrs() writes. Do not overwrite its `merged_at`, `baseRefName` and `headRefName`. (evidence: watcher-helpers.mjs:203; watcher-conditions.mjs:39; watcher-pr-update.mjs:195)
12. Add the `ck-sp-rv` rule to features/sprints/sprints.css and list that file, or reuse an existing class. (evidence: plan step 9)
13. In step 13, add the `sprint-po-review` row (`sprint`, `pull`, `error`) to the event table of docs/plans-dashboard.md. (evidence: docs/plans-dashboard.md:687)
14. Read po-review.json once for each sprintsState() call, not once for each sprint item. (evidence: features/sprints/routes.mjs sprintsState)

ADD THESE EDGE CASES:
- A trusted list with one non-collaborator login (422 for the whole request).
- A PO who already reviewed, and then the record is lost.
- A PR that merges or closes while its record has an error.
- A PR that merges between the PR list read and the POST.
- PR reads per tick when many ready PRs already list their reviewers (no cap today).
- A plan whose Sprint line changes after its record exists.

Do not change anything the validation did not flag.
```

# Plan: Automatic PO review handoff for sprint PRs (conductor 3h-2)

- **Base**: main
- **Parent**: .plans/20261129-172836-conductor-parent.md
- **Tickets**: orangegoran/claude-config#141
- **Sprint**: conductor-next
- **Waits for**: claude-config plan 20261212-210942-sprint-tracking-issue merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Ticket #141, part 3: when a PR of a sprint plan is ready for PO review, request one review from the configured PO, point the PO to the decision sheet in the PR body and to the original PO questions, and show the handoff in the sprint issue. When no PO is set or GitHub refuses the request, Shipyard shows what needs attention. This is slice 2 of 2 of #141 (conductor parent plan, item 3h). It builds on 3h-1 (`.plans/20261212-210942-sprint-tracking-issue.md`), which creates and edits the sprint issue.

Example, end to end (made-up values):

1. Group `acme` has the active sprint `lang-demo` with the sprint issue `example/acme-api#88` (3h-1). The group's trusted PO logins (`groups/acme/questions.json`) are `["ana-po"]`.
2. The plan `20261212-100000-lang-api` (header `- **Sprint**: lang-demo`) runs in mode "to PR". Ship opens the draft PR `example/acme-api#7`. Then `/skill-6-finish` runs and writes the Timeline line `finish part 4: done (pushed abc1234, 0 needs you)`; the status is `PR OPEN — https://github.com/example/acme-api/pull/7`.
3. At the next watcher tick, the dashboard that holds the watcher lock sees: the plan is in an active sprint, its run is not live, its report has the `finish part 4: done` line, its status starts with `PR OPEN`, and the PR list (a good read) says PR #7 is `OPEN`. PR #7 has no handoff record.
4. It reads the PR: `gh api repos/example/acme-api/pulls/7 --jq '{author: .user.login, state, requested: [.requested_reviewers[].login]}'` gives `{ "author": "owner-bot", "state": "open", "requested": [] }`. The reviewers are the trusted logins minus the author: `["ana-po"]`.
5. It saves the pending mark `posting: { at: <now>, logins: ["ana-po"] }` for `example/acme-api#7`, then sends `gh api -X POST repos/example/acme-api/pulls/7/requested_reviewers --input -` with `{ "reviewers": ["ana-po"] }`. GitHub notifies ana-po. The dashboard writes `{ "example/acme-api#7": { "sprint": "lang-demo", "project": "acme-api", "plan": "20261212-100000-lang-api", "url": "https://github.com/example/acme-api/pull/7", "title": "Language support API", "requested": ["ana-po"], "unconfirmed": [], "refused": {}, "todo": [], "done": true, "error": null, "at": "<now>" } }` to `groups/acme/po-review.json`.
6. In the same tick, the 3h-1 sync renders the sprint issue block with the new section `### Ready for PO review`: `- [#7 Language support API](https://github.com/example/acme-api/pull/7): review requested from ana-po. The decision sheet is in the PR body. PO questions: [q1](<comment url>) answered 1B, [q2](<comment url>) open.` The block hash changed, so the issue body is edited once.
7. Later ticks make no GitHub call for PR #7: the record has `done: true`. A later finish run on the same PR (a follow-up) does not request again.
8. Other case: the trusted logins are empty. Step 4 and 5 do not happen. The record gets `error: no PO is set: add a trusted PO login to the group`, the sprint card shows `PO review: #7 no PO is set`, the issue section says `review not requested: no PO is set`, and the group conductor gets one event `sprint-po-review` with that error. When the owner adds `ana-po`, the next tick requests the review and clears the error.

## Context

- Parent plan sections: "Plans, in order" item 3h (3h-2 and its three open decisions); item 3c (sprints, `sprintTick()`); orchestrator parent plan phase 4 (4a built: `questionsState()` and the trusted logins; 4b written, not built; 4c not written yet).
- Builds on 3h-1, which is not merged yet. This plan names functions and files that 3h-1 adds (`features/sprints/sprint-issue.mjs` `sprintIssueBody()`, `features/sprints/issue-sync.mjs` `sprintIssueSync()`, `features/watcher/fake-gh.mjs`, `sprint-issue.json`, the block markers). The `- **Waits for**:` line holds this plan until 3h-1 is merged. Step 1 checks that each named 3h-1 symbol exists on the base; a missing one stops the run (BLOCKED), it is not guessed.
- Orchestrator 4b (`.plans/20261207-210433-po-questions-sub-issues.md`, written, not built) can change where a question lives (a sub-issue) but this plan reads only the `questionsState()` item fields `project`, `plan`, `n`, `state`, `answer.choice`, `note`, `url` and `text` (the item shape of `ticketQuestions()` in `features/checklist/questions.mjs`); a 4b that renames one of them updates `reviewSection()` in the same change.
- Coordination with orchestrator 4c (answer delivery) and #90: this plan only reads the questions (`questionsState()`, as 3h-1) and posts nothing on a ticket, so it does not overlap with 4c. A 4c that later blocks a ticket on an open question does not change the "ready" rule here: a run that waits for a PO answer ends with `NEEDS DECISION`, not `PR OPEN`.
- Decisions taken for this plan: D1 to D9 under "Decisions taken for the owner".
- Open decisions this plan does not take: None.
- Old data: none. No handoff record exists (no code writes `po-review.json`: `grep -rn "po-review" apps` finds nothing). A sprint PR that is already finished when this lands gets its request at the first tick, as a new one (D1 reads the report, not an event).

## Decisions taken for the owner

- **D1 — "Ready for PO review" means: the finish step of a "to PR" run ended and the PR is still open.** All of these hold for a plan row: the plan is in a sprint of the group whose status is `active` or `paused` (the plan's `- **Sprint**:` line, as `sprintView()` reads it); its run is not live; its run report has the Timeline line `finish part 4: done` (new field `finishDone` of `pipelineRunInfo()`); its status starts with `PR OPEN`; the PR list says the PR is `OPEN`. Reason: the parent plan's recommendation; `finish part 4: done` is written only after the final body and the push (`skill-6-finish` Part 4 item 8), so the decision sheet is in the PR body when the PO opens it; a draft PR counts (the pipeline opens drafts, and GitHub allows a review request on a draft).
- **D2 — The reviewers are the group's trusted PO logins (4a), minus the PR author, at most 10.** They come from `ledgerNow().loadQuestionSettings(group).trustedLogins` (`groups/<group>/questions.json`). The author comes from one PR read before the request (GitHub refuses a request to the author). No new setting. Reason: the parent plan's recommendation; the trusted logins are the people whose answers count as PO answers, so they are the PO; the cap keeps one request small.
- **D3 — One request per PR, for ever (one handoff).** The record key is `<repo>#<number>`. A record with `done: true` (at least one login got a request or an unclear POST, and nothing is left to send; D5) is final: a later finish run, a new push or a PO review does not request again. A person can request again on GitHub. Reason: acceptance criterion "one review request per handoff"; no notification spam after follow-up runs.
- **D4 — A retry never requests twice: an unclear POST counts as sent, and the owner sees it.** Right before each POST, the step saves a pending mark `posting: { at, logins }` in the record; that save calls `ctx.fence()`, and no `await` comes between the save and the gh call. The POST outcome is clear only in two cases: success (the logins go into `requested`) and an HTTP 4xx refusal (GitHub did not apply it; the logins go into `refused`). Every other outcome is unclear and the logins go into `unconfirmed`, with no retry: a 5xx, a network error or timeout, and a record that still has `posting` at a later tick (a lost answer, a crash, a lost lock). An `unconfirmed` login sets the record error `request not confirmed for <logins>: check the reviewers of the PR on GitHub`, so the card, the issue section and the conductor event show it (D5). So a PO who already completed the review (GitHub then drops the login from `requested_reviewers`) is never asked twice. Before a POST, the PR read also drops each login that GitHub already lists in `requested_reviewers` (they go into `requested`). Each outcome is merged into the record and saved at once, so earlier results are never lost. A record file that exists but cannot be read or is not a JSON object stops the step for the group (no request), with one log line, and the sprint card shows `PO review: the record file cannot be read` (as 3h-1 D11). Reason: acceptance criterion "one review request per handoff"; a lost record must never cause a second notification; a missed request is visible and a person can fix it, a second notification cannot be taken back.
- **D5 — No PO and GitHub errors show on the sprint card, in the issue section, and as one conductor event.** The record keeps `error`. The sprint card shows `PO review: #<n> <error>` for each record with an error while its PR is open. The conductor gets one event `{ type: 'sprint-po-review', sprint, pull: '<repo>#<n>', error }` each time the error text of a record changes (not at each tick). A record is final (`done: true`, D3) when it has no `posting`, no `todo` and at least one login in `requested` or `unconfirmed`. Retry of a record that is not final: when every login was refused (HTTP 4xx, checked on the raw gh output with `/\bHTTP 4\d\d\b/`, for example 422 "Reviews may only be requested from collaborators"), when no PO is set, or when the only trusted login is the PR author, the record keeps `trusted` (the sorted trusted logins of that try) and is tried again only when the group's trusted logins change; a failed or bad PR read (nothing was posted) is tried again after 10 minutes (`retryAfter`). A "no PO" record makes no GitHub call and is saved only when it changes. When a POST with several logins gets a 4xx, the step puts those logins into `todo` and sends one POST per login, one after the other, each with its own pending mark; `todo` is saved after each one, so a stop (the per-tick cap, a crash, a lost lock) goes on at the next tick with the logins left. The refused ones go into `refused` and the error `not requested from <login>: <reason>`. When the PR is merged or closed (the PR list, or a PR read that says `closed`), the record gets `prClosed: true` and its error is no longer shown, retried or sent as an event; a later read that says `open` clears it. A record keeps the sprint of its first save; a later change of the plan's Sprint line does not move it. Reason: the parent plan's recommendation; acceptance criterion "Shipyard shows what needs attention"; the trusted logins can hold people who are not repo collaborators (`docs/plans-dashboard.md`, "Groups and the checklist"), so one such login must not stop the request for the others; a 4xx does not heal by itself, so a timed retry only makes noise. This differs from 3h-1 D9 (no event) because here the owner must act (add a PO, give repo access).
- **D6 — The server watcher owns the request, in the dashboard that holds the watcher lock, only from known data.** The step runs in `sprintTick()` before the 3h-1 issue sync, so the issue section shows the result in the same tick. It runs only when every project of the group with a GitHub remote has a good PR list read (the 3h-1 `prsKnown()` rule). `ctx.fence()` runs right before each POST and each save. At most 5 POSTs per group per tick. Reason: 3h-1 D1 and D10; `apps/dashboard/AGENTS.md`, "A watcher event never comes from a cached value that can be old".
- **D7 — The PR gets no comment and no state change.** The review request is the only write on the PR. The PR stays a draft. The links to the decision sheet and the PO questions go into the sprint issue section. Reason: the PR body already holds the decision sheet (`/skill-5-ship`, `/skill-6-finish` Part 4); a comment would repeat it; "ready for review" (undraft) is the owner's merge step.
- **D8 — The sprint issue section "Ready for PO review".** It comes after "Pull requests" in the 3h-1 block, one line per handoff record of the sprint (cap 30, then `and <n> more`): the PR link and title, `review requested from <logins>` (no `@`) or `review not requested: <error>`, `The decision sheet is in the PR body.`, and the PO questions of that plan (`questionsState()` items with the same `project` and `plan`) as links with their state (`answered 1B`, `open`, `unclear`). No section when the sprint has no record. Reason: ticket workflow item 3 ("Show the review handoff on the sprint issue"); the 3h-1 contract says 3h-2 adds its section inside the block.
- **D9 — An ended sprint gets no new request.** Its records stay and its last issue body (3h-1 D6) still lists them. Reason: after the end, the PO reviews through the closed issue and the PRs; a new request after the end surprises the PO.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/features/` (sprints, plans, conductor). The run is in a worktree, so its report lists `npm run restart` under Open items for after the merge.
- **No npm dependencies.** Node built-ins only; GitHub through `ctx.gh()` (the `gh` CLI), as 3h-1.
- **Public repo: no private data.** Tests and docs use made-up values (`example/acme-api`, `ana-po`, `owner-bot`).
- **Global rules affect every project.** Not touched: no change to the root CLAUDE.md or `skills/`.
- **Never stop processes by name.** Tests use `tickServer()` and `stopServer()`, which stop by PID.
- **Tests for logic changes.** New unit tests (`features/sprints/po-review.test.mjs`, `features/sprints/po-review-sync.test.mjs`), a watcher test with the fake gh (`features/sprints/watcher-po-review.test.mjs`), and new cases in existing tests; all run in `npm test` (its glob takes `apps/dashboard/features/*/*.test.mjs`).
- **Docs: current state only.** `docs/plans-dashboard.md` "Sprints" gets the subsection "PO review handoff" in ASD-STE100, one line per paragraph.

## Contracts

- New state file `~/.claude/pipeline-dashboard/groups/<group>/po-review.json`: `{ "<repo>#<n>": { sprint, project, plan, url, title, requested, unconfirmed, refused, todo, posting, done, error, trusted, retryAfter, prClosed, at } }` (`requested`: the logins with a confirmed request; `unconfirmed`: the logins whose POST outcome is unclear (D4); `refused`: `{ <login>: <reason> }`; `todo`: the logins still to send one by one (D5); `posting`: `{ at, logins }` only between the save and the POST answer; `done`: the record is final (D3)). Only `features/sprints/` reads and writes it.
- `pipelineRunInfo()` result gets `finishDone` (boolean). Consumers: every reader of `p.run` (`/api/state` plan objects); a new key, no consumer breaks.
- `GET /api/ledger` and `GET /api/sprint` → each `sprints` item gets `reviews`: `[{ pull, url, requested, unconfirmed, error }]` (empty list when none). Consumer: `features/sprints/sprints.js`.
- New conductor event type `sprint-po-review` `{ sprint, pull, error }`. Consumer: `eventLine()` in `features/conductor/conductor.mjs`.
- The 3h-1 block markers are used, not changed.

## Reference implementation

- Closest existing pattern: the 3h-1 sprint issue sync (pure helpers in `sprint-issue.mjs`, server part `sprintIssueSync(ctx, …)` in `issue-sync.mjs`, record file with fence + tmp + rename, read-before-write, errors that never throw). This plan mirrors it one to one for a smaller job.
- Files read end to end: `.plans/20261212-210942-sprint-tracking-issue.md` (the 3h-1 plan: D1 to D11, steps 3 and 5, Tests); `features/sprints/routes.mjs` (`SPRINTS_NEEDS`, `sprintsState()`, `sprintTick()`, the event write through `ctx.addEvents()`); `features/plans/project-plans.mjs` (`parseReport()`, `outcomeOf()`, `reportPhase()`, `pipelineRunInfo()`); `core/groups.mjs` (`planStep()`, `planRows()`); `features/checklist/questions.mjs` (`questionSettings()`); `features/checklist/routes.mjs` (`loadQuestionSettings()`); `routes/gh-lists.mjs` (`PR_JQ`); `features/conductor/conductor.mjs` (`eventLine()` switch, the Sprints instruction text); `features/watcher/watcher-helpers.mjs` (`FAKE_GH` branches for `pulls`); `.claude/skills/skill-6-finish/SKILL.md` (Part 4 items 7 and 8).
- Mirror:
  - 3h-1 `sprint-issue.mjs` pure helpers → `features/sprints/po-review.mjs`: `readyPrs()`, `reviewersFor()`, `reviewSection()`.
  - 3h-1 `sprintIssueSync(ctx, { dir, … })` → `poReviewSync(ctx, { dir })` in `features/sprints/po-review-sync.mjs`, which gives `{ step(group, st, list), load(group), recordsOf(group, name, data), reviewsOf(group, name, data) }`.
  - 3h-1 `loadIssues()` / `saveIssues()` → `loadReviews()` / `saveReviews()`.
  - `sprint-checkpoint-missed` event write (`ctx.addEvents(ctx.groupChatProj(group), events)` in `sprintTick()`) → the `sprint-po-review` event.
  - `case 'sprint-checkpoint-missed'` in `eventLine()` → `case 'sprint-po-review'`.
- Deviations:
  - A conductor event, which 3h-1 D9 does not send — the owner must act (D5).
  - `issue-sync.mjs` calls `reviewSection()` and passes the text to `sprintIssueBody()` (option `reviewText`), so `sprint-issue.mjs` does not import `po-review.mjs` — `po-review.mjs` imports `safeText` from `sprint-issue.mjs`, and an import back would be a cycle.

## Affected files

- `apps/dashboard/features/plans/project-plans.mjs` — modified: pipelineRunInfo gives finishDone.
- `apps/dashboard/features/plans/routes-project-plans.test.mjs` — modified: finishDone cases.
- `apps/dashboard/features/sprints/po-review.mjs` — new: pure helpers (ready PRs, reviewers, issue section).
- `apps/dashboard/features/sprints/po-review.test.mjs` — new: unit tests of the pure helpers.
- `apps/dashboard/features/sprints/po-review-sync.mjs` — new: the server part (record file, PR read, request, errors, event).
- `apps/dashboard/features/sprints/po-review-sync.test.mjs` — new: unit tests with a stub ctx.
- `apps/dashboard/features/sprints/sprint-issue.mjs` — modified (3h-1 file): sprintIssueBody takes the option reviewText and puts it after the Pull requests section.
- `apps/dashboard/features/sprints/sprint-issue.test.mjs` — modified (3h-1 file): section cases.
- `apps/dashboard/features/sprints/issue-sync.mjs` — modified (3h-1 file): new option recordsOf (default: no records); calls reviewSection and passes the text to sprintIssueBody.
- `apps/dashboard/features/sprints/issue-sync.test.mjs` — modified (3h-1 file): one case with recordsOf.
- `apps/dashboard/features/sprints/routes.mjs` — modified: builds poReviewSync, runs its step in sprintTick before the issue sync, adds reviews to sprintsState items.
- `apps/dashboard/features/sprints/routes-sprints.test.mjs` — modified: the needs and import tests read po-review-sync.mjs.
- `apps/dashboard/features/sprints/sprints.js` — modified: the sprint card shows the review errors.
- `apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs` — modified: card cases.
- `apps/dashboard/features/conductor/conductor.mjs` — modified: eventLine case sprint-po-review; one sentence in the Sprints instruction.
- `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs` — modified: eventLine case.
- `apps/dashboard/features/watcher/fake-gh.mjs` — modified (3h-1 file): the requested_reviewers POST branch.
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: the report helper takes an optional extra text (the Mode and Timeline lines).
- `apps/dashboard/features/sprints/watcher-po-review.test.mjs` — new: watcher tests with the fake gh.
- `docs/plans-dashboard.md` — modified: "Sprints" subsection "PO review handoff"; the reviews field in the sprints field list; the new event in the conductor event list when it has one.
- `changelog.d/20261212-po-review-handoff.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `poReviewSync` | `features/sprints/po-review-sync.mjs` | `export function poReviewSync` | `features/sprints/routes.mjs` | none: built once inside `sprintsRoutes(ctx)`, as `sprintIssueSync` |
| pure helpers | `features/sprints/po-review.mjs` | named exports | `po-review-sync.mjs`, `issue-sync.mjs` (`reviewSection`), tests | none |
| context keys | all used keys (`gh`, `ghProblem`, `fence`, `LOST_LOCK`, `prLists`, `ledgerNow`, `groupProjects`, `allProjects`, `addEvents`, `groupChatProj`, `questionsState`, `STALE_RUN_MS`) are in `SPRINTS_NEEDS` after 3h-1 | `server.mjs` `CTX` | `features/sprints/routes.mjs` | `SPRINTS_NEEDS`: no new key (step 1 checks it) |
| `finishDone` | `features/plans/project-plans.mjs` `pipelineRunInfo()` | the run object | `po-review.mjs` `readyPrs()` through the `/api/state` plan objects of `ctx.groupProjects()` | none |
| event `sprint-po-review` | `po-review-sync.mjs` | `ctx.addEvents()` | `eventLine()` | the `switch` of `eventLine()` |

No new route, feature entry or page file.

## Breaking changes

- `sprintsState()` items get `reviews`; `pipelineRunInfo()` gets `finishDone`; `sprintIssueBody()` gets an optional `reviewText` (empty → the 3h-1 body, unchanged); `sprintIssueSync()` gets an optional `recordsOf` (default `() => []`), so the 3h-1 tests that build it without the option (`issue-sync.test.mjs`, `watcher-sprint-issue.test.mjs`) keep passing. Consumers: `features/checklist/routes.mjs` (passes items through), `GET /api/sprint`, `sprints.js`, `server.mjs` `sprintBrief()` (reads named keys only), `issue-sync.mjs`. No consumer breaks.
- None else.

## Steps

1. Check the base: `grep -n "export function sprintIssueBody\|export function prsKnown" apps/dashboard/features/sprints/sprint-issue.mjs`, `grep -n "export function sprintIssueSync" apps/dashboard/features/sprints/issue-sync.mjs`, `grep -n "FAKE_GH" apps/dashboard/features/watcher/fake-gh.mjs`, and check that `SPRINTS_NEEDS` in `features/sprints/routes.mjs` has every key of the Wiring table. A miss → stop with `BLOCKED: 3h-1 symbol <name> is missing on the base`. When 3h-1 named a symbol differently, use its real name and write the mapping into the run report.
2. In `apps/dashboard/features/plans/project-plans.mjs` `pipelineRunInfo()`: add `finishDone: /^- .*\bfinish part 4: done\b/m.test(content)` to the returned object (doc comment line). Add the cases to `routes-project-plans.test.mjs`: a report with the line → true; one with `finish part 3: done` only → false; no report → null as today.
3. Create `apps/dashboard/features/sprints/po-review.mjs` (pure, with ASD-STE100 doc comments; imports `safeText` from `./sprint-issue.mjs`):
   - `REVIEW_MAX = 10`, `POST_MAX = 5`, `RETRY_MS = 10 * 60 * 1000`, `SECTION_MAX = 30`, `PR_READ_JQ = '{author: .user.login, state, requested: [.requested_reviewers[].login]}'`, `NO_PO = 'no PO is set: add a trusted PO login to the group'`.
   - `parsePrRead(out)`: parses the PR read output. Gives `{ author, state, requested }` when the JSON parses, `author` is a non-empty string, `state` is a string and `requested` is an array of strings; else null.
   - `isRefusal(output)`: true when the gh error text matches `/\bHTTP 4\d\d\b/` (D5).
   - `readyPrs(projects, sprints, repoOf)`: D1. `projects` are `ctx.groupProjects()` items (`{ name, issuesUrl, plans }`); `sprints` are the sprint list items (`{ name, sprint: { status, errors } }`). Gives `[{ key: '<repo>#<n>', repo, number, url, title, sprint, project, plan }]` for each plan `p` with `p.sprint` equal to the name of a sprint whose status is `active` or `paused` and that has no errors, `!p.live`, `p.run && p.run.finishDone`, `/^PR OPEN/.test(p.run.status)`, `p.pr && p.pr.state === 'OPEN'`. `repo` is `repoOf(proj.issuesUrl)`; a project with no GitHub repo gives nothing.
   - `reviewersFor(trusted, author, requested)`: D2 + D4. Gives `{ send, have }`: `send` = trusted logins (lower case) that are not the author (case-insensitive) and not in `requested`, cut to `REVIEW_MAX` together with `have`; `have` = the trusted logins already in `requested`.
   - `reviewSection(records, questions)`: D8. `records` are the handoff records of one sprint (sorted by key), `questions` the `questionsState()` items. Gives the section text (`### Ready for PO review` and the lines) or `''` for no records. A line says `review requested from <requested>` when `requested` is not empty, then `review request not confirmed for <unconfirmed>: check the reviewers of the PR on GitHub` when `unconfirmed` is not empty, then `review not requested: <error>` for any other error; a record with `prClosed` shows no error text. Each question is `[q<n>](<url>)` and its state: `answered <answer.choice>`, `open`, or `unclear` (with its `note`). Titles, notes and question texts through `safeText()`; logins with no `@`; no clock time.
4. Create `apps/dashboard/features/sprints/po-review.test.mjs` with the unit tests for step 3. Run `node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/po-review.test.mjs`.
5. Create `apps/dashboard/features/sprints/po-review-sync.mjs` with `export function poReviewSync(ctx, { dir })` (imports `node:fs`, `node:path`, `./po-review.mjs`, `prsKnown` from `./sprint-issue.mjs`, `repoOf` from `../../core/groups.mjs`, `redact` from `../../core/watch.mjs`):
   - `loadReviews(group)`: `po-review.json`; missing (ENOENT) → `{}`; unreadable or not a JSON object → null (D4). `saveReviews(group, data)`: `ctx.fence()`, tmp file, rename. A save happens only when the data changed (compare the JSON text), so a "no PO" record is not written at each tick.
   - `recordsOf(group, name, data)` → the raw records whose `sprint` is `name` (sorted by key); `data` is an optional `loadReviews()` result, so a caller that needs several sprints reads the file once.
   - `reviewsOf(group, name, data)` → `[{ pull, url, requested, unconfirmed, error }]` of those records, with `error: null` for a record with `prClosed`; when the file is broken (null), `[{ pull: null, url: null, requested: [], unconfirmed: [], error: 'the record file cannot be read' }]`.
   - A merge helper `put(rec, patch)` sets the record fields and computes `done` (D5) and the `error` text: unconfirmed logins → the D4 text; else refused logins → `not requested from <login>: <reason>` (the first one, `and <n> more`); else the error of the patch, or null.
   - `async step(group, st, list)`: `data = loadReviews(group)`; null → log one line `po review <group>: the record file cannot be read` (once per text change) and return (D4). Return when `prsKnown()` is false for the group's projects (D6; the same arguments as the 3h-1 sync). Then:
     - (a) Each record with `posting` → its logins are merged into `unconfirmed`, removed from `todo`, no `posting` (D4); no gh call.
     - (b) Each record whose plan has a PR that the PR list says is `MERGED` or `CLOSED` → `prClosed: true`.
     - (c) `trusted = ctx.ledgerNow().loadQuestionSettings(group).trustedLogins` (sorted copy `tk`). The POST budget is `POST_MAX` per call, counted per POST. First each record with a `todo` list and no `prClosed` (D5: one POST per login, in order, while budget is left). Then each item of `readyPrs(ctx.groupProjects(group, st), list, repoOf)` whose record is missing or not `done`, while budget is left: skip it when `retryAfter` is in the future, or when the record has `trusted` equal to `tk` (D5). No trusted login → `error: NO_PO`, `trusted: tk` (no gh call). Else read `gh api repos/<repo>/pulls/<n> --jq PR_READ_JQ` in the project folder: `ok: false` → `error: 'cannot read PR #<n>: ' + redact(ctx.ghProblem(output))`, `retryAfter: now + RETRY_MS`, no `trusted`; `parsePrRead(out)` null → `error: 'cannot read PR #<n>: bad answer'`, `retryAfter`, no `trusted`; `state` not `open` → `prClosed: true`, no POST; `open` → `prClosed` removed. Else `reviewersFor()` (a record whose `trusted` differs from `tk` gets an empty `refused` first, so a change of the trusted logins tries every login again); `have` goes into `requested`; `send` empty and `have` empty (only the author is trusted) → `error: 'no PO is set: the only trusted login is the PR author'`, `trusted: tk`; `send` empty and `have` not empty → saved, no POST; else POST with `send`.
     - POST of a login list `L` (all of `send`, or one login of `todo`): save the record with `posting: { at: now, logins: L }` (the save fences; no `await` until the gh call), then `gh api -X POST repos/<repo>/pulls/<n>/requested_reviewers --input -` with `{ reviewers: L }`. Success → `L` into `requested`, `L` out of `todo`. Failure with `isRefusal(output)` (the raw output) and `L` has more than one login → `todo: L` (one POST per login follows, in this call while budget is left, else at the next tick). Failure with `isRefusal(output)` and one login → `refused[login] = redact(ctx.ghProblem(output))`, the login out of `todo`, `trusted: tk`. Any other failure → `L` into `unconfirmed` (D4: unclear, no retry), out of `todo`. Each outcome removes `posting` and is saved at once with `put()`; a record whose `requested` gets a login clears `trusted` and `retryAfter`.
   - Each save that changes `error` to a new non-null text adds one event `{ type: 'sprint-po-review', sprint, pull: key, error }` with `ctx.addEvents(ctx.groupChatProj(group), [event])` after the save; a record with `prClosed` adds no event. `fence()` throws `LOST_LOCK`; `step()` lets it go up and never throws for a gh failure.
6. Create `apps/dashboard/features/sprints/po-review-sync.test.mjs` with the unit tests for step 5 (stub `ctx`, throwaway folder). Run it with check-slot `one`.
7. In `apps/dashboard/features/sprints/sprint-issue.mjs` `sprintIssueBody()`: take an optional `reviewText` (default `''`) in its options and put it after the "Pull requests" section when it is not empty. In `issue-sync.mjs`, add the option `recordsOf` to `sprintIssueSync(ctx, { … })` with the default `() => []`; when it builds the body of a sprint, call `reviewSection(recordsOf(group, name), questions)` (import from `./po-review.mjs`) with the same filtered questions and pass the text as `reviewText`. Add the section cases to `sprint-issue.test.mjs` and one `recordsOf` case to `issue-sync.test.mjs`; the existing 3h-1 cases keep their exact text.
8. In `apps/dashboard/features/sprints/routes.mjs`: import `poReviewSync`, build `const reviews = poReviewSync(ctx, { dir: (g) => path.join(ctx.ledgerNow().LEDGER_DIR, g) })` before `sprintIssueSync`, and pass `recordsOf: (g, n) => reviews.recordsOf(g, n)` to it. In `sprintTick()`, before the issue sync, run `try { await reviews.step(group, st, sprintsOnce(group, cache)); } catch (e) { if (e === ctx.LOST_LOCK) throw e; console.log('po review ' + group + ': ' + redact(String(e.message || e))); }` when `st` is set. In `sprintsState()`, read `const rv = reviews.load(group)` once per call (add `load` = `loadReviews` to the returned object of step 5) and add `reviews: reviews.reviewsOf(group, s.name, rv)` to each item (`[]` for the `missing` entries). Update the head comment. In `routes-sprints.test.mjs`, read `po-review-sync.mjs` in the "SPRINTS_NEEDS is complete" test and the import test.
9. In `apps/dashboard/features/sprints/sprints.js` `sprintBoxHtml()`: after the deadline line, for each item of `s.reviews` with an `error`, add `<div class="bad">PO review: <a href="<url>" target="_blank" rel="noopener">#<n></a> <error></div>` (no link when `url` is null; escaped with `ctx.esc` / `ctx.escA`; the existing `bad` class, no new CSS). Add the cases to `dashboard-page-sprints-b.test.mjs`.
10. In `apps/dashboard/features/conductor/conductor.mjs` `eventLine()`: add `case 'sprint-po-review': t = p + ' sprint ' + val(x.sprint) + ': PO review of ' + val(x.pull) + ': ' + val(x.error); break;`. In the Sprints instruction text, add: `At a sprint PO review event, put the PR and the reason into your owner message.` Add the case to `conductor-pure-conductor.test.mjs`.
11. In `apps/dashboard/features/watcher/fake-gh.mjs`: add a branch for `api -X POST repos/<o>/<r>/pulls/<n>/requested_reviewers --input -` before the `pulls/<n>` GET branch: `fail-review-<n>` fails with the file's text; else read the stdin JSON, add its `reviewers` to `requested` in `pr-<n>.json` (made when missing; the other keys of the file stay), print `{}`. Add the file names to the comment block. In `watcher-helpers.mjs`, give `report(root, slug, status, extra = '')` an optional fourth argument that is added after the Status line (the existing callers do not change). A test writes the finished report with `report(root, slug, 'PR OPEN — <url>', '\n- **Mode**: pr\n\n## Timeline\n\n- 2026-12-12 10:00:00 — finish part 4: done (pushed abc1234, 0 needs you)\n')`. A test that sets the PR read keys merges `author`, `state` and `requested` into the `pr-7.json` that `setPrs()` wrote (read, add the keys, write), because other readers of the fake (`watcher-conditions.mjs`, `watcher-pr-update.mjs`) read the same file.
12. Create `apps/dashboard/features/sprints/watcher-po-review.test.mjs` with the watcher tests of the Tests section.
13. In `docs/plans-dashboard.md` "Sprints": add `### PO review handoff` after "The sprint issue" (3h-1) with the example of the Goal (steps 1 to 8), the "ready" rule (D1), the reviewers (D2), one request per PR (D3, D4), the errors and the event (D5), the issue section (D8), and that only a repo collaborator can get a review request; add `reviews` to the `GET /api/ledger` sprints field list; add the row `| sprint-po-review | sprint, pull, error (the PO review of a sprint PR was not requested) |` to the event table of "Waits for and the event watcher" after the `sprint-checkpoint-missed` row.
14. Add the release note with `/changelog-entry` as `changelog.d/20261212-po-review-handoff.yaml`.

## Tests

### Unit tests

In `po-review.test.mjs`:

- `readyPrs()`: one plan per case, only the first is ready: (a) active sprint, report finishDone, status `PR OPEN — url`, PR `OPEN`, not live → one item with key `example/acme-api#7`; (b) the same with `finishDone: false` → none; (c) `p.live` → none; (d) PR `MERGED` → none; (e) status `NEEDS DECISION — 1 questions` → none; (f) the sprint is `ended` or `proposed` → none; (g) a plan of no sprint → none; (h) a paused sprint → one item. Each case fails if its condition is dropped.
- `reviewersFor()`: `['ana-po','owner-bot']`, author `Owner-Bot` → send `['ana-po']`; requested `['ana-po']` → send `[]`, have `['ana-po']`; 12 trusted logins → 10 in total.
- `reviewSection()`: no records → `''`; one requested record and two questions of its plan (`answered` 1B, `open`) → the line has the PR link, `review requested from ana-po` with no `@`, `The decision sheet is in the PR body.`, `[q1](…) answered 1B`, `[q2](…) open`; a record with `error: NO_PO` → `review not requested: no PO is set…`; a record with `unconfirmed: ['ana-po']` → `review request not confirmed for ana-po: check the reviewers of the PR on GitHub`; a record with an error and `prClosed: true` → no error text; a title `ping @ana-po` gets the zero-width space; 35 records → 30 lines and `and 5 more`; the same input twice gives the same text.

In `po-review-sync.test.mjs` (stub `ctx`: `gh` records each call and answers from a table; `fence` throws `LOST_LOCK` when a flag is set):

- **Request once**: a ready PR, trusted `['ana-po']`, PR read `{ author: 'owner-bot', state: 'open', requested: [] }` → one POST with `{"reviewers":["ana-po"]}`; the record has `requested: ['ana-po']` and no `posting`; a second `step()` makes no gh call.
- **Already listed**: PR read gives `requested: ['ana-po']` → no POST, the record has `requested`.
- **Lost POST answer, PO already reviewed**: a record with `posting: { logins: ['ana-po'] }` and no `requested` (the state after a crash), and the PR read would give `requested: []` (the PO completed the review) → `step()` makes no gh call for it; the record has `unconfirmed: ['ana-po']`, `done: true` and the error `request not confirmed for ana-po: …`; one event; `reviewsOf()` gives `unconfirmed: ['ana-po']`. Fails when a pending mark is retried.
- **A 5xx or network failure counts as sent**: the POST answers `{ ok: false, output: 'HTTP 502: Bad Gateway' }` (GitHub may have taken it) → the record has `unconfirmed: ['ana-po']`, `done: true`, no `retryAfter`; a `step()` 20 minutes later (faked clock) makes no gh call.
- **Lock loss after the pending save**: the fence flag is set right after the `posting` save, before the POST → `step()` throws `LOST_LOCK` and makes no POST; the next `step()` (flag off) turns the mark into `unconfirmed` with no gh call, and the error says `not confirmed`.
- **The pending mark is saved before the POST**: the stub `gh` reads the record file when the POST comes → it holds `posting`. Fails when the save comes after the POST.
- **Broken record file**: `po-review.json` holds `{not json` → no gh call; `reviewsOf()` gives the error `the record file cannot be read`; a missing file gives a POST.
- **PR read fails or is bad**: the read answers `{ ok: false, output: 'HTTP 502' }` → no POST, `error` starts with `cannot read PR #7`, a `retryAfter`, one event; the read answers `{ ok: true, out: 'not json' }` or `{"author":null}` → no POST, `cannot read PR #7: bad answer`.
- **PR closed meanwhile**: the read gives `state: 'closed'` → no POST, `prClosed: true`, no event; `reviewsOf()` gives `error: null` for it.
- **No PO**: trusted `[]` → no gh call; the record has `error: NO_PO`; one `addEvents` call with type `sprint-po-review`; a second `step()` adds no second event and writes no file (the mtime does not change); then trusted `['ana-po']` → the POST happens and `error` is null.
- **Only the author is trusted** → no POST, the author error, `trusted` set; a second `step()` makes no PR read.
- **A closed PR opened again**: a record with `prClosed: true` whose PR read now gives `state: 'open'` → `prClosed` is removed and the POST happens.
- **GitHub refuses one login of two**: trusted `['ana-po', 'ext-po']`; the POST with both answers `HTTP 422: Reviews may only be requested from collaborators.`; the POST with `ana-po` alone succeeds and the one with `ext-po` fails with the same text → the record has `requested: ['ana-po']`, `refused` with `ext-po`, `todo: []`, `done: true` and `error: 'not requested from ext-po: …'`; one event.
- **The split goes on at the next tick**: 10 trusted logins, one of them refused; the first POST of all 10 gets a 422 → `todo` has 10 logins; the budget of 5 POSTs ends the call with 4 one-by-one POSTs done and `todo` of 6 saved; the next `step()` sends the rest → 9 in `requested`, 1 in `refused`, `done: true`; no login is posted twice (count the POST lines per login).
- **A crash between one-by-one POSTs**: a record with `requested: ['a1', 'a2']`, `todo: ['a3', 'a4']` and `posting: { logins: ['a3'] }` → `step()` gives `requested: ['a1', 'a2']` kept, `unconfirmed: ['a3']`, one POST for `a4` only.
- **All refused is not retried by time**: one login, the POST answers `HTTP 422 …` → the record has the error, `trusted: ['ana-po']`, no `retryAfter`, `done` false; a `step()` with a faked clock past 10 minutes makes no gh call; a change of the trusted logins → a new PR read and POST.
- **A failed PR read is retried after 10 minutes**: the read fails → `retryAfter` = now + 10 minutes; no call before it, a read after it.
- **Lock loss before the pending save**: the PR read answers, then the fence flag is set → `step()` throws `LOST_LOCK`, no POST, and the file has no `posting`.
- **Unknown PR lists**: one project's `prLists` entry has `error` → no gh call.
- **Cap**: 7 ready PRs → 5 POSTs in one `step()`, 2 in the next.

In `sprint-issue.test.mjs`: `sprintIssueBody()` with a `reviewText` gives it after "Pull requests" and a new hash; with no `reviewText` gives the 3h-1 text byte for byte.

In `issue-sync.test.mjs`: a `recordsOf` stub that gives one requested record → the created body has `### Ready for PO review`; with no `recordsOf` option → no such section.

In `routes-project-plans.test.mjs`: the `finishDone` cases of step 2.

In `dashboard-page-sprints-b.test.mjs`: a sprint with `reviews: [{ pull: 'example/acme-api#7', url, requested: [], unconfirmed: [], error: 'no PO is set…' }]` renders `PO review:` with the link and the escaped error; one with `unconfirmed: ['ana-po']` and the error `request not confirmed for ana-po: check the reviewers of the PR on GitHub` renders that text; a record with `requested` and no error renders nothing; `reviews: []` renders nothing.

In `conductor-pure-conductor.test.mjs`: `eventLine({ type: 'sprint-po-review', sprint: 'lang-demo', pull: 'example/acme-api#7', error: 'no PO is set' })` gives `… sprint lang-demo: PO review of example/acme-api#7: no PO is set`.

### End-to-end tests

The dashboard has no end-to-end harness ("Test (end to end)" is "not available yet"); the watcher tests take that place. In `watcher-po-review.test.mjs` (a group with one repo with a GitHub remote, an active sprint `s1` written with `writeSprint()`, a plan with `- **Sprint**: s1`, its open PR #7 in `list.json` with head `auto/<slug>`, the keys `author: "owner-bot"`, `state: "open"`, `requested: []` merged into `pr-7.json`, trusted logins saved through `POST` of the trusted-logins route or the `questions.json` file; each test waits with `settle()` for the PR list read and unregisters in a `finally`):

- **Request after finish**: the finished report written with `report()` and its extra text (step 11); tick → `calls.log` has one `-X POST repos/<o>/<r>/pulls/7/requested_reviewers` line; `pr-7.json` lists `ana-po`; `GET /api/ledger` gives `sprints[0].reviews[0].requested` `['ana-po']`; 2 more ticks → still one POST line. Fails without step 5.
- **Not ready before finish**: the same report with no `finish part 4: done` line → no POST after 3 ticks.
- **Sprint issue section**: with the 3h-1 sprint issue created, after the request the issue body (`issueData(repo, <n>)`) has `### Ready for PO review` and `review requested from ana-po`.
- **No PO shows**: no trusted login → no POST; the ledger item has the error; the group events have one `sprint-po-review` event; add the trusted login → after a tick the POST line exists and the error is gone.
- **GitHub refuses**: `fail-review-7` with `HTTP 422: Reviews may only be requested from collaborators.` → the ledger item shows the error; one event.

### Harness constraints

- The fake gh does not run jq: `pr-7.json` holds the exact shape that `PR_READ_JQ` gives. The real GitHub shape (`requested_reviewers[].login`, the 422 text for the author) is checked only by the owner's first real handoff (How to verify, manual part).
- The PO's GitHub notification cannot be observed; the POST line in `calls.log` is the proof.
- A lost watcher lock in the middle of the PR read cannot be timed in a server test; `po-review-sync.test.mjs` proves it with a stub `fence()`.

### AI output

None.

## Browser test

- Routes: the dashboard `/` → Plans → the checklist of a group with an active sprint (the sprint card).
- Siblings: the Sprint history fold of an ended sprint (`sprintHistoryHtml()`, unchanged: check it shows no review line), the Chats side view sprint list (`sprintBrief()`, unchanged).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for the sprint card.
- Account and data: a test dashboard started as `DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<throwaway folder> node apps/dashboard/server.mjs` with one made-up group, one repo with a fake GitHub remote, an active sprint `s1`, and a hand-written `po-review.json` with `example/acme-api#7` (`error: "no PO is set: add a trusted PO login to the group"`) and `example/acme-api#8` (`requested: ["ana-po"]`).
- What to compare: the old app on http://127.0.0.1:4899 shows no review line; the new code shows `PO review: #7 no PO is set…` in red with a link that opens PR #7 in a new tab, and nothing for #8; at 390 px the line wraps and the link stays tappable. Stop the test dashboard by its PID.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/po-review.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/po-review-sync.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/sprint-issue.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/issue-sync.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/watcher-sprint-issue.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/routes-sprints.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/plans/routes-project-plans.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/watcher-po-review.test.mjs
node .claude/scripts/check-slot.mjs full
grep -n "requested_reviewers" apps/dashboard/features/sprints/po-review-sync.mjs
grep -n "PO review handoff" docs/plans-dashboard.md
```

Manual, after the merge and `npm run restart` (owner): in a test group with an active sprint and a trusted PO login, let a "to PR" run of a sprint plan finish; check that the PO gets one review request, that the sprint issue shows "Ready for PO review", and that a second finish run on the same PR requests nothing.

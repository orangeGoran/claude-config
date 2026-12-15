> **Dropped by the owner (2026-12-15).** Not built: PR #325 was closed without merge, and #276 was closed as not planned. The Test line drawer already shows a red branch and its failed files.


# Plan: the culprit search and the follow-up ticket of a red branch suite

- **Base**: main
- **Parent**: `.plans/20261213-123700-batched-full-suite-parent.md`
- **Tickets**: orangegoran/claude-config#276
- **Sprint**: pipeline-diet-3b
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

When a branch suite turns red, the dashboard finds the merge that most likely broke each failed test file, writes one follow-up ticket in the project's repo, and sends one event to the project's event log (and so to the group's conductor). It reports only: it plans, fixes and launches nothing (parent decision 3A).

This is plan 4 of the parent plan. Plan 1 (`.plans/done/20261213-123701-branch-suite-runner.md`, #273) built the runner, the flaky check, the result per branch and the red and green notifications.

Example (made-up repo `example/acme-web`, base `main`, squash merges):

1. At 10:00 the run of `main` at `a1b2c3d` is green.
2. Between 10:10 and 10:50 three PRs merge: #40 (`b2c3d4e`), #41 (`c3d4e5f`, subject `Invoice filter (#41)`), #42 (`e4f5a6b`). The tip is `e4f5a6b`.
3. At 11:01 the run of `main` at `e4f5a6b` fails in `test/panel-narrow.test.mjs:35`; the file fails again alone, so `main` turns `red`.
4. The culprit search runs only that file at the first-parent commits between `a1b2c3d` and `e4f5a6b`, by halves (a bisect): `b2c3d4e` passes, then `c3d4e5f` fails. So the first failing merge is `c3d4e5f`, PR #41 (2 one-file runs).
5. The branch entry gets `culprit: [{ file: 'test/panel-narrow.test.mjs', sha: 'c3d4e5f…', pr: 41, title: 'Invoice filter (#41)' }]`. One notification: `acme-web · suite red` / `main` / `1 fail: test/panel-narrow.test.mjs:35 · likely PR #41`.
6. The dashboard creates `example/acme-web#52` "Suite red: acme-web main at e4f5a6b: test/panel-narrow.test.mjs" with the label `from-pipeline`.
7. `events.jsonl` of `acme-web` gets one `suite-red` event. The conductor of the group gets the line `11:20 acme-web suite red on main at e4f5a6b: test/panel-narrow.test.mjs:35 (likely PR #41); ticket example/acme-web#52 (report only: not planned)`, and its intro tells it to list such a line for the owner and plan nothing.
8. The 🧪 Test line drawer row of `main` shows `panel-narrow.test.mjs:35 · likely #41 · ticket #52` (links).
9. At 12:10 the fix merges and the run is green: one notification `suite green again` (plan 1) and one `suite-green` event: `12:25 acme-web suite green again on main at c7d8e9f (ticket example/acme-web#52)`. The ticket stays open; the owner closes it.

## Context

- Parent plan sections: Goal, Owner decisions (3A: the culprit search, the likely PR, the follow-up ticket; nothing planned or launched without the owner; the job shape), Plans → item 4, Open decisions (plan 4).
- Decisions taken for this plan: 3A (owner, 2026-12-13). The parent's open decision for plan 4 is decided under "Decisions taken for the owner": 3A says a red branch "is reported" and that the dashboard "writes a follow-up ticket", and that nothing is planned or launched without the owner. A report-only event and the text of that ticket follow from it; the rest are safe engineering choices of the planner (the lead chat rule: a safe engineering question takes the recommended option and is written down). The conductor's request asked for an owner question only when 3A does not decide it.
- Open decisions this plan does not take: None.
- Old data: the branch entries of plan 1 have no `green`, `culprit`, `ticket` or `pending` field. No fix-up is needed: a saved entry whose `result` is `green` or `flaky` has its green sha in `tip`, so the first run of this plan reads it from there (step 3), and `recover()` keeps it (step 3). A red entry of plan 1 has no `ticket`; the catch-up (step 8) acts only on a `ticket` with the state `todo` or `creating` or a non-empty `pending`, so an old red entry gets no late ticket and no late event.
- The ticket repo: `proj.issuesUrl` is made from the `origin` remote of the project (`issuesUrlFor()` in `routes/registry.mjs`: `https://github.com/<owner>/<repo>/issues/`, or empty when origin is not on github.com), and `repoOf()` of `core/groups.mjs` reads `<owner>/<repo>` back from it. So the ticket goes to the repo of origin, and no origin on github.com gives no ticket.

## Decisions taken for the owner

- **The conductor gets an event: yes, report only.** One `suite-red` event per turn to red and one `suite-green` event per turn back to green, through `addEvents(proj, …)` (the project's `events.jsonl`, and the queue of the group's conductor when it is on). The line ends with `(report only: not planned)`, and one new sentence of the conductor intro (`introText()`) says that such a line goes into the owner message as not planned, with no plan request, push or launch. Reason: 3A says report and plan nothing; today the intro tells the conductor to send a plan request for a ticket that an event names.
- **The ticket text.** Title `Suite red: <project> <branch> at <sha7>: <first failed file>` (at most 200 characters). Body: the branch and tip, one line per failed file with its line and its likely PR (or the reason why none is known), the flaky files, the counts, the sentence `The dashboard reports this only: it plans, fixes and launches nothing. The owner decides.`, and the marker line `<!-- from-pipeline suite-red project=<project> branch=<branch> tip=<sha> -->`. No local paths and no raw test output (the repo can be public). Reason: the same shape as the run tickets of `phase-ship-finish.md` item 7.5 (label, marker line, redaction).
- **Label `from-pipeline` only, not `needs-triage`.** Reason: the repo is known (the project's own); `needs-triage` would send the `triage-ticket` notification "A run could not tell which repo has the defect", which is wrong here.
- **One ticket per turn to red, not per red tip.** A red run that follows a red run (`noteChange()` gives null) runs no culprit search and writes no ticket. Reason: the suite runs about once per hour; a ticket per tip would write one ticket per hour while `main` stays red. Known limit: a new failed file at a later red tip is in the drawer, not in the ticket.
- **The search is a bisect over the first-parent commits since the last green tip**, per failed file, at most 3 files (`CULPRIT_FILES_MAX`), at most 2 hours in total (`CULPRIT_MS`). Reason: one merge on `main` is one first-parent commit (merge or squash); a bisect needs about log2(n) one-file runs; the flaky check already ran the file twice. Known limit: a failure that comes, goes and comes back between the green and the red tip can make the bisect name a later merge; the docs say so.
- **A test file that does not exist at a commit counts as a pass there.** Reason: a new test file that fails from its first commit points to that commit or a later one. Known limit: a renamed test file names the rename commit; the docs say so.
- **The culprit search runs inside the job, before the result write.** The notification, the ticket and the event come after the search. Reason: one result write keeps the restart recovery of plan 1 (a restart during the search saves `stopped`, and the tip is due again once `DASH_SUITE_MS` has passed since the job start, which can be at once after a long job); a one-file run takes minutes. Size: `branch-suite.mjs` has 579 lines (`wc -l`); the new code there (checkoutAt, greenOf, reportJob, catchUp, the view fields, about 120 lines) keeps it under about 800, and the search and the ticket live in `culprit.mjs`.
- **The ticket and the event survive a restart.** The result write saves `ticket: { tip, state: 'todo' }` and appends the event of the turn to the list `pending` (a snapshot of the event with its own tip, so a later result does not change it); the ticket work and the events run as their own small job (`report`), now and on each later tick until they are done. Each side effect waits for a state write that succeeded: no `gh issue create` before the `creating` record is written, and no `addEvents()` before the event is removed from `pending`. So the event is sent at most once, as all watcher events are, and a lost watcher lock or a failed write stops the side effect. Reason: a restart between the result write and the event would else lose both for good, because a later red run is not a turn to red.
- **A turn to green before the red ticket is written cancels that ticket.** A `todo` ticket becomes `failed` with `green again before the ticket was written`; a `creating` ticket keeps its one search. The red event still goes before the green one. Reason: a "Suite red" ticket for a branch that is green again is noise. Known limit: a new turn to red while the old ticket is still `creating` replaces the old record; the old search does not run.
- **The 2-hour limit is approximate.** It is checked before each bisect step; one step (checkout, install and a one-file run of at most 1 hour) can pass it. The docs say so.
- **No Test (one file) command → no culprit search**, with the reason `no Test (one file) command: no culprit search` (plan 1 already gives `red` with no flaky check then).
- **The ticket is created also for a muted project.** Reason: mute stops notifications; the ticket is the record of 3A.
- **No GitHub origin → no ticket**, and the entry says `ticket: no GitHub repo`. The event still goes.

## Hard rules

- **Restart after dashboard changes.** The plan changes `features/` and the page. The run report lists `npm run restart` under Open items (a pipeline run in a worktree does not restart).
- **No npm dependencies.** Only Node built-ins. No package.
- **Public repo: no private data.** Tests and docs use `example/acme-web`, `example-org`, `acme-web`, made-up shas and PR numbers. Each value of the ticket title and body goes through `noPaths(redact(value))` (step 1): `redact()` removes secrets, and `noPaths()` changes the home folder and `/Users/<name>/` or `/home/<name>/` prefixes to `~`. The ticket holds no raw test output.
- **Global rules affect every project.** Not touched: no change to the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name.** The one-file runs use the runner of plan 1 (SIGTERM, then SIGKILL to the group, by PID). Tests stop their servers with the helpers of plan 1.
- **Tests for logic changes.** New unit tests in `culprit.test.mjs` and `branch-suite-culprit.test.mjs` (both in `apps/dashboard/features/test-line/`); new cases in `watcher-branch-suite.test.mjs`, `routes-test-line.test.mjs`, `dashboard-test-line.test.mjs` and `conductor-pure-conductor.test.mjs`.
- **Docs: current state only.** `docs/plans-dashboard.md` gets two bullets in "Branch suites", two rows of the event table and one line in "The conductor", in ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/suite` | GET | unchanged (loopback, same-origin, `crossSiteReason()`); the rows get the fields `culprit`, `culpritReason` and `ticket` |

## Contracts

- `GET /api/suite` rows get `culprit` (`[{ file, sha, pr, title, url } | { file, reason }]` or `[]`), `culpritReason` (a text for the whole search, or null) and `ticket` (`{ state, url, ref, error }` or null). `url` of a culprit is `https://github.com/<repo>/pull/<pr>` when the project has a GitHub repo and a PR number, else null. The three fields are filled only while the entry's `noted` is `red` (the red turn); else they are `[]`, null and null.
- The branch entry of `~/.claude/pipeline-dashboard/suite/<project>.json` gets `green` (the sha of the last green or flaky run, or null), `culprit`, `culpritReason`, `ticket` and `pending`. `ticket` is `{ tip, state }` with `state`:
  - `todo` — written by the result write of a turn to red; nothing tried yet.
  - `creating` — `{ tip, state, at }`, written right before `gh issue create`; also kept, with `error`, when the create failed and an issue can still exist.
  - `made` — `{ tip, state, url, ref }`.
  - `failed` — `{ tip, state, error }`: no issue was made, or the result stays unknown after one search; nothing more is tried.
  `pending` is the list of the events that wait to be sent, oldest first: each item is the `suiteEvent()` object of its turn, made at the result write (its own `tip`, `failed`, `culprit`, `reason`); the `ticket` ref is filled in when it is sent. Missing or empty: nothing waits.
- The saved `running` gets `phaseAt` (the time its `phase` last changed, and the time of each culprit checkout); `setupFresh()` reads it.
- New event types in `events.jsonl` (docs/plans-dashboard.md, the event table): `suite-red` with `branch`, `tip`, `failed` (`[{ file, line }]`, at most 5), `culprit` (the list above, without `url`), `ticket` (the ref or null), `reason`; `suite-green` with `branch`, `tip`, `ticket` (the ref of the red turn, or null).
- `eventLine()` of `features/conductor/conductor.mjs` gets the two cases; `introText()` gets one sentence.
- Consumers: the drawer, the conductor (through `eventLine()` and `introText()`), `GET /api/events`, and the tests in this plan.

## Reference implementation

- Closest existing pattern: the runner of plan 1, `apps/dashboard/features/test-line/branch-suite.mjs` (`runJob()`, `suiteIn()`, `child()`, `installIn()`, `ensureSuiteTree()`, `tell()`, `recover()`, `startJob()`), with its pure helpers in `branch-suite-core.mjs` and its fake-context harness in `branch-suite.test.mjs` (`setup()`). The ticket create: `askPo()` of `apps/dashboard/features/conductor/ask-po.mjs` (a record before the create, `gh(proj, ['issue', 'create', …])`, `!c.ok` → `ghProblem(c.output)`, the last output line checked against the issue URL pattern, else `gh gave no issue URL`) and the run tickets of `.claude/skills/skill-auto-pipeline/phase-ship-finish.md` item 7.5 (`gh label create from-pipeline … --color 5319E7`, the marker line, the recovery read of `repos/<repo>/issues?labels=from-pipeline`). The group event: `tell()` of `apps/dashboard/features/sprints/sprint-merge.mjs` (`ctx.addEvents(…)` after the state write) and the `sprint-merge-conflict` case of `eventLine()`.
- Files read end to end: `features/test-line/branch-suite.mjs`, `features/test-line/branch-suite-core.mjs`, `features/test-line/routes.mjs` (needs and signature), `features/test-line/drawer.js` (`failHtml()`, `suiteHtml()`), `features/test-line/branch-suite.test.mjs` (`setup()`, `by()`, `red()`), `features/test-line/routes-test-line.test.mjs` (the needs checks), `features/test-line/watcher-branch-suite.test.mjs` (the red case), `features/conductor/ask-po.mjs` (the create loop), `features/sprints/sprint-merge.mjs` (`tell()`), `features/watcher/watcher-notify.mjs` (`addEvents()`), `features/conductor/conductor.mjs` (`eventLine()`, `conductorSkips()`, `introText()`), `core/groups.mjs` (`repoOf()`, `triageEvents()`, `MEMBER_ASSOCIATIONS`), `core/watch.mjs` (`redact()`), `routes/gh-lists.mjs` (`gh()`, `ghProblem()`), `routes/registry.mjs` (`issuesUrlFor()`).
- Mirror:
  - `suiteIn()` (the flaky check loop over `fails`) → `culpritSearch()` in `features/test-line/culprit.mjs` (one bisect per failed file over the same `child()` runner)
  - the checkout tail of `ensureSuiteTree()` (`checkout -q -f --detach`, then `submodules()`) → `checkoutAt(wt, sha, out, child)` in `branch-suite.mjs`, used by both
  - `askPo()` create loop → `suiteTicket()` in `culprit.mjs`
  - the recovery read of `phase-ship-finish.md` 7.5.1 → `findTicket()` in `culprit.mjs`, with the author check of `MEMBER_ASSOCIATIONS`
  - `tell(group, events)` of `sprint-merge.mjs` → `reportJob()` in `branch-suite.mjs` (`ctx.addEvents(proj, [event])` after the state write)
  - `recover()` of `branch-suite.mjs` (a tick step before any start) → `catchUp()` (the unfinished ticket and event work, run as a `report` job)
  - the `sprint-merge-conflict` case of `eventLine()` → the `suite-red` and `suite-green` cases
- Deviations:
  - The event goes to the project (`addEvents(proj, …)`), not to `groupChatProj(group)` — a project with no group has branch suites too, and `addEvents()` queues the line for the group's conductor by `proj.group`.
  - A failed `gh label create` does not stop the create (phase-ship-finish 7.5.3 stops on an error other than "already exists") — the dashboard reads exit codes, not gh's message text (`apps/dashboard/AGENTS.md`, "A git check reads exit codes"); a missing label then makes `issue create` fail, and that failure is recorded.
  - The ticket search reads at most 100 `from-pipeline` issues and creates nothing when a create was tried and no marker is found — the same rule as `askPo()` (`the create result is not known`): a second ticket is worse than none.

## Affected files

- `apps/dashboard/features/test-line/culprit-core.mjs` — new: the pure helpers: bisect step, PR number of a subject, path scrub, ticket title and body, marker, event objects
- `apps/dashboard/features/test-line/culprit.mjs` — new: culpritSearch (the bisect per file), prOf (the PR of a commit), findTicket and suiteTicket (the follow-up ticket)
- `apps/dashboard/features/test-line/culprit.test.mjs` — new: unit tests of the pure helpers and of culpritSearch and suiteTicket with fakes
- `apps/dashboard/features/test-line/branch-suite-helpers.mjs` — new: the fake-context harness moved out of branch-suite.test.mjs (setup, red, by, main), with gh, ghProblem, addEvents and repoOf fakes and git history answers
- `apps/dashboard/features/test-line/branch-suite-culprit.test.mjs` — new: the runner cases of the culprit search, the ticket, the event, the catch-up and the green field
- `apps/dashboard/features/test-line/branch-suite-core.mjs` — modified: CHECK_SLOT and ONE_MS move here (exported), so culprit.mjs needs no import of branch-suite.mjs
- `apps/dashboard/features/test-line/branch-suite.mjs` — modified: checkoutAt, the green field, the culprit search in runJob, reportJob and catchUp, setupFresh covers the culprit phase, recover keeps green, the new fields in view
- `apps/dashboard/features/test-line/branch-suite.test.mjs` — modified: imports the harness from branch-suite-helpers.mjs
- `apps/dashboard/features/test-line/routes.mjs` — modified: gh, ghProblem, addEvents and repoOf in TEST_LINE_NEEDS; the doc comment names the new row fields
- `apps/dashboard/features/test-line/routes-test-line.test.mjs` — modified: the fake context and the needs list check get the four new keys
- `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs` — modified: the red case checks the culprit commit, no ticket (no GitHub origin) and one suite-red event
- `apps/dashboard/features/test-line/drawer.js` — modified: the likely PR per file and the ticket link or state in the Failed or reason cell
- `apps/dashboard/features/test-line/dashboard-test-line.test.mjs` — modified: the cell shows the likely PR and the ticket
- `apps/dashboard/features/conductor/conductor.mjs` — modified: two cases in eventLine, one sentence in introText
- `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs` — modified: the two event lines, the intro sentence and the intro budget (+200)
- `docs/plans-dashboard.md` — modified: the culprit and ticket bullets in Branch suites, two rows of the event table, one line in The conductor
- `docs/roadmap.md` — modified: the Batched full suite line gets the current state of the parent list
- `changelog.d/20261213-suite-culprit-ticket.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| pure helpers (bisectNext, prOfSubject, noPaths, ticketTitle, ticketBody, markerOf, suiteEvent) | `features/test-line/culprit-core.mjs` | named exports | `features/test-line/culprit.mjs`, `branch-suite.mjs`, `culprit.test.mjs` | none |
| `CHECK_SLOT`, `ONE_MS` | `features/test-line/branch-suite-core.mjs` (moved from `branch-suite.mjs`) | named exports | `branch-suite.mjs`, `culprit.mjs` | none |
| `culpritSearch`, `suiteTicket`, `findTicket` | `features/test-line/culprit.mjs` | named exports | `features/test-line/branch-suite.mjs` (same feature folder; `culprit.mjs` does not import `branch-suite.mjs`, so there is no cycle) | none |
| `gh`, `ghProblem`, `addEvents`, `repoOf` | `server.mjs` `CTX` (all four exist today) | `CTX` | `features/test-line/routes.mjs` → `branchSuite(ctx)` | `TEST_LINE_NEEDS` (the server does not start when a key is missing) |
| the harness | `features/test-line/branch-suite-helpers.mjs` | named exports | `branch-suite.test.mjs`, `branch-suite-culprit.test.mjs` | none (not a `*.test.mjs` file, so `npm test` does not run it alone) |
| `MEMBER_ASSOCIATIONS`, `redact` | `core/groups.mjs`, `core/watch.mjs` (exist) | named exports | `features/test-line/culprit.mjs`, `culprit-core.mjs` (a feature imports core: allowed) | none |

No new route, no new feature entry, no new watcher step: `catchUp()` runs inside `suiteTick()`.

## Breaking changes

- `TEST_LINE_NEEDS` gets `gh`, `ghProblem`, `addEvents` and `repoOf`. Consumers: the server CTX (has all four); `features/index.mjs` (checks the needs); `routes-test-line.test.mjs` and the harness (their fake contexts get the keys in this change).
- `CHECK_SLOT` and `ONE_MS` move from `branch-suite.mjs` (private) to `branch-suite-core.mjs` (exported). Consumers: only `branch-suite.mjs`.
- `GET /api/suite` rows get three fields. Consumer: the drawer (this change). Additive.
- The branch entry gets five fields, and the saved `running` gets `phaseAt`. Consumer: only `branch-suite.mjs`. Additive; old entries read as before.
- `introText()` gets one sentence. Consumers: the conductor chat and `conductor-pure-conductor.test.mjs`.
- None else.

## Steps

1. Create `apps/dashboard/features/test-line/culprit-core.mjs` with pure functions and doc comments:
   - `bisectNext(lo, hi)` → the middle index `Math.floor((lo + hi) / 2)`, or null when `hi - lo <= 1` (done: `hi` is the first failing index). Index 0 is the green tip (passes), index n the red tip (fails).
   - `prOfSubject(subject)` → the PR number of `Merge pull request #<n> from …` or of a subject that ends with `(#<n>)`, else null.
   - `noPaths(text, home)` → `text` with each `home` (default `os.homedir()`) and each `/Users/<name>/` or `/home/<name>/` prefix as `~/`.
   - `ticketTitle(project, branch, tip, failed)` → `Suite red: <project> <branch> at <tip 7>: <first file>` (no file → `the suite failed`), each value through `noPaths(redact(…))`, cut to 200 characters.
   - `markerOf(project, branch, tip)` → `<!-- from-pipeline suite-red project=<project> branch=<branch> tip=<tip> -->`.
   - `ticketBody({ project, branch, tip, failed, flaky, counts, culprit, culpritReason, reason })` → the body of "Decisions taken for the owner" (one line per failed file: `` - `<file>:<line>` — likely PR #<pr> (<sha 7>: <title>) `` or `` — likely PR: unknown (<reason>) ``). Each value goes through `noPaths(redact(value))` on its own; the assembled body never goes through `redact()` (its 500-character cut would drop the marker). The body ends with `markerOf(…)`.
   - `suiteEvent(change, branch, entry)` → `{ type: 'suite-red', branch, tip, failed: <first 5>, culprit: <without url>, ticket: <ref or null>, reason }` or `{ type: 'suite-green', branch, tip, ticket }`; null for any other `change`.
2. In `apps/dashboard/features/test-line/branch-suite-core.mjs`, add the exported constants `CHECK_SLOT` (`.claude/scripts/check-slot.mjs`) and `ONE_MS` (1 hour), and in `branch-suite.mjs` import them in place of its private ones.
3. In `apps/dashboard/features/test-line/branch-suite.mjs`:
   - Move the checkout tail of `ensureSuiteTree()` (`checkout -q -f --detach <sha>` and `submodules()`; the fetch stays there) into `checkoutAt(wt, sha, out, child)` that gives a `stopped` result or null, and call it from `ensureSuiteTree()`.
   - Add `greenOf(old)` → `old.green ?? ((old.result === 'green' || old.result === 'flaky') ? old.tip ?? null : null)`. In the final `updateState` of `runJob()`, write `green`: `sha` when `r.result` is `green` or `flaky`, else `greenOf(old)`. In `recover()`, write `green: greenOf(old)` too, so a plan-1 entry keeps its green tip when it becomes `stopped`.
   - Each phase write of `child()` and of the culprit phase also writes `phaseAt: now()` into `running`. `setupFresh(r)` gives true for the phase `setup` or `culprit` when `now() - (r.phaseAt ?? r.startedAt) < SETUP_GRACE_MS` (a checkout through `gitIn` has no PID record; the culprit phase starts long after the job start, so the job start alone would not protect it).
4. Create `apps/dashboard/features/test-line/culprit.mjs` with `culpritSearch({ ctx, proj, repo, branch, wt, child, checkout, install, green, tip, failed, flakyOut, now })` (doc comment with the example of the Goal). The caller binds `checkout(sha)` to `checkoutAt(wt, sha, out, child)` and `install(wt)` to `installIn()`, so `culprit.mjs` does not import `branch-suite.mjs`. Rules:
   - No `green` → `{ culprit: [], culpritReason: 'no green run of <branch> before this one' }`, no run.
   - `green === tip` → reason `the red tip is the last green tip <green 7>: no merge to search`, no run.
   - `gitRaw(wt, ['rev-list', '--first-parent', '--reverse', green + '..' + tip])` → the list `C1…Cn` (`Cn` = tip); a failed read or an empty list → reason `cannot read the merges since <green 7>`. Then `gitRaw(wt, ['rev-parse', C1 + '^1'])` must give `green` (the green tip is on the first-parent line of the tip); else reason `the last green tip <green 7> is not on the first-parent line of <branch>`, no run.
   - n = 1 → the culprit is `C1` with no one-file run.
   - For each of the first `CULPRIT_FILES_MAX` (3) files of `failed`: `lo = 0`, `hi = n`; while `bisectNext(lo, hi)` gives `mid`: stop all files with reason `the culprit search took more than 2 hours` when `now() - start > CULPRIT_MS`; `checkout(C[mid])` (a stopped result ends the file with its reason); `install(wt)` (a stopped result ends the file); then: the file does not exist in `wt` → `lo = mid`; a missing `CHECK_SLOT` in `wt` → the file ends with `no check-slot.mjs at <sha 7>`; else `child('culprit', process.execPath, [CHECK_SLOT, 'one', file], wt, flakyOut(i), ONE_MS)`: exit 0 → `lo = mid`; exit 1 → `hi = mid`; a timeout or another code → the file ends with `the run of <file> at <sha 7> timed out` or `… ended with exit <code>`. At the end the culprit of the file is `C[hi]`: `{ file, sha, pr: await prOf(ctx, proj, repo, sha, subject), title }`, where `subject` comes from `gitRaw(wt, ['log', '-1', '--format=%s', sha])` and `title` is the subject through `noPaths(redact(…))`, cut to 120 characters. The files after the third get `{ file, reason: 'not searched (only the first 3 files are)' }`.
   - `prOf(ctx, proj, repo, sha, subject)`: `prOfSubject(subject)`, else, with a `repo`, `ctx.gh(proj, ['api', 'repos/' + repo + '/commits/' + sha + '/pulls', '--jq', '.[0].number'])` → a whole number or null; a failed call gives null.
   - It gives `{ culprit, culpritReason }`. It never rejects (a catch gives `culpritReason: 'the culprit search stopped with an error: see the dashboard log'`).
5. In `culprit.mjs`, add `findTicket(ctx, proj, repo, marker)`: `ctx.gh(proj, ['api', 'repos/' + repo + '/issues', '-X', 'GET', '-f', 'labels=from-pipeline', '-f', 'state=all', '-f', 'sort=created', '-f', 'direction=desc', '-f', 'per_page=100', '--jq', '[.[] | {url: .html_url, body, association: .author_association}]'])` → `{ ok: true, url }` for the first row whose `association` is in `MEMBER_ASSOCIATIONS`, whose body has the exact marker line and whose `url` matches `^https://github\.com/[^/\s]+/[^/\s]+/issues/\d+$`; `{ ok: true, url: null }` with no such row; `{ ok: false }` on a failed call or bad JSON. Then `suiteTicket(ctx, proj, branch, entry, save)` → the new `ticket` value:
   - `repo = ctx.repoOf(proj.issuesUrl)`; none → `{ tip, state: 'failed', error: 'no GitHub repo' }`, no `gh` call.
   - `state` `creating` (a create was tried) → `findTicket()`: a URL → `{ tip, state: 'made', url, ref }`; no URL or a failed read → `{ tip, state: 'failed', error: 'the create result is not known: look for the marker <marker> on <repo> (only the newest 100 from-pipeline issues were read)' }`, and no create.
   - `state` `todo` → `save({ tip, state: 'creating', at })` first (the record; `save` gives the boolean of `updateState()`: false → stop, give the entry's `ticket` as it is, and call no `gh`), then `ctx.gh(proj, ['label', 'create', 'from-pipeline', '--repo', repo, '--color', '5319E7', '--description', 'Opened by a pipeline run'])` (its result is not read: see Deviations), then `ctx.gh(proj, ['issue', 'create', '--repo', repo, '--title', ticketTitle(…), '--label', 'from-pipeline', '--body', ticketBody(…)])`, mirrored from `askPo()`:
     - `!c.ok` and `ctx.ghProblem(c.output)` is `gh is not installed` or `gh is not logged in` → `{ tip, state: 'failed', error: <that text> }` (surely no request).
     - `!c.ok` otherwise (for example the 30-second timeout of `gh()`, after which an issue can exist) → `{ tip, state: 'creating', at, error: 'the create failed: ' + noPaths(redact(ctx.ghProblem(c.output))) }`; the next catch-up searches once.
     - `c.ok` and the last output line matches `^https://github\.com/[^/\s]+/[^/\s]+/issues/(\d+)$` → `{ tip, state: 'made', url, ref: repo + '#' + n }`; `c.ok` with no such line → `{ tip, state: 'creating', at, error: 'gh gave no issue URL' }`.
   - Any other state → the entry's `ticket` as it is.
6. In `branch-suite.mjs` `runJob()`: after `suiteIn()`, when `r.result === 'red'`, `r.failed.length > 0`, `noteChange(prev.noted, 'red') === 'red'` and `stack.commands.testScoped` of the worktree is not empty (else `culpritReason: 'no Test (one file) command: no culprit search'`), set the running phase `culprit` and run `culpritSearch()` with `proj`, `repo = ctx.repoOf(proj.issuesUrl)`, `branch`, `checkout = async (s) => { await updateState(project, (st) => { if (st.running) st.running.phaseAt = now(); }); return checkoutAt(wt, s, out, child); }`, `install = async (w) => { const i = await installIn(w, false, { installKey: key }, out, child); if (i.key) key = i.key; return i.stopped || null; }` (so the final write saves the key of the last checkout), `green = greenOf(prev)`, `flakyOut = (i) => flakyOutOf(project, branch, 100 + i)` and `now`. The final write then sets, by case:
   - a turn to red (`change === 'red'`): `culprit` and `culpritReason` of the search (a red with no failed file: `[]` and `r.reason`), `ticket: { tip: sha, state: 'todo' }`, and appends `suiteEvent('red', branch, <the new entry>)` to `pending`;
   - a turn to green (`change === 'green'`): `culprit: []`, `culpritReason: null`; a `todo` ticket becomes `{ tip, state: 'failed', error: 'green again before the ticket was written' }`, any other `ticket` stays (the green event names it); appends `suiteEvent('green', branch, <the new entry>)` to `pending`;
   - a red with no change: the old `culprit`, `culpritReason`, `ticket` and `pending`;
   - `green` or `flaky` with no change: `culprit: []`, `culpritReason: null`; `ticket` and `pending` stay;
   - `stopped` or `skipped`: all four stay.
   `pending` is never cleared by a result write, so a later result keeps the events that wait.
7. In `branch-suite.mjs`, add `reportJob(project, branch)` (never rejects; each step in its own try/catch, an error logged with `redact()`):
   - It reads the saved entry. When `ticket.state` is `todo` or `creating`, it runs `suiteTicket()` with `save = (t) => updateState(project, (s) => { if (s.branches[branch]) s.branches[branch].ticket = t; })`, then saves the result the same way.
   - Then, for the first item of `pending`, in order: a `suite-red` item whose `tip` is the `ticket.tip` and whose ticket is `todo` or `creating` waits (the loop ends; the next tick tries again). Else the item gets `ticket`: the `ref` of a `made` ticket of the same `tip` (red) or of the newest `made` ticket (green), else null. It removes the item from `pending` with `updateState()` first; only when that write gives true does it call `ctx.addEvents(proj, [item])`. So each event goes at most once: a crash or a lost lock can lose it, never repeat it. The next item follows the same way.
   - In `runJob()`, after the final write and `tell()`, when `change` is `red` or `green`, run `reportJob()` (awaited, inside the same job). The red notification of `tell()` adds `· likely PR #<pr>` of the first file with a culprit (it reads `entry.culprit`, so it comes after the search).
8. In `branch-suite.mjs`, add `catchUp(projects)` to `suiteTick()`: `recover()` runs first; when it blocks, nothing more runs this tick (a leftover job still owns its worktree and state). Else `catchUp()` runs before the `off()` check (so it runs also with `DASH_BRANCH_SUITE=0`, as `recover()` does). It looks only at the pipeline projects of the tick (`pipes`): for the first branch whose entry has `ticket.state` `todo` or `creating`, or a non-empty `pending`, it checks `job` and `holdsLock()` again and claims the job slot with no await between, as `start()` does (`{ project, branch, sha: null, why: 'report' }`, body `reportJob(project, branch)`), and the tick returns (one report job per tick; a due full suite waits for the next tick). A failed state write keeps the entry as it was, so at most one `gh` read per tick follows from it. A `report` job writes no `running` entry.
9. In `branch-suite.mjs`, a job with `why: 'report'` does not count as a run of its branch: `view()` sets `running` only for a job whose `why` is not `report`, and `runNow()` treats a report job as a job of another branch (no waiting request → `202 queued`, so the run starts when the report job ends; a waiting request → `409`). In `view()`, add `culprit` (each item with `url` = `https://github.com/<repo>/pull/<pr>` when `ctx.repoOf(p.issuesUrl)` and `pr` exist, else null), `culpritReason` and `ticket` (`{ state, url, ref, error }`) to each row, only while `noted === 'red'`; else `[]`, null and null.
10. In `apps/dashboard/features/test-line/routes.mjs`, add `gh`, `ghProblem`, `addEvents` and `repoOf` to `TEST_LINE_NEEDS`, and name the three row fields in the doc comment of `GET /api/suite`.
11. In `apps/dashboard/features/test-line/drawer.js` `failHtml()`: after each failed file with a culprit, ` · likely <a href="<url>" target="_blank" rel="noopener">#<pr></a>` (no `url` → `likely #<pr>`, no `pr` → `likely <sha 7>`); a file with a `reason` gets nothing in the cell, and `culpritReason` goes into the reason part; `ticket.state` `made` adds ` · <a …>ticket #<n></a>`; `failed` adds `ticket: <error>`; `todo` or `creating` adds `ticket: being written`. All texts through `esc()` and `attr()`. A green, flaky, stopped or skipped row shows no culprit and no ticket (the fields are empty there, step 9).
12. In `apps/dashboard/features/conductor/conductor.mjs`: `eventLine()` gets `suite-red`: `<p> suite red on <branch> at <tip 7>: <file>:<line>, … (likely PR #<pr>)` + `; ticket <ref>` when there is one + ` (report only: not planned)`, and `suite-green`: `<p> suite green again on <branch> at <tip 7>` + ` (ticket <ref>)` when there is one; each value through `val()`. `introText()` gets the sentence `A suite red or suite green line is a report: put it into your owner message as not planned, and never send a plan request, push or launch for it or for its ticket.` right after the sentence that starts `A lead-reply or run event can name tickets created.`; update its doc comment, and raise the intro budget of `conductor-pure-conductor.test.mjs` (`big.length < 15750`) by 200 with one comment line that names this plan.
13. Move `setup()`, `red()`, `by()`, `main()`, `readOrEmpty()`, `it()`, `until()`, `gate()` and the constants they use (`T0`, `MIN`, `A`, `B`, `C`, `GREEN_OUT`, `FILES`, `BOOT`, `ok`, `bad`, `DIRS` with its cleanup) from `apps/dashboard/features/test-line/branch-suite.test.mjs` into `apps/dashboard/features/test-line/branch-suite-helpers.mjs` (named exports), and import them in `branch-suite.test.mjs`. Add to the fake context: `gh(proj, args)` (records each call in `calls.gh`; the answer from an option `gh`; the default answer is `{ ok: true, out: '' }` for `label create` and `{ ok: true, out: 'https://github.com/example/acme-web/issues/52\n' }` for `issue create`, so the existing red cases of `branch-suite.test.mjs` pass with the ticket path), `ghProblem` (the rule of `routes/gh-lists.mjs`), `addEvents(proj, list)` (records in `calls.events`; an option makes it throw), an option that makes `holdsLock()` give false from the Nth state write on, `repoOf` (the real one of `core/groups.mjs`), and `issuesUrl: 'https://github.com/example/acme-web/issues/'` (with the end `/` that `repoOf()` needs) on the project; an option `group: null` gives a project with no group. Add the fake git answers for `rev-list --first-parent`, `rev-parse <sha>^1` and `log -1 --format=%s` (option `history`: the list of `{ sha, subject }` after the green tip), and an option that makes the made worktree miss a test file at a given commit.
14. Update `docs/plans-dashboard.md`: in "Branch suites", after "The flaky check", two bullets: "The culprit search" (the example of the Goal, the 3-file limit and the approximate 2-hour limit, the empty and not-first-parent cases, the two known limits: a failure that comes and goes, a renamed test file) and "The follow-up ticket and the event" (one ticket per turn to red, the label, the marker, no GitHub origin, the drawer states, the restart catch-up); add the `suite-red` and `suite-green` rows to the event table; in "The conductor", one line: a suite line is a report, listed as not planned. In `docs/roadmap.md`, write the "Batched full suite" line from the current item list of the parent plan (each written, merged or not-written item as the parent says at the time of the run).
15. Add `changelog.d/20261213-suite-culprit-ticket.yaml` with `/changelog-entry`.

## Tests

### Unit tests

In `apps/dashboard/features/test-line/culprit.test.mjs`:

- `bisectNext`: `(0, 3)` → 1; `(1, 3)` → 2; `(0, 1)` → null.
- `prOfSubject`: `Merge pull request #289 from example-org/auto/x` → 289; `Invoice filter (#41)` → 41; `fix: no number` → null.
- `noPaths`: `/Users/ana/x`, `/home/ana/x` and the given home folder become `~/x`.
- `ticketTitle`: the example title; a 300-character file name is cut to 200 characters; no failed file → `the suite failed`.
- `ticketBody`: one line per file with its likely PR or its reason, the flaky files, the counts, the report-only sentence; a home path and a fake secret `sk-test-0000` in a title are not in the body; a body of more than 500 characters still ends with the exact marker line. Would fail if the body copied raw text or ran `redact()` over the whole body.
- `suiteEvent`: the red and green shapes of Contracts; `failed` cut to 5; the culprit has no `url`; another change gives null.
- `culpritSearch` with a fake `child`, `checkout` and git, 8 commits after the green tip and `C6` broken: the one-file runs are exactly at `C4`, `C6`, `C5`, and the culprit is `C6`. Would fail with a linear search (6 runs) or with the wrong side of the bisect.
- `culpritSearch` with 3 commits, `C2` = `Invoice filter (#41)` broken: the culprit is `{ sha: C2, pr: 41, title: 'Invoice filter (#41)' }` with no `gh` call.
- `culpritSearch`: one commit since green → no one-file run, the culprit is that commit.
- `culpritSearch`: no green → its reason and no run; green equal to the tip → `no merge to search` and no run; a failed or empty `rev-list` → its reason; `C1^1` that is not the green tip (green only on a second parent) → the not-first-parent reason and no run.
- `culpritSearch`: a file missing at the middle commit counts as a pass; exit 2 at a commit ends that file with its reason and goes on with the next file; a stopped checkout ends the file; a missing `check-slot.mjs` at a commit ends the file.
- `culpritSearch`: 4 failed files → 3 searched, the fourth `not searched (only the first 3 files are)`.
- `culpritSearch`: a clock that passes 2 hours after the first run ends the search with the time reason.
- `culpritSearch`: a subject with no number asks `gh api repos/example/acme-web/commits/<sha>/pulls` once; a failed `gh` gives `pr: null`; no `repo` gives `pr: null` with no `gh` call.
- `suiteTicket`: no GitHub repo → `failed`, `no GitHub repo`, no `gh` call; `todo` → the `creating` record is saved before `issue create`, then `made` with `ref: 'example/acme-web#52'`; the `issue create` args have `--label from-pipeline`, the title and the marker in the body; a failed `label create` still creates the issue.
- `suiteTicket` failures: `gh is not logged in` → `failed`; a timeout → `creating` with `the create failed: …`; `ok` with no URL → `creating` with `gh gave no issue URL`; an error text with a home path is scrubbed.
- `suiteTicket` with `creating` → `findTicket()`: a member's issue with the marker → `made` and no create; the marker in an issue of a `NONE` author → not taken; a URL that is not an issue URL → not taken; no hit or a failed read → `failed` with the "not known" text (it names the 100-issue limit), and no create.
- Two branches of one project (`main` and `sprint/lang-demo`) → two different markers; `findTicket()` for `sprint/lang-demo` does not take the issue of `main`.

In `apps/dashboard/features/test-line/branch-suite-culprit.test.mjs` (with the harness of `branch-suite-helpers.mjs`):

- green at `A` → red at `C` (3 commits after `A`): the culprit search runs once (the state has phase `culprit` while it runs), the entry has `culprit`, the notification message ends with `· likely PR #41`, one `issue create`, one `suite-red` event with the ticket ref, and `pending` is empty after it; the order is result write, notification, ticket, event.
- red → red at a new tip: no culprit run, no ticket call, no event; the old `culprit`, `ticket` and `pending` stay.
- red → green: one `suite-green` event with the ticket ref; the row's `culprit` and `ticket` are empty; `green` is the new tip.
- green → green, and flaky: no culprit search, no ticket, no event.
- red with no failed file: no culprit search; the ticket and the event still go, with the reason.
- green field: a plan-1 entry `{ result: 'green', tip: A }` with no `green` → the next red run at `C` searches from `A`; the same entry after a restart `recover()` (saved `stopped`) still searches from `A`.
- catch-up after a restart: an entry with `noted: 'red'`, a `suite-red` item in `pending` and `ticket: { tip, state: 'todo' }` → the next tick runs one `report` job: one create, one event; a second tick sends nothing more.
- catch-up after a crash in the create: a `suite-red` item in `pending` and `ticket: { state: 'creating' }` → the next tick finds the issue by its marker (no create) and sends one event; with no hit it saves `failed` and sends the event with no ticket ref.
- catch-up runs with `DASH_BRANCH_SUITE=0`, and while a report job runs no full suite starts; a `recover()` that blocks also stops the catch-up.
- a report job and ▶ Run now: `runNow()` of the same branch during a report job gives `202 queued`, the run starts when the report job ends, and `view()` shows the branch as not running while only the report job runs.
- lost lock before the record: `holdsLock()` false at the `creating` write → no `gh` call, the ticket stays `todo`.
- lost lock before an event: the write that removes the item from `pending` gives false → no `addEvents()` call; the item stays.
- a report that fails, then a queued run that turns the branch green before the next tick: `pending` holds the red item (with its own tip and failed files) and then the green item; the `todo` ticket becomes `failed` (`green again before the ticket was written`); the catch-up sends the red event (no ticket ref), then the green event, in this order.
- restart during a culprit checkout after a suite of 30 minutes: the saved `running` has phase `culprit` and a `phaseAt` of 1 minute ago → `recover()` blocks new jobs; with a `phaseAt` of 6 minutes ago and no live PID → saved `stopped`.
- a red turn with no Test (one file) command: no culprit run, `culpritReason` names it; the ticket and the event still go.
- a throwing `addEvents` keeps the result and the ticket, removes the item from `pending` (the event is lost, not repeated) and logs the error.
- a project with no group: the event still goes to `addEvents` (the queue rule of `addEvents()` has its own tests).
- view: a red row has `culprit` with the PR URL, `culpritReason` and `ticket`; a green row has `[]`, null and null.
- The existing case `notifications: green → red → red …` of `branch-suite.test.mjs` (green and red at the same tip `A`) keeps its exact message `1 fail: test/a.test.mjs:12`: the search gives `no merge to search`, so no `· likely PR`.

In `apps/dashboard/features/test-line/routes-test-line.test.mjs`: the fake context has the four new keys, and the needs list check names `gh`, `ghProblem`, `addEvents` and `repoOf`.

In `apps/dashboard/features/test-line/dashboard-test-line.test.mjs`: a red row with a culprit and a `made` ticket shows `likely #41` as a link to the PR URL and `ticket #52` as a link; a `failed` ticket shows its error; a `todo` ticket shows `ticket: being written`; a title with `<b>` is escaped; a green row shows neither.

In `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs`: the `suite-red` line of the Goal example, with and without a ticket and a culprit; the `suite-green` line with and without a ticket; a line end in a value is removed; `introText()` has the suite sentence.

### End-to-end tests

In `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs` (a real test server, a real made-up git repo with a local bare origin): after the pushed commit `fail` turns `main` red, the row's `culprit` is `[{ file: 'test/a.test.mjs', sha: <the sha of the fail commit>, pr: null, … }]` (one commit since the green run), the row's `ticket` has `state: 'failed'` and `error: 'no GitHub repo'` (checked field by field) (the bare origin is not on github.com, so no `gh` runs), and `GET /api/events?project=<name>` has one `suite-red` event for `main`. The ▶ Run now red run after it adds no second event.

### Harness constraints

- The real `gh` is never called in tests: the server test has no GitHub origin (no ticket path), and the unit tests use a fake `gh`. The ticket create against GitHub is checked only with the fake (args and outputs).
- The conductor queue is not checked in the server test (the conductor is off there); `addEvents()` already has its own tests for the queue, and `eventLine()` and `introText()` are checked in `conductor-pure-conductor.test.mjs`.

### AI output

None.

## Browser test

- Routes: `/` → ⋯ → Test line (the drawer in the side pane), with a state file of a made-up project that has a red `main` with a culprit and a ticket.
- Siblings: the Test line drawer rows above the Branch suites table (no change, check that they still draw).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch: the Failed or reason cell wraps, the two links are reachable and at least 24 px high.
- Account and data: a test dashboard, started as `DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<throwaway home> node apps/dashboard/server.mjs` (the command starts with `DASH_PORT=`, so it matches the run allow rule), a made-up pipeline project `acme-web`, and a hand-written `suite/acme-web.json` with `main` red, `noted: 'red'`, `culprit: [{ file: 'test/panel-narrow.test.mjs', sha: 'c3d4e5f…', pr: 41, title: 'Invoice filter (#41)' }]` and `ticket: { tip: 'e4f5a6b…', state: 'made', url: 'https://github.com/example/acme-web/issues/52', ref: 'example/acme-web#52' }`. Stop it by its PID.
- What to compare: the old app on http://127.0.0.1:4899 shows only `panel-narrow.test.mjs:35`; the new code shows `panel-narrow.test.mjs:35 · likely #41 · ticket #52`, and the links open the PR and the issue in a new tab.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/culprit.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-culprit.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/watcher-branch-suite.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/routes-test-line.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/dashboard-test-line.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
grep -c "suite-red" docs/plans-dashboard.md
```

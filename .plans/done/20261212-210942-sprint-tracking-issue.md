# Plan: One GitHub tracking issue per sprint (conductor 3h-1)

- **Base**: main
- **Parent**: .plans/20261129-172836-conductor-parent.md
- **Tickets**: orangegoran/claude-config#141
- **Sprint**: conductor-next
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Ticket #141 asks for one GitHub issue per sprint, so that the product owner (PO) can follow the sprint without Shipyard: the goal, the tickets and their state, the blockers, the open and answered questions, and the PRs. This plan is the first of two slices of #141 (conductor parent plan, item 3h): it creates the sprint issue and keeps it current. The second slice (3h-2, not written yet) adds the PO review request when a PR is ready.

Example, end to end (made-up values):

1. Group `acme` has `acme-api` (repo `example/acme-api`) and `acme-web` (repo `example/acme-web`). The owner clicks **Confirm** on sprint `lang-demo`, whose first ticket is `#41 Language support @acme-api`.
2. At the next watcher tick, the dashboard that holds the watcher lock sees an active sprint with no issue record, and the PR lists and question reads of the group are known (D10). It writes the pending record `{ "repo": "example/acme-api", "creating": "<now>" }`, reads the issues of `example/acme-api` and `example/acme-web` updated since the confirm time minus 10 minutes, and finds none with the marker `<!-- shipyard-sprint group=acme name=lang-demo -->` (D3). It creates the issue `Sprint lang-demo: Language support demo` with `gh api -X POST repos/example/acme-api/issues --input -`. GitHub gives `#88`. The dashboard writes `{ "lang-demo": { "repo": "example/acme-api", "number": 88, "url": "https://github.com/example/acme-api/issues/88", "hash": "<sha1>", "closed": false, "error": null } }` to `groups/acme/sprint-issue.json`.
3. The sprint card in the checklist shows `issue #88` in its deadline line, as a link to the issue.
4. The plan of #41 opens PR `example/acme-api#7`, and the PO answers question `…-q1` with `1B`. At the next tick the rendered body has a new hash. The dashboard reads the issue body, keeps the text outside the two markers, and writes the new block with `gh api -X PATCH repos/example/acme-api/issues/88 --input -`. The PO's comments on #88 do not change: only the body changes.
5. A tick with no change renders the same hash and makes no GitHub call.
6. The owner ends the sprint. At the next tick the dashboard writes the last body (status `ended`) and closes #88 (`state: closed`, `state_reason: completed`). The record gets `closed: true`; later ticks do nothing for it.

## Context

- Parent plan sections: "Plans, in order" item 3h (added by this plan's session); item 3c (sprints, the sprint file, the watcher sprint step `sprintTick()`); orchestrator parent plan phase 4 (4a is built: the PO question source `questionsState()`; 4b, `.plans/20261207-210433-po-questions-sub-issues.md`, is written and not built; 4c is not written yet).
- #89 / 3d plans checked: 3d-1 to 3d-4 change the plan's Base line, the sprint branches, the daily merge, the contracts and the merge-back. None of them writes GitHub issues or changes `sprintTick()` or `sprintsState()` beyond the `Kind` line. This plan works the same for a short and a long sprint: the sprint issue reads the plan rows, not the branches. The merge-back PRs of 3d-4 are plan-less PRs, so the sprint issue does not list them.
- Decisions taken for this plan: D1 to D11 under "Decisions taken for the owner".
- Open decisions this plan does not take: the 3h-2 decisions (which event means "ready for PO review", where the PO login comes from, what happens when GitHub refuses the review request). They stay in the parent plan.
- Old data: none. No sprint issue exists today (no code writes one: `grep -rn "shipyard-sprint" apps` finds nothing), so no fix-up is planned. A sprint that is already active when this lands gets its issue at the first tick, as a newly confirmed one.

## Decisions taken for the owner

- **D1 — The server watcher owns the GitHub writes, not the conductor chat.** The sprint step of the watcher (`sprintTick()`) creates, edits and closes the issue, only in the dashboard that holds the watcher lock. Reason: the body is computed from data the server already has (sprint view, plan rows, PR states, PO questions); a server step costs no tokens, is deterministic and testable, and cannot be talked into other edits by issue text.
- **D2 — The issue lives in the repo of the sprint's first ticket.** An `owner/repo#n` ticket gives that repo. A bare `#n` ticket gives the repo of its first `@project`, else the first project of the group (registry order) with a GitHub issues URL. A group with no GitHub repo gets no issue (`error: no GitHub repo in the group`). The record keeps the repo, so a later reorder of the tickets does not move the issue. Reason: the PO already reads that repo for the main ticket; no new setting is needed. A group setting can come later when a real group needs another repo.
- **D3 — Retries reuse the issue through the record and the body marker, and a create needs proof that no issue exists.** Before each create, the step writes a pending record `{ repo, creating: <ISO time> }` (fenced), then searches for the marker `<!-- shipyard-sprint group=<group> name=<name> -->`. The search reads, in the D2 repo and in each GitHub repo of the group (the D2 repo can be outside the group; the group repos cover a lost record after a reorder of the tickets), the issues updated since a start time (`issues?state=all&since=<time>&per_page=100&page=<p>`, REST; with no start time the same path with no `since`). The start time comes from the record as it was read at the start of the tick, never from a pending record written in the same tick: the time of the sprint's last `sprint-confirmed` event minus 10 minutes when it is known (every issue of the sprint is made after the confirm, so it is updated after it too); else the `creating` time of a pending record of an earlier tick minus 10 minutes; else no start time. It reads at most 10 pages per repo; a failed read, or a repo whose 10th page is full, makes the search incomplete, and an incomplete search makes no create (`error: cannot prove that the sprint has no issue yet`) and is not tried again for 10 minutes (`searchAfter` in the record). A marked issue that the search finds is taken. Reason: acceptance criterion "Retries reuse it"; a search that cannot prove absence must not create; REST because the dashboard avoids GraphQL (`gh-lists.mjs` comment on `PR_JQ`).
- **D10 — A body is written only from known data.** The body needs the PR lists and the PO question reads. A tick writes nothing (no create, no edit) for a group while any of its projects with a GitHub remote has no good PR list read yet or its last read failed (`ctx.prLists[root]`: no entry, `at` 0 or `error` set), or while a ticket that the question source reads for the group has no good read yet or a failed last read (`ctx.questionLists[key]`). The tickets are the same ones that the watcher reads and `questionsState()` shows: `ctx.ticketsToRead()` per project, cut to the first `ctx.QUESTION_TICKETS_MAX`. When a project has more (`questionsState().full`), the body says under the questions: `Only the PO questions of the first <n> tickets of each repo are read.` Reason: `apps/dashboard/AGENTS.md`, "A watcher event never comes from a cached value that can be old"; without it, every restart writes a body with no PRs and no answers, then writes it back.
- **D11 — A record file that cannot be read stops the group's sync.** A missing `sprint-issue.json` is "no records". A file that exists but cannot be read or is not a JSON object stops the sync of that group (no create, no edit) and gives one log line until it is fixed; the sprint card shows `issue: the record file cannot be read`. Reason: a broken file is not proof that no issue exists.
- **D4 — Only the body between two markers is ours; comments are never touched.** The block starts with the marker line and ends with `<!-- /shipyard-sprint -->`. An edit reads the current body first and keeps the text before and after the block byte for byte. Reason: acceptance criterion "Automated updates preserve human comments"; a person can also add text to the body outside the block.
- **D5 — An edit happens only when the rendered block changes.** The record keeps a SHA-1 of the block. The block holds no clock time, so a tick with no change makes no GitHub call. At most one GitHub write per sprint per tick. Reason: the watcher ticks every 60 s; GitHub rate limits and the issue history stay quiet.
- **D6 — The issue is created for an active or paused sprint with no errors; it is closed when the sprint ends.** A proposed sprint gets no issue. An ended sprint gets one last edit (status `ended`) and the close (`state_reason: completed`). A sprint whose file has errors keeps its last body. An issue that a person closed is still edited and never reopened. The checkpoint state of an ended sprint (`sprint-state.json`) stays while its issue still needs the last edit and the close, so a retry after a failed PATCH or a tick with unknown data still shows the saved checkpoint times. An issue that is gone (404 or 410: a gh error text that matches `/\bHTTP (404|410)\b/`, which fits both `gh: Not Found (HTTP 404)` and `HTTP 404: Not Found`) gets `gone: true` and `error: the sprint issue is gone`; it is not created again and later ticks make no call for it. Reason: "when a sprint is activated"; no create loop.
- **D7 — The body.** Sections, in this order: header line (status, deadline, `<done>/<total> tickets done`), Goal, Tickets (one line per ticket in sprint order: ref as a link, label, state, plans with their PR links), Blockers (plans that failed or were closed, plans that need a person, missed checkpoints, the sprint holds), Open questions (the `open` ones, and the `unclear` ones with their note), Answered questions (latest answer `1B by <login>` with the answer link), Pull requests (the open and merged PRs of the sprint's plans, with their state), Checkpoints. Each list has a cap (tickets 50 as the sprint file; questions 30 per section, PRs 50, then `and <n> more`). The section "Ready for PO review" comes with 3h-2. A `for-information` question (state `info`) is not listed: it needs no answer. Reason: the ticket's list of contents; the caps keep the body under GitHub's 65,536 characters.
- **D8 — Outside text is made safe.** Ticket labels, plan titles, question texts and goal text are outside text: each `@` before a letter or digit gets a zero-width space after it (no mention, no notification), `<!--` and `-->` are replaced, and line ends become spaces. Logins are written with no `@`. Reason: a body edit must never notify people or break the markers.
- **D9 — No conductor event for the sprint issue.** A create or a failure writes the record and one log line; the sprint card shows the link or the error. Reason: the conductor plan 3e cut event noise; the conductor does not act on the issue in this slice.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/features/sprints/` and `apps/dashboard/features/watcher/watcher.mjs`. The run is in a worktree, so its report lists `npm run restart` under Open items for after the merge.
- **No npm dependencies.** Node built-ins only (`node:crypto` for SHA-1); GitHub through the `gh` CLI that `ctx.gh()` already runs.
- **Public repo: no private data.** Tests and docs use made-up values (`example/acme-api`, `ana-po`). No real repo, login or PO name.
- **Global rules affect every project.** Not touched: no change to the root CLAUDE.md or `skills/`.
- **Never stop processes by name.** Tests use the existing helpers (`tickServer()`, `stopServer()` through `extraServers`), which stop by PID.
- **Tests for logic changes.** New unit tests for the pure helpers (`features/sprints/sprint-issue.test.mjs`), for the server part with a stub ctx (`features/sprints/issue-sync.test.mjs`) and a watcher test with the fake gh (`features/sprints/watcher-sprint-issue.test.mjs`); both run in `npm test` (its glob takes `apps/dashboard/features/*/*.test.mjs`).
- **Docs: current state only.** `docs/plans-dashboard.md` "Sprints" gets a new subsection "The sprint issue" in ASD-STE100, one line per paragraph.

## Contracts

- New state file `~/.claude/pipeline-dashboard/groups/<group>/sprint-issue.json`: `{ <sprint>: { repo, number, url, hash, closed, gone, error, creating, searchAfter, at } }` (`creating` and `searchAfter` only on a pending record with no `number` yet). Only `features/sprints/` reads and writes it.
- `GET /api/ledger` → each item of `sprints` gets `issue`: `{ repo, number, url, closed, error }` or null. Consumers: `features/sprints/sprints.js` (the sprint card). `GET /api/sprint` gives the same item, so it gets `issue` too; `dash sprint` prints the JSON as is (no change needed).
- The issue body markers `<!-- shipyard-sprint group=<g> name=<n> -->` and `<!-- /shipyard-sprint -->` are a contract with 3h-2, which adds its section inside the block.

## Reference implementation

- Closest existing pattern: the checkpoint state of the watcher sprint step (`sprintTick()` with `sprint-state.json` in `features/sprints/routes.mjs`) for the state file and the tick; `sprintBranch(ctx, { load })` in `features/sprints/sprint-branch.mjs` for a server module of the sprints feature that does outward work through the context; the PR body edit in `features/pr/routes.mjs` (read the body with `gh api repos/{owner}/{repo}/pulls/<n> --jq`, then `gh pr edit <n> --body-file -` with stdin) for "read the body, keep the rest, write it back".
- Files read end to end: `features/sprints/sprint-branch.mjs`; `features/sprints/routes.mjs` (`loadSprints()`, `sprintsOnce()`, `sprintStatus()`, `sprintsState()`, `sprintTick()`, the returned object); `features/sprints/sprints.mjs` (`parseSprint()`, `sprintView()`, `checkpointChanges()`); `routes/gh-lists.mjs` (`gh()`, `ghProblem()`, `questionsState()`); `features/checklist/questions.mjs` (`ticketQuestions()` item shape, `planQuestions()`); `core/groups.mjs` (`planRows()`, `planStep()`, `repoOf()`, `ticketKey()`); `features/watcher/watcher.mjs` (`watchTick()` sprint and conductor part); `features/watcher/watcher-helpers.mjs` (`FAKE_GH`, `writeSprint()`, `tickServer()`, `pqRepo()`, `gitRemote` use); `features/sprints/watcher-sprints.test.mjs` (first two tests).
- Mirror:
  - `checkpointChanges()` (pure, in `sprints.mjs`) → `sprintIssueBody()`, `issueRepo()`, `spliceBlock()`, `findMarked()`, `safeText()` (pure, in the new `features/sprints/sprint-issue.mjs`).
  - `sprintBranch(ctx, { load })` in `sprint-branch.mjs` → `sprintIssueSync(ctx, { dir, savedOf, marksOf, timesOf })` in the new `features/sprints/issue-sync.mjs`, which gives `{ sync(group, st, list), issueOf(group, name), anyOpen(group, list) }`.
  - `sprintStateFile()` / `loadSprintState()` and the tmp-file + `renameSync()` write after `ctx.fence()` in `routes.mjs` → `sprintIssueFile()` / `loadIssues()` / `saveIssues()` in `issue-sync.mjs`.
  - The `/api/pulls` body edit (read, then write with stdin) → `gh api repos/<repo>/issues/<n> --jq '{body: (.body // ""), state}'`, then `gh api -X PATCH repos/<repo>/issues/<n> --input -` with `{ "body": … }` on stdin.
- Deviations:
  - REST `gh api` for create and edit, not `gh issue create` / `gh issue edit` — those use GraphQL, which the dashboard avoids (`gh-lists.mjs`, the comment over `PR_JQ`).
  - The sync is its own file, not more code in `routes.mjs` — `routes.mjs` has 581 lines (`wc -l`), and the 800-line rule of `apps/dashboard/AGENTS.md`.

## Affected files

- `apps/dashboard/features/sprints/sprint-issue.mjs` — new: the pure helpers (repo pick, body, marker search, block splice, safe text, hash).
- `apps/dashboard/features/sprints/sprint-issue.test.mjs` — new: unit tests of the pure helpers.
- `apps/dashboard/features/sprints/issue-sync.mjs` — new: the server part (record file, known-data check, marker search, create, edit, close through ctx.gh).
- `apps/dashboard/features/sprints/issue-sync.test.mjs` — new: unit tests of the server part with a stub ctx (lock loss before a write, a gh failure that does not throw, a broken record file, an incomplete search).
- `apps/dashboard/features/sprints/routes.mjs` — modified: SPRINTS_NEEDS gets gh, ghProblem, questionsState, LOST_LOCK, prLists, questionLists, ticketsToRead, QUESTION_KEEP_MS and QUESTION_TICKETS_MAX; sprintTick calls the sync before the checkpoint step, and the checkpoint step keeps an ended sprint's state until its issue is closed; sprintsState adds issue to each sprint; the returned object gets needsState.
- `apps/dashboard/features/sprints/routes-sprints.test.mjs` — modified: fakeCtx gets the new keys; the "SPRINTS_NEEDS is complete" test and the import test also read issue-sync.mjs.
- `apps/dashboard/features/watcher/watcher.mjs` — modified: the full state is built when a group has an active or paused sprint, or a sprint issue to close (sprints.needsState).
- `apps/dashboard/features/sprints/sprints.js` — modified: the deadline line of the sprint card shows the issue link or its error.
- `apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs` — modified: the card shows the link and the error.
- `apps/dashboard/features/watcher/fake-gh.mjs` — new: the FAKE_GH script text, moved out of the helper file, with the new issue branches.
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: imports FAKE_GH from the new file and exports it as before; new helpers issueData and issueCalls.
- `apps/dashboard/features/sprints/watcher-sprint-issue.test.mjs` — new: the watcher tests with the fake gh.
- `docs/plans-dashboard.md` — modified: "Sprints" → new subsection "The sprint issue"; the GET /api/ledger sprints field list gets issue.
- `changelog.d/20261212-sprint-tracking-issue.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `sprintIssueSync` | `features/sprints/issue-sync.mjs` | `export function sprintIssueSync` | `features/sprints/routes.mjs` | none: built once inside `sprintsRoutes(ctx)`, as `sprintBranch` |
| pure helpers | `features/sprints/sprint-issue.mjs` | named exports | `issue-sync.mjs`, `sprint-issue.test.mjs` | none |
| context keys `gh`, `ghProblem`, `questionsState`, `LOST_LOCK`, `prLists`, `questionLists`, `ticketsToRead`, `QUESTION_KEEP_MS`, `QUESTION_TICKETS_MAX` | `server.mjs` `CTX` (all nine exist today; `prLists` and `questionLists` are getters) | `CTX` object | `features/sprints/routes.mjs` | `SPRINTS_NEEDS` (the server does not start when a key is missing) |
| `needsState(group, cache)` | `features/sprints/routes.mjs` | returned object of `sprintsRoutes()` | `features/watcher/watcher.mjs` through `sprintsNow()` | none |
| `FAKE_GH` | `features/watcher/fake-gh.mjs` | `export const FAKE_GH` | `features/watcher/watcher-helpers.mjs` (re-export keeps every test import) | none |

No new route, feature entry or page file: the sprints feature entry in `features/index.mjs` and its page file `sprints.js` exist.

## Breaking changes

- `sprintsState()` items get one more key, `issue`. Consumers: `features/checklist/routes.mjs` (`GET /api/ledger`, passes it through), `GET /api/sprint`, `sprints.js`, `server.mjs` `sprintBrief()` (reads named keys only, so it ignores `issue`). No consumer breaks.
- `FAKE_GH` moves file; `watcher-helpers.mjs` exports it under the same name, so the import lists of the test files do not change.
- None else.

## Steps

1. Create `apps/dashboard/features/watcher/fake-gh.mjs` with `export const FAKE_GH = \`…\``: move the text (and its comment block of files) from `watcher-helpers.mjs` unchanged. In `watcher-helpers.mjs`, delete the moved text and add `import { FAKE_GH } from './fake-gh.mjs';`; the export list keeps `FAKE_GH`. Run `node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/watcher-sprints.test.mjs` to prove nothing changed.
2. Add the issue branches to `FAKE_GH` in `fake-gh.mjs`, before the `/issues\?/` triage branch, with their file names in the comment block:
   - `api -X POST repos/<o>/<r>/issues --input -`: reads the JSON from stdin, gives the next number (from `next-issue`, default 1, then +1), writes `issue-<n>.json` (`{ number, title, body, state: 'open', html_url: 'https://github.com/<o>/<r>/issues/<n>' }`), prints what `--jq` asks for (the script prints `{ number, url }` when `--jq` is given; the real `--jq` is `{number, url: .html_url}`). `fail-create` fails it; `lost-create` writes the issue and then fails (the "answer lost" case).
   - `api repos/<o>/<r>/issues?state=all…&per_page=100&page=<p>`, with or without `since=` (the test for this branch is `/\/issues\?state=all/`, so the triage list `issues?labels=…` never matches it): prints page `<p>` of the issues `issue-*.json` whose `updated_at` is at or after `since` (all of them with no `since`), in the `RECENT_JQ` shape `[{number, url, body}]`, newest first, 100 per page; `pages-full` makes every page a full page of 100 made-up unmarked rows (the "incomplete search" case); `fail-recent` fails it. POST and PATCH set `updated_at` to the time now; a test can write an older `updated_at` into `issue-<n>.json`.
   - `api repos/<o>/<r>/issues/<n>` (GET): prints `{ body, state }` of `issue-<n>.json`; `gone-<n>` fails with `HTTP 404: Not Found`.
   - `api -X PATCH repos/<o>/<r>/issues/<n> --input -`: merges the stdin JSON into `issue-<n>.json`; `fail-patch` fails it.
   The fake does not run jq: it prints the exact shapes that the real `--jq` filters of step 3 give. Keep the answers per cwd folder as today.
3. Create `apps/dashboard/features/sprints/sprint-issue.mjs` (pure, imports only `node:crypto` and `./sprints.mjs` `parseRef`, `../../core/groups.mjs` `repoOf`), with doc comments in ASD-STE100:
   - `ISSUE_JQ = '{number, url: .html_url}'`, `RECENT_JQ = '[.[] | {number, url: .html_url, body: (.body // "")}]'` (no filter: a page count must be the raw count of rows, so `searchDone()` sees a full page; a pull request has no marker, so it never matches), `BODY_JQ = '{body: (.body // ""), state}'`.
   - `markerOf(group, name)` → `<!-- shipyard-sprint group=<group> name=<name> -->`; `END_MARK = '<!-- /shipyard-sprint -->'`.
   - `issueRepo(sprint, projects)`: D2. `projects` are the group's registry projects in order (`ctx.allProjects()` items: `{ name, root, issuesUrl }`; `root` is the gh cwd). Gives `{ repo, project }` (`project` is the registry project whose `repoOf(issuesUrl)` equals `repo` case-insensitively, else the first group project with a GitHub repo, for the gh cwd) or `{ error: 'no GitHub repo in the group' }`.
   - `groupRepos(projects)`: each GitHub repo of the projects once (`repoOf(issuesUrl)`, lower-case key), with its first project: `[{ repo, project }]`.
   - `searchStart(record, confirmedAt)`: D3. `record` is the record as read at the start of the tick (or null). `confirmedAt` minus 10 minutes when it is a good time; else the record's `creating` minus 10 minutes; else null. Gives an ISO time or null.
   - `searchRepos(d2, groupRepos)`: the D2 repo first, then each group repo that is not the D2 repo (case-insensitive), each with the project to run gh in (the D2 project of `issueRepo()` for the D2 repo).
   - `isGone(output)`: tells if a gh error text matches `/\bHTTP (404|410)\b/`.
   - `findMarked(rows, marker)`: the first row (newest first) whose body includes the marker, or null.
   - `searchDone(pages)`: tells if the search of one repo is complete: `pages` is the list of row counts of the read pages; true when the last one is less than 100 and at most 10 pages were read.
   - `prsKnown(projects, prLists)` and `questionsKnown(reads, questionLists)`: D10. `prsKnown` is true when each project with a GitHub repo has an entry with `at > 0` and an empty `error`. `questionsKnown` is true when each read key has an entry with `at > 0` and an empty `error`.
   - `spliceBlock(body, block, marker)`: when `body` has the marker and `END_MARK` after it, gives the text before the marker + `block` + the text after `END_MARK`; else `block` + (a non-empty old body: `'\n\n' + body`). `block` starts with the marker and ends with `END_MARK`.
   - `safeText(s, max)`: D8 (one line, `@` + zero-width space before `[A-Za-z0-9]`, `<!--` → `<!- -`, `-->` → `- ->`, cut to `max` characters with `…`).
   - `sprintIssueTitle(name, goal)` → `Sprint <name>: <goal>` cut to 200 characters with `safeText`.
   - `sprintIssueBody(view, questions, { group, name, status })`: D7. `view` is a `sprintView()` result (tickets with `done`, `plans` with `step` and `pr`; checkpoints with `reached`, `missed`); `questions` are `questionsState()` items whose `project/plan` is a plan of the view (the caller filters). Ticket state text: `done`, `failed` (a plan step `failed` or `closed`), `needs you` (a plan step `needs-you` with no open PR), `review PR` (each needs-you plan has an open PR), `in progress` (a plan `running` or `waiting`, or not all done), `planned`, `needs plan` (no plan). Gives the block text (marker, content, `END_MARK`), with no clock time in it.
   - `blockHash(block)` → SHA-1 hex.
4. Create `apps/dashboard/features/sprints/sprint-issue.test.mjs` with the unit tests of the Tests section for step 3. Run it with `node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/sprint-issue.test.mjs`.
5. Create `apps/dashboard/features/sprints/issue-sync.mjs` (imports `node:fs`, `node:path`, `./sprint-issue.mjs`, `./sprints.mjs` `sprintView`, `../../core/groups.mjs` `planRows`, and `redact` from `../../core/watch.mjs`) with `export function sprintIssueSync(ctx, { dir, savedOf, marksOf, timesOf })` (`dir(group)` = the group folder `path.join(ctx.ledgerNow().LEDGER_DIR, group)`; `savedOf(group)` = `loadSprintState(group)`; `marksOf(group)` = `loadSprintDone(group)`; `timesOf(group)` = `sprintTimes(group)`, all of `routes.mjs`). `list` below is always the `sprintsOnce(group, cache)` (or `loadSprints(group)`) result that the caller gives:
   - `loadIssues(group)`: `sprint-issue.json`; a missing file (ENOENT) gives `{}`; a file that cannot be read or is not a JSON object gives null (D11). `saveIssues(group, data)` calls `ctx.fence()` first, then writes a tmp file and renames it (as `sprintTick()`).
   - `issueOf(group, name)` → `{ repo, number, url, closed, error }` or null; a null `loadIssues()` gives `{ error: 'the record file cannot be read' }` for every sprint that is active, paused or ended.
   - `anyOpen(group, list)` → true when a record has a `number`, is not `closed` and not `gone`, and its sprint in `list` has the status `ended` (it still needs its last edit and close).
   - `keepState(group, name)` → true when the record of `name` has a `number` and is not `closed` and not `gone` (D6: the checkpoint state of an ended sprint stays until its close). A null `loadIssues()` gives true (keep the state while the record file is broken).
   - `sync(group, st, list)`: when `loadIssues()` gives null, log once (D11) and return. When `prsKnown()` or `questionsKnown()` is false for the group (D10: `ctx.allProjects()` of the group with `ctx.prLists`; the reads of `ctx.ticketsToRead(p.name, p.issuesUrl, p.plans, Date.now(), ctx.QUESTION_KEEP_MS).slice(0, ctx.QUESTION_TICKETS_MAX)` for each project `p` of `ctx.groupProjects(group, st)`, with `ctx.questionLists`; the same cut as `watchProject()` and `questionsState()`), return with no change. Else for each sprint of `list` with no errors: (a) status `active` or `paused` and no record `number` → create path; (b) a record `number`, not `closed`, not `gone`, and a status of `active`, `paused` or `ended` → edit path; ended → the close in the same PATCH. For the body: `rows = planRows(ctx.groupProjects(group, st), now, ctx.STALE_RUN_MS)`, the view from `sprintView(s.name, s.sprint, rows, savedOf(group)[s.name], now, marksOf(group)[s.name])`, the questions from `ctx.questionsState(group, ctx.groupProjects(group, st)).items` filtered to the view's plans (`project` + `plan`), and its `full` flag for the D10 line. Each gh call runs in a project folder: the project of `searchRepos()` for a search, the D2 project for a create, and for an edit the group project whose repo equals the record's repo, else the first group project with a GitHub repo.
   - Create path (D3): when the record's `searchAfter` is in the future, skip this sprint. `issueRepo()`; take `start = searchStart(<the record as read at the start of this sync>, timesOf(group).get(name)?.confirmed)` before any save; save the pending record `{ repo, creating: <now ISO> }` when the record has no `creating` yet (an existing `creating` is never changed); for each repo of `searchRepos()`, read the pages `gh api repos/<repo>/issues?state=all&since=<start>&per_page=100&page=<p> --jq RECENT_JQ` (with no `start`, the same path with no `since`), until a page has fewer than 100 rows or page 10 is read; a `findMarked()` hit → save `{ repo: <that repo>, number, url }` and go on with the edit path; a failed read or `searchDone()` false for any repo → save `error: cannot prove that the sprint has no issue yet` and `searchAfter` = now + 10 minutes, and make no create at this tick; else `ctx.fence()` and then `gh api -X POST repos/<repo>/issues --jq ISSUE_JQ --input -` with `{ title, body: block }`. Save `{ repo, number, url, hash, closed: false, gone: false, error: null, at }` (no `creating`, no `searchAfter`).
   - Edit path: when `blockHash(block)` equals the saved hash and the record has no error and the sprint is not ended, skip. Else read `gh api repos/<repo>/issues/<n> --jq BODY_JQ`; a 404 or 410 (`isGone()`) → save `gone: true`, `error: 'the sprint issue is gone'`, and stop for this sprint (never create again: the record keeps `number`; later ticks make no call); else `spliceBlock()`, `ctx.fence()`, and `gh api -X PATCH repos/<repo>/issues/<n> --input -` with `{ body }`; for an ended sprint add `state: 'closed', state_reason: 'completed'` in the same PATCH and save `closed: true`. A person's close is never undone: the PATCH of an active or paused sprint sends no `state`.
   - Locking: `ctx.fence()` runs right before each POST and each PATCH (after the reads that come before it), and before each save, so a dashboard that lost the watcher lock during a read writes nothing; `fence()` throws `LOST_LOCK`, and `sync()` lets it go up.
   - Errors: a failed gh call (`ctx.gh()` never throws; it gives `{ ok: false, output }`) saves `error` = `redact(ctx.ghProblem(output))`, keeps the old hash (so the next tick tries again), and logs one line `sprint issue <group>/<name>: <error>` only when the error text changed. `sync()` never throws for a gh failure.
   - At most one GitHub write (create or PATCH) per sprint per call.
6. In `apps/dashboard/features/sprints/routes.mjs`: add `'gh', 'ghProblem', 'questionsState', 'LOST_LOCK', 'prLists', 'questionLists', 'ticketsToRead', 'QUESTION_KEEP_MS', 'QUESTION_TICKETS_MAX'` to `SPRINTS_NEEDS` (all are `CTX` keys today); import `sprintIssueSync` and build `const issues = sprintIssueSync(ctx, { dir: (g) => path.join(ctx.ledgerNow().LEDGER_DIR, g), savedOf: loadSprintState, marksOf: loadSprintDone, timesOf: sprintTimes })` after those functions; rename the body of `sprintTick()` to an inner `checkpointStep(group, st, cache)` with one change: the drop of a saved state (`gone || !safeSprintName(k) || (s && s.sprint.status === 'ended')`) skips an ended sprint while `issues.keepState(group, k)` is true (D6); then make `sprintTick` first run, when `st` is set, `try { await issues.sync(group, st, sprintsOnce(group, cache)); } catch (e) { if (e === ctx.LOST_LOCK) throw e; console.log('sprint issue ' + group + ': ' + redact(String(e.message || e))); }`, then `await checkpointStep(group, st, cache)`. The sync runs first so that the early returns of the checkpoint part never skip it, and the closed record of this tick lets `checkpointStep()` drop the ended sprint's state in the same tick; a lost watcher lock still stops the tick. In `sprintsState()` add `issue: issues.issueOf(group, s.name)` to each sprint item (the `missing` entries get `issue: null`); add `needsState: (group, cache) => { const list = sprintsOnce(group, cache); return list.some((s) => (s.sprint.status === 'active' || s.sprint.status === 'paused') && !s.sprint.errors.length) || issues.anyOpen(group, list); }` to the returned object; update the module's head comment and the doc comment of `sprintsRoutes()`. In `routes-sprints.test.mjs`, add the nine keys to `fakeCtx()` (stub values), and read `issue-sync.mjs` as `ISSUE_SRC` next to `BRANCH_SRC` in the "SPRINTS_NEEDS is complete" test and in the import test.
7. In `apps/dashboard/features/watcher/watcher.mjs` `watchTick()`: change the condition `[...groups].some((g) => sprints.active(g, cache).length)` to `[...groups].some((g) => sprints.needsState(g, cache))`, and update its comment (the state is built for an active or paused sprint, or an issue to close). `sprintTick()` keeps its checkpoint rule: `checkpointStep()` still checks only the active sprints.
8. Create `apps/dashboard/features/sprints/issue-sync.test.mjs` with the unit tests of the Tests section for step 5, with a stub `ctx` (`gh` records each call and answers from a table; `fence` throws `LOST_LOCK` when a flag is set; a throwaway folder for `dir`). Run it with `node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/issue-sync.test.mjs`.
9. In `apps/dashboard/features/sprints/sprints.js` `sprintBoxHtml()`: in the `ck-sp-dl` span, after the kind part, add ` · <a href="<url>" target="_blank" rel="noopener">issue #<n></a>` when `s.issue && s.issue.url`, and ` · <span class="bad">issue: <error></span>` when `s.issue && s.issue.error` (escaped with `ctx.esc` / `ctx.escA`). Add the page test cases to `dashboard-page-sprints-b.test.mjs`.
10. Create `apps/dashboard/features/sprints/watcher-sprint-issue.test.mjs` with the watcher tests of the Tests section; add `issueData(name, n)` (reads `issue-<n>.json` of the fake) and `issueCalls(name)` (the issue lines of `calls.log`) to `watcher-helpers.mjs` and its export list.
11. In `docs/plans-dashboard.md` "Sprints": add the subsection `### The sprint issue` after "Checkpoints" with the example of the Goal (steps 1 to 6), the repo rule (D2), the reuse rule and the "no create without proof" rule (D3), "written only from known data" (D10), the broken record file (D11), the body sections (D7), "only the block between the markers changes; comments never" (D4), the close at the end (D6), the record file and the errors on the card; add `issue` (`repo`, `number`, `url`, `closed`, `error`, or null) to the `GET /api/ledger` `sprints` field list.
12. Add the release note with `/changelog-entry` as `changelog.d/20261212-sprint-tracking-issue.yaml`.

## Tests

### Unit tests

In `apps/dashboard/features/sprints/sprint-issue.test.mjs`:

- `issueRepo()`: first ticket `example/acme-web#42` → `example/acme-web` with the acme-web project; first ticket `#41 @acme-api` → the repo of acme-api; `#41` with no project → the first group project with a GitHub repo; a group with no GitHub repo → `{ error: 'no GitHub repo in the group' }`. Proves D2; each case fails if the rule order changes.
- `findMarked()`: two rows, only the second has the marker of `acme/lang-demo` → the second; a row with the marker of `acme/lang-demo-2` does not match `lang-demo` (the marker ends with ` -->`, so a prefix name does not match).
- `spliceBlock()`: a body `intro\n<marker>\nold\n<END>\noutro` keeps `intro\n` and `\noutro` byte for byte with the new block between; a body with no marker gives `block + '\n\n' + body`; an empty body gives the block alone; a marker with no end mark is handled as "no block" (the old text stays after the new block).
- `safeText()`: `ping @ana-po` gives `ping @​ana-po`; `a <!-- x --> b` has no `<!--` and no `-->`; a line end becomes a space; a 300-character text is cut to the max with `…`.
- `sprintIssueBody()`: with a made-up view (3 tickets: one done with merged PR #7, one with a failed plan, one with no plan; one missed checkpoint; one hold) and 2 questions (one `open`, one `answered` `1B` by `ana-po`): the block starts with the marker and ends with `END_MARK`; the header says `1/3 tickets done`; Blockers lists the failed plan, the missed checkpoint and the hold; Open questions lists the open one with its link; Answered questions shows `1B by ana-po` with no `@`; Pull requests lists `#7 merged`; the same input twice gives the same text (no clock time); 40 open questions give 30 lines and `and 10 more`.
- `blockHash()`: same text → same hash, one character changed → another hash.
- `searchStart()`: a confirm time and a record with a later `creating` give the confirm time minus 10 minutes (the confirm wins, so an issue made long ago is still in range); no confirm time and a record with `creating` give `creating` minus 10 minutes; neither gives null.
- `searchRepos()`: a D2 repo outside the group comes first, then the group repos; a D2 repo that is a group repo (other case) is listed once.
- `isGone()`: `gh: Not Found (HTTP 404)` and `HTTP 410: Gone` → true; `HTTP 502` → false.
- `searchDone()`: `[100, 37]` → true; ten times 100 → false; `[100, 100, 100]` → false (another page is needed and was not read).
- `prsKnown()` / `questionsKnown()`: one project with no `prLists` entry → false; one with `error: 'gh failed'` → false; all with `at > 0` and no error → true; a project with no GitHub repo does not count. The same three cases for the question reads.
- `sprintIssueBody()` with one `unclear` question lists it under Open questions with its note, and one `info` question is not listed.

In `apps/dashboard/features/sprints/issue-sync.test.mjs` (stub `ctx`, no server):

- **Lock loss before a write**: the recent read answers with no marker, then the fence flag is set → `sync()` throws `LOST_LOCK` and the stub records no POST. The same for the edit path: the body GET answers, the flag is set → no PATCH. Fails when `ctx.fence()` is not called right before the write.
- **A gh failure does not throw**: the PATCH answers `{ ok: false, output: 'HTTP 502' }` → `sync()` resolves, and the record has the error and the old hash.
- **A broken record file stops the sync**: `sprint-issue.json` holds `{not json` → no gh call at all, and `issueOf()` gives `error: the record file cannot be read`; a missing file gives a create.
- **An incomplete search makes no create**: the recent read answers 10 full pages with no marker → no POST, the record has `error: cannot prove that the sprint has no issue yet` and a `searchAfter`; a second `sync()` at once makes no gh call for that sprint.
- **The start time is taken before the pending save**: no record, a confirm time 3 hours ago → the search call has `since=` the confirm time minus 10 minutes, not "now minus 10 minutes". Fails when `searchStart()` reads the pending record written in the same tick.
- **The D2 repo outside the group is searched**: the first ticket is `example/other-lib#7` (no group repo) and the marked issue is there → no POST, and the record takes `example/other-lib`.
- **The question cut**: a project with more than `QUESTION_TICKETS_MAX` tickets to read, where only the first `QUESTION_TICKETS_MAX` have a good read → the sync writes (the body has the line `Only the PO questions of the first <n> tickets of each repo are read.`).
- **The checkpoint state of an ended sprint stays until the close**: `keepState()` is true for an ended sprint with an open record, false after its closing PATCH, and false for a gone record.
- **The search reads every repo of the group**: the group has two repos and the marked issue is in the second (not the D2 repo, as after a reorder of the tickets with a lost record) → no POST, and the record takes the second repo and its number.
- **Unknown data writes nothing**: one project's `prLists` entry has `error` set → no gh call; the same with a question read that has no entry.
- **A gone issue makes no more calls**: the body GET fails with `HTTP 404: Not Found` → `gone: true`; the next `sync()` makes no gh call for that sprint.
- **The last body of an ended sprint**: an ended sprint with a record and saved checkpoint times → one PATCH with `state: 'closed'`; `anyOpen(group, list)` is true before and false after.

In `apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs`:

- A sprint item with `issue: { url: 'https://github.com/example/acme-api/issues/88', number: 88 }` renders `issue #88` as a link with that `href`; one with `issue: { error: 'cannot read the issues of example/acme-api' }` renders the error text escaped; `issue: null` renders neither.

### End-to-end tests

The dashboard has no end-to-end harness ("Test (end to end)" is "not available yet"); the watcher tests with the fake gh take that place. In `apps/dashboard/features/sprints/watcher-sprint-issue.test.mjs` (each test registers a group with a repo that has a GitHub remote via `gitRemote()`, writes the sprint with `writeSprint()`, asks for ticks with `tick()` / `settle()`, and unregisters in a `finally`):

Each test first waits (`settle()`) until the group's PR list and question reads are done, because the sync writes only from known data (D10).

- **Create on confirm**: an active sprint with ticket `#41`; after a tick, `issueData(repo, 1)` has the title `Sprint s1: Demo`, a body with the marker of the group and sprint, and `sprint-issue.json` has `number: 1`; `GET /api/ledger` gives `sprints[0].issue.number === 1`. Fails without step 5 (no issue file).
- **No create for a proposed sprint**: a proposed sprint, 3 ticks → no `-X POST` line in `issueCalls()`.
- **Reuse after a lost record**: create the issue, write `updated_at` 20 minutes ago into `issue-1.json`, delete `sprint-issue.json`, tick → no second POST; the record has `number: 1` again (D3; `writeSprint()` writes no `sprint-confirmed` event, so the search has no `since` and reads every page).
- **A retry of the last body keeps the checkpoint times**: an ended sprint with a reached checkpoint and `fail-patch` set → tick: no close, and `sprint-state.json` still has the sprint; remove `fail-patch` → tick: the closing PATCH body shows the checkpoint as reached, and then `sprint-state.json` has no entry for the sprint.
- **Reuse after a lost create answer**: `lost-create` set → the first tick writes the issue and gets a failure; remove `lost-create`, tick → no second POST, record `number: 1`.
- **A failed recent read makes no create**: `fail-recent` set → no POST, the record has `error: cannot prove that the sprint has no issue yet`, and the ledger item shows it.
- **An incomplete search makes no create**: `pages-full` set → 10 page reads, no POST.
- **A paused sprint alone gets its issue**: the group's only sprint is `paused` (no active sprint in any group) → after a tick the issue exists. Fails without the `needsState` change (no state is built).
- **The PR lists are not read yet**: `fail-list` set for the repo from the start → no issue call at all after 3 ticks; remove `fail-list` → the issue appears.
- **No edit when nothing changed**: after the create, 3 ticks → no `-X PATCH` line.
- **Edit on a change, comments and outside text kept**: put `Notes by a person` after the end mark in `issue-1.json`; add a plan with `- **Sprint**: s1` and `- **Tickets**: #41` whose PR is open (`setPrs()`); tick → one PATCH; the body has the PR line and still ends with `Notes by a person`. (The fake has no comments API on this path; the test asserts that no call other than GET and PATCH of issue 1 was made, so no comment was touched.)
- **Answered question shows**: a PO question comment (`poComment()`) and a reply `1B` (`poReply()`) on ticket #41 for the sprint plan; after the question read and a tick, the body has `1B by ana-po`.
- **Close at the end**: set the sprint to `ended` with `writeSprint(..., { status: 'ended' })` while no other sprint is active; tick → one PATCH with `state: closed`, `state_reason: completed`; the record has `closed: true`; 2 more ticks → no more PATCH. Proves step 7 (the state is built with no active sprint).
- **A person's close is not undone**: set `state: 'closed'` in `issue-1.json` while the sprint is active; a change → the PATCH has no `state` key.
- **Gone issue**: `gone-1` set and a change → the record has `gone: true` and `error: the sprint issue is gone`; no POST and no new GET at the next tick.

### Harness constraints

- The fake gh does not run jq and does not check the REST request shape against GitHub; the tests assert the exact argument lists (`-X POST repos/<o>/<r>/issues --jq {number, url: .html_url} --input -`) in `calls.log`, so a wrong path fails the test, but the real GitHub answer shape is checked only by the owner's first real sprint (listed in "How to verify", manual part).
- The fake has no issue comments on the sprint issue; that comments stay is proven by "only GET and PATCH of the issue body" in `calls.log`, and by GitHub's own rule that a body edit does not change comments.
- Notifications to a mentioned person cannot be observed; the unit test of `safeText()` proves that no `@login` reaches the body.
- A lost watcher lock in the middle of a GitHub read cannot be timed in a server test; `issue-sync.test.mjs` proves it with a stub `fence()`.
- The real GitHub request and answer shapes (REST paths, `since`, `state_reason`) are not checked by any automated test; the owner's manual check after the merge (How to verify) is the only proof.

### AI output

None.

## Browser test

- Routes: the dashboard `/` → Plans → the checklist of a group with an active sprint (the sprint card).
- Siblings: the Sprint history fold of an ended sprint (it uses `sprintHistoryHtml()`, which this plan does not change; check that it shows no broken link), the Chats side view sprint list (`sprintBrief()`, unchanged).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for the sprint card.
- Account and data: a test dashboard started as `DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<throwaway folder> node apps/dashboard/server.mjs` (the command starts with `DASH_PORT=`, as the allow rule of the "Run a test dashboard by hand" row) with one made-up group, one repo with a fake GitHub remote, and a hand-written `sprint-issue.json` with `{ "s1": { "repo": "example/acme-api", "number": 88, "url": "https://github.com/example/acme-api/issues/88", "closed": false, "error": null } }` for an active sprint `s1`; a second sprint `s2` with `error: "cannot read the issues of example/acme-api"`.
- What to compare: the old app on http://127.0.0.1:4899 shows the deadline line with no issue part; the new code shows `· issue #88` as a link (opens in a new tab) on `s1` and the red error text on `s2`; at 390 px the deadline line wraps and the link stays tappable. Stop the test dashboard by its PID.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/sprint-issue.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/issue-sync.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/routes-sprints.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/watcher-sprint-issue.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/watcher-sprints.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs
node .claude/scripts/check-slot.mjs full
grep -n "shipyard-sprint" apps/dashboard/features/sprints/sprint-issue.mjs
grep -n "The sprint issue" docs/plans-dashboard.md
```

Manual, after the merge and `npm run restart` (owner): confirm a real sprint in a test group and check that its issue appears once, with the sections of D7.

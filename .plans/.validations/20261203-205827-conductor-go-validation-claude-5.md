**Validation round:** 5

## Plan validation: 20261203-205827-conductor-go.md

Scope of this round: the new parts (Goal items 6–8, D17–D20, the `/api/conductor/merge-parent` endpoint row, steps 13–15, the new tests, the docs step 16) and the step numbering. The kept limits of rounds 1–4 are not raised again.

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Scope] The Context section still says that `/merge-parent` from the conductor is out of scope, but Goal item 7, D18 and step 14 now build it. — `.plans/20261203-205827-conductor-go.md:44` ("Not in scope: `/merge-parent` on an open PR from the conductor, …") against `:25`, `:67`, `:162`. — An implementer or reviewer who reads the Context section can skip D18, or a rule audit can report step 14 as out of scope. — Remove that item from the "Not in scope" list.
- [Discrepancy / D20] The `pr-update` event line of D20 drops the plan. The rule that D20 adds to the intro ("a `stopped` PR of a plan is a `[conductor]` step `dash merge-parent`") needs `<slug>`, but the line gives only the PR number, the text and the base. — The event has `branch` (`apps/dashboard/server.mjs:3754`: `{ type: 'pr-update', number: e.number, branch, base: e.base, … }`; the server finds the slug with `branch.slice(5)` at `:3757`). Every other plan event line names the plan (`apps/dashboard/conductor.mjs:88-104`: `p + ' plan ' + val(x.slug)`). — The conductor has to guess the slug from a PR number. A wrong guess sends `/merge-parent` to another plan's chat (the D18 guards accept any plan with an open PR). — In D20, add `plan <slug>` to the line when `branch` starts with `auto/`, for example `acme-web PR #12 (plan 20261204-091000-language-support) stopped, needs /merge-parent with main: conflicts in x`. Add this case to the step 15 unit test.

### Non-blocking concerns

- [D20 / kind] The text `stopped, needs /merge-parent with` is right only for some stop kinds. — `apps/dashboard/pr-update.mjs:218-222`: `conflict` → "Click /merge-parent in the chat", `version` → "Set the version by hand, then push", `git` → "The next merge tries again; …". The event has `kind` (`server.mjs:3705`, `:3753-3754` via `...rest`). — Make the text depend on `kind` (in `conductor.mjs`, which stays import-free: `version` → `stopped, set the version by hand:`), and limit the intro rule "stopped PR → `dash merge-parent`" to `conflict` and `git`. Add one unit case per kind.
- [D18 / base] D18 sends `'/merge-parent ' + pipelineBase(proj)` and claims "an auto PR's base is the pipeline base". The button sends the PR's real base. — `apps/dashboard/page/app.js:1718` (`chatSendMsg('/merge-parent ' + d.baseRefName)`); the server's PR list already holds it (`server.mjs:2575`, `base: p.baseRefName`). The parent plan's 3d makes a plan's `Base:` line the base of its run (`.plans/20261129-172836-conductor-parent.md:38`), so `pipelineBase()` (`server.mjs:4470-4476`) will then be wrong. — Use `pr.base` of the open PR that the guard found. This is the exact mirror of the button, and costs nothing.
- [D18 / compile] D18 calls `savedModeModel(ch, loadChat(proj, slug))` but does not say where `ch` comes from. — `server.mjs:5211`; `leadSend()` gets it with `chats.get(lp.name + '/' + LEAD_SLUG)` (`:6162`). — Write `const ch = chats.get(proj.name + '/' + slug)` in D18, and name the busy test as in `leadSend()` (`ch.busy || ch.waits.size || ch.bg.size`, `:6164`).
- [D18 / consistency] D18 says "with the guards of `leadSend()`", but its guard list and the Endpoint access row have no `ownsConductors()` check, and `leadSend()` has one (`server.mjs:6161`). — Say in D18 that the owner check is left out on purpose (a plan chat route works in any dashboard), or add it. Either is fine; the text must not contradict itself.
- [Template gap / Contracts] The Contracts section has no shape for the new `POST /api/conductor/merge-parent` (body `{ project, slug }`, answers `200 { ok: true }`, `200 { ok: false, output }`, 400/404/409 `{ error }`). — `.plans/20261203-205827-conductor-go.md:95-98`. — Add it, with `dash.mjs` `merge-parent` as consumer.
- [Template gap / Wiring] The Wiring table has a row for the `/api/conductor/push` route and for the `push`, `upgrade`, `jump` commands, but none for the `/api/conductor/merge-parent` route (consumer `dash.mjs` `call()`) and the `merge-parent` command (`COMMANDS` at `apps/dashboard/dash.mjs:245`, `USAGE` at `:23`). — `.plans/…:129-134`. — Add `merge-parent` to the command row and one route row.
- [Tests / intro] Step 10 and the `introText` unit test do not assert the D18/D20 intro additions (`merge-parent <project> <slug>` and the stopped-PR rule), and the "dash usage" test of step 12 covers only the three first commands. — `.plans/…:158`, `:160`, `:173`. — Add `merge-parent <project> <slug>` and the stopped-PR rule text to the `introText` test, and `merge-parent` with bad arguments (exit 2) to the usage test. The D11 bound of 7,000 must still hold with these lines (the test measures it).
- [Tests / harness, D18] The `dash merge-parent` test in `conductor.test.mjs` depends on things that the harness does not have today: no project there is a pipeline project (no `.claude/scripts/auto-pipeline.sh`; `hasPipeline` is `existsSync(launcherScript)`, `server.mjs:239`, `:248`), no plan has a worktree, and `prRow()` makes branches `auto/pr-<n>` (`apps/dashboard/test/conductor.test.mjs:550-555`). — Say in the test that it writes `<repo>/.claude/scripts/auto-pipeline.sh`, makes the folder `<tmp>/repos/worktrees/<api>/<slug>` (`server.mjs:250`, `worktreeOf()` `:507-510`), and sets a PR row with `headRefName: 'auto/<slug>'` with `setPrs()` (`conductor.test.mjs:556`). The fake claude logs under the base name of its cwd (`conductor.test.mjs:416`), so the plan chat's log is `<claudeDir>/<slug>`. Whether `chatStart()` of a plan chat runs in a plain folder (not a git worktree) is not verified here.
- [Tests / harness, D17 lead] The lead-chat refresh test changes "the group's project list so the intro text changes". The lead intro lists only projects with a GitHub remote: `groupRepos()` filters on `repoOf(p.issuesUrl)` (`server.mjs:6100-6101`), and `world()` gives a GitHub origin only with `github: true` (`conductor.test.mjs:603-607`). — Use `world(g, { github: true })` and add a project with a GitHub origin, or the lead intro does not change and the test fails for the wrong reason.
- [Tests / harness, D19] No conductor test queues a `running` → `running` event today (`grep` of `outcome: 'running'` in `apps/dashboard/test/` finds only `watch.test.mjs`, `insights.test.mjs`, `groups.test.mjs`, `dashboard.test.mjs`), so the step 13 line "change any delivery test that queues a `running (was running)` event" and the Breaking changes line (`.plans/…:144`) change nothing. The new queue-filter test also does not say how it makes the watcher emit a `run-outcome` event (`outcomeEvents()` needs a run report whose status text changes, `apps/dashboard/watch.mjs:82-91`). — Write "None today" in the Breaking changes line, and either name the run report fixture of the test or move the filter into a pure exported predicate of `conductor.mjs` (for example `forConductor(e)`) with a unit test, plus one e2e case.
- [D17 / room] D17 says `conductorDeliverOnce()` subtracts "the intro length" when the hash differs, but the refresh message also has the header `The dashboard changed your rules and commands. They are now:` and two blank lines. — Today's room: `server.mjs:5998` (`conductorIntro(group).length + 2`); `MESSAGE_MAX` is 18,000 (`apps/dashboard/conductor.mjs:16`). — Subtract the header length plus the blank lines too (one shared constant for the header text).
- [Discrepancy] D17's reason names "plan 3e and 3f". The parent plan has no 3f (`.plans/20261129-172836-conductor-parent.md:32-39`; 3c-2 is the other plan that changes `introText()`, `.plans/…:44`). — Write "plans 3e and 3c-2".
- [Template gap] The Affected files line for `conductor.test.mjs` (`.plans/…:115`) and the "Tests for logic changes" hard rule (`:79`) do not name the new tests (intro refresh, queue filter, `dash merge-parent`, `eventLine` `pr-update`). — Add them.

### Edge cases the plan should address

- The PR list is not loaded yet (just after a dashboard restart) or its last `gh` read failed: `prLists[root]` is missing or keeps an old list (`server.mjs:2566-2588`; the dashboard AGENTS.md rule "A watcher event never comes from a cached value that can be old"). D18 then answers 409 `the plan has no open PR` for a PR that is open, or sends to a PR that merged a minute ago. Say which: refuse with a "PR list not read yet: try again" text when `prLists[root]` has no `at` or has `error`.
- D17 and a registry change between the room check and the send: `conductorDeliverOnce()` computes the room, then `chatMessage()` awaits (closing chat, `pipelineLive()`, `server.mjs:5538-5548`) before it compares the hash. A project added in that window adds an intro that the room did not subtract. Rare; one sentence (compute the hash once and pass it, or accept a message slightly over `MESSAGE_MAX`) is enough.
- D17 for a lead chat: the refreshed intro can name a new GitHub repo, but the lead chat's `gh issue create --repo …` allow rules are fixed at the chat start (`leadArgs()`, `server.mjs:6107-6113`). The lead then gets a permission ask for the new repo. State that this is accepted (the next fresh session gets the rule) or restart the lead chat when the repo list changed.
- D17 and the intro's port: `conductorIntro()` holds `--port ' + PORT` (`server.mjs:5921`). A dashboard that runs on another port after a restart changes the hash, so every conductor gets a refresh. That is wanted (the old port is wrong); one sentence in D17 avoids a "spurious refresh" report.
- D18 with a plan that has both a live run and an idle chat: `chatMessage()` checks `pipelineLive()` only when no chat is open (`server.mjs:5544-5548`). D18's own "no run of the plan is live" guard must call `pipelineLive()` also when `ch` exists.
- D20 with `result: 'skipped'` and a number but no `reason`: say what the line prints (no trailing `: `).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (chatMessage intro blocks `server.mjs:5552-5574`, `conductorDeliverOnce()` room `:5998`, `saveChat`/`loadChat` `:4809-4815`, `savedModeModel` `:5211`, `leadIntro` `:6085`, `prLists`/`allByBranch` `:2490`, `:2571-2581`, `pipelineLive` `:511`, `worktreeOf` `:507`, `addEvents` `:3106`, `outcomeEvents` `watch.mjs:82`, `eventLine` `conductor.mjs:79`, `pr-update` events `server.mjs:3705`, `:3754`, docs event table `docs/plans-dashboard.md:524`) — except the Context scope line (blocking 1)
- [ ] Reference implementation mirrored, deviations justified — D18 base differs from the button silently (`pipelineBase` vs `d.baseRefName`)
- [x] Breaking changes for changed symbols listed (consumer search done) — `eventLine`, `addEvents`, chat state; the D19 test line names a test that does not exist
- [ ] Wiring & registration matches the code — the merge-parent route and command rows are missing
- [ ] Scope stays inside the goal; no open decision is taken silently — no open decision of `docs/roadmap.md` or the parent plan is taken; the Context "not in scope" line contradicts D18
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — merge-parent: success, 400, 404, 409, 403 cross-site; not a pipeline project (400) is not listed (minor)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (with the harness gaps above)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the new endpoint's shape is missing from the Contracts section)
- [x] "How to verify" commands are real and can fail

Step numbering after the insertion of 13–15: correct. Steps run 1–19; every cross-reference matches (`Breaking changes` → step 1, step 10, step 13; Tests → steps 3–5, 8, 9, 13, 14, 15; step 16 is the docs step, 17 AGENTS.md and template, 18 parent and roadmap, 19 changelog).

```
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Context, remove "`/merge-parent` on an open PR from the conductor" from the "Not in scope" list: Goal item 7, D18 and step 14 now build it. (evidence: .plans/20261203-205827-conductor-go.md:44)
2. In D20, add the plan to the pr-update line when the event's branch starts with auto/ (slug = branch.slice(5)), for example "acme-web PR #12 (plan <slug>) stopped, …", so the conductor can run dash merge-parent <project> <slug>; add this case to the step 15 unit test. (evidence: apps/dashboard/server.mjs:3754, :3757; apps/dashboard/conductor.mjs:88-104)

SHOULD FIX:
1. In D20, make the stopped text depend on the event's kind (conflict and git: needs /merge-parent; version: set the version by hand), and limit the intro's stopped-PR rule to conflict and git; one unit case per kind. (evidence: apps/dashboard/pr-update.mjs:218-222)
2. In D18, send '/merge-parent ' + the open PR's own base (prLists[root].allByBranch['auto/<slug>'].base), not pipelineBase(proj), to mirror the button exactly and stay right after plan 3d. (evidence: apps/dashboard/page/app.js:1718; apps/dashboard/server.mjs:2575; .plans/20261129-172836-conductor-parent.md:38)
3. In D18, define ch (chats.get(proj.name + '/' + slug)), name the busy test (ch.busy || ch.waits.size || ch.bg.size), and call pipelineLive() also when ch exists. (evidence: apps/dashboard/server.mjs:5211, :5544-5548, :6162-6164)
4. In D18, say that the ownsConductors() check is left out on purpose, or add it; do not say "the guards of leadSend()" while leaving it out. (evidence: apps/dashboard/server.mjs:6161)
5. Add POST /api/conductor/merge-parent to the Contracts section (body { project, slug }, answers 200 { ok: true }, 200 { ok: false, output }, 400/404/409 { error }; consumer dash.mjs merge-parent). (evidence: .plans/20261203-205827-conductor-go.md:95-98)
6. Add a Wiring row for the /api/conductor/merge-parent route (consumer dash.mjs call()) and add merge-parent to the COMMANDS/USAGE row. (evidence: .plans/20261203-205827-conductor-go.md:129-134; apps/dashboard/dash.mjs:23, :245)
7. In step 10 and the introText unit test, assert "merge-parent <project> <slug>" and the stopped-PR rule; in the dash usage test, add merge-parent with bad arguments (exit 2). (evidence: .plans/20261203-205827-conductor-go.md:158, :160, :173)
8. In the dash merge-parent test, say that it writes <repo>/.claude/scripts/auto-pipeline.sh, makes <tmp>/repos/worktrees/<api>/<slug>, and sets a PR row with headRefName auto/<slug> with setPrs(); the harness has none of these today. (evidence: apps/dashboard/server.mjs:239, :248, :250; apps/dashboard/test/conductor.test.mjs:550-562)
9. In the lead-chat intro refresh test, use world(g, { github: true }) and add a project with a GitHub origin: the lead intro lists only repos with a GitHub remote. (evidence: apps/dashboard/server.mjs:6100-6101; apps/dashboard/test/conductor.test.mjs:603-607)
10. Write "None today" for the conductor test that queues a running -> running event (Breaking changes and step 13), and say how the queue-filter test makes the event (a run report fixture), or move the filter into a pure exported predicate of conductor.mjs with a unit test. (evidence: apps/dashboard/watch.mjs:82-91; grep of outcome: 'running' in apps/dashboard/test/)
11. In D17, subtract the refresh header and its blank lines from the batch room too, with one shared constant for the header text. (evidence: apps/dashboard/server.mjs:5998; apps/dashboard/conductor.mjs:16)
12. In D17's reason, write "plans 3e and 3c-2" instead of "3e and 3f": the parent plan has no 3f. (evidence: .plans/20261129-172836-conductor-parent.md:32-39)
13. Name the new conductor.test.mjs tests (intro refresh, queue filter, dash merge-parent, eventLine pr-update) in Affected files and in the "Tests for logic changes" hard rule. (evidence: .plans/20261203-205827-conductor-go.md:79, :115)

ADD THESE EDGE CASES:
- D18 when the PR list is not read yet or its last read failed (prLists[root] missing or with error): refuse with a "try again" text instead of 409 "no open PR".
- D17 when the registry changes between the room check in conductorDeliverOnce() and the hash check in chatMessage() (there are awaits between them).
- D17 lead chat: a refreshed intro can name a new repo, but the gh issue create allow rules are fixed at the chat start (leadArgs()); accept it or restart the lead chat.
- D17: a dashboard on another port changes the intro (--port), so every conductor gets a refresh; state that this is wanted.
- D20: a skipped event with no reason prints no trailing ": ".

Do not change anything the validation did not flag.
```

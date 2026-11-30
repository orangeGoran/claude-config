**Validation round:** 1

## Plan validation: 20261130-100003-fleet-waves.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Discrepancy / sibling plan] The plan calls `notifyMac({ title, subtitle, message }, '?fleet=1')`. The plan it waits for changes that signature to `notifyMac(proj, parts, query)`, and that plan's source test fails when a call does not start with `notifyMac(proj,`. — `.plans/20261130-100002-mute-per-project.md:55`, `:107`, `:137`; fleet plan `:5` (Waits for 100002), `:18`, `:138` — The new calls would not match the signature, and they would make 100002's test "every `notifyMac(` call starts with `notifyMac(proj,`" fail. The Context claim "the wave notifications go through the same notifyMac() path and obey it" is not defined for a notice that belongs to no project. — Use the 100002 signature. Name the project each notice belongs to: the canary's `proj` for `canary-pr` and `blocked`. Decide what a wave-level notice (`collect`, `done`) passes, and how it fits the 100002 test (a local `proj` variable, or an update of that test listed under Breaking changes).

- [Edge case / logic] Retry canary can never work. `fleetTick()` updates every member with `memberState()` before `stepWave()`. `retry` sets the canary back to `waiting` but keeps its `launchedAt`, so the old failed run still counts (`startedAt >= launchedAt - 5000`). The member goes back to `failed`, and the wave blocks again in the same tick. — fleet plan `:127` (count rule), `:138` (memberState before stepWave), `:139` (retry keeps `launchedAt`) — The e2e test "`retry` ... starts the same repo again" (`:173`) fails, and the button does nothing. — In `retry`, set `launchedAt` to the time of the action. An older run then does not count. Add a unit test: a member reset by retry with an old `failed` run stays `waiting`.

- [Edge case / wrong data] A live run from older templates is adopted as the wave's run. On "an upgrade run is already live", the member takes `launchedAt = Date.parse(bootstrapRunOf(root).startedAt)`, and the time rule then counts that run. That run can be a run of the superseded wave, or a chip run started before the pull. Its PR is for the old templates, but its merge starts the followers of the new wave. Also: `bootstrapUpgrade()` answers "already live" from `bootstrapChildren` before a status file exists, so `bootstrapRunOf(root)` is `null` and `.startedAt` throws. The members already saved as `starting` then get no `bootstrapUpgrade()` call, and after 10 minutes they turn `failed` ("no run started"). — `apps/dashboard/server.mjs:1185` (children check before any status), `:1187`, `:1125-1135`; fleet plan `:38`, `:127`, `:138`; phase 2 adds `templatesHash` to the upgrade run status (`.plans/20261127-230103-template-updates-collector.md:72`) — The canary gate is checked against the wrong templates, and one exception loses the rest of the starts. The plan saves `renderHash` per member (`:66`, `:129`) but never uses it. — Count a run only when its `templatesHash` is `wave.hash`, or its `hash` is `member.renderHash`. While the run is in `running` with no hash yet, use the time rule. Guard against a `null` status. When the live run is for another hash, keep the member `waiting` and try it again on the next tick, with no adoption. Add a unit test for this, and an e2e case for "the superseded wave's canary is still running when the new wave picks it".

- [Edge case / stale cache] `bootstrapStatusFresh()` compares the cache key with `mtime + ':' + bootstrapSkillMtime()`, but `bootstrapSkillMtime()` gives a value cached for 5 s (`skillStamp`). If a tick runs in the 5 s after a pull, the stamp is still the old one. The old cache entry then matches it and passes as "fresh", so the members come from the results of the old templates. — `apps/dashboard/server.mjs:1059-1064`, `:1072-1074`; fleet plan `:29`, `:136` — Gives wrong members (a project that is now outdated is left out, or an up-to-date one is put in). The Decision "the wave waits until every candidate has a fresh status for the new templates" is not met. — In `bootstrapStatusFresh()`, compute the skill stamp with no cache (`newestMtime()` of templates and scripts), or require the entry's check to have started after `newestMtime(WAVE_TEMPLATES)`. Add a test that changes a template and runs a tick at once.

- [Edge case / Decision broken] With no fleet file, the baseline is `t.ready ? t.hash : null`. If the templates are dirty or not pushed when the watcher first runs (for example, the main checkout has a local commit), `baseline` is `null`. When the templates later become ready, `t.hash !== null` starts a wave by itself on the drift that exists today. Also, `fleetAction()` does not say what it writes when there is no file. The dashboard test `pause` with the watcher off (`:146`) creates the file. If that file has `baseline: null`, the next tick starts a wave. — fleet plan `:28`, `:138`, `:139`, `:146` — This breaks "the merge of this plan never starts upgrades in every project at once". — Always save `baseline: t.hash`, because the hash exists also when `ready` is false. Make `fleetAction()` on a missing file create `{ v: 1, baseline: templatesState().hash, paused: false, waves: [] }` before it applies the action. Add an e2e case: the first tick sees dirty templates, the owner then commits and pushes, and no wave starts.

- [Contracts / would not work] The types of `now`, `startedAt` and `launchedAt` are not defined. `memberState()` uses `Date.parse(waveStartedAt)` (so `startedAt` is a string) and `member.launchedAt - 5000` (so `launchedAt` is a number). `newWave()` and `stepWave()` set both from the same `now`, and step 5 sets `launchedAt = Date.parse(...)` (a number). — fleet plan `:64-66`, `:127`, `:129`, `:132-133`, `:138` — With an ISO string, `launchedAt - 5000` is `NaN`, no run ever counts, and every start becomes `failed` after 10 minutes. With a number, `Date.parse(number)` is `NaN`. — In Contracts, give one type for each field (for example, ISO strings for `startedAt`, `endedAt`, `launchedAt` and `collect.at`, with `Date.parse()` everywhere). Say whether `now` in the pure functions is a number or a string, and add a unit test that uses the types that `fleetTick()` passes.

- [Edge case / wave stops] A canary in state `skipped` has no rule. `bootstrapUpgrade()` answers "nothing to upgrade" when the project became up to date after the wave started (a manual upgrade, or Next canary that picks a project that was upgraded by hand). Step 5 then sets `state: 'skipped'`, but the `canary` stage rules handle only `merged | same | failed | closed | pr`. — fleet plan `:132`, `:138`; `apps/dashboard/server.mjs:1184` — The wave stays in `canary` with `canary` set, and nothing starts again. — Treat a `skipped` canary as `same` (`canary: null`, then the next pick). Add a unit test.

- [Edge case / missed wave] `templatesState()` caches `templatesHash()` by `newestMtime(WAVE_TEMPLATES)`. `newestMtime()` reads only the mtimes of the files, not of the folders. A commit that only deletes a template file changes no mtime of the files that stay, so the hash in the cache does not change, and no wave starts. — `apps/dashboard/server.mjs:1049-1058`; fleet plan `:137` — A real template change is not seen. — Add the file count, or the mtimes of the folders, to the cache key, or compute the hash on each tick (measure its cost first, with the command that measured it in the plan).

### Non-blocking concerns

- [Edge case] The notification group key is `'plans-' + query`, so all fleet notices share `plans-?fleet=1`. A newer notice (for example `done`) replaces the one before it (`collect`) in Notification Center. — `apps/dashboard/server.mjs:2349`; the submodule notice makes the key unique with an extra query part (`:2714`) — Add `&n=<notice key>` to the query.
- [Edge case] The check for the dashboard's own repo uses only `realpathSync`. `ownRepo()` also counts a worktree of the dashboard repo (`gitCommonDir`). — `apps/dashboard/server.mjs:2532-2538`; fleet plan `:138` — Call `ownRepo(proj)`.
- [Clarity] "when any project with a bootstrap.json gives `undefined`, return" also waits for projects that can never be members (the dashboard's own repo has `.claude/bootstrap.json`, and some projects have no `issuesUrl`). `bootstrapStatusFresh()` as defined also gives `undefined` for `missing`, because a missing project has no cache entry. — `apps/dashboard/server.mjs:1071`; fleet plan `:136`, `:138` — Wait only for the candidate pool (with `issuesUrl`, not own repo), and pass `{ state: 'missing' }` through.
- [Edge case] The collect stage does not say what happens when `collect.ok` stays `null` (a crash between the save of `collect.at` and the result), or when `startBootstrapCollect()` answers `ok: false` for a reason other than "nothing to collect" ("a collect run is already live", or a failed spawn). — fleet plan `:32`, `:134`, `:138`; phase 2 `startBootstrapCollect` answers (`.plans/20261127-230103-template-updates-collector.md:154`) — Define both cases (for example: `done`, with `collect.output` shown in the drawer).
- [Edge case] "Mark the newest running wave `superseded`" leaves a `blocked` wave as `blocked` when a newer hash comes. — fleet plan `:33`, `:138` — Mark every wave that is not `done` as `superseded`.
- [Performance] `fleetView()` runs `templatesState()`, which makes 3 synchronous git calls, on each `GET /api/fleet`. The drawer requests it every 5 s. — fleet plan `:137`, `:139`, `:142` — Cache the result for a few seconds, or reuse the result of the last tick.
- [Page] `renderFleet()` sets a new 5 s timer each time it runs, and each button click also calls it, so the timers add up. — fleet plan `:142`; the Scout pattern `apps/dashboard/page/app.js:5860` — Keep one timer handle and clear it before you set it again.
- [Scope / Goal] The goal says "a template change on claude-config `main`", but the ready check accepts any pushed upstream branch. A pushed feature branch in the main checkout would start a wave on templates that are not merged. — fleet plan `:9`, `:27` — Also require that the checked-out branch is the base branch.
- [Template gap] `fleetRows(projects, wave, statusOf)` must give `self` and `no-github`, but the signature has no own-repo input. — fleet plan `:68`, `:135` — Pass an `isSelf(name)` function, or a flag on each row.
- [Tests] The e2e tests have no case for the `start` action (success, refused when not `ready`, refused when a wave for the hash exists), for `retry` refused on a wave that is not blocked, or for `next` refused on a wave that is not blocked. The `differ` values of the test repos come from changed answers (`:145`, `:191`). Assert that they differ before a test depends on which repo is the canary. — fleet plan `:139`, `:165-181`.
- [Scope / Waits for] Only 100002 is a `Waits for` line. Step 0 stops with BLOCKED when phase 2 or PR #21 is not merged, but the watcher starts a plan at most once. — fleet plan `:5`, `:124` — Add `Waits for` lines for the collector plan (230103) and the conductor plan (172837) being merged.
- [Docs] `docs/roadmap.md:33` says that phases 3–5 are not written yet, and the parent plan says "plan not written yet" for phase 3 (`.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:35`). Step 15 updates only the parent. — Name this plan in the parent plan now, and update the roadmap line in step 15.
- [Race, accepted] When `ownsWatcher()` is true because the lock is gone or stale, `fleetAction()` writes without `fence()`. Another dashboard can take the lock between the read and the rename. The risk is small. Say in the doc that a lost action is possible in this case.

### Edge cases the plan should address

- Retry after a failed canary, with the old run still in the status file — the canary goes back to `failed` at once.
- The canary of a superseded wave is still running when the new wave picks the same project — the old run is adopted.
- A chip click and the wave start in the same second (`bootstrapChildren` with no status yet) — `bootstrapRunOf()` gives `null`, and the code throws.
- A tick in the first 5 s after a pull — the cached skill stamp makes an old status look fresh.
- The first tick with templates that are dirty or not pushed — the baseline becomes `null`, and a later automatic wave starts on the drift of today.
- A canary that becomes `skipped` ("nothing to upgrade") — the wave stops.
- A commit that only deletes a template file — no wave starts.
- A crash after `collect.at` is saved — `collect.ok` stays `null`.
- `startBootstrapCollect()` answers "already live" (the owner clicked the phase 2 chip) — the end of the wave is not defined.
- A blocked wave when a newer hash comes — it stays blocked.
- Two fleet notices in one tick — the second replaces the first.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (on `main` they do, except the phase 2 and PR #21 symbols, which are not merged yet; the `notifyMac()` signature does not match the 100002 plan that this plan waits for)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (the `notifyMac(proj,` test of 100002 is not listed)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the two phase 3 open decisions are taken openly)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (the `start` action and the refused `retry`/`next` are not covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected (the types of the time fields are not defined)
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists in `.claude/scripts/`; the rule is in `changelog.d/AGENTS.md`)

```
Update the plan at .plans/20261130-100003-fleet-waves.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Use the notifyMac(proj, { title, subtitle, message }, query) signature that plan 20261130-100002 adds. Name the project of each fleet notice (the canary's proj for canary-pr and blocked). Decide what the wave-level notices (collect, done) pass, and how they pass 100002's source test that every call starts with "notifyMac(proj,". List that test under Breaking changes if it changes. (evidence: .plans/20261130-100002-mute-per-project.md:55, :107, :137; fleet plan :18, :138)
2. Make Retry canary set the canary's launchedAt to the time of the action, so its old failed run no longer counts in memberState(). Add a unit test: a member reset by retry with an old failed run stays waiting. (evidence: fleet plan :127, :138, :139)
3. Count a run for a member only when its status templatesHash is wave.hash, or its hash is member.renderHash. Use the time rule only while the run is running and has no hash yet. On "an upgrade run is already live" for another hash, keep the member waiting and try again on the next tick, with no adoption. Guard bootstrapRunOf(root) === null after "already live" (bootstrapChildren answers before a status file exists). Add the unit tests, and an e2e case where the superseded wave's canary still runs. (evidence: apps/dashboard/server.mjs:1185-1187, :1125-1135; .plans/20261127-230103-template-updates-collector.md:72; fleet plan :38, :127, :138)
4. Make bootstrapStatusFresh() use a skill stamp with no cache (newestMtime of templates and scripts), not the 5 s cached bootstrapSkillMtime(), or require the entry's check to have started after newestMtime(WAVE_TEMPLATES). (evidence: apps/dashboard/server.mjs:1059-1064, :1072-1074; fleet plan :136)
5. Always save baseline: t.hash on the first tick, also when ready is false. Make fleetAction() on a missing fleet file create { v: 1, baseline: templatesState().hash, paused: false, waves: [] } before it applies the action. Add an e2e case: a dirty first tick, then commit and push, and no wave starts. (evidence: fleet plan :28, :138, :139, :146)
6. In Contracts, give one type for startedAt, endedAt, launchedAt and collect.at (for example ISO strings, read with Date.parse()), and say what type `now` is in memberState(), newWave() and stepWave(). Make the 5 s rule and the 10-minute timeout use those types. (evidence: fleet plan :64-66, :127, :129, :132-133, :138)
7. Add a canary-stage rule for a skipped canary ("nothing to upgrade"): treat it like same (canary: null, next pick). Add a unit test. (evidence: fleet plan :132, :138; apps/dashboard/server.mjs:1184)
8. Make the templatesHash() cache in templatesState() also see a deleted file (add the file count or the folder mtimes to the key, or do not cache it). (evidence: apps/dashboard/server.mjs:1049-1058; fleet plan :137)

SHOULD FIX:
1. Make each fleet notice's query unique (for example ?fleet=1&n=<notice key>), so a second notice does not replace the first. (evidence: apps/dashboard/server.mjs:2349, :2714)
2. Use ownRepo(proj) for the own-repo check, not only realpathSync. (evidence: apps/dashboard/server.mjs:2532-2538)
3. Wait only for the candidate pool (issuesUrl, not own repo) in the freshness check, and let bootstrapStatusFresh() pass { state: 'missing' } through. (evidence: apps/dashboard/server.mjs:1071; fleet plan :138)
4. Define the collect stage for collect.ok === null after a crash, and for an ok: false answer other than "nothing to collect". (evidence: fleet plan :134, :138)
5. On a newer hash, mark every wave that is not done as superseded, also a blocked one. (evidence: fleet plan :138)
6. Cache templatesState() for GET /api/fleet (3 synchronous git calls each 5 s). (evidence: fleet plan :137, :142)
7. Keep one 5 s timer handle in renderFleet(). (evidence: fleet plan :142; apps/dashboard/page/app.js:5860)
8. Require that the checked-out branch is the base branch in the ready check (the goal says main). (evidence: fleet plan :9, :27)
9. Give fleetRows() an own-repo input for the self rows. (evidence: fleet plan :68, :135)
10. Add e2e cases for the start action (success, not ready, a wave exists), and for retry and next refused on a wave that is not blocked. Assert that the differ values of the test repos differ before a test depends on the canary pick. (evidence: fleet plan :139, :145, :165-181)
11. Add Waits for lines for the collector plan (20261127-230103) and the conductor plan (20261129-172837) being merged. (evidence: fleet plan :5, :124)
12. Name this plan in the phase 3 entry of the parent plan, and update docs/roadmap.md:33 in step 15. (evidence: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:35; docs/roadmap.md:33)

ADD THESE EDGE CASES:
- Retry after a failed canary while the old run is still in the status file
- The canary of a superseded wave still runs when the new wave picks the same project
- A chip click and a wave start in the same second (no status file yet)
- A tick in the first 5 s after a pull (cached skill stamp)
- The first tick with dirty or unpushed templates
- A canary that becomes skipped
- A commit that only deletes a template file
- A crash after collect.at is saved; startBootstrapCollect() answers "already live"
- A blocked wave when a newer hash comes
- Two fleet notices in one tick

Do not change anything the validation did not flag.
```

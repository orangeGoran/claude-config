**Validation round:** 2

## Plan validation: 20261202-213119-upgrade-stale-event.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 edits hold. `upgradeStale(savedKey, run, bs)` → `{ key, event }` is consistent across Deviations, Steps 1–2, Unit tests and Harness constraints. `bootstrapCache` is in scope and `busy` behaves as the plan says. `prState` is fresh during a tick. No blocking issue. The remaining findings are wrong line numbers, a collision with the open mute-per-project plan (it changes the `notifyMac()` signature), one docs paragraph the plan does not update, a notification link the page does not handle, and two weak e2e assertions.

### Round-1 edits checked

- `upgradeStale()` contract (step 1). The order is keep → stale → clear. Keep (`bs` null, `bs.state === 'error'`, `run?.state === 'pr' && run.prState === undefined`) is checked first, so an unknown PR state never reaches clear. Stale needs an integer `run.pr.number`, `prState === 'OPEN'`, `bs.state === 'outdated'`, a string `bs.hash` and `run.hash !== bs.hash`. The key `<number>:<hash>` gives one event per PR and per templates hash. Clear covers `run` null, `running`, `failed`, `MERGED`, `CLOSED`, `ok`, `missing` and an outdated status with no hash. Steps 1 and 2, Tests → Unit tests and Deviations all say the same thing. A status file torn during a write (`upgrade-run.mjs:106` writes it with no rename) can read as `null` and clear the key. Each such write happens while a run is live (`state: 'running'`), which clears the key anyway, so this gives no repeat.
- `bootstrapCache.get(root)?.busy` (step 4). `bootstrapCache` is a module-level `const` (`server.mjs:1130`), so a function placed after `checkWatchedSubs()` (`server.mjs:2921`) can read it. `busy: true` is set when a refresh starts (`server.mjs:1140`), and `bootstrapStatus()` returns the old `c.result` while busy (`server.mjs:1139`, `1158`). `busy: false` is set when the result is stored (`server.mjs:1154`). So reading it "after the call" catches both a refresh that this call started (key change or the 10-minute TTL) and one that is already running. Effect: with the 10-minute TTL, about one tick in ten keeps the key. That is correct and harmless.
- `prState` during a tick. `watchTick()` awaits `refreshPrList(p)` for every project before the `watchProject()` loop (`server.mjs:3546-3556`). `bootstrapRunOf()` reads `prLists[root]?.allByBranch?.[s.branch]?.state` (`server.mjs:1198`). A failed read keeps the old `allByBranch`, which is `{}` after a start (`server.mjs:2222`). The keep rule covers that case.
- Step 7 ordering. `next = { ...saved, … }` (`server.mjs:3342`) carries `upgradeStale` over. Step 5c runs before `saveWatch()` → `addEvents()` → notifications (`server.mjs:3501-3523`). That matches the at-most-once rule.
- E2E steps 1–6. The fake gh keys its data by folder name (`watcher.test.mjs:43`) and serves `pulls?state=all` from `list.json` (`watcher.test.mjs:49-55`). `prRow()` and `setPrs()` exist (`watcher.test.mjs:156-167`). The notifier logs `$*` (`watcher.test.mjs:227`). The bootstrap setup mirrors `dashboard.test.mjs:3964-3977`. Steps 1–5 work and can fail. Step 6 is weak (see below).

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancies] The line references are off by 4 to 7 lines. Actual locations: `c.busy` is at `server.mjs:1139-1140` (the plan says `1132-1135`); `prState` is at `server.mjs:1198` (plan: `1193`); the failed read that keeps `allByBranch` is at `server.mjs:2222` (plan: `2217`); `upsOf('bad')` is at `app.js:786` (plan: `782`); `upAll` is at `app.js:866-867` (plan: `862-863`). The symbols and the reasoning are right. Suggestion: cite symbols, or fix the numbers.
- [Scope / sibling plans] The open plan `.plans/20261130-100002-mute-per-project.md:62,123,157` changes `notifyMac(parts, query)` to `notifyMac(proj, parts, query)`. It also adds a page test that fails on any `notifyMac(` call that does not start with `proj, ` or `voice, `. If 100002 merges first, the literal call in step 6 passes the parts object as `proj` and the query as the parts, so the title and message are lost, and the 100002 test fails. Suggestion: in step 6, say "use the `notifyMac` signature on the branch (after 100002: `notifyMac(proj, {...}, query)`)", and say that the comment must not contain the text `notifyMac(`.
- [Scope / sibling plans] The fleet-waves plan (`.plans/20261130-100003-fleet-waves.md:11,34`, planned) will start upgrade runs by itself on a new templates hash. A stale-PR project is outdated, so it becomes a wave member. After 100003, the "Start the upgrade again" text and notification can tell the owner to do what the wave does anyway. Suggestion: add one Context line that names 100003 and says the event text stays valid until then. 100003 can then mute the event or change its text.
- [Docs] `docs/plans-dashboard.md:358` lists every server notification ("when it starts a plan by itself, when such a start fails, …"). The plan adds a new notification but changes only the events table and the upgrade paragraph. Suggestion: add "when an open upgrade PR is stale" to that list in step 13.
- [Edge / UX] The notification link `?upgrade=<name>` (step 6) is not handled by the page. The page reads `sel`, `scout` and `checklist` only (`app.js:1093`, `7874`, `7880`), and `docs/plans-dashboard.md:217` lists the known queries. A click opens the plain Dashboard. This mirrors the `sub=` trick of submodule-behind, but that link also carries `checklist=`, which the page acts on. Suggestion: use `?sel=` with the upgrade chat key (`<project>/bootstrap-upgrade-<hash>`, the `data-upgo` key of `upRow`, `app.js:807`) plus a unique extra parameter, or say in the docs that the click only opens the Dashboard.
- [UI claim] "↻ start again" shows only when `sp.issuesUrl` is set (`app.js:811`). The Goal, step 13 and the Browser test say the stale row always has it. Suggestion: say "with **↻ start again** (projects with a GitHub origin)", and give the browser-test project an `issuesUrl`.
- [Tests] E2E step 6 ("a registered project without `bootstrap.json` gets no `upgrade-stale` event") can only fail if that project also has a `state: 'pr'` status file with an OPEN PR at an older hash. Without that, no code path could emit the event. Suggestion: give it the same status file and PR row as step 2.
- [Tests] E2E step 4 checks only the event count. Suggestion: also assert that the notification count for `upgstale · upgrade PR stale` is still 1. The notification has its own loop in step 7, so it can repeat on its own.

### Edge cases the plan should address

- The PR is outside the 200 newest PRs (`listPrs`, `server.mjs:2176-2186`, two pages of 100). `prState` stays `undefined`, so the key is kept and no event comes for that PR. Write this down as a known limit.
- A failed `gh` read after good reads keeps the old `allByBranch` (`server.mjs:2222`). A PR closed on GitHub during an outage still reads `OPEN`, so one false stale event is possible. It is rare; a Harness-constraints line is enough.
- Mute-per-project or fleet-waves merges first (see above).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (symbols yes; several line numbers off by 4–7)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `upgradeStripOf` at `app.js:783`, `866`, and the test at `dashboard.test.mjs:597`; `eventLine` in `dash.mjs:96`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (no open decision taken; the sibling-plan collisions with 100002 and 100003 are not named)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — no new endpoint; the watcher event and the page row are covered
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (the notification list at `docs/plans-dashboard.md:358` is not updated)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261202-213119-upgrade-stale-event.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Fix the line references or cite symbols only: c.busy is server.mjs:1139-1140, prState is server.mjs:1198, the failed PR read is server.mjs:2222, upsOf('bad') is app.js:786, upAll is app.js:866-867. (evidence: server.mjs:1139, 1198, 2222; app.js:786, 866)
2. In step 6, say to use the notifyMac signature on the branch: after .plans/20261130-100002-mute-per-project.md merges it is notifyMac(proj, {...}, query), and its page test rejects any other call form. Also say the comment must not contain the text "notifyMac(". (evidence: .plans/20261130-100002-mute-per-project.md:62,123,157)
3. Add a Context line that names .plans/20261130-100003-fleet-waves.md: it will start upgrade runs by itself, so its plan decides whether the upgrade-stale text or notification changes then. (evidence: .plans/20261130-100003-fleet-waves.md:11,34)
4. In step 13, also add "when an open upgrade PR is stale" to the list of server notifications. (evidence: docs/plans-dashboard.md:358)
5. Make the notification click useful: use ?sel=<project>/bootstrap-upgrade-<hash> (the upRow data-upgo key) plus a unique extra parameter, or say in the docs that a click only opens the Dashboard. (evidence: app.js:1093, 7874, 7880; app.js:807; docs/plans-dashboard.md:217)
6. Say that "↻ start again" shows only for a project with a GitHub origin (sp.issuesUrl), in the Goal, step 13 and the Browser test, and give the browser-test project an issuesUrl. (evidence: app.js:811)
7. E2E step 6: give the project without bootstrap.json the same stale status file and OPEN PR row as step 2, so the assertion can fail. (evidence: plan E2E step 6; server.mjs:1136)
8. E2E step 4: also assert that the notification count for "upgstale · upgrade PR stale" is still 1. (evidence: server.mjs:3519-3523, the separate notification loop)

ADD THESE EDGE CASES:
- An upgrade PR outside the 200 newest PRs keeps prState undefined, so no event comes for it (server.mjs:2176-2186). Note it as a known limit.
- A failed gh read after good reads keeps the old PR states (server.mjs:2222), so a PR closed during a gh outage can give one false stale event. Note it under Harness constraints.

Do not change anything the validation did not flag.
```

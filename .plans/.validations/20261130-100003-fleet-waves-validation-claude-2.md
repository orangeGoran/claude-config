**Validation round:** 2

## Plan validation: 20261130-100003-fleet-waves.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes checked: F1 (notifyMac(proj, …)), F2 (Retry sets `launchedAt`), F3 (templatesHash/renderHash rule), F4 ("already live" → waiting), F5 (`checkFrom`), F6 (baseline always a hash), F7 (ISO times), F8 (skipped = same), F9 (no hash cache), F11 ("not recorded"), F12, F13, F14, F15, F17–F23 all landed and agree across Decisions, Contracts, Steps and Tests. One new defect comes from the F3 rule combined with the `startedAt` bound (B1), and a few smaller gaps are listed below.

### Blocking issues

- [Edge case / wrong data] An "upgrade PR #n is open" refusal is never adopted when that PR's run started before the wave (or before `launchedAt`), so the member times out to `failed` after 10 minutes, and a canary then blocks the wave. — Plan line 37 says "'upgrade PR #n is open' (a PR of the same `renderHash`) is adopted by the same rule", but the rule (line 36, step 1 line 142) also needs `Date.parse(run.startedAt) >= Date.parse(member.launchedAt || wave.startedAt) - 5000`. `bootstrapUpgrade()` gives this answer only when `run.state === 'pr' && run.hash === bs.hash` and the PR is open (`apps/dashboard/server.mjs:1188-1189`). That PR always comes from an earlier run, so its `startedAt` is before `launchedAt`. A real case: wave 1 opens PR #12 for `web`, and the owner does not merge it. A later template edit does not change the rendered output for `web` (same `renderHash`), so `web` is still `outdated` (`saved !== hash`, `server.mjs:1087`) and becomes a member of wave 2. Its start is refused with "PR #12 is open", it stays `starting`, `memberState()` never counts the run, and after 10 minutes it is `failed` ("no run started"). As the canary it blocks the wave. The e2e case "A run of older templates is not adopted" (line 197) hits the same path. The fake script writes `hash` = the repo's `bootstrapHash` (line 161), and the real templates never change in the tests, so after the old run ends in `pr`, `bootstrapUpgrade()` answers "upgrade PR #n is open", not a new start. The expected "new line in `upgrade-args.log`" never comes. — Fix: on the "upgrade PR #n is open" answer, set the member straight from `bootstrapRunOf()`: `state: 'pr'` (or `merged`/`closed` by `prState`), its `pr`, and `endedAt`. Or let `memberState()` count a `pr` run with `run.hash === member.renderHash` with no `startedAt` bound, because the same rendered files are the same PR. Add a unit test and an e2e case: an open PR of the same `renderHash` from before the wave → the member shows `pr`, with no start and no timeout. In the "older templates" e2e case, make the old run's `hash` differ from the new `renderHash`: change the repo's answers between the two waves, or let the fake write a given `hash` from `fake-upgrade.json`.

### Non-blocking concerns

- [Discrepancy] Context line 20 says the 100002 `notifyMac()` "sends nothing when `proj.mute` is true", and that its page test accepts calls that start with `notifyMac(proj` or `notifyMac(projects.find`. The 100002 plan reads the mute from the registry by name (`mutedNow(proj.name)`, `.plans/20261130-100002-mute-per-project.md:24,63,124`), and its test regex is `/notifyMac\((?!proj, |voice, )/` (line 158). The fleet calls still pass, because they are `notifyMac(proj, …`. But `FLEET_PROJ = { name: 'fleet', mute: false }` is muted when a registered project named `fleet` is muted, because `mute: false` is never read. — Fix the Context text. Give `FLEET_PROJ` a name that no project can have (`safeName()` refuses it, for example `'(fleet)'`), or say that a project named `fleet` mutes the wave notices.
- [Test harness] `envFor()` sets `DASH_NO_NOTIFY: '1'` (`apps/dashboard/test/watcher.test.mjs:93`), and `notifyMac()` returns at once when it is set (`server.mjs:2344`). The fleet server's extra env in step 13 names only `DASH_NOTIFIER`. With that env, no notifier line is ever written, and the notice assertions fail. — Copy `mainEnv()` (`watcher.test.mjs:118`): `DASH_NO_NOTIFY: ''`, `DASH_NOTIFIER: path.join(bin, 'notifier')`, `NOTIFY_LOG`.
- [Test harness] The fake upgrade script reads its default `templatesHash` "from an env value the test sets" (step 13). The server gives its spawn the env from its own start (`ENV = { ...process.env, … }`, `server.mjs:160-170`), so the value cannot follow the pushes that each case makes. The cases pass only through the `renderHash` branch of the rule, so the `templatesHash` branch is not tested end to end. — Let the fake compute `templatesHash(process.env.DASH_WAVE_TEMPLATES)` by importing `render.mjs`, or read the hash from a file that the test writes.
- [Edge case] A canary start that is refused with "already live" resets `wave.canary = null` and `tried: false` (step 6). When the live run is the owner's chip run of the wave's templates, the next tick's `memberState()` adopts it as `running`. Then `pickCanary()` skips that member, because it is not `waiting`, and starts a second project. Two runs then go during the canary stage, and the first project is no longer the canary. — Keep `wave.canary` on that member, and let `stepWave()` start the canary again when its state is `waiting`, or adopt the member as the canary when `memberState()` counts its run.
- [Ambiguity] Step 7 says "no file → first the baseline file of step 5". Step 5 writes through `saveFleet()`, which calls `fence()` (`server.mjs:2254`) and throws `LOST_LOCK` in a dashboard that does not hold the lock. That is the case of the dashboard test in step 14 (watcher off). — Say that the baseline write in `fleetAction()` uses the same non-fenced write path (PID temp file + rename) when `!holdsLock()`, and that this path also keeps `WAVES_KEPT`.
- [Contradiction] Step 6 says that when `startBootstrapCollect()` "gives a promise, the answer is written on the next tick". But `stepWave()` turns `collect.ok === null` at the start of the next step into "not recorded" (step 2 line 149), so a promise answer would always read as a crash. Phase 2 defines a synchronous spawn (`.plans/20261127-230103-template-updates-collector.md:154`). — Drop the promise clause, or `await` nothing and write that the function is synchronous (step 0 can check that it is not `async`).
- [Performance] `fleetView()` runs `fleetRows(…, isSelf)` on every `GET /api/fleet` (every 5 s while the drawer is open). If `isSelf` is `ownRepo()`, each call is up to 2 `execFileSync('git', …)` per project (`server.mjs:2525-2538`). F18 removed git from the GET, and this brings it back. — Use `proj.root === DASH_REPO`, as `fullState()` does (`server.mjs:665`), or keep the `ownRepo()` results of the last tick.
- [Edge case] The ready check uses `git status --porcelain -- .`, which does not list ignored files. A Finder `.DS_Store` or another ignored file in the templates folder would change `templatesHash()` (if phase 2 hashes every file) with no commit, and so start a wave. — Add `--ignored` to the status check, or check that phase 2's `templatesHash()` hashes only tracked files.
- [UI] `post()` already shows `r.output` in an `alert()` (`apps/dashboard/page/app.js:3357`). Step 10 says the click handler "shows `output` when `ok` is false", which would show it twice. — Rely on `post()`.
- [Edge case] A member whose project is removed from the registry during a wave: `bootstrapUpgrade(projByName(name))` gets `undefined` and throws on `proj.root` (`server.mjs:1182`). The fleet tick logs it, and the member stays `starting` until the timeout. — Skip a start for an unknown project with `state: 'failed'`, `error: 'project not registered'`.
- [Docs] `docs/roadmap.md:33` still says "phases 3–5 are not written yet", and the plan updates it only at the end (step 16). Its other phase lines name plans that are planned. — Optional: note there that phase 3 is planned (`.plans/20261130-100003-fleet-waves.md`).

### Edge cases the plan should address

- An open upgrade PR of the same `renderHash` from an earlier wave or a chip run, when a new wave starts — today it times out to `failed` (B1).
- A chip run of the canary project that starts in the same minute as the wave's canary start — two canaries (see above).
- An ignored or untracked-but-ignored file in the templates folder changes the hash with no commit.
- A project removed from the registry while it is a wave member.
- A registered project named `fleet` that is muted.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (Context line 20 misstates the 100002 guard and test regex)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `bootstrapStatus`, `bootstrapUpgrade`, `ownsConductors`, `notifyMac`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no login, no resource id: stated)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the e2e "older templates" case cannot pass as written; the notifier env is missing)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-100003-fleet-waves.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make an "upgrade PR #n is open" refusal adopt the open PR. bootstrapUpgrade() gives that answer only for a run with state pr and hash === bs.hash, and that run always started before launchedAt, so the startedAt bound in memberState() never counts it, and the member times out to failed (a canary then blocks the wave). Either set the member from bootstrapRunOf() at once (state pr/merged/closed by prState, pr, endedAt), or let memberState() count a pr run with run.hash === member.renderHash with no startedAt bound. Update Decisions line 37, step 1, step 6, and add a unit test and an e2e case (an open PR of the same renderHash from before the wave → the member shows pr, no start, no timeout). In the e2e case "A run of older templates is not adopted", make the old run's hash differ from the new renderHash (change the repo's answers between the waves, or let fake-upgrade.json set hash), else bootstrapUpgrade() answers "PR open" and no new line reaches upgrade-args.log. (evidence: apps/dashboard/server.mjs:1188-1189; plan lines 36-37, 142, 197, 161)

SHOULD FIX:
1. Correct Context line 20: the 100002 guard is mutedNow(proj.name) read from the registry, and its test regex is /notifyMac\((?!proj, |voice, )/. Give FLEET_PROJ a name no registered project can have, or document that a muted project named "fleet" mutes the wave notices. (evidence: .plans/20261130-100002-mute-per-project.md:24,63,158)
2. In step 13, give the fleet test server DASH_NO_NOTIFY: '', DASH_NOTIFIER and NOTIFY_LOG, as mainEnv() does; envFor() sets DASH_NO_NOTIFY: '1' and notifyMac() then sends nothing. (evidence: apps/dashboard/test/watcher.test.mjs:93,118; apps/dashboard/server.mjs:2344)
3. Let the fake upgrade script compute templatesHash(DASH_WAVE_TEMPLATES) itself (import render.mjs), or read it from a file the test writes; the server's spawn env is fixed at its start. (evidence: apps/dashboard/server.mjs:160-170)
4. When a canary start is refused with "already live", keep wave.canary on that member, and let stepWave() start it again or adopt it, so a chip run that memberState() adopts as running does not make pickCanary() start a second project. (evidence: plan step 6, step 2)
5. In step 7, say that the baseline write of fleetAction() on a missing file uses the non-fenced PID temp file + rename when !holdsLock() (saveFleet() calls fence() and throws LOST_LOCK), and that this path also keeps WAVES_KEPT. (evidence: apps/dashboard/server.mjs:2254)
6. Remove the "when it gives a promise" clause of step 6. startBootstrapCollect() is synchronous in phase 2, and a later answer would always read as "not recorded" in stepWave(). (evidence: .plans/20261127-230103-template-updates-collector.md:154; plan line 149)
7. In fleetView(), use proj.root === DASH_REPO (as fullState() does) or the last tick's ownRepo() results for isSelf, so GET /api/fleet does not run git per project every 5 s. (evidence: apps/dashboard/server.mjs:665, 2525-2538)
8. In the ready check, add --ignored to git status, or confirm that templatesHash() hashes only tracked files, so an ignored .DS_Store does not start a wave. (evidence: plan step 4)
9. In step 10, do not show output a second time: post() already alerts r.output. (evidence: apps/dashboard/page/app.js:3357)
10. In step 6, give a start for a project that is no longer registered state failed with error 'project not registered', instead of calling bootstrapUpgrade(undefined). (evidence: apps/dashboard/server.mjs:1182)

ADD THESE EDGE CASES:
- An open upgrade PR of the same renderHash from an earlier wave or a chip run, when a new wave starts.
- A chip run of the canary project in the same minute as the wave's canary start.
- An ignored file in the templates folder changes the hash with no commit.
- A project removed from the registry while it is a wave member.
- A muted registered project named "fleet".

Do not change anything the validation did not flag.
```

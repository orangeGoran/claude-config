**Validation round:** 1

## Plan validation: 20261202-213119-upgrade-stale-event.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Edge cases / idempotency] The plan keeps the saved `upgradeStale` key when the templates hash is not known yet, but not when the PR state is not known yet. After a restart with a failing gh, the key is lost and the same event and notification come again. — `apps/dashboard/server.mjs:1193` (`prState: prLists[root]?.allByBranch?.[s.branch]?.state`), `server.mjs:2217` (when the first read fails, `allByBranch` is `c.allByBranch || {}`, which is `{}` after a start), plan Step 1 (`run.prState === 'OPEN'` is required, else `null`) and Step 4 (`st` null → `next.upgradeStale = null`). — Example: PR #41 is stale, and `watch.json` has `41:<hash>`. The dashboard restarts while gh is offline. `prState` is `undefined`, so `upgradeStale()` gives `null` and step 5c writes `upgradeStale: null`. When gh works again, `41:<hash>` differs from `null`, so the watcher sends a second `upgrade-stale` event and a second notification. This breaks the documented rule "Events are written at most once: … never repeats one" (`docs/plans-dashboard.md:487`) and the plan's own deviation, which keeps the key so that a restart does not repeat the event (plan line 49). — Fix: in `checkUpgradeStale()`, when `run.state === 'pr'` and `run.prState` is undefined (the PR list has no row for the branch, or `prLists[root].error` is set), keep `next.upgradeStale = saved.upgradeStale ?? null`, as for `bs === null`. Add a unit or watcher case for it: a saved key, then a tick with an unknown PR state, then a tick with OPEN again gives no second event. For example, put a `fail-list` file in the fake gh folder for one tick, or write a status file whose branch has no PR row.

### Non-blocking concerns
- [Discrepancy] Breaking changes says that the header counter `upAll('bad')` now counts a stale PR. No such counter exists: `upAll` is called only with `'live'` and `'ok'`. — `apps/dashboard/page/app.js:862-863`. The Browser test also names "the header counters (blocked or failed)" (plan line 126). — Fix both statements: the header counts only "running" and "to review", so a stale row adds no header count.
- [Tests can fail] The 200-character loop in `conductor.test.mjs` builds its event with no `prHash` or `hash` fields. Adding only the type name to the list does not test the new values. — `apps/dashboard/test/conductor.test.mjs:82-84`. — Also add `prHash: big, hash: big` to the event object `e` in that loop.
- [Tests can fail] E2E step 6 says "the dashboard's own repo gets no event (covered by the DASH_REPO skip)", but it asserts on a project without `bootstrap.json`. That project goes through the `state: 'missing'` path (`server.mjs:1131`), not the `DASH_REPO` skip. The skip has no test. — Rename the assertion to what it tests (a project with no `bootstrap.json`), or drop the `DASH_REPO` claim.
- [Test setup] The fake gh picks its data folder by the basename of the cwd (`apps/dashboard/test/watcher.test.mjs:43`). The repo folder must be named `upgstale` (for example `makeRepo('upgstale')` plus `git init`), not `upgrade-repo` as in the dashboard test (`apps/dashboard/test/dashboard.test.mjs:3695`). Write the folder name into step 12 / E2E step 1.
- [Test assertion] `NOTIFY_LOG` collects the notifications of all tests in the file (`watcher.test.mjs:188`). Count only the lines that contain `upgstale · upgrade PR stale`, so that "one line" does not count other notifications.
- [Page robustness] Step 9 compares `run.hash !== sp.bootstrapHash`. Today the earlier `sp.bootstrap !== 'outdated'` return protects the code when `bootstrapHash` is `null` (`app.js:4135`, `server.mjs:705,710`). An explicit `sp.bootstrapHash &&` in the condition makes the rule match the watcher helper (`bs.hash` is a string) and protects it from later changes.
- [Contracts] `dash.mjs events` also prints `eventLine()` (`apps/dashboard/dash.mjs` imports it). The plan lists only the conductor and `/api/events` as consumers. Add `dash events <group>` as a consumer. It gets the new line with no further change.
- [Parent plan] The parent `.plans/20261129-172836-conductor-parent.md` "Plans, in order" (lines 32-38) does not list this add-on to 3a. AGENTS.md says that the parent holds the ordered child plans. Add one line under item 1 (3a), or say in Context why the plan is not listed.
- [Docs] The conductor intro (`apps/dashboard/conductor.mjs:123`, "merged PRs, run outcomes, plans that started") and `docs/plans-dashboard.md:548` list example event kinds. They do not need a change, but the plan can say so in one line (no change: the examples are not a full list).
- [Notification link] `'?upgrade=' + name` opens the dashboard root, because the page reads no `upgrade` query. This is acceptable, as the plan says. A `?sel=` of the upgrade chat (when it exists) would open the row. This is optional.

### Edge cases the plan should address
- PR state unknown (gh offline at start, or the PR is not in the newest 200 PRs): keep the saved key. Do not clear it (see the blocking issue).
- The templates change a second time while the same PR is open: this gives a second event (new key `41:<hash2>`). This is intended ("one per PR and new templates hash"). State it in a unit or E2E case.
- A new upgrade run starts (`state: 'running'`) or fails (`state: 'failed'`) while the old PR is still open: the status file no longer names the old PR, so the key goes to `null` and no event comes. State that this is intended.
- `bs.state === 'missing'` (a project with no `bootstrap.json`) clears the key. This is correct. Keep it in the unit list (`bs: { state: 'missing' }`).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (except the `upAll('bad')` header counter, which does not exist)
- [x] Reference implementation mirrored, deviations justified (`checkWatchedSubs()` `server.mjs:2870-2885`, step 7 notification `server.mjs:3467-3472`)
- [ ] Breaking changes for changed symbols listed (consumer search done): `upgradeStripOf` consumers are `app.js:779,862` and the test at `dashboard.test.mjs:577-596`. The header-counter statement is wrong, and `dash events` is not named.
- [x] Wiring & registration matches the code (import line `server.mjs:40`, `loadWatch` blank `server.mjs:2596`, watch.mjs has no imports)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent's only open decision is 3d)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: no new endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (`stop(child)` at `watcher.test.mjs:121` kills by the child handle)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (the table at `docs/plans-dashboard.md:489-502`, the paragraph at line 378)
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261202-213119-upgrade-stale-event.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 4 (checkUpgradeStale), keep next.upgradeStale = saved.upgradeStale ?? null also when the run is state 'pr' but its PR state is unknown (run.prState undefined: the PR list has no row for run.branch, or prLists[root].error is set). Else a restart with gh offline clears the key, and the next good read sends the same upgrade-stale event and notification again, against "Events are written at most once" (docs/plans-dashboard.md:487). Add a test for it, for example a fake gh fail-list for one tick in the watcher test, or a unit case if you move the "keep or clear" rule into a pure helper. (evidence: apps/dashboard/server.mjs:1193, server.mjs:2217)

SHOULD FIX:
1. Fix the Breaking changes and Browser test text: no header counter upAll('bad') exists. The header counts only 'live' and 'ok', so a stale row changes no header count. (evidence: apps/dashboard/page/app.js:862-863)
2. In Step 8, also add prHash: big, hash: big to the event object of the 200-character loop. (evidence: apps/dashboard/test/conductor.test.mjs:82-84)
3. E2E step 6: say that it tests a project with no bootstrap.json (the 'missing' path), not the DASH_REPO skip. (evidence: apps/dashboard/server.mjs:1131)
4. E2E step 1: name the repo folder 'upgstale', because the fake gh picks its data by the basename of the cwd. In step 3, count only the NOTIFY_LOG lines with 'upgstale · upgrade PR stale'. (evidence: apps/dashboard/test/watcher.test.mjs:43, :188)
5. Step 9: add sp.bootstrapHash && to the stale condition, so that it matches the watcher helper (bs.hash is a string). (evidence: apps/dashboard/page/app.js:4131-4142)
6. Contracts: add `dash events <group>` (apps/dashboard/dash.mjs uses eventLine) as a consumer of the new event line.
7. Add this add-on under item 1 (3a) of "Plans, in order" in .plans/20261129-172836-conductor-parent.md, or say in Context why it is not listed.

ADD THESE EDGE CASES:
- The PR state is unknown (gh offline at start, or the PR is not in the newest 200 PRs): the key is kept, and no event comes.
- The templates change a second time while the same PR is open: a second event with the new key (intended).
- A new upgrade run is running or failed while the old PR is still open: the key goes to null, and no event comes (intended).
- bs.state 'missing' gives null in the upgradeStale() unit list.

Do not change anything the validation did not flag.
```

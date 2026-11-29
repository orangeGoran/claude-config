**Validation round:** 3

## Plan validation: 20261129-085804-keep-auto-prs-updated.md

**Verdict:** APPROVE WITH CHANGES

The round-2 fixes are present and mostly consistent across Decisions, Contracts, Steps, Tests and docs. Most signatures match the code: `gitRaw(wt, args, timeout)` (server.mjs:2368), `gh(proj, args)` (server.mjs:1599), `safeName` (server.mjs:3492), `pidAlive` (server.mjs:487), `fence`/`saveWatch`/`addEvents`/`notifyMac`/`notifyParts`/`selQuery` (server.mjs:1969-2069), `PR_JQ` ending in `}]` (server.mjs:1633, so the `WATCH_PR_JQ` replace pattern of server.mjs:1944 works), `localLocks` (server.mjs:2407), and the lock texts the plan quotes (server.mjs:2476, 3249). The exception is the `updateOnePr()` signature (finding 3). One test-design gap blocks: the new head-SHA check makes the end-to-end cases fail as written.

### Blocking issues

1. [Tests / head SHA check] The e2e PR rows carry a fake head SHA, so every update case ends as `skipped` ("the branch changed"). The evidence: plan line 222 says "PR rows use `prRow(n, 'OPEN', { headRefName: 'auto/pr-b' })`". `prRow()` sets `headRefOid: 'a'.repeat(40)` (apps/dashboard/test/watcher.test.mjs:133), and the fake `gh` returns `list.json` rows as written (watcher.test.mjs:42-47). Plan step 6.2 (line 169) requires `rev-parse origin/<branch>` to equal `item.head`, and step 7.3 (line 187) takes the head from the open row. The fake SHA never matches, so the chain, version-conflict, stale-lock, empty-VERSION_FILE, restart, live-run and run-worktree cases cannot pass. An implementer who must make them pass may weaken the head check. Fix: `prBranch()` returns the pushed SHA, and each case writes `headRefOid: <git rev-parse origin/<branch>>` into its rows. The chain case must also rewrite row 41 with the SHA that the dashboard pushed before it merges C (else the second update of B is skipped). Add one e2e case where the row head differs from `origin/<branch>`, so the head check itself is tested.

### Non-blocking concerns

2. [Edge case / goal] "The branch changed" deletes the queue entry, so the PR never gets this merge (step 7.3, line 187: "any other result deletes the entry"). A plausible case: a waiting entry becomes free when its run ends, and the run pushed seconds before. GitHub's `head.sha` can lag behind that push, or a person pushes between the list read and the fetch. A new head is a legitimate state, not a reason to drop the update. Suggestion: give `retry` (keep the entry, read the head again next tick) for a head mismatch at step 6.2, and also for a head-only mismatch at the pre-push check. Keep `skipped` for merged, closed or retargeted PRs.

3. [Signatures / consistency] Step 6.6 (line 181) re-checks `prUpdateBusy()`, but `updateOnePr(proj, item, fields)` (line 167, Wiring line 131) does not get the plan object. `prUpdateBusy(proj, slug, plan, now)` (line 166) needs `plan` for `isRunning(plan, now)`. Without it, the re-check before the ff silently drops the report-says-running rule. Suggestion: `updateOnePr(proj, item, fields, plan)` (or pass `bySlug`), and update the Wiring row.

4. [Contracts consistency] The Contracts shape of `prUpdates` is `{ number, base, after, at }` (line 90). Step 7.1 also stores `head` (line 185), and step 7.3 stores `lastReason` (line 187). Add both to Contracts. Also set `lastReason` when an entry is skipped because `prUpdateHeld()` is true, else the 24-hour event can read "not updated for 24 hours: undefined".

5. [At-most-once window] Step 3b runs after `next.outcomes` is set (server.mjs:2194), and `updateQueuedPrs()` calls `saveWatch(proj, next)` (line 187). The outcome events stay in `events` until step 7 (server.mjs:2278-2281). A crash, an `npm run restart` (which the restart rule puts right after a merge), or a lost lock during minutes of PR updates loses a `run-outcome` needs-you/failed event and its notification for good. Step 6 already saves before step 7 (server.mjs:2271), but that window is milliseconds. Suggestion: run step 3b between `bySlug` (server.mjs:2192) and `next.outcomes = …` (server.mjs:2194), or save `{ ...next, outcomes: saved.outcomes }` inside 3b. This keeps the at-most-once rule (not durable delivery, which round 2 rejected) and keeps the loss window as small as today.

6. [Edge case: base with `fields === null` and queued entries] Part 1 handles `fields === null` for `prBases`, but entries already in `prUpdates` on that base (for example busy ones from an earlier merge) reach part 3 with `fields` null. `updateOnePr()` then reads `fields.none` and gets a TypeError (step 6.5, line 174). Part 2 (line 186) does not say what a null `fields` does either. Say that entries of a base with `fields === null` are dropped with the base-wide stop, or skipped this tick. Also define `versionFields(null)` → null (a bad path from `versionFileOf()`), add the unit case, and do not print "the version file null" in the reason.

7. [Lock file and PID reuse] `prUpdateHeld()` trusts any live PID in `<slug>.lock` (line 166). A server killed mid-update (SIGTERM from `npm run restart` skips `finally`) leaves the file. When the PID is reused, Launch, Resume and Clean up give 409 until that other process ends, and part 0 never removes the file. The watcher lock solves the same problem with `cmd` (server.mjs:1976, 1991-1992). Suggestion: store `cmd` (via `psCommand()`) and compare it, or treat a lock file whose PID is not the current watcher-lock holder as stale (only the holder writes these files).

8. [Format-safe write may stop often] `setVersion()` needs `JSON.stringify(obj, null, indent) + nl === text` (line 158). A prettier-formatted `package.json` keeps short arrays on one line (for example `"workspaces": ["apps/*", "packages/*"]`, `"files": ["dist"]`), so every update of such a project stops with kind `version` and rings once per PR. This is safe, but noisy, and was not measured on a real project. Suggestion: keep the stop, but first try a line-level replacement of the `"version"` value at the known key, then verify by parse and deep-equal with the expected object. Or state the limit in the docs paragraph.

9. [Small gaps] (a) `PR_UPDATE_DIR(proj)` must be created (`mkdirSync(…, { recursive: true })`) before the first lock file write in step 7.3; no step says so. (b) `merge-base --is-ancestor` exit codes other than 0/1 (128, timeout `code: null` from `gitRaw`, server.mjs:2371) should be `stopped`, kind `git`, not "go on to merge". (c) Step 12 (docs) does not list the "not moved: pull in the worktree before the next Push" advice that step 6.6 says the docs give. (d) The changed `localLocked()`/`chatMessage()` texts are not in Breaking changes (no consumer: `grep "Push or Discard is running"` finds only server.mjs:2476 and 3249). (e) Part 0's `worktree prune` also prunes the metadata of the owner's other missing worktrees. `worktree remove --force` already cleans its own entry, so prune is needed only after an `rmSync` of a folder git did not remove.

10. [Cross-dashboard Push] `prUpdateHeld()` makes a second dashboard see the update. The reverse is not true: the watcher's update cannot see a Push that runs in a second dashboard (in-memory `localLocks` there, server.mjs:2474-2481). The non-force push and the pre-push `ls-remote` check protect the branch. Name this limit in Harness constraints or the decisions, so it is a known gap.

### Edge cases the plan should address

- A head mismatch between the open-PR row and `origin/<branch>` (GitHub API lag after a run's last push): retry, not a permanent drop. This is finding 2, and it needs an e2e case.
- Queued `prUpdates` entries on a base whose `VERSION_FILE` changes to a non-`package.json` file (finding 6).
- A stale `.lock` file whose PID is reused (finding 7).
- A PR whose head is already an ancestor of `origin/<base>` (a stacked or re-merged branch): `merge --no-ff` then makes a merge commit that empties the PR diff. Say whether that is `up-to-date` or `skipped`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): lock texts missing (9d)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): `updateOnePr` lacks `plan` (3)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (loopback-only API; 409 cases and the Settings case are present)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: e2e rows break the head check (1)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the `prUpdates` shape is incomplete, see 4)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-085804-keep-auto-prs-updated.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the e2e PR rows carry the real head SHA: prBranch() returns the pushed SHA; each case writes headRefOid = git rev-parse origin/<branch> into its list.json rows; the chain case rewrites row 41 with the SHA the dashboard pushed before it merges C. Add one e2e case where the row head differs from origin/<branch>. (evidence: apps/dashboard/test/watcher.test.mjs:133 prRow headRefOid 'a'.repeat(40); plan lines 169, 187, 222)

SHOULD FIX:
1. Make a head mismatch (step 6.2 and a head-only mismatch at the pre-push check) give `retry`, not a permanent `skipped`; keep `skipped` for merged, closed or retargeted PRs. (evidence: plan lines 169, 179, 187)
2. Pass the plan to updateOnePr (updateOnePr(proj, item, fields, plan)) so the step 6.6 re-check of prUpdateBusy() keeps the isRunning() rule; update the Wiring row. (evidence: plan lines 131, 166, 167, 181)
3. Add `head` and `lastReason` to the prUpdates shape in Contracts; set lastReason also for a prUpdateHeld() skip. (evidence: plan lines 90, 185, 187)
4. Run step 3b before `next.outcomes` is set (between server.mjs:2192 and 2194), or save with saved.outcomes inside 3b, so a crash during PR updates does not lose run-outcome events. (evidence: server.mjs:2194, 2278-2281; plan line 191)
5. Say what part 2/3 do with prUpdates entries of a base whose fields are null (drop with the base-wide stop or skip), define versionFields(null) → null with a unit case, and keep "null" out of the reason text. (evidence: plan lines 155, 174, 185-186)
6. Make the PR lock file safe against PID reuse: store cmd and compare it as the watcher lock does, or treat a lock whose PID is not the watcher-lock holder as stale. (evidence: server.mjs:1976, 1991-1992; plan line 166)
7. State the limit of the byte-for-byte round trip (prettier one-line arrays stop every update) in the docs paragraph, or add a line-level version replacement verified by parse and deep-equal. (evidence: plan line 158)
8. Add mkdirSync of PR_UPDATE_DIR before the first lock write; treat merge-base --is-ancestor exit codes other than 0/1 as stopped, kind git; add the "not moved: pull before the next Push" advice to step 12; list the changed lock texts in Breaking changes; run worktree prune only after an rmSync that git did not do. (evidence: plan lines 173, 181, 184, 187, 196; server.mjs:2371, 2476, 3249)
9. Name the cross-dashboard Push limit (the watcher's update does not see another dashboard's localLocks) in Harness constraints or the decisions. (evidence: server.mjs:2474-2481)

ADD THESE EDGE CASES:
- A head mismatch between the open-PR row and origin/<branch> (GitHub lag after a run's last push): retry, with an e2e case.
- Queued prUpdates entries on a base whose VERSION_FILE becomes a non-package.json file.
- A stale .lock file whose PID was reused.
- A PR whose head is already an ancestor of origin/<base>: say whether the result is up-to-date or skipped.

Do not change anything the validation did not flag.
```

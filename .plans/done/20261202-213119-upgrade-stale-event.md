# Plan: Tell the conductor and the owner when an upgrade PR is stale

- **Base**: main
- **Parent**: .plans/20261129-172836-conductor-parent.md

## Goal

When the bootstrap-project templates or the project's answers change while a project's upgrade PR is open (the templates hash that `render.mjs --status` gives covers both, `render.mjs:28-31`), that PR is stale: a new upgrade run would open a newer PR and close it. Today only the page knows this, and it hides the PR from the run strip with no reason. The conductor gets no event, so it keeps advising "merge the upgrade PR".

This plan adds a watcher event `upgrade-stale` (one per PR and new templates hash), one macOS notification, a conductor event line, and a STALE row in the run strip. It is a small add-on to plan 3a (the conductor chat and event delivery) of the parent plan.

Example: upgrade PR #333 of `acme-api` opens at 21:16 with the templates hash `fd64aab7de8d5137`. At 21:18 a templates change merges; the hash is now `c17f8d6bae708870`. At the first watcher tick after the background status check has the new hash (`bootstrapStatus()` refreshes when the skill files change; the tick that starts the check keeps the old state), the conductor gets `21:19 acme-api upgrade PR #333 is stale: the templates or the answers changed (fd64aab7 → c17f8d6b), start the upgrade again`, the owner gets one notification, and the run strip shows #333 under "✕ Stopped, blocked or failed" with "↻ start again".

## Context

- Parent plan sections: "Plans, in order" item 1 (3a, the event queue and the batch message).
- Decisions taken for this plan (owner, 2026-12-02):
  - 1A — the run strip shows a stale upgrade PR in the "bad" group with a STALE status line and the existing "↻ start again" button, instead of hiding it.
  - 2A — event and notification only. The watcher never starts an upgrade run by itself (it costs model requests; starting work belongs to plan 3b, `dash launch`).
- Decided by the existing pattern (no owner question): the event mirrors `submodule-behind` (watcher step 5b): one event per new value, remembered in `watch.json`, plus one macOS notification. Like `notedTip`, only the last key is kept: a hash that comes back after another one (A → B → A) gives a new event.
- Sibling plans that touch the same code:
  - `.plans/20261130-100002-mute-per-project.md` changes `notifyMac({ … }, query)` to `notifyMac(proj, { … }, query)`, and its page test refuses any other call form. When it merges first, step 6 calls `notifyMac(proj, { … }, query)`; the second plan to merge fixes the call with `/merge-parent`.
  - `.plans/20261130-100003-fleet-waves.md` (waits for other plans) will start upgrade runs by itself in a wave. This plan does not depend on it; after it lands, the event still names a stale PR, and a wave may start the new run before the owner does.
- Open decisions this plan does not take: None.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/server.mjs`, `apps/dashboard/watch.mjs`, `apps/dashboard/conductor.mjs` and `apps/dashboard/page/app.js`. The run is in a worktree, so the run report lists under Open items: after the merge and `git pull` in the main checkout, run `pgrep -fl chat-relay.mjs`, then `npm run restart` only when the live chats run under the relay.
- **No npm dependencies.** Only Node built-ins. The new helper goes into `watch.mjs`, which has no imports.
- **Public repo: no private data.** Tests use made-up names (`acme-api`, `upgstale`, `upgnoboot`) and made-up hashes. No templates change.
- **Global rules affect every project.** Not touched: no change to the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name.** Tests stop their servers with the existing `stop(child)` helper (by PID). No `pkill`/`killall`.
- **Tests for logic changes.** Unit tests in `apps/dashboard/test/watch.test.mjs`, `conductor.test.mjs` and `dashboard.test.mjs`, and one watcher test in `watcher.test.mjs`, all run by `npm test`.
- **Docs: current state only.** `docs/plans-dashboard.md` gets one events-table row and one sentence in the upgrade section, in ASD-STE100, with no history.

## Contracts

- New watcher event type `upgrade-stale` in `events.jsonl` and in the conductor queue. Fields: `number`, `url`, `branch`, `prHash`, `hash`. Consumers: `eventLine()` in `apps/dashboard/conductor.mjs` (new case; it is also what `dash.mjs events` prints, `apps/dashboard/dash.mjs:96`), `GET /api/events` (passes it through as it does for every type).
- New `watch.json` key `upgradeStale` (string `<pr number>:<hash>` or null). Consumer: the watcher only. `loadWatch()` gives it the default `null`.

## Reference implementation

- Closest existing pattern: watcher step 5b, `checkWatchedSubs()` in `apps/dashboard/server.mjs` (one `submodule-behind` event per new upstream tip, remembered as `notedTip` in `watch.json`), and its notification in step 7 of `watchProject()`.
- Files read end to end: `checkWatchedSubs()`, `watchProject()` steps 5 to 8, `addEvents()`, `loadWatch()`, `notifyMac()`, `bootstrapStatus()`, `bootstrapRunOf()`, `bootstrapUpgrade()` in `server.mjs`; `eventLine()` and `batchText()` in `conductor.mjs`; the exports of `watch.mjs`; `upgradeStripOf()`, the upgrade row `upRow` in the run strip and `bootstrapRunChip()` in `page/app.js`; the tests "the run strip shows bootstrap upgrade runs" and "POST /api/bootstrap-upgrade starts a run…" in `test/dashboard.test.mjs`; "contracts jump: opt-in, one submodule-behind event per new tip…" in `test/watcher.test.mjs`; the `eventLine` cases in `test/conductor.test.mjs`.
- Mirror:
  - `checkWatchedSubs()` → `checkUpgradeStale()` (new watcher step 5c in `server.mjs`).
  - `notedTip` in `next.subs[path]` → `next.upgradeStale` (`<number>:<hash>`).
  - the `submodule-behind` notification in step 7 → an `upgrade-stale` notification in step 7.
  - `case 'submodule-behind'` in `eventLine()` → `case 'upgrade-stale'`.
- Deviations:
  - The decision "is this PR stale, and is it a new key" is a pure helper `upgradeStale(savedKey, run, bs)` in `watch.mjs`, not inline in `server.mjs` — so the rule, including the keep-the-key cases below, has fast unit tests, as `prEvents()` and `canAutoLaunch()` have.
  - The step clears the saved `upgradeStale` key only when the PR is confirmed not stale, and keeps it (no event, no clear) in every other case — else a later tick would send the same event twice. Cases that keep the key:
    - the templates hash is not known: `bootstrapStatus()` gives `null` on its first call after a server start, `state: 'error'`, `state: 'missing'`, or no `hash`;
    - the templates hash may be old: while a refresh runs, `bootstrapStatus()` gives the previous result (`c.busy`, `server.mjs:1139-1140`), so the server passes `bs = null` when `bootstrapCache.get(root)?.busy` is true after the call;
    - the PR state is not known: `bootstrapRunOf()` reads `prState` from the PR list (`server.mjs:1198`), which is empty after a start until the first good `gh` read (`server.mjs:2222`);
    - the run status cannot be read: `writeStatus()` rewrites the file in place (`upgrade-run.mjs:101-107`), so a read during a write gives `run = null`;
    - the run record has no valid `hash` (not 16 hex characters) or no `pr.number`.
  - Known limits (accepted): an upgrade PR that is not in the PR list that `gh` reads keeps an unknown state and gets no event; while a `gh` read fails, the old PR states stay (`server.mjs:2222`), so the step sends no event until `gh` reads the list again (owner decision on PR #43: no event from a value that can be old).

## Affected files

- `apps/dashboard/watch.mjs` — modified: new export `upgradeStale(savedKey, run, bs)`.
- `apps/dashboard/server.mjs` — modified: import `upgradeStale`; `loadWatch()` default `upgradeStale: null`; new `checkUpgradeStale()` (step 5c) called in `watchProject()`; one notification in step 7.
- `apps/dashboard/conductor.mjs` — modified: `eventLine()` case `upgrade-stale`.
- `apps/dashboard/page/app.js` — modified: `upgradeStripOf()` gives `{ group: 'bad', sub: 'STALE — …', stale: true }` for an open PR of older templates; `upRow` shows the PR chip for a stale row.
- `apps/dashboard/test/watch.test.mjs` — modified: `upgradeStale()` cases.
- `apps/dashboard/test/conductor.test.mjs` — modified: `eventLine()` case, and `upgrade-stale` in the cut-to-200-characters loop.
- `apps/dashboard/test/dashboard.test.mjs` — modified: the "a PR of older templates hides" assertion becomes the STALE row; new CLOSED/MERGED/unknown-state/missing-hash cases.
- `apps/dashboard/test/watcher.test.mjs` — modified: one new test for the event, the notification and no repeat.
- `docs/plans-dashboard.md` — modified: `upgrade-stale` row in the events table; one sentence in the upgrade section (the paragraph that starts "When a run fails, the chip says **upgrade failed**").
- `changelog.d/20261202-upgrade-stale-event.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `upgradeStale()` | `apps/dashboard/watch.mjs` | `export function` | `server.mjs` (the existing `import { … } from './watch.mjs'` line) | — |
| `checkUpgradeStale()` | `apps/dashboard/server.mjs` | not exported | `watchProject()`, right after `checkWatchedSubs()` | — |
| event type `upgrade-stale` | `checkUpgradeStale()` | — | `eventLine()` in `conductor.mjs` | events table in `docs/plans-dashboard.md` |

No new route, module, queue or process.

## Breaking changes

- `upgradeStripOf()` (`page/app.js`): an open upgrade PR of older templates now gives a `bad` row instead of `null`. Consumers: the run strip (`ups`, `upsOf('bad')`, `app.js:786`) and the header counters `upAll()` (`app.js:866-867`). `upAll` is called only with `'live'` and `'ok'`, so no header counter changes: the stale row shows only in the run strip group "✕ Stopped, blocked or failed". The test "a PR of older templates hides" changes with it.
- None else. `bootstrapRunChip()` (the project header chip) is not changed: for a stale PR it already shows **bootstrap update ▶**.

## Steps

1. `apps/dashboard/watch.mjs`: add and export `upgradeStale(savedKey, run, bs)` with JSDoc. `HASH = /^[0-9a-f]{16}$/`. It gives `{ key, event }`, in this order:
   - **Confirmed not stale → clear** (`{ key: null, event: null }`) when one holds: `bs?.state === 'ok'`; `run` is an object and `run.state !== 'pr'` (a new run started, or it failed); `run?.state === 'pr'` and `run.prState` is `'MERGED'` or `'CLOSED'`; `run?.state === 'pr'`, `bs?.state === 'outdated'`, `HASH.test(bs.hash)` and `run.hash === bs.hash`.
   - **Stale** when all hold: `run?.state === 'pr'`, `run.pr` with an integer `number`, `run.prState === 'OPEN'`, `HASH.test(run.hash)`, `bs?.state === 'outdated'`, `HASH.test(bs.hash)`, and `run.hash !== bs.hash` → `key = number + ':' + bs.hash`; `event = key === savedKey ? null : { number, url: run.pr.url, branch: run.branch, prHash: run.hash, hash: bs.hash }`.
   - **Else (a fact is not known) → keep:** `{ key: savedKey ?? null, event: null }`. This covers `bs` null, `error`, `missing` or no valid `hash`; `run` null; `prState` undefined; a run with no valid `hash` or no `pr.number`.
2. `apps/dashboard/test/watch.test.mjs`: unit cases for `upgradeStale()`:
   - stale (OPEN, other hash), saved key null → the event and the key `'41:<hash>'`;
   - the same stale input with the saved key `'41:<hash>'` → the same key, no event (no repeat);
   - the same PR, a second new templates hash, saved key `'41:<old hash>'` → a new event and the new key;
   - A → B → A with the same PR: the third call gives an event again (only the last key is kept, as `notedTip`);
   - with the saved key `'41:<hash>'`, each of these keeps it, no event: `bs` null, `bs.state: 'error'`, `bs.state: 'missing'`, `bs.state: 'outdated'` with no `hash`, `run` null (with an outdated `bs`; `bs.state: 'ok'` clears first), `prState` undefined, `run.hash` missing or `'xyz'`, `run.pr` with no `number`;
   - with the saved key `'41:<hash>'`, each of these clears it (key `null`, no event): same hash, MERGED, CLOSED, `state: 'failed'`, `state: 'running'`, `bs.state: 'ok'`.
3. `apps/dashboard/server.mjs`: add `upgradeStale: null` to the `blank` object of `loadWatch()`. Add `upgradeStale` to the import from `./watch.mjs`.
4. `apps/dashboard/server.mjs`: add `checkUpgradeStale(proj, saved, next, events)` after `checkWatchedSubs()`, with JSDoc "Watcher step 5c". Body: skip when `proj.root === DASH_REPO` (the same skip as `bootstrapCheck()`); `const run = bootstrapRunOf(proj.root)`; `let bs = null`; only when `run?.state === 'pr'`: `bs = bootstrapStatus(proj.root)`, and when `bootstrapCache.get(proj.root)?.busy`, set `bs = null` (the result may be from before a templates change). So a project with no upgrade PR starts no `render.mjs --status` check from the watcher; step 1 gives the same answer, because a run that is not `'pr'` clears without `bs`. The one difference: a `null` run with an up-to-date status now keeps the key instead of clearing it, which can only hold back an event, never repeat one. `const { key, event } = upgradeStale(saved.upgradeStale ?? null, run, bs)`; when `event`, push `{ type: 'upgrade-stale', ...event }` to `events`; set `next.upgradeStale = key`.
5. `apps/dashboard/server.mjs` `watchProject()`: call `checkUpgradeStale(proj, saved, next, events)` right after `await checkWatchedSubs(…)`, with the comment `// 5c. a stale upgrade PR: one event per new PR and templates hash`.
6. `apps/dashboard/server.mjs` step 7: after the `submodule-behind` notifications, for each `upgrade-stale` event call `notifyMac({ title: [proj.short || proj.name, 'upgrade PR stale'].join(' · '), subtitle: 'PR #' + e.number, message: 'The templates or the answers changed since PR #' + e.number + '. Start the upgrade again.' }, '?proj=' + encodeURIComponent(proj.name))` (the `notifyMac(proj, …)` form when plan 100002 merged first, see Context). `proj` is the existing project picker parameter (`scopeFromUrl()`, `app.js:324`, read at `app.js:1092`): a click opens the dashboard picked to this project, so the run strip shows its STALE row even when another project or group was saved in the picker. The query also makes the notifier's group key (`'plans-' + query`, `server.mjs:2727`) unique per project. No new page handler. The code comment must not contain the text `notifyMac(`: the page test of plan 100002 counts every match in `server.mjs` as a call (`.plans/20261130-100002-mute-per-project.md:123,157`).
7. `apps/dashboard/conductor.mjs` `eventLine()`: add `case 'upgrade-stale': t = p + ' upgrade PR #' + val(x.number) + ' is stale: the templates or the answers changed (' + val(x.prHash).slice(0, 8) + ' → ' + val(x.hash).slice(0, 8) + '), start the upgrade again'; break;`.
8. `apps/dashboard/test/conductor.test.mjs`: add the `upgrade-stale` case to the `eventLine` table (`'14:00 acme-api upgrade PR #333 is stale: the templates or the answers changed (fd64aab7 → c17f8d6b), start the upgrade again'`), and add `'upgrade-stale'` to the type list of the 200-characters loop and `prHash: big, hash: big` to its test event (today the event has neither field, so the new case would test nothing).
9. `apps/dashboard/page/app.js` `upgradeStripOf()`: before the last `return null`, add: when `run.state === 'pr' && run.pr && /^[0-9a-f]{16}$/.test(String(run.hash)) && /^[0-9a-f]{16}$/.test(String(sp.bootstrapHash)) && run.hash !== sp.bootstrapHash && run.prState === 'OPEN'`, return `{ group: 'bad', sub: 'STALE — the templates or the answers changed since PR #' + run.pr.number + '. Start the upgrade again.', stale: true }`. Update the JSDoc (the `bad` group now also holds a stale PR).
10. `apps/dashboard/page/app.js` `upRow`: show `prNumChip(pr)` also when `u.stale` (today only for `u.group === 'ok'`).
11. `apps/dashboard/test/dashboard.test.mjs` "the run strip shows bootstrap upgrade runs": replace the "a PR of older templates hides" assertion with: group `bad`, `stale: true`, `sub` matches `/^STALE/`; add: older hash with `prState` `CLOSED`, `MERGED` or undefined gives `null`; an OPEN PR with `bootstrapHash` `null` gives `null` (a missing current hash is never STALE); an OPEN PR whose run has no `hash` gives `null`.
12. `apps/dashboard/test/watcher.test.mjs`: add the test in **Tests → End-to-end tests** below.
13. `docs/plans-dashboard.md`: add the row `| \`upgrade-stale\` | \`number\`, \`url\`, \`branch\`, \`prHash\`, \`hash\` |` to the events table. In the upgrade section (paragraph "When a run fails, the chip says **upgrade failed**…"), after the sentence about the next run closing the older PR, add: "Until then, the run strip shows the older PR under **✕ Stopped, blocked or failed** with **STALE** and **↻ start again**, and each time the templates hash changes to a new value while the PR is open, the watcher writes one `upgrade-stale` event and sends one notification (at most once, like every event). The dashboard never starts the new run by itself." In the paragraph that lists the server's macOS notifications (it starts "The dashboard server also sends macOS notifications"), add "when an open upgrade PR becomes stale" to the list of cases.
14. Add the release note with `/changelog-entry` (`changelog.d/20261202-upgrade-stale-event.yaml`).

## Tests

### Unit tests

- `watch.test.mjs` → `upgradeStale()`: the stale case gives the event `{ number, url, branch, prHash, hash }` and the key; a saved equal key gives no event; a second new hash gives a new event; A → B → A gives a new event; the not-known cases of step 2 (no status, error, missing, no hash, no run, unknown PR state, bad run hash) keep the saved key; each confirmed non-stale case of step 2 clears it. Without the feature, the import fails.
- `conductor.test.mjs` → `eventLine()`: the exact `upgrade-stale` line; today it falls to `default` and gives `acme-api upgrade-stale`, so the test fails without the feature.
- `dashboard.test.mjs` → `upgradeStripOf()`: an OPEN PR of older templates gives the `bad` STALE row (today `null`); CLOSED, MERGED, unknown state, a missing `bootstrapHash` and a run with no `hash` give `null`; the existing `ok`, `live` and `failed` cases stay.

### End-to-end tests

- `watcher.test.mjs`, new test "a stale upgrade PR gives one upgrade-stale event and one notification":
  1. Make a repo in a folder named `upgstale` (the fake gh picks its data folder by the repo's folder name, `watcher.test.mjs:43`) as the dashboard test "POST /api/bootstrap-upgrade starts a run…" does: copy `skills/bootstrap-project/references/bootstrap.example.json`, run `render.mjs --stage … --apply new`, then change one answer, so `render.mjs --status` says outdated. Register it with the fake gh, with `setPrs('upgstale', [prRow(41, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-0000000000000000' })])`.
  2. Write `.plans/auto-runs/bootstrap-upgrade.json` with `{ state: 'pr', hash: '0000000000000000', branch: 'auto/bootstrap-upgrade-0000000000000000', pr: { number: 41, url: 'https://github.com/o/r/pull/41' } }`.
  3. Wait for exactly one `upgrade-stale` event with `number: 41`, `prHash: '0000000000000000'` and a 16-hex `hash`; then wait with `until()` for one line in `NOTIFY_LOG` with "upgstale · upgrade PR stale" (the notification is sent after the event is written, so it can come a moment later; the log holds the notifications of every test in the file, so count only this project's lines); assert that line has `/?proj=upgstale` (the fake notifier logs every argument, `watcher.test.mjs:227`); assert `watch.json` `upgradeStale` is `'41:<hash>'`.
  4. Wait two more ticks: still one event and still one "upgstale · upgrade PR stale" notification line (no repeat).
  5. Rewrite the status file with the current hash (from `watch.json` or the event): no new event, and `upgradeStale` becomes `null`.
  6. A second registered repo in a folder named `upgnoboot`, with no `bootstrap.json` but with the same stale status file as step 2 and `setPrs('upgnoboot', [prRow(42, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-0000000000000000' })])`, gets no `upgrade-stale` event after two ticks (`bootstrapStatus()` gives `state: 'missing'`). A `missing` status has no `hash`, so the stale rule cannot match; the step proves end to end that a repo with a stale status file and an open PR but no `bootstrap.json` gets no event. The `DASH_REPO` skip is not covered by this test: the harness does not register the dashboard's own repo; it is the same one-line skip as `bootstrapCheck()` and the `bootstrapRun` field of `/api/state`.

### Harness constraints

- The fake gh gives the PR state; the real GitHub state is not checked. The conductor delivery itself (queue → chat) is covered by the existing 3a tests; this test asserts the event in `events.jsonl` only.
- `bootstrapStatus()` runs the real `render.mjs --status` in the background; its first call gives `null`, so the test waits with `until()`, as the dashboard upgrade test does.
- The keep-the-key cases (unknown PR state after a restart with a failed `gh` read, a status refresh still running) need a server restart or exact timing in an end-to-end test; the unit cases of `upgradeStale()` (step 2) cover them, and the `busy` check is one line in `checkUpgradeStale()`.

### AI output

None — no AI text.

## Browser test

- Routes: `/` (the run strip in the sidebar), and `/?proj=<test project>` (the notification link) with another project saved in the picker: the STALE row shows.
- Siblings: the project header chip `bootstrapRunChip()` (must still say **bootstrap update ▶** for the stale PR), the header counters `upAll('live')` and `upAll('ok')` (must not change for the stale PR).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: a local test project with `.plans/auto-runs/bootstrap-upgrade.json` set to `state: 'pr'` with an older hash and an open PR in the PR list.
- "↻ start again" shows only for a project with `issuesUrl` (`app.js:811`, the same rule as a failed run); a project with an upgrade PR has a GitHub remote, so it has one.
- What to compare: the old app on http://127.0.0.1:4899 shows no upgrade row; the new code shows the row under "✕ Stopped, blocked or failed" with the PR chip, "STALE — the templates or the answers changed since PR #…" and "↻ start again".

## How to verify

```bash
node --test apps/dashboard/test/watch.test.mjs
node --test apps/dashboard/test/conductor.test.mjs
node --test --test-timeout=600000 apps/dashboard/test/dashboard.test.mjs
node --test --test-timeout=600000 apps/dashboard/test/watcher.test.mjs
npm test
git grep -n "upgrade-stale" -- docs/plans-dashboard.md
git grep -n "upgrade-stale" -- apps/dashboard/conductor.mjs
git grep -n "upgrade-stale" -- apps/dashboard/server.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```

# Validation round 1 — 20261202-213119-upgrade-stale-event.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (`validate-plan`): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round of this run).

## Findings

| # | Source | Section | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Claude B1 + Codex B1 | Blocking | Unknown `prState` (empty PR list after a restart until the first good `gh` read) clears the saved key, so the same event and notification repeat later. | VALID | `server.mjs:1193` (`prState` from `prLists[root]?.allByBranch`), `server.mjs:2216-2217` (a failed read keeps `c.allByBranch \|\| {}`, empty after a start) | `upgradeStale()` becomes `upgradeStale(savedKey, run, bs)` → `{ key, event }`; `run.state === 'pr'` with `prState === undefined` keeps the saved key. Unit cases in step 2. |
| F2 | Codex B2 | Blocking | `bootstrapStatus()` gives the previous result while a refresh runs, so an event can name an old templates hash. | PARTIALLY VALID | `server.mjs:1132-1135`: with `c.busy` it returns `c.result`. A false event needs a PR made at the new hash while the cache still holds the old one — rare, but real. | `checkUpgradeStale()` sets `bs = null` when `bootstrapCache.get(root)?.busy`, so the key is kept. No end-to-end test (timing); noted under Harness constraints. The page can show STALE for one poll in the same window; it corrects itself on the next `/api/state`, so the page is not changed. |
| F3 | Claude S5 + Codex B3 | Blocking (Codex) / Should fix (Claude) | The page condition treats a missing `bootstrapHash` as a changed hash. | PARTIALLY VALID | `server.mjs:710` gives `?.hash ?? null`; an `outdated` result always carries `s.hash` today, so the case is defensive. The server helper already requires `bs.hash`. | Step 9 adds `sp.bootstrapHash &&`; step 11 and Unit tests add the missing-hash case. |
| F4 | Claude S1 | Should fix | `upAll('bad')` does not exist; `upAll` is called only with `'live'` and `'ok'`. | VALID | `app.js:862-863` | Breaking changes and Browser test corrected: no header counter changes. |
| F5 | Claude S2 | Should fix | The 200-character loop event has no `prHash`/`hash`, so the new type tests nothing there. | VALID | `conductor.test.mjs:81-83` | Step 8 adds `prHash: big, hash: big`. |
| F6 | Claude S3 + Codex N1 | Should fix | End-to-end step 6 tests "no bootstrap.json", not the `DASH_REPO` skip it names. | VALID | plan line 112 (before) | Step 6 reworded; the `DASH_REPO` skip is named as not covered, same skip as `bootstrapCheck()`. |
| F7 | Claude S4 | Should fix | The fake gh keys its data by the repo folder name; `NOTIFY_LOG` is shared by every test of the file. | VALID | `watcher.test.mjs:43` | End-to-end steps 1 and 3 updated. |
| F8 | Claude S6 | Should fix | `dash.mjs events` also prints `eventLine()`. | VALID | `dash.mjs:12`, `dash.mjs:96` | Contracts names it as a consumer. |
| F9 | Claude S7 | Should fix | The parent plan's "Plans, in order" does not name this add-on. | VALID, not applied | `.plans/20261129-172836-conductor-parent.md:32-38` | This skill edits only the named plan. Owner follow-up: add a line for this plan to the parent plan. |
| F10 | Codex N2 | Should fix | The doc sentence promises one event and one notification; events are at most once. | VALID | `server.mjs:3450-3451`, `docs/plans-dashboard.md:487` | Step 13 sentence says "at most one … per PR and templates hash". |
| F11 | Codex N3 | Should fix | One `git grep` over three files passes when only one file matches. | VALID | plan How to verify | Split into three commands. |
| F12 | Codex edge | Edge case | A second templates hash while the same PR stays open → one new event. | VALID (already the design) | plan step 4 key `<number>:<hash>` | Made explicit as a unit case in step 2. |

Found by one validator only: F2, F10, F11, F12 (Codex); F4, F5, F7, F8, F9 (Claude). Found by both: F1, F3, F6.

## Validation response

```text
Plan .plans/20261202-213119-upgrade-stale-event.md, round 1.

Applied:
- F1 (both): unknown PR state keeps the saved upgradeStale key. upgradeStale() is now upgradeStale(savedKey, run, bs) -> { key, event }, with unit cases for keep / clear / no repeat / second hash.
- F2 (Codex, partial): checkUpgradeStale() passes bs = null while the bootstrap status refresh is busy.
- F3 (both, partial): the page STALE row needs a known bootstrapHash; test added.
- F4: no upAll('bad') counter exists; Breaking changes and Browser test corrected.
- F5: the 200-character loop event gets prHash and hash.
- F6: e2e step 6 no longer claims to test the DASH_REPO skip.
- F7: e2e repo folder must be named upgstale; NOTIFY_LOG lines filtered by project.
- F8: dash.mjs events named as an eventLine() consumer.
- F10: doc sentence says "at most one".
- F11: How to verify uses one git grep per file.
- F12: second-hash case made explicit.

Not applied:
- F9: the parent plan is outside this skill's edit scope. Owner follow-up: add this add-on to the parent plan's list.
```

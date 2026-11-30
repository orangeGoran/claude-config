# Validation round 1: 20261130-100003-fleet-waves.md

- Claude (plan-validator): ON — `-validation-claude-1.md`, NEEDS REWORK
- Codex: ON — `-validation-codex-1.md`, NEEDS REWORK
- Regressions from step a: none (first round of the run)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex S2 | `notifyMac()` signature of plan 100002 is `notifyMac(proj, parts, query)`; its page test refuses other calls | VALID (`.plans/20261130-100002-mute-per-project.md` lines 24, 60, 118, 150) | All calls `notifyMac(proj, …)`; project notices pass the canary's project, wave notices pass `FLEET_PROJ`; Context + Decisions + step 6 + Breaking changes |
| F2 | Claude B2, Codex B1 | Retry: old failed run counts again before `stepWave()` | VALID | Retry sets `launchedAt` to the click time; unit test |
| F3 | Claude B3, Codex B2 | A run of older templates is adopted by time alone | VALID | A run counts only with the wave's `templatesHash` or the member's `renderHash`; unit + e2e tests |
| F4 | Claude B3, Codex B7 | "already live" before a status file → `bootstrapRunOf()` null, `.startedAt` throws | VALID (`server.mjs` `bootstrapUpgrade()` checks `bootstrapChildren` first) | "already live" → member back to `waiting`, tried next tick; no `.startedAt` read |
| F5 | Claude B4 | `bootstrapStatusFresh()` key uses the 5 s cached `bootstrapSkillMtime()` | VALID (`server.mjs` `bootstrapSkillMtime()`) | Fresh = check started at or after `seen.at`; `checkFrom` in the cache entry |
| F6 | Claude B5, Codex B5 | Baseline `null` when not ready; action on missing file | VALID | Baseline is always the hash; actions make the baseline file first; e2e + dashboard test |
| F7 | Claude B6 | Time field types undefined | VALID | ISO strings in the file, `now` a number in the pure functions; Contracts |
| F8 | Claude B7 | A skipped canary stops the wave | VALID | `skipped` canary = `same` |
| F9 | Claude B8, Codex B6 | Hash cache by `newestMtime()` misses a deletion | VALID (`server.mjs` `newestMtime()` reads file mtimes) | No cache; size measured (54 files, 552 KB); e2e deletion case |
| F10 | Codex B3 | Actions without the lock can race | PARTIALLY VALID | The holder path is fenced; with no holder, a per-PID temp file and a documented small risk. Taking the lock for a click would start a watcher in a `DASH_WATCH_MS=0` dashboard |
| F11 | Codex B4, Claude N | Crash after `collect.at`; other `ok: false` answers | VALID | "not recorded" rule → `done` with output; every answer ends the wave, shown in the drawer |
| F12 | Codex edge | A hash that returns to an older value | VALID | Compare with the newest wave's hash, not all waves |
| F13 | Codex edge | A status `error` project silently excluded | VALID | `status-error` row in the drawer |
| F14 | Claude N | Notifier group shared by all notices | VALID (`notifyMac()` group `'plans-' + query`) | `?fleet=1&n=<key>` |
| F15 | Claude N | Own repo check without `ownRepo()` | VALID | `ownRepo(proj)` |
| F16 | Claude N | Freshness wait includes non-candidates | VALID | Wait only for the candidate pool; `missing` passes |
| F17 | Claude N | A blocked wave is not superseded | VALID | Every wave not `done` is superseded |
| F18 | Claude N | `GET /api/fleet` runs git every 5 s | VALID | Uses `lastTemplates` of the last tick |
| F19 | Claude N | Drawer timers pile up | VALID | One `fleetTimer` handle |
| F20 | Claude N | Ready check accepts any pushed branch | VALID | Branch must be `baseBranch()`; ancestor of `origin/<base>` |
| F21 | Claude N | `fleetRows()` has no own-repo input | VALID | `isSelf(name)` argument |
| F22 | Claude N | Missing tests for `start`, refused `retry`/`next`; `differ` assert | VALID | e2e + dashboard cases |
| F23 | Claude N | `Waits for` only names 100002 | VALID | Lines for 230103 and 172837 added |
| F24 | Claude N | Parent and roadmap do not name the plan | VALID | Parent updated now (phase 3 entry + open decisions); `docs/roadmap.md` in step 16 |
| F25 | Codex S1 | Prerequisite symbols not yet in the tree | VALID (non-blocking) | Step 0 also checks `notifyMac(proj` and the `templatesHash` field of upgrade-run.mjs |
| F26 | Codex edge | Templates change while a run is in progress | VALID | Covered by F3 |
| F27 | Codex B1 (part) | After Next, a rejected canary blocks the "all same" rule | INVALID as a defect | Intended: with no merged canary nothing proved the templates; the rule is now written out in Decisions and a unit test |

Findings only one validator raised: Claude F5, F7, F8, F14–F24; Codex F10, F12, F13.

## Validation response

All blocking findings of both reports were checked against the source. 26 valid or partly valid, applied to the plan; one rejected (F27, the block after a rejected canary is the wanted behaviour, now stated). No owner decision was needed.

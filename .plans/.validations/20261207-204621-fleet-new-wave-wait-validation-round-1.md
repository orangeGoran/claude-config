# Validation round 1: 20261207-204621-fleet-new-wave-wait

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Watcher off (`DASH_WATCH_MS=0`) and no lock: `ownsWatcher()` true (`server.mjs` `ownsWatcher()`), no tick runs (`startWatcher()` returns when `!(WATCH_MS > 0)`); "starts at the next tick" is false | VALID | New `CTX` key `watcherOn`, `watcherOf()` gives `'off'`, rule 3 text; Step 3, Wiring, Affected files, decisions, tests, browser case (a) |
| F2 | Codex (blocking), Claude (should fix 4) | Null baseline + no wave + `force` set: `fleetTick()` passes the early return and starts a wave (`routes/fleet.mjs` lines 114, 118), rule 1 gave null | VALID | Rule 1: `last == null` and `!force` only; unit cases added |
| F3 | Claude (blocking) | Browser case (b): a lock with a dead shell PID is stale; `lockState()` also compares `cmd` | VALID | Case dropped; a second watcher dashboard would start the wave at once (no candidates), so rule 2 is unit-only; reason under Harness constraints |
| F4 | Claude | Overlap with #87 rule 4 and its browser case (b) | VALID | Context: the merge rule for the second merge |
| F5 | Claude | Shapes missing from Hard rules / Affected files | VALID | Added |
| F6 | Claude | Parent plan has no item for this plan | VALID | Parent plan item added (planning chat, not the run) |
| F7 | Claude | `ownsWatcher()` runs `ps` on every drawer reload | VALID | `watcherOf` is a function, called only after rule 1 |
| F8 | Claude | Bad-file view test should assert the new fields | VALID | Step 4 |
| F9 | Claude | No allow rule for `kill <pid>` (not verified) | PARTIALLY VALID | Browser test starts the server as a background Bash command and stops it with TaskStop, or by its PID |
| F10 | Claude (edge) | Restart loses `lastWait` | VALID | Rule 5 notes it; acceptable (next tick fills it) |
| F11 | Claude (edge) | 125 min unit case | VALID | Added |
| F12 | Codex (non-blocking) | Browser test needs ready main-checkout templates | VALID | Check `ready` first; else "not run" on Done/Open |

Only Codex: F1, F12. Only Claude: F3–F11. Both: F2.

## Regressions

None (round 1).

## Validation response

Applied F1–F12 to the plan. Steps renumbered (new Step 3, server `CTX`); Tests references updated to Steps 4, 5, 7.

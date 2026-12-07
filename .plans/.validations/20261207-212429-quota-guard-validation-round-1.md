# Validation round 1: 20261207-212429-quota-guard.md

- Claude: ON (`20261207-212429-quota-guard-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261207-212429-quota-guard-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round of this run)

## Findings

| # | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | `setCap()` (watcher.test.mjs:247) and the Settings test key list (watcher.test.mjs:4112) break; "Breaking changes: None" misses them | VALID | Both assertions read. Breaking changes, step 21, Affected files and Contracts name them |
| F2 | Claude B2 | The per-crossing test cannot count lines in the conductor queue (conductorDeliver moves them) | VALID | Test now counts `quota-hold`/`quota-open` in `events()` (watcher.test.mjs:235) per group; the conductor path of `addEvents()` is existing behaviour |
| F3 | Claude B3 + Codex B1 | An old reading makes a false `quota-open`; a failed refresh treats cached data as current (apps/dashboard/AGENTS.md "A watcher event never comes from a cached value that can be old") | VALID | D2 split: gate fail-open after 2 h; events only from a reading ≤ 10 min (`QUOTA_EVENT_AGE_MS`) or a known reset. Step 11 rewritten; new test "an old reading during a hold sends no reopen event" |
| F4 | Codex B2 | A partial usage API answer keeps the old account's other window (`usageClaudeSave()` merges, server.mjs usage block) | VALID | New D2b and step 8a: `replace: true` for API reads; test in dashboard.test.mjs |
| F5 | Codex B3 | State saved before delivery: a crash loses an event; asks for durable retry | PARTIALLY VALID | The repo's watcher rule is at-most-once (triage step: "state, then events, then notifications: a crash can lose an event, never repeat one"). Plan states it as D7b; no retry file (would diverge from the pattern) |
| F6 | Codex B4 | The fleet `held` → `paused` also stops the template collector (fleet.mjs:177) | VALID | D4 now says the collector is held too (also a Claude run); step 15 extracts `waveHeld()`; step 16 tests `stepWave` with and without the hold |
| F7 | Claude S + Codex S2 | Fleet hold is untested | VALID | Step 16 behaviour tests |
| F8 | Claude S + Codex S1 | Header chip changes at the 60 s usage poll, not one tick | VALID | Browser test text fixed |
| F9 | Claude S | `quotaHold` input shape: array with `name` (server.mjs usageWindows) | VALID | Step 2 and unit tests name the shape |
| F10 | Claude S | "USAGE label" does not exist on the server | VALID | Step 11 uses a local `QUOTA_LABEL` |
| F11 | Claude S | conductor.mjs has no imports | VALID | Step 13: local helper |
| F12 | Claude S | Shared test HOME: reset usage and guard files; count own notifier lines | VALID | Tests section rule added |
| F13 | Claude S | 5-hour reset 1 s ahead is racy | VALID | 8 s, then sleep past the reset |
| F14 | Claude S | Test 3 title promises a go plan | VALID | Retitled to the Waits for plan |
| F15 | Claude S | POST with one bad key; `quotaPct: null` | VALID | Contracts + step 10: check both before the write; `null` is bad; tests added (moved to watcher.test.mjs, where the queue is on) |
| F16 | Claude S | Overlap with `20261207-154301-dashboard-routes-launch.md` and `20261207-123013-run-slot-wait-and-hold.md` | VALID | Context note: shared files, no code dependency, second to merge runs /merge-parent |
| F17 | Claude S | D6 must name the dashboard rule and the mute effect | VALID | D6 extended |
| F18 | Claude S | Browser test: not the live 4899 as before; env order for the allow rule; no kill allow rule | VALID | Browser test rewritten |
| F19 | Claude edge | A chat on the old login can write the old account's reading after a switch | PARTIALLY VALID | Not verifiable whether a running claude keeps the old token; recorded as a known limit in Context; the next API read corrects it |
| F20 | Codex edge | Direct weekly → 5-hour change; group added during a hold | VALID | D7 defines both |

Only Claude: F1, F2, F9–F18, F19. Only Codex: F4, F5, F6. Both: F3, F7, F8.

## Validation response

Applied: F1–F4, F6–F18, F20 in full; F5 and F19 as documented decisions/limits. Rejected: none. Owner questions: none (all are safe engineering choices; recorded under `## Decisions taken for the owner`).

# Validation round 3: 20261207-212429-quota-guard.md

- Run: 2026-12-12, round k=1 of 2 (`--max-rounds 2`). Before this round, the lead chat refreshed the plan to today's main (dashboard split into core/, features/, routes/, page/js/; PR #201). The refresh is in the snapshot `-pre-round-3.md`.
- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-3.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-3.md`)
- Regressions from the previous round: none checked (first round of this run).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | The new quota field has no `input` listener, so `gateQuota` never changes | VALID (panel.js:313 binds `gateMax` only) | Step 19: listener; page test asserts it |
| F2 | Codex B2 | "Missing window while another window is fresh" = removed by the API is wrong: a chat merge makes one window fresh after an API failure | VALID (usage.mjs:18 chat merge; :93 failure keeps the file) | D2b: `apiAt` written by an OK replace; D2 + step 8: missing window counts as low only with a fresh `apiAt`; new chat-after-failure test; contract of `usage-claude.json` |
| F3 | Codex B3 | Event `hold` (10 min age) and gate hold (2 h age) can name different windows | VALID | D2 + step 8: `quotaWatch()` starts from `quotaHoldNow()`; event only when the gate window's reading is fresh; new mixed-age test |
| F4 | Codex S1 | changelog check described as a test-line row | VALID | How to verify wording |
| F5 | Codex S2 / Claude S4 | `quotaGuard` has three signatures | VALID | `quotaGuard(ctx, gateFile)` everywhere |
| F6 | Claude B1 | `features/launch/routes-launch.test.mjs` breaks: import check (only `node:`/`../`), exact `LAUNCH_NEEDS`, `fakeCtx()` without `usageNow`, exact `/api/launch-gate` bodies, `GATE_KEYS` | VALID (routes-launch.test.mjs:89-97, 128-133, 163) | New step 12a; Affected files; Breaking changes; How to verify |
| F7 | Claude B2 | `test/routes-usage.test.mjs`: `USAGE_NEEDS` must equal the destructure line; exact `{ claude, codex }` | VALID (:20-22, :64) | Step 6 destructures `launchNow`; step 7 exact expectation with `hold: null`, `apiAt: null` |
| F8 | Claude B3 | "existing refresh test of routes-usage" does not exist | VALID (routes-usage has no fake API) | Step 7: local `node:http` fake API with `DASH_USAGE_URL` set before `usageRoutes()`; Harness constraints fixed |
| F9 | Claude S1 | `dashboard-sessions-page.test.mjs:52` asserts the exact `settingsDirty` line today | VALID | Certain change in step 19 + Affected files |
| F10 | Claude S2 | `page-modules-b.test.mjs` mock has no `quotaPct` | VALID (:73) | `gi.quotaPct ?? 90`; mock + case |
| F11 | Claude S3 | The gate card has no hint to extend | VALID (panel.js:225-228) | Step 19: one new hint line |
| F12 | Claude S5 | `dashboard-chat.test.mjs` is 778 lines; server tests would pass the cap | VALID (and watcher-launch-queue is 560) | D11: new `features/watcher/watcher-quota.test.mjs` |
| F13 | Claude S6 | The caller regex reads comments | VALID | Hard rules + step 8 note |
| F14 | Claude S7 | The notify test needs `takeLock()`, `mutedNow`, a fake notifier, an async wait | VALID | Step 9 |
| F15 | Claude S8 | `gateNow()` waits for the usage API; slow log does not show it | PARTIALLY VALID | D12: refresh runs inside the machine timer; no new log format |
| F16 | Claude S9 | How to verify misses three test files | VALID | Added |
| F17 | Claude edge / Codex edge | First crossing on an old reading; OK answer with no window turns the guard off; empty field posts null; conductor off | VALID | D2 text; D2b: an OK answer with no window changes nothing; step 19; D7 |

Only Codex found F1–F3 (the event logic and the page binding). Only Claude found F6–F8 (the existing tests that the refresh breaks).

## Validation response

Accepted: F1–F14, F16, F17. Partially accepted: F15 (time counted in `machine`, no new log field). Rejected: none. Owner decisions: none needed. D11 and D12 are safe engineering choices and are recorded in the plan.

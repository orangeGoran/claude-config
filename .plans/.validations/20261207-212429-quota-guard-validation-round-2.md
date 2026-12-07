# Validation round 2: 20261207-212429-quota-guard.md

- Claude: ON (`20261207-212429-quota-guard-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261207-212429-quota-guard-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits (step a): one propagation gap fixed before the validators ran: Context named "D1 to D8" while the decisions now include D2b and D7b. Fixed; snapshot retaken.

## Findings

| # | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | `quotaHold: quotaHoldNow` in CTX breaks the test "CTX names every key…" (bare names only, dashboard.test.mjs:681-684); `quotaHold` is taken by the import | VALID | Read the test. Key renamed to `quotaHoldNow` in CTX, FLEET_NEEDS, routes/fleet.mjs, fakeCtx, Wiring, Affected files |
| F2 | Claude B2 | Exact `settingsDirty` assertion (dashboard.test.mjs:991) not listed | VALID | Read the line. Breaking changes + step 18 update it |
| F3 | Codex B1 + Claude edge | A held window that an OK API read removed keeps `next = saved` for ever; the next crossing sends nothing | VALID | Step 11 + D2: missing window counts as low when another window is fresh; API failure (all old) keeps the state; new watcher test |
| F4 | Claude S | `goWhy` harness in watch.test.mjs:266 has no `usageHold` | VALID | Step 17 + Affected files + How to verify |
| F5 | Claude S | Old-reading and 5-hour tests need a grouped project for event checks | VALID | Tests section rule |
| F6 | Claude S | Collector hold not tested | VALID | Step 16: `collect` stage case |
| F7 | Claude S | Partial-answer test needs a login file | VALID | Test writes `.credentials.json` (`sk-test-0000`) as the existing test does |
| F8 | Claude S | `resetsAt` must be in the future in hold tests | VALID | Tests section rule |
| F9 | Claude S | Two more open plans touch fleet code | VALID | Context overlap line |
| F10 | Claude edge | Fresh low reading sends `quota-open` while the gate still holds on an older window | VALID | Step 11: no `quota-open` while `quotaHoldNow()` holds; D2 |
| F11 | Claude edge | After the 2-hour fail-open no second notification | VALID | Docs step 22 says so |
| F12 | Codex S1 | "within 50 s" is wrong: `USAGE_API_MS` is a minimum gap, not a timer | VALID | Goal step 5, D2 and the Known limit line corrected |

Only Claude: F1, F2, F4–F11. Only Codex: F12. Both: F3. Raised before: 0.

## Validation response

Applied: F1–F12. Rejected: none. Owner questions: none.

## Final edits check

Diff of the round 2 edits read hunk by hunk. Citations: the test names and lines cited (dashboard.test.mjs CTX test, settingsDirty line, watch.test.mjs goWhy harness) were opened this round. Cross-references: steps 15–19, 21, 22 still point at the right steps; no step was renumbered. Propagation: the CTX key name changed in every section (Affected files, Wiring, Steps 15–16, Tests); the D2 rule changed in D2, step 11 and the Tests. One fix made during this check: the Known limit line in Context still said "≤ 50 s" (F12) — changed to "the next watcher tick or gate check". Unresolved: none.

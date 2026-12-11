# Validation round 1: 20261212-002636-launch-gate-answer-under-load

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round of the run)

## Findings

| ID | Source | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking), Codex (blocking) | Env parsing of DASH_GATE_SLOW_MS / DASH_GATE_ANSWER_MS contradicts itself; `'0'`, `''`, `'abc'` break | VALID | `envMs()` in apps/dashboard/server.mjs:313-317 is the repo rule | Moved envMs to new core/env.mjs (shared, upper limit), steps 1, 2, 5; env tests |
| F2 | Codex (blocking), Claude (other) | Fallback returns lastGate with maxRuns, lastStartAt, at | VALID | routes.mjs:362 builds lastGate with those keys; the GET at :547 picks six | gateView() projection for both paths (step 3, 5), Contracts, a keys test |
| F3 | Codex (blocking) | Real-load timing claimed as a manual check with no command | VALID | the dashboard-state test server runs with the queue off | Harness constraints: marked not verified by the run; an owner Open item with the exact state-load command |
| F4 | Claude, Codex | redact() cuts at 500 chars; machine time last | VALID | core/watch.mjs:204 `.slice(0, 500)` | Step 2: total and machine first, at most 3 slowest projects |
| F5 | Claude | Log names the slow project, not the slow part | VALID | step 1 timed the whole listPlans call | Context reworded; listPlans and pipelineLive timed apart |
| F6 | Claude | New env vars missing from the Environment table and the server usage text | VALID | docs/plans-dashboard.md:955-979, server.mjs:109-115 | Step 11, Affected files |
| F7 | Claude | No unit test for the Settings text | VALID | gateHint is a closure in openSettings (panel.js:211); page-modules-b.test.mjs imports panel.js | gateHintText exported, test cases, age clamped at 0 |
| F8 | Claude | New state-load runs fail on a busy machine with default limits; flag not in the allowed list | VALID | state-load.mjs `for (const k of Object.keys(flags))` check; test :304 | Step 9 allowed flag; step 10 uses the ok run and explicit limits |
| F9 | Claude | Unhandled-rejection test cannot fail | VALID | no collector in the case | unhandledRejection collector in the case |
| F10 | Claude, Codex (edge case) | Failure logged once per GET | VALID | step 3 logged per request | Step 4 logs once in gateForGet; test counts one line |
| F11 | Claude | Browser test setup unsafe (real HOME, allow rule) | VALID | AGENTS.md "A test dashboard proves it is its own"; auto-pipeline.sh allow `DASH_PORT=*` | Browser test: throwaway HOME, DASH_PORT= start, root check, stop by PID |
| F12 | Claude | `.finally()` must be on the stored chain | VALID | a separate branch rejects unhandled | Step 4 code shape |
| F13 | Codex | Browser test 1-ms timer not deterministic | PARTIALLY VALID | a check of a pipeline project runs ps (processLines), a child process | Bound 0 with the reason; the first-open text allows a watcher check |
| F14 | Codex | 3-s doc claim ignores sync work and other Settings requests | VALID | routes.mjs:549 readQueue after the race; panel.js:197 Promise.all | Step 11 doc text qualified |
| F15 | Codex (edge case) | Latest finished result at timer time | VALID | lastGate is set by any path | Step 5 reads lastGate when the timer fires; Contracts |
| F16 | Codex (edge case) | Negative / huge env values, timer overflow | VALID | setTimeout over 2^31-1 ms fires at once | envMs max 600000 |

Only Claude: F5, F6, F7, F8, F9, F11, F12. Only Codex: F3, F13, F14, F15.

## Validation response

All 16 findings accepted (F13 in part). Blocking fixes applied: F1, F2, F3. No owner decision needed: no finding changes the scope or an open roadmap decision.

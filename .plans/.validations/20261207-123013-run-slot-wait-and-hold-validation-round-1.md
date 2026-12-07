# Validation round 1 — 20261207-123013-run-slot-wait-and-hold

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round of this run)

## Findings

| ID | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | `dashboard.test.mjs` run-strip test reads `const launching` and expects the queued rows; D3 breaks it | VALID | `apps/dashboard/test/dashboard.test.mjs` "the run strip shows starting plans first…" expects `['demo/go','demo/one','demo/two','demo/three']`. Step 12 changes the test; Breaking changes and Affected files name it. |
| F2 | Claude B2 | `watch.test.mjs` autoChips harness has no `slotReason`; the in-line fallback text changes | VALID | harness `new Function('chatChip','prChip', …)` in `watch.test.mjs`; test expects `title="starts at the next check"`. Step 12 passes `slotReason` in; `slotReason` keeps `starts at the next check` for a plan in line. |
| F3 | Claude B3, Codex B3 | `slotWhy` from `lastGate` can be old; the "held → null" test cannot pass | VALID | `lastGate` is set only in `gateNow()`. Added `lastGate.at` and `DASH_GATE_FRESH_MS` (D4, step 4); the test sleeps past the fresh time; added a closed-to-open test; chat-busy reason comes before `slotWhy`; harness note for a dashboard without the lock. |
| F4 | Claude B4, Codex NB1 | reason order: parked and go.held wrong for a plan in line | VALID | `itemAction()` starts parked plans (`launch-gate.mjs`); the line never reads go records. `slotReason` now orders by kind (step 11); parked waits-met plans are not in the group. |
| F5 | Codex B1 | a held plan leaves the group when its state changes, so no Release | VALID | `slotWaiting` is true for every held plan that is not archived, live, starting or failed; the plan view has ▶ Release; test "a held plan keeps its hold when its Waits for line changes". |
| F6 | Codex B2, Claude NB4 | hold does not cover ▶ Launch (queue off starts at once), resume, generic launch | PARTIALLY VALID | `/api/launch` (`server.mjs`) starts at once with the queue off. Added a 409 for held items (D2, step 9, test). Resume and generic launch stay: resume continues an existing run, generic projects have no hold button (D2). Not an owner question: the ticket says "keeps the watcher from starting it", and D2 is wider. |
| F7 | Codex B4, Claude NB6 | `/api/hold`: no missing-plan contract, no 403 test, no idempotency tests | VALID | `planPost()` checks only the slug. Added 404 `no plan`, 403 cross-site test, hold twice keeps time, release with no entry. 401 does not apply (no sign-in, D6). |
| F8 | Codex B5 | browser test does not check that the test dashboard is its own | VALID | apps/dashboard/AGENTS.md rule; added to Browser test. |
| F9 | Claude NB1 | Contracts says `dash.mjs` prints nothing of `held` | VALID | `dash.mjs` prints `, held: <g.held>` for go plans. Contracts fixed. |
| F10 | Claude NB2 | `plan-lanes.mjs` has no held note | PARTIALLY VALID | `.claude/scripts/plan-lanes.mjs` is an owner-only path for a headless run. Left out (D5); the 409 of ▶ Launch covers a batch with a held plan. |
| F11 | Claude NB3 | `slotWaiting` includes non-pipeline and parked waits plans | VALID | step 6 runs only for `proj.hasPipeline`. `slotWaiting` excludes both. |
| F12 | Claude NB5, Codex edge | a marked (started) line item shows Hold that cannot stop it | PARTIALLY VALID | `queuedLaunch()` does not expose `startedAt`. Documented as D8 and in the docs step; no new state field (it would change `launch` objects that tests compare). |
| F13 | Claude NB7 | no test for the `⏸ held` chip | VALID | added to `watch.test.mjs` unit tests. |
| F14 | Claude NB8 | browser test: port 4899 is the real HOME; start commands need `DASH_PORT=` first | VALID | Browser test uses two test dashboards (old worktree, this tree) with `DASH_PORT=` first. |
| F15 | Claude NB9 | docs: add `held by you` to the conductor example reasons | VALID | step 13. |
| F16 | Claude NB10 | Goal history must stay out of docs/changelog | VALID | Hard rules line says so. |
| F17 | Codex NB2 | open-ticket state not verified | INVALID | the planning session ran `gh issue list --label from-pipeline …` → `[]` (Context). |

Found by one validator only: F1, F2, F9, F10, F11, F13, F14, F15, F16 (Claude); F5, F8, F17 (Codex).

## Validation response

Accepted and applied: F1–F5, F7–F9, F11, F13–F16. Partially: F6 (launch 409 added; resume and generic launch out, D2), F10 (out, D5), F12 (documented, D8). Rejected: F17. No owner question: every choice is a safe engineering choice, recorded under `## Decisions taken for the owner` of the plan.

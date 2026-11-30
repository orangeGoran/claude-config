# Validation round 1: 20261130-150001-conductor-sprints

- Claude (plan-validator): ON — `20261130-150001-conductor-sprints-validation-claude-1.md`, NEEDS REWORK
- Codex: ON — `20261130-150001-conductor-sprints-validation-codex-1.md`, NEEDS REWORK
- Regressions: none (first round of the run)

## Findings

| ID | By | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C-B1 | Claude | A merged sprint ticket is not "done": the watcher pulls the plan into done/ in the same tick, and `buildChain()` keeps an archived plan only under a ticket with an active plan | VALID | `groups.mjs` `buildChain()` archived rule; `server.mjs` `watchProject()` step 1 `pullRoot()` | D10 rewritten: new `planRows()` (active and archived rows), only rows whose `Sprint:` line names the sprint; Steps 3, 4, 5, 7; Contracts; tests (unit + e2e "moves to done/") |
| C-B2 | Claude | Cross-repo `#41` gives two keys, so the bare ref is ambiguous and `@acme-web` never holds | VALID | `groups.mjs` `ticketKey()` | D10: a bare `#n` matches every key that ends in `#n` among the sprint's plans (no ambiguity error); Goal step 5 and the intro ask for `owner/repo#n` for a ticket of another repo |
| C-B3 | Claude | The `renderChecklist` page test stubs only `checklistHtml` and `bindJumpCard`; `bindSprintBox()` throws there | VALID | `dashboard.test.mjs` `const bindJumpCard = () => {};` in the renderChecklist test | Breaking changes, Affected files, Step 12: add a `bindSprintBox` stub |
| C-S1 | Claude | `sprintTick()` drops the state of an active sprint with errors, so notifications repeat | VALID | plan Step 7 | D9: drop only for a gone or ended sprint; Step 7; e2e "proposed and back" |
| C-S2 | Claude | Step 9 says "is active" for an active sprint with errors | VALID | plan Step 9 | `active with errors` text in D12, Step 9, test |
| C-S3 | Claude | `sprintsState()` signature mismatch | VALID | plan Step 5 | `sprintsState(group, st)` |
| C-S4 | Claude | `GET /api/sprint` needs a method check | VALID | `server.mjs` `/api/ledger` route | Step 6 |
| C-S5 / X-B1 | Claude, Codex | Sprint files need `noteRecover()` (interrupted `writeIfUnchanged()`) | VALID | `conductor.mjs` `writeIfUnchanged()`, `noteRecover()` | D6, Steps 5 and 6, Wiring, e2e "interrupted replace" |
| C-S6 | Claude | Sprint routes do not lower-case the group | VALID | `server.mjs` `/api/ledger/open` lower-cases | Step 6, route test |
| C-S7 | Claude | The parent 3c entry has no plan path; the open decisions are not marked | VALID | parent plan entry 3 | Parent entry names the plan (planned) and D1; parent and orchestrator open decisions struck through; Step 15 wording |
| C-S8 | Claude | po-questions also changes `watchProject()` and `eventLine()` | VALID | `.plans/20261130-130003-po-questions.md` | Breaking changes |
| C-S9 | Claude | The 5,000 bound is a guess | VALID | 3b D15 | D15: Step 0 measures; bound = 3b's bound + 1,000 |
| C-S10 | Claude | Checkpoint format brackets unclear | VALID | D3 | D3 names the two forms |
| C-S11 | Claude | State build per group per tick | VALID | Step 7 | D17, Step 7: one build per tick, only when a group has an active sprint |
| C-E | Claude | Edge cases: confirm after deadline, checkpoint after deadline or in the past, "everything else waits" after the deadline, 50-file limit, earlier sprint's plan, archived plan of a deleted sprint, active→proposed→active | VALID | — | D3, D6, D7, D9, D12, D17, Contracts (`others` active only), tests |
| X-B2 | Codex | `parseTime()` not exported/imported | VALID | Wiring table | Wiring: `parseTime`, `parseRef` exported and imported |
| X-B3 | Codex | Saved state not joined into `missed`, `reachedAt`, `missedAt` | VALID | Contracts | D9 join rule, `sprintView(name, sprint, rows, saved, now)`, page and e2e |
| X-B4 | Codex | 50-file limit can hide an active sprint | VALID | D17 | D17: no count limit on reads; only 5 ended shown; e2e "Limits" |
| X-N1 | Codex | 3b and 100001 not verifiable yet | VALID (already handled) | Step 0 | Step 0 already stops BLOCKED; no change beyond D15 measure |
| X-N2 | Codex | Sprint box and the project picker | INVALID | `docs/plans-dashboard.md` "Groups and the checklist": a single-project pick shows no checklist; the checklist is per group, as its Tickets box | none |
| X-N3 | Codex | Default priority at 99 | VALID | D6 | "at most 99", e2e |
| X-N4 | Codex | "One notification per checkpoint" vs missed-then-reached | VALID | Goal, D9 | Goal bullet says at most two per checkpoint |

Only Claude found: C-B1, C-B2, C-B3 and the S items. Only Codex found: X-B2, X-B3, X-B4, X-N2, X-N3, X-N4. Both: noteRecover.

## Validation response

Accepted 20 findings (all blocking items of both reports), rejected 1 (X-N2, with the docs reference). The plan was edited in: Goal, Decisions D3, D6, D7, D9, D10, D12, D15, D17, Contracts, Affected files, Wiring, Breaking changes, Steps 0, 2–7, 9, 10, 11, 12, 15, Tests. The conductor parent entry 3c and both open decisions (conductor parent, orchestrator parent) were updated as the task asked. Round 2 follows.

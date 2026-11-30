# Validation round 1 — 20261130-130001-conductor-lead-chats

- Claude (plan-validator): ON — APPROVE WITH CHANGES (2 blocking, 14 non-blocking)
- Codex: ON — NEEDS REWORK (6 blocking, 1 non-blocking)
- Regressions from step a: none (round 1 of this run, no diff)

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C1 | Claude | Lead intro block skips the intro for a message that starts with `/`; every lead request starts with `/skill-1-plan` | VALID | D9 rewritten: the lead intro is always first; requests ask the lead to run the skill with the Skill tool; Example step 4, Step 2, Step 5, the e2e case and the browser test follow |
| C2 | Claude | A go plan held by a lane notifies at every tick (100001 deletes `held` in the `!conds` branch) | VALID | D4 and Step 10: the go branch runs before 100001's deletes and keeps `held`; new 3-tick watcher test |
| C3 | Claude | `conductor.test.mjs` deepEqual of the POST /api/conductor answer breaks | VALID | Breaking changes entry |
| C4 | Claude | Repos without edit allow rules get cards in `default` mode | VALID | D7 states it and why `acceptEdits` is not used |
| C5 | Claude | `#41` unquoted is a shell comment | VALID | Example quoted; intro says "quote the text" |
| C6 | Claude | Push check reads a stale `origin/<base>` ref | VALID | D2/Step 9: best-effort `git fetch` first |
| C7 | Claude | Failed auto-launch gives a misleading 409 for good | PARTIALLY VALID | Clearer 409 with the `launched` state; a new launch path for failed runs is out of scope |
| C8 | Claude | Go list says "starts at the next check" for parked/proposed/waits plans | VALID | `held` reason in Contracts, Step 11, Step 14, tests |
| C9 | Claude | Step 15 `d.leads` → `d.conductor.leads` | VALID | Fixed |
| C10 | Claude | `chatMessage()` run check looks at a plan named `lead.md` | VALID | D6: lead `plansDir` is `<stateDir>/no-plans`; test added |
| C11 | Claude | Shared `.tmp` name for the go file | VALID | Merged with X6: one file per plan, `.tmp.<pid>` |
| C12 | Claude | Notification test cannot work with `DASH_NO_NOTIFY=1` | VALID | The case clears `DASH_NO_NOTIFY` and uses a fake `DASH_NOTIFIER` |
| C13 | Claude | Replayed permission request gives a second `lead-asks` | VALID | `lastAskId` rule (D10, Step 5, restart test) |
| C14 | Claude | Parent open decision and roadmap not updated | VALID | Parent open decision marked now; Step 19 updates the roadmap line; Affected files lists `docs/roadmap.md` |
| C15 | Claude | Page helpers must stay on one line | VALID | Step 13 says so |
| C16 | Claude | Missing route tests (`GET /api/lead` bad project, ask bad group) | VALID | Added; also `group`+`lead` → 400 |
| C17 | Claude (edge) | Lead context grows across plans | VALID | D8: `dash send --new` |
| C18 | Claude (edge) | Any owner message closes the ask | VALID | D11 documents it |
| X1 | Codex | Child plan cannot take the parent's open decision | INVALID | The owner told this planner "decide by yourself if possible" and assigned the 3b open decision to it (task brief 2026-11-30); D1 records it |
| X2 | Codex | Unsafe decisions (data loss, security, breaking contract, production) must go to the owner and block launch | VALID | New D17 (`## Questions for the owner`), D2 guard, Step 9/10 checks, tests |
| X3 | Codex | Lead intro conflicts with skill-1-plan's question queue | PARTIALLY VALID | D17 defines the lead question flow in the intro; no skill change (phase 4, plan 130003, owns the question channel) |
| X4 | Codex | A decision-log file is not proof of READY | PARTIALLY VALID | D18: the logs have no status line; the lead report and the owner message carry the status, the owner's push is the gate, and D2 binds the go to the pushed content. A status contract in `/skill-auto-validate-plan` is out of scope |
| X5 | Codex | Bind the go to the pushed content and recheck before launch | VALID | D2 (`rev-parse` + `hash-object`), D3 `blob`, D4/Step 10 recheck, `changed after dash launch`, test |
| X6 | Codex | Read-modify-write of one go map loses records across processes | VALID | D3: one file per plan; concurrent-request test |
| X7 | Codex | Revalidate against 100001 after it merges | VALID (no edit) | Step 0 already maps steps to 100001's merged text and stops when its symbols are missing |

## Validation response

Accepted fixes: C1–C18 (C7 partially), X2, X3 (partially), X4 (partially), X5, X6. Rejected: X1 (owner instruction). No owner question raised.

## Final edits check

See round 2.

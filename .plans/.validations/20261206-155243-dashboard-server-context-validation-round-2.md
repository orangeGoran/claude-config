# Validation round 2: 20261206-155243-dashboard-server-context.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-2.md`, APPROVE WITH CHANGES, one blocking issue)
- Regressions from round 1 (diff `-pre-round-1` → `-pre-round-2`): none. Citations are by symbol; no step was renumbered; each fix reached Affected files, Steps and Tests. One wording fix (step 7: a doubled parenthesis) was made before the round-2 validators ran.

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | the plan takes the parent open decision "where the route modules live" for the owner | INVALID | The owner's standing rule for lead chats replaces the question queue: a safe engineering question takes the recommended option and goes under "Decisions taken for the owner" with a reason. A folder name is reversible, with no data loss, security, contract or production impact. The parent plan records it under "Answered decisions". No change. |
| F2 | Codex | plan 1 names cannot be verified yet | RAISED BEFORE (round 1, F11) | no change; step 1 already checks the merged plan 1 |
| F3 | Codex (edge) | the needs list can miss a key that only a rarely used handler reads | VALID | new unit cases: every `ctx.<name>` in the module source is in `SCOUT_NEEDS` / `FLEET_NEEDS` |
| F4 | Claude | the scout fake ctx: a throwing `planPost` breaks `scoutRoutes()` | VALID (plan 1: `planPost(fn)` gives a handler) | fake `planPost: (fn) => fn`; `ENV: process.env` added |
| F5 | Claude | the fleet fake ctx names 7 of the 17 `FLEET_NEEDS` keys | VALID | the fake sets every key (`json` recorder, `bootstrapCache`, `prLists`, throwing stubs) |
| F6 | Claude | `/api/state` is a `'*'` row, not GET | VALID (`server.mjs`, `/api/state` line has no method check) | example is the `/api/app` row (GET) |
| F7 | Claude | the roadmap line keeps "Five plans" and "after plan 5"; the plan's Context says "after plan 5" | VALID (parent plan now has 10 plans; UI library after plans 5 to 10) | step 11 and Context updated |
| F8 | Claude | step 12 must name the `internal` field | VALID (`changelog-validate.mjs`, `"internal" is missing`) | step 12 names `summary` and `internal` |
| F9 | Claude | the bare-name greps leave out `json` | VALID | `json` added to both greps |
| F10 | Claude (edge) | `CTX.fence` must be the server's own function for the `e === LOST_LOCK` check | VALID (`watchTick`, `if (e === LOST_LOCK) throw e`) | step 4 says so |

Codex alone found F1 and F3. Claude alone found F4–F10.

## Validation response

F1 rejected with the reason above; F2 raised before; F3–F10 applied. Round 2 is the last round (`--max-rounds 2`).

## Final edits check

- `diff -u -pre-round-2 <plan>` read hunk by hunk. Each hunk does what its finding asked.
- Problem found and fixed: the first `SCOUT_NEEDS` unit case still said "the completeness proof is the end-to-end suite", which the new completeness case (F3) made wrong (Tests → Unit tests, `routes-scout.test.mjs`). Now: "the next case proves that it is complete".
- Problem found and fixed: the scout fake ctx had no `ENV`, so `contextProblems(fakeCtx, SCOUT_NEEDS)` → `[]` could fail (Tests → Unit tests). Added `ENV: process.env`.
- Cross-references: no step was added or renumbered. Propagation: Context, step 10, step 11, step 12 and Tests agree.
- Unresolved: none.

# Validation round 4 — 20261130-135209-launch-queue-resource-gate

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-4.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-4.md`)
- Regressions from round 3 edits: 1 (F54: the round 3 drop rule dropped parked plans and plans with an old report, which start today)

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F54 | Claude B1 | REGRESSION: `itemAction()` drops parked plans and plans with any `run`; today both start; a drop is silent | VALID | `app.js` "▶ Launch now" filters only `proposed`; `pipelineRunInfo()` gives a run for any report; `auto-pipeline.sh` does not refuse on a report | `itemAction()` drops only on gone, archived, proposed, live, worktree, fresh running; a drop of an unmarked item sets "⚠ didn't start"; test "A parked plan and a cleaned plan still start" |
| F55 | Codex B1 | The watcher can start a plan put in line during its awaits | VALID | step 6 no-await block reads `launches` only | Step 8: `existsSync(itemFile(...))` → `'skip'`; test |
| F56 | Codex B2 | Cross-process queue mutation races | RAISED BEFORE (round 3, F40) | no new evidence | none (D12) |
| F57 | Codex B3 | A resume in preflight on another server; archived generic runs not counted | PARTIALLY VALID | first part RAISED BEFORE (round 3, F41, D12); archived generic rows: `listPlans()` sets `live: false` | Step 5 counts archived generic live runs |
| F58 | Codex B4 | Retry after 10 minutes while a launcher is still in preflight | PARTIALLY VALID | `git worktree add -b` refuses an existing branch, so a second launcher cannot start a second run; still cheap to check | `launcherAlive` (`pgrep -f auto-pipeline.sh … <slug>.md`) → `'wait'`; unit test |
| F59 | Codex B5 | New routes can return `String(e)` with paths | VALID | request handler `catch` → `json(res, 500, { error: String(e) })` | Step 13 `try` → 500 `launch queue error`, redacted log; test |
| F60 | Codex S1 | `memory_pressure` is macOS-only in How to verify | VALID | — | How to verify text |
| F61 | Codex S2, Claude S | Run strip filters only `starting` | VALID | `app.js` `const launching = inPick.filter(starting)` | Step 14 |
| F62 | Claude S | Resume test uses a stopped server | VALID | — | Test moved inside "The gap" |
| F63 | Claude S | Background-task test cannot make `bg` tasks | VALID | fake `claude` | Test renamed; `bg` in unit test |
| F64 | Claude S | No log line in the "no project" branch | VALID | — | Step 6 |
| F65 | Claude S | A resume of a plan in line stops the whole line | VALID | — | Step 6: skip that item |
| F66 | Claude S | No step cleans `mode`; no step checks file names | VALID | Contracts | Step 4 |
| F67 | Claude S | 409 test needs a registered project | VALID | route order | Test text |
| F68 | Claude S | New tests must clean the line | VALID | shared main HOME | Step 17 |
| F69 | Claude S | Keep the "a plan runs when…" definition in the docs | VALID | `docs/plans-dashboard.md` bullet | Step 18 |

Only Claude found: F54, F62–F69. Only Codex found: F55–F60. Both: F61.

## Validation response

All blocking findings are fixed (F54, F55, F59) or partially valid and fixed (F57, F58). F56 is raised before with no new evidence. No finding needs an owner decision.

## Final edits check

`diff -u .plans/.validations/20261130-135209-launch-queue-resource-gate-pre-round-4.md .plans/20261130-135209-launch-queue-resource-gate.md`, each hunk read, plus the three checks (citations, cross-references, propagation):

- Problem: step 3 named `itemAction()` with 5 arguments at the start and the 6th later. Fix (Steps, step 3): the signature is given once, with `launcherAlive`.
- Problem: a marked item (D9) whose run did start, and that is then dropped for its worktree, would show "⚠ didn't start". Fix (Steps, step 6 `'drop'`): the `failed` entry is set only for items with no `startedAt`; test "A mark from a crash is not started twice" checks that no `failed` state shows.
- Propagation checked: D11, step 3, step 6, the unit tests and the server tests all use the new drop rule (no "parked → drop" left: `grep -n parked` on the plan).
- Unresolved problems: none.

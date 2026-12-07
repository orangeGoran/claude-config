# Validation round 1: 20261207-105242-dash-push-parent-plans.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (first round of the run)

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking), Claude (edge case) | The watcher's `notNow()` start path starts a plan with a met `Waits for:` line with no validation log, so a parent plan could start | VALID | New step 5: `notNow()` returns true for `hasMasterMarker(nowText)`; new test api30/web30 (step 7); Goal, Context, Decisions, Contracts, Breaking changes, Affected files, docs step updated |
| F2 | Claude (blocking) | `isParentPlan` already exists in `apps/dashboard/insights.mjs:237` with a wider rule | VALID | Renamed to `hasMasterMarker`; Context and Reference say why the wider rule is not reused; unit test case for the title-only "parent plan" |
| F3 | Codex, Claude | "A restart re-sends no intro" is wrong: `INTRO_CHANGED` (server.mjs:6717) is sent at the next message | VALID | Hard rules line corrected |
| F4 | Codex | Fence scan must accept leading whitespace as `planParent()` does (`/^\s*```/`) | VALID | Step 1 names the regex; indented-fence unit case |
| F5 | Claude | "Both open parent plans" is wrong: 8 open parent plans have the marker | VALID | Context line corrected with the grep command |
| F6 | Claude | Conductor intro budget `big.length < 9100` (conductor.test.mjs:165); measured 8928 today | VALID | Intro addition shortened to one sentence (~150 chars); step 9 raises the budget to 9300 |
| F7 | Claude | 5(c) "origin blob equals the local file" fails on trimmed output; give the exact `shown()` list | VALID | Step 6(c) compares `rev-parse main:<path>` with `hash-object`, and lists the exact files |
| F8 | Claude | Launch parent check after sprint/parked guards gives other messages | VALID | Step 4 moves the check right after the text read |
| F9 | Claude | (d) and (e) pass on old code | VALID | Tests section marks them as regression guards |
| F10 | Claude (optional) | Add a `- **Parent**:` header line | VALID | Added (conductor parent plan) |
| F11 | Claude, Codex | CRLF and indented-fence unit cases | VALID | Added to step 2 |
| F12 | Claude | A parent plan in `.plans/done/` cannot be pushed | VALID | Decision bullet: the lead names only open parent plans |
| F13 | Codex | A queued go plan that becomes a parent must not start | PARTIALLY VALID | Already held by the go blob check (`goSeen` vs `rec.blob` in `notNow()`); the new `notNow()` line covers it too; noted in step 5, no separate test |

Only Codex: F4, F13. Only Claude: F2, F5, F6, F7, F8, F9, F10, F12.

## Validation response

Accepted: F1–F12, F13 partially (covered by the existing blob check and the new `notNow()` line). Rejected: none. Owner questions: none (the push exception skips validation only for plans that no start path can run; no data loss or security choice).

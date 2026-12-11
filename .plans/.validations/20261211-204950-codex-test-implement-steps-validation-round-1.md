# Validation round 1: 20261211-204950-codex-test-implement-steps.md

- Claude (plan-validator): ON — NEEDS REWORK (3 blocking, 16 should-fix) — `-validation-claude-1.md`
- Codex (validate-plan): ON — NEEDS REWORK (5 blocking, 1 non-blocking) — `-validation-codex-1.md`
- Regressions: none (first round)
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Codex side files `.log` / `.md` in `.plans/auto-runs/` show up as fake runs | VALID | `apps/dashboard/insights.mjs` reads every `*.log` (line 575); `plan-lanes.mjs` template `RUN_SIDE_REPORTS` (line 336) | Names `.txt`, `.out`, `.json`; decision + step 11, 13 |
| F2 | Claude | Chain tests cannot run on `chainSetup()` (no git worktree, report not under `.plans/auto-runs`, no 7th arg, `$RUNS_DIR` unbound) | VALID | `test/bootstrap-project-helpers.mjs` `chainSetup()` (lines 214–236) | Paths from the report (`${3%.md}-…`); step 18 extends `chainSetup()`; helpers file in Affected files |
| F3 | Claude + Codex | `codex-step.selftest.mjs` is not in `npm test` | VALID | `package.json` test glob; `test/ship-script.test.mjs` pattern | New `test/codex-step-script.test.mjs` (step 7a) |
| F4 | Codex | `finish` accepts any `## Result:` line | VALID | plan step 6 | Exact `## Result: done` + required sections; `incomplete result:` fallback; selftest cases |
| F5 | Codex | Services preflight skipped before Codex implement | PARTIALLY VALID | core Step 0 `HAS_SERVICES`; Codex sandbox has no network | No launcher check: the next Claude session's Step 0 runs it and blocks; decision text added |
| F6 | Claude + Codex | `grep -c` exit status inverted; checks the wrong file | VALID | grep exits 1 on zero matches | Grep removed; test asserts no pkill/killall in rendered launcher and codex-step.mjs |
| F7 | Codex | Browser test lacks the "proves it is its own" check | VALID | `apps/dashboard/AGENTS.md` rule | Added to Browser test |
| F8 | Claude | Guard commands under `set -e` | VALID | `run_suite_between()` pattern | Steps 10, 11 |
| F9 | Claude | `CODEX_STEP_TIMEOUT` override form | VALID | test sets env | `${CODEX_STEP_TIMEOUT:-5400}` |
| F10 | Claude | `usage()` line range | VALID | `sed -n '2,44p'` | Step 9 |
| F11 | Claude | Fast / fresh-off reason line never written | VALID | step 13 | `codex_phase_for` `$6`; launch calls it for both steps |
| F12 | Claude | Watchdog stops only codex, not its children | VALID | — | Own process group, `kill -TERM -- -<pid>`; test with a child |
| F13 | Claude | Post-step work invisible to live check | VALID | `run_suite_between()` tag `sh -c '"$@"; exit $?' <tag>` | Whole step under tag `auto-pipeline codex: …`; prompt mark dropped |
| F14 | Claude | Resume while a Codex step runs | VALID | resume `pgrep -f "auto-pipeline suite: …"` | Same check for `auto-pipeline codex:` |
| F15 | Claude | Step 14 names needs-decision item 1 (sheet module only) | VALID | `needs-decision.md` template `@@IF MOD_DECISION_SHEET@@` | Both module variants |
| F16 | Claude | Codex skills: step gate, scope exit 1/2, missing Test (one file) | VALID | `unit-suite.md` Scoped gate item 3 | Steps 16, 17 |
| F17 | Claude | post-edit-lint type check per file, rewrites files | PARTIALLY VALID | `post-edit-lint.sh` | Documented as a decision (same as the hook per edit) |
| F18 | Claude | AGENTS.md.tmpl command sentence | VALID | `templates/core/AGENTS.md.tmpl` line 99 | Step 8 + Affected files |
| F19 | Claude | run-usage reason wrong | VALID | `run-usage.mjs` `parseLog()` doc: non-`{` lines are launcher text | Reason rewritten |
| F20 | Claude | Core size number lacks its command | VALID | — | Command added |
| F21 | Claude | `engine-card.js` doc comment | VALID | line 1 | Step 2 + Affected files |
| F22 | Codex | Real CLI `-o` behavior unverified | VALID (non-blocking) | — | Kept as an Open item of the first real run |

Only Claude found F1, F2, F8–F21. Only Codex found F4, F5, F7.

## Validation response

All blocking findings are fixed in the plan, except F5, which is partially valid: the services check stays in the first Claude session (test or verify), because Codex implement needs no service; the decision is recorded in the plan.

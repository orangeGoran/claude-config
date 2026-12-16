# Validation round 4: 20261209-030144-blocked-run-state.md

- Run round: 2 of 2 (`--max-rounds 2`), the last round
- Claude (plan-validator): ON — `-validation-claude-4.md`, APPROVE WITH CHANGES
- Codex (validate-plan): ON — `-validation-codex-4.md`, NEEDS REWORK

## Regressions (check of the round 3 edits)

None. The round 3 rewrite was checked with the validators of this round and by hand: citations re-opened (`project-runs.mjs:263-264` corrected from `:263`), no step renumbering, each fix present in Context, Decisions, Affected files, Steps, Tests and docs step.

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | Browser test needs `node -e`, `kill` and a HOME outside the worktree: no allow rule | VALID | Browser test: a never-alive PID (2147483646), HOME in the gitignored `.plans/auto-runs/browser-home/`, the command starts with `DASH_PORT=` |
| F2 | Codex B1, Claude NB4 | Page says `Run finished` when the launcher dies inside the 60 s grace, then `Run blocked` | VALID | Step 9 (a): no alert when a pipeline run stops with outcome `running`; harness pass (6); new decision |
| F3 | Codex B2, Claude NB4 | Page alerts a lost session again after a flip back or a reload | VALID | Step 9: `LOST_SEEN` in `localStorage` (as `STALE_SEEN`), `blockedAlert()`, `markLost()`; harness pass (7) incl. reload; new decision |
| F4 | Codex B3 | Status-derived reasons (also the old status in a lost reason) need a safe policy | PARTIALLY VALID | The status already goes unchanged to the Mac, the conductor and Telegram today; the plan now passes every reason through the existing `redact()` (step 3, decision). No new extraction policy and no new redact test: `redact()` keeps its own tests |
| F5 | Codex NB | Record browser and real notification results | VALID | Browser test: Evidence line |
| F6 | Claude NB1 | `dashboard-notifications.test.mjs:78` matches today's `alertUser` call text | VALID | Step 9 names the assertion update |
| F7 | Claude NB2 | False lost alarm when a chat moved the status over an Outcome `failed` line | VALID | `reportOutcome` (non-enumerable) in step 2; `gone` needs `run.reportOutcome === 'running'` (step 3); new decision; watcher test plan `c`; docs step |
| F8 | Claude NB3 | `/permission|denied|allow/i` matches "shallow" | VALID | Whole-word regex; unit case `BLOCKED: shallow clone …` → `blocked` |
| F9 | Claude NB5 | `introText` length test (`conductor-pure-conductor.test.mjs:197`) | VALID | Step 8: comment line, raise the limit only when it fails |
| F10 | Claude NB6 | Parent plan item 5 still says "not written yet" | VALID | Parent plan line 129 now names the plan file |
| F11 | Claude NB7 | `core/watch.mjs:147` (not :146); name the time format of `sessionPid()` | VALID | Fixed; `sessionPid()` names the `reportStartedAt()` regex. `auto-pipeline.sh:1361` checked by grep and kept (the validator's `:1360` is off) |
| F12 | Claude (import graph note) | `routes/project-runs.mjs` does not "import only core" | VALID | Wiring sentence reworded: the new imports are core files |

Only Claude found: F1, F6-F12. Only Codex found: F4, F5. Both: F2, F3.

## Owner decisions

None needed. Safe choices taken and written in the plan: no `Run finished` during the grace, page dedupe in `localStorage`, `redact()` on every reason, lost only with Outcome line `running`.

## Validation response

Claude: 1 blocking item fixed, all 7 non-blocking items applied. Codex: blocking items 1 and 2 fixed, item 3 partially applied (existing `redact()`, no new policy), the should-fix applied.

## Final edits check

- `diff -u` of `-pre-round-4.md` against the plan read hunk by hunk.
- Fixes made in this check: `conductor-pure-conductor.test.mjs:198` → `:197` (Steps, step 8); Affected files line of `alerts.js` names `blockedAlert()`, `LOST_SEEN`, `lostSeen()`, `markLost()` and the two new page rules; docs step 13 names the page's once-per-PID rule, the no-`Run finished` rule and the Outcome-line rule.
- Citations re-opened: `core/watch.mjs:147`, `auto-pipeline.sh:1361` and `:1587`, `project-plans.mjs:236-237`, `project-runs.mjs:263-264`, `conductor-pure-conductor.test.mjs:197`, `dashboard-notifications.test.mjs:78`, `.claude/settings.json:38` and `:49`.
- Cross-references: no step was added or removed; "see step 6" in Contracts still points at the watcher step.
- Unresolved problems: none.

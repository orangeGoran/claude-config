# Validation round 2: 20261213-224917-suite-culprit-ticket.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, 1 blocking, 10 non-blocking, 4 edge cases)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK, 3 blocking, 2 non-blocking)
- Regressions from round 1 edits (step a): none found. Round 1 diff checked: citations, step numbers (3, 8, 9, 1) and propagation of the `evented` → `event` rename; one leftover line in Context (old data) fixed before the snapshot.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | A report job holds the job slot: `view()` (`branch-suite.mjs:566`) shows it as running, `runNow()` (`:544`) answers `200 running` and loses the request | VALID | Step 9: a `report` job does not count as a run of its branch; `runNow()` queues; test added |
| F2 | Codex B1, Claude NB3 | Side effects do not wait for a successful state write (`updateState()` gives false on a lost lock, `branch-suite.mjs:128-140`) | VALID | `save()` gives the boolean; no create and no `addEvents()` without a true write; lost-lock tests |
| F3 | Codex B2, Claude edge 1 | `event` holds only a color; a later result can replace a pending red event | VALID | `pending` list of event snapshots, never cleared by a result write; a turn to green cancels a `todo` ticket; test of a failed report followed by a queued green run |
| F4 | Codex B3, Claude NB1 | `setupFresh()` for `culprit` uses the job start time | VALID | `phaseAt` in `running`, written at each phase change and each culprit checkout; restart test after a 30-minute suite |
| F5 | Claude NB2 | No Test (one file) command still runs a culprit search | VALID | No search, own reason; test |
| F6 | Claude NB4 | Default answer of the fake `gh` not named | VALID | Step 13 names it |
| F7 | Claude NB5 | Intro length budget `big.length < 15750` (`conductor-pure-conductor.test.mjs:171`) | VALID | Step 12 raises it by 200 with a comment line |
| F8 | Claude NB6 | End-to-end `deepEqual` on `{ state, error }` would fail | VALID | Checked field by field |
| F9 | Claude NB7 | `catchUp()` placement vs `recover()` block; re-check `job` and lock | VALID | Step 8 rewritten |
| F10 | Claude NB8 | The install binding does not set `key` | VALID | Step 6 binding sets `key` |
| F11 | Claude NB9 | No size estimate for `branch-suite.mjs` | VALID | Estimate in Decisions (about 700 of 800) |
| F12 | Claude NB10 | "Again after 1 hour" counts from the job start | VALID | Wording fixed |
| F13 | Codex NB1 | The 2-hour limit is not strict | VALID | Described as approximate (Decisions, docs step) |
| F14 | Codex NB2 | Test against a real disposable GitHub repo | INVALID | A test that writes to GitHub needs network and a real account; the repo tests use fakes and made-up data (root `AGENTS.md`, Test data; `apps/dashboard/AGENTS.md` server test rules). The fake checks the args and outputs |
| F15 | Claude edges | New red turn while old ticket `creating`; `projOf()` null; failing write calls `gh` each tick | PARTIALLY VALID | First: a known limit in Decisions. Second: `catchUp()` looks only at `pipes`, so `projOf()` cannot be null there. Third: at most one `gh` read per tick, stated in step 8 |

Only Claude found: F1, F5–F12, F15. Only Codex found: F13, F14. Both: F2, F3, F4.

## Validation response

Accepted and applied: F1–F13. Partially valid: F15. Rejected: F14 (evidence above). No owner question.

## Final edits check

Read the full diff of `-pre-round-2.md` against the plan, with the three checks.

- Fixed: Context → Old data still named the `event` field; now `pending`.
- Fixed: Breaking changes did not name `phaseAt`; added.
- Fixed: Affected files → `conductor-pure-conductor.test.mjs` did not name the intro budget change; added.
- Fixed: Tests lines that still used `event: 'red'` and `event` null; now `pending`.
- Checked: step references 1, 3, 8, 9 still point at the right steps; step 9 now starts with the report-job rule and still holds the view fields that step 11 cites.
- Lane check after the last edit: `full (off: pipeline.fastLane is not set)`, unchanged.
- Unresolved: none.

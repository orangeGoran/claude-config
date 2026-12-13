# Validation round 4 — 20261213-231135-test-workers-coordinator

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, 1 blocking, 9 should fix)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK, 2 blocking)

## Regressions (step a: round 3 edits)

- R1 (Claude F1): the round 3 text kept "false → the part starts as a local part" after `withdraw()`, but `withdraw()` also gives false on a busy lock (the `giveBack()` pattern). Fixed.
- No other regression: the round 3 fixes agree across Contracts, Steps and Tests (both validators checked them).

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | `withdraw()` false on a busy lock read as "started here" | VALID (REGRESSION) | `giveBack()` returns `!r.busy && r.value` | false → cancel, back to `wait`, the normal scan starts it, `<try>` + 1; busy-lock test |
| F2 | Codex | the worker's advertised budget is not its line's budget | VALID | the child reads `budgetOf()` itself | the worker sends `budgetOf()` of its pool before each poll; `--budget` writes `budget.json` once; tests |
| F3 | Codex | the offer must carry the part's own `p.args` | VALID | `splitArgs()` cuts more than 20 paths into parts | step 4 names `p.args`; 25-path test with each path once |
| F4 | Codex + Claude (should fix) | no production caller of `close()` | VALID | `server.mjs` has no shutdown hook | stated: tests only; `remoteOf()` ignores a dead `pid`; the next start deletes the file |
| F5 | Claude (should fix) | Contracts delete rule and the Goal example out of date | VALID | — | Contracts "at each start before it reads `bind`"; example has `pid` |
| F6 | Claude (should fix) | the temp file of `workers.json` readable before chmod | VALID | — | temp file made with mode 0600 |
| F7 | Claude (should fix) | `lookup` must handle `options.all` | VALID | Node 20+ `autoSelectFamily` | `checkedLookup(resolve)` gives the asked shape; test |
| F8 | Claude (should fix) | no named hook for the fake DNS answer | VALID | — | `checkedLookup(resolve)` takes the resolver |
| F9 | Claude (should fix) | the routes test would take port 4897 | VALID | — | a free port in the temp `workers.json` |
| F10 | Claude (should fix) | stale `worker.lock` replace race | VALID | — | rename to `worker.lock.old-<pid>`, then one more `wx` create; test |
| F11 | Claude (should fix) | beat of a done job not defined | VALID | — | `ok`, no change |
| F12 | Claude (should fix) | Wiring misses the `normalizeOrigin()` users | VALID | — | Wiring row |
| F13 | Codex (concern) | nested AGENTS.md list not read in its sandbox | VALID (no change) | the only nested AGENTS.md on the plan's paths is `apps/dashboard/AGENTS.md` (Claude rounds 1–4 read it); `apps/test-worker/` is new | none |
| F14 | Claude (note) | an SSH-only private repo fails on the worker | VALID (no change) | claude-config is public (3A) | none; other projects are later plans |

Found by only one validator: Claude F1, F5–F12, F14; Codex F2, F3, F13. Both: F4.

## Validation response

All blocking findings are accepted and fixed. No owner decision was needed.

## Final edits check

- Read the round 4 diff (`-pre-round-4.md` → the plan) hunk by hunk.
- Citations: no new `:line` citations were added.
- Cross-references: step numbers 1–16 (with 2b) unchanged; "step 1" (the `remoteOf()` pid rule) referenced from step 8 is right; "step 15" in Context and "step 16" in Harness constraints are right.
- Propagation: the `pid` liveness rule is in Contracts, step 1, step 8 and the wrapper test; the budget rule is in step 10 and the worker test; `p.args` is in step 4 and the wrapper test; `checkedLookup()` is in step 10 and the worker test; the lock race fix is in step 10 and the worker test.
- Problems found and fixed in this check: none beyond the round 4 edits.
- Unresolved problems: none.

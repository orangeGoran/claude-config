# Validation round 1: 20261219-121105-ab-leak-scan-quota-retry

- Claude: ON (`-validation-claude-1.md`, NEEDS REWORK)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| # | By | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| C-B1 | Claude | Breaking changes / Tests | The quota retry breaks `ab-command.test.mjs` "a usage server that stops answering during the run does not stop it" (real quotaCheck, 50 ms check; a 5 s retry wait drops the note) | VALID (checked: the test at `apps/ab-test/test/ab-command.test.mjs:202-209`; `session.mjs:56` drops a late answer) | runSession() check during the run passes `tries: 1` (new Step 9, session.mjs and its test in Affected files), the test is named in Breaking changes and Tests |
| C-B2 | Claude | Leak rule | The `code/` start clears `../x-1-codex/answer.json` (a neighbour stage) and gives Claude stages a start folder they do not need | VALID | Decision and Step 3 narrowed: Codex stages only; a hit is cleared only when the path from the stage folder lands on a missing name directly below `reviews/` or `rechecks/`; tests for the neighbour read, the sandbox root and a Claude `../plan.md` |
| X-B1 | Codex | Leak rule | Same as C-B2 (Claude stages start in the stage folder; `../some-file` must stay a hit) | VALID (same fix as C-B2) | as C-B2 |
| X-B2 | Codex | Quota freshness | `now` is taken once; a reading can become stale during the retries | VALID (`quota.mjs` `now = Date.now()` default) | `clock` field; freshness uses the time after the answer; test that crosses the 2 h line |
| C-N1, X-N1 | both | Timing | 35 s leaves out the 10 s fetch timeouts (about 75 s) | VALID | Decision, Breaking changes, Step 8, docs step say "at most about 75 s"; timeout test added |
| X-N2 | Codex | Retry lifecycle | A periodic retry can outlive the session | VALID | solved by C-B1 (`tries: 1` during the run) |
| C-N2 | Claude | Breaking changes | quotaCheck consumer list incomplete | VALID | list completed (runCodex, runReview, runFix, runRecheck, judgeDiff, confirmDefects) |
| C-N3 | Claude | Docs | AGENTS.md rescan row gets stale | VALID | Step 13 and Affected files |
| C-N4 | Claude | Step 6 | `refuse` of side-b.mjs is not exported | VALID | Step 6 names a local helper |
| C-N5 | Claude | Step 7 | before text only for one direction | VALID | both texts |
| C-N6 | Claude | Step 6 | missing or unknown engine | VALID | throw with `missing`, skipped |
| C-N7 | Claude | Step 3 | Glob base from a start folder | VALID | Step 3 names `folderOf(inp.path, start)` |
| C-N8 | Claude | Tests | keep test cannot see the variant in the judge prompt | VALID | count fake runCodex calls and compare `judge/v2/B.json` bytes |
| C-N9 | Claude | Keep cost | keep check after requirements and control run | PARTIALLY VALID | kept as designed; the decision names the cost (test-line time, no tokens) |
| C-N10 | Claude | Tests | 2 metrics tests pass today | VALID | marked as regression guards; new cases that fail without the fix added |
| C-N11 | Claude | Numbers | 17 lines and about 10 stops have no command; wiring note points to a missing grep | VALID | Context gives the commands of the planner and says the 2 counts come from #401; wiring note fixed |
| X-N3 | Codex | Runbook | "the 7 stages of #401" while looping over sandbox tickets | VALID | runbook lists each expected stage per sandbox ticket |
| X-N4 | Codex | Evidence | Sandbox and rollout claims not verified | INVALID for the plan (the planner read the sandboxes this session) | the Context lines now carry the commands that showed the facts |

Found by one validator only: C-B1, C-N2 to C-N11 (Claude); X-B2, X-N3, X-N4 (Codex).

## Validation response

Applied: C-B1, C-B2/X-B1, X-B2, C-N1/X-N1, X-N2, C-N2 to C-N8, C-N10, C-N11, X-N3. Partially: C-N9 (documented cost, no design change). Rejected: X-N4 (evidence was read; commands added).
Owner decisions: none.

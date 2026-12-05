# Validation round 4 — 20261203-205827-conductor-go

- Claude: ON (`20261203-205827-conductor-go-validation-claude-4.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`20261203-205827-conductor-go-validation-codex-4.md`, NEEDS REWORK)
- Regressions of round 3 edits: 1 — the round 3 D8 `Map` of root → `'push'`/`'pull'` lets the first of two pulls release the lock while the second runs (both validators); fixed this round.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking 1), Claude (2) | Two pulls share one map entry; a push can start during the second pull | VALID (REGRESSION of round 3) | `pullRoot()` callers `server.mjs:2962`, `server.mjs:3828` | D8: `{ push, pulls }` with a counter, each pull takes 1 off in a `finally`; step 4 |
| F2 | Codex (blocking 2) | D2 promises recovery that the ledger limit breaks | PARTIALLY VALID | raised before (round 2 F6, round 3 F10); the new point is that D2's wording promised too much | D2 wording: "within the ledger limit", and the fresh session asks again; no new mechanism |
| F3 | Codex (blocking 3) | A stale or pre-written record can trust a file the Confirm did not create | INVALID | the record holds the sha256 of a `jumpPlanText()` text; a file that matches holds exactly that text, so trust can never cover other content | D6: one sentence that states why |
| F4 | Codex (should fix) | Real-model go is unverified | VALID | — | Harness constraints line |
| F5 | Claude (1) | Breaking changes misses the PR tab merge button as a `pullRoot()` consumer | VALID | `server.mjs:2962` | Breaking changes |
| F6 | Claude (3) | "One push at a time" can race | VALID | — | test waits for a marker file of the hook |

## Validation response

F1, F4–F6 fixed; F2 kept as a limit with honest wording; F3 rejected with the content-binding reason. No owner decision is needed.

## Final edits check

`diff -u .plans/.validations/20261203-205827-conductor-go-pre-round-4.md .plans/20261203-205827-conductor-go.md`:

- D2, D6, D8, Breaking changes, the "One push at a time" test and Harness constraints: each hunk does what its finding asked.
- Problem found: step 4 still said "hold the root as `pull`", which contradicts the D8 counter. Fixed (step 4 now adds 1 to `pulls` and takes it off in a `finally`). Checked again: step 4, D8, the Wiring row (`rootGitBusy` module-local, `conductorPush()`, `pullRoot()`) and the Harness constraints agree.
- Unresolved problems: none.

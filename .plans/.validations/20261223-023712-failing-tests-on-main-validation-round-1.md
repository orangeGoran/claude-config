**Validation round:** 1 — Claude ON, Codex ON
**Target:** .plans/20261223-023712-failing-tests-on-main.md

Both validators: APPROVE WITH CHANGES, no blocking issues.

| F# | Raised by | Severity | Verdict | Action taken |
| --- | --- | --- | --- | --- |
| F1 | Claude | should fix | PARTIALLY VALID | `writeBelow()` of `apps/ab-test/judge.mjs` removes a symlink with `rmSync()`. Production code of another app, not a named test: follow-up #469, named in the plan as left out |
| F2 | Claude, Codex | should fix | VALID | Context says that the runs were on `26987a12` and that the branches move on |
| F3 | Claude | should fix | VALID | Chat timing cause also names the history read (`chatHistory()` of `routes/history.mjs`) |
| F4 | Claude, Codex | should fix | VALID | The stale `statusCard()` comment of `poll.mjs` is recorded as left out and as an open item of the run |
| F5 | Claude, Codex | should fix | VALID | Ship self-test cause split into seen and inferred. The open item for a worker that takes no part was in Harness constraints already |
| F6 | Codex | should fix | VALID | How to verify also checks the changelog against `origin/main` (`changelog.d/AGENTS.md`) |
| F7 | Codex | should fix | VALID | The title fixture has a double quote; step 1 checks its escaped form in the attribute and the heading |

Raised before: 0. Regressions: 0 (first round, no earlier edits).

## Validation response — .plans/20261223-023712-failing-tests-on-main.md

```
Accepted and fixed:
- F2: Context names the commit of the test runs
- F3: Root causes, Chat timing
- F4: Decisions taken for the owner (left out, open item of the run)
- F5: Root causes, Ship self-test: seen and inferred are apart
- F6: How to verify has the origin/main changelog check
- F7: Step 1, Hard rules and Unit tests use a title with a double quote

Partially accepted:
- F1: real sibling defect, but production code of another app; follow-up ticket #469 and a line in the plan, no step

Status: no blocking items; plan ready
```

## Final edits check

Read the diff against `-pre-round-1.md`. Each hunk does what its finding asked. No step was added or renumbered. The new title is in Step 1, Hard rules and Unit tests. `lane-check.mjs plan` gives the same `full (R6 …)` line as the header. Problems: none. Fixes: none. Unresolved: none.

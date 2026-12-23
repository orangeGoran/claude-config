# Validation round 1 — 20261223-022948-test-worker-name-and-install-defects

- Claude: ON (APPROVE WITH CHANGES, no blocking issue)
- Codex: skipped (fast plan)

| F# | Validator | Severity | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 poll example in the docs has the full query | Claude | Should fix | VALID (`docs/plans-dashboard.md:261`) | Step 7, Affected files and Hard rules name it |
| F2 an old key can match a commit with no `.gitmodules` | Claude | Should fix | VALID (`installIn()`: `subs` stays empty with no `.gitmodules`) | Context, Old data: the case is named and accepted |
| F3 two rules for the 409 line | Claude | Should fix | VALID | Step 4: one flag, cleared only by 200 or 204; the test has a failed request between two 409 answers |
| F4 the snapshot tests use `installIn()` too | Claude | Should fix | VALID | How to verify: `worker-snapshot.test.mjs` |
| F5 the first poll after a restart gets the name | Claude | Edge case | VALID | Decisions, step 7 |
| F6 a refused worker can wait about 90 s | Claude | Edge case | VALID | Goal example, step 7 |

Regressions: 0 (first round). Raised before: 0.

## Validation response

```
Accepted and fixed:
- F1: step 7 updates the poll example
- F2: the Old data item names the one case that is left and accepts it
- F3: step 4 has one flag rule, and the worker test covers it
- F4: worker-snapshot.test.mjs is in How to verify
- F5, F6: in the decisions, the Goal example and step 7

Status: no blocking items; all findings applied
```

## Final edits check

Each hunk does what its finding asked. Step numbers did not change. No problem found, no more fix made. Lane check after the edits: `fast`.

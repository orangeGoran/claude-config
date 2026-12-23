**Validation round:** 2 (last round, `--max-rounds 2`) — Claude: ON, Codex: ON
**Target:** .plans/20261223-023554-bootstrap-and-resume-settings-defects.md

| F# | Raised by | Severity | Finding | Verdict | Action taken |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex, Claude | Blocking | Step 12 looks for the Codex line after the `/compact` cut, and the cut removes that line, so the old limit stop still counts | VALID | Checked in `lastSession()`. Step 12 looks for the line before the cut. Three new test cases |
| F2 | Codex | Blocking | Step 5 replaces an earlier `paramsWrites = true`, so the checks before the apply are skipped | VALID | Checked in `upgrade-run.mjs`. Step 5 keeps the `!paramsWrites` guard. New regression test, Affected files |
| F3 | Codex, Claude | Blocking (Codex), should fix (Claude) | A failed preflight of a resume also writes `BLOCKED: preflight` and hides an earlier stop state | VALID | Step 8: the exception holds only with no `pipeline session started` line in the report. Tests for both cases |
| F4 | Claude | Should fix | `FAILED: install` keeps Claude, and the plan does not say if this is on purpose | VALID | On purpose: D4 says it, also for `FAILED: submodules` |
| F5 | Codex | Blocking | The prompt of a resumed Codex step does not name the run report or the handoff file | VALID | The `pipeline-test` skill reads no handoff file by itself. Step 10 names both files, read only. Tests |
| F6 | Codex | Non-blocking | The limit of the fake Codex is not visible in the run report | VALID | Harness constraints: the run report names it under Open items |

Found by one validator only: F2, F5, F6 (Codex); F4 (Claude).

Raised before: 0.

Regressions from the previous round: 0. F1 and F2 are gaps in the new or existing step text, found by the validators, not by the diff check.

```
## Validation response — 20261223-023554-bootstrap-and-resume-settings-defects.md

Accepted and fixed:
- F1: the Codex line is found before the /compact cut (Step 12, Tests)
- F2: an earlier paramsWrites = true stays true (Step 5, Tests, Affected files)
- F3: BLOCKED: preflight gives the Codex step only when no session ran (Step 8, Tests)
- F4: FAILED: install and FAILED: submodules stay on Claude on purpose (D4)
- F5: the resumed Codex prompt names the run report and the handoff file (Step 10, Tests)
- F6: the run report names the fake-Codex limit (Harness constraints)

Status: all blocking items resolved; no round is left, so the last edits are self-checked
```

## Final edits check

- Problem found and fixed: **Tests**, `test/bootstrap-upgrade-run.test.mjs`. The first text of the new case did not keep every file. A changed file makes the checks run anyway, so the test would pass without the fix. The case now keeps every file, and only the old hash makes the flag true.
- Other hunks: each one does what its finding asked. The step numbers did not change.
- Lane check after the last edit: `full (R1 size: 5 files, limit 4)`, the same as the lane line.
- Unresolved problems: none.

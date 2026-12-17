# Validation round 4: 20261213-205033-bootstrap-keep-mcp-servers.md

- Run round: 2 of 2 (`--max-rounds 2`), the last round
- Claude (plan-validator): ON — `-validation-claude-4.md`, APPROVE WITH CHANGES (no blocking item)
- Codex (validate-plan): ON — `-validation-codex-4.md`, NEEDS REWORK

## Regressions (check of the round 3 edits)

None. Claude re-checked every round 3 hunk against main (`renderHash()` `render.mjs:1445`, `upgrade-run.mjs:845/:899/:914/:945`, `verify.mjs`, `register.mjs`, the new tests fail without the change). Lane line updated after round 3 to the lane-check output `full (R1 size: 5 files, limit 4)` (full → full, no extra round).

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | After the field is saved, a server added only to `settings.json` can be removed at the next upgrade (answers win) | PARTIALLY VALID | The answers-win contract was set in round 2 (F5, step 6 row) and matches `rules.extraAllow`. The upgrade does not drop it silently: `settings.json` becomes `changed`, and the unattended merge keeps the repo file as base and project content (`unattended.md:17`), with kept/dropped in `decisions.json` and the PR. New decision bullet says so; no reconciliation code (decision taken) |
| F2 | Codex B2 | Add a preservation check of a merged `settings.json` before the runner accepts it | INVALID for this plan | A general check of merged files (`checkDecisions()`, `upgrade-run.mjs:312`, checks type and placeholders for every file); one rule for one key is out of scope of the request. Written as a decision bullet |
| F3 | Codex NB | Recheck and test the suggest-values modes after that plan merges | VALID | Test case "The suggest-values modes (only when they exist at implementation time)" |
| F4 | Claude NB1 | Read error with no code prints "undefined" | VALID | Step 4: fixed text `read error` |
| F5 | Claude NB2 | Duplicate and empty-list tests need the repo setup and the call | VALID | Both tests name `bootstrapRepo()`, the settings write and the `render.mjs` calls |
| F6 | Claude NB3 | contracts.md row: what to do with a server name that fails the rule | VALID | Step 6 row extended |

Only Codex found: F1, F2, F3. Only Claude found: F4, F5, F6.

## Owner decisions

None needed. Decisions taken and written in the plan: answers win after the field is saved (as every settings answer); no MCP-only check of merged files.

## Validation response

Codex blocking 1: partially valid, documented (no code). Codex blocking 2: rejected for this plan with evidence. All should-fix items of both validators applied.

## Final edits check

- `diff -u` of `-pre-round-4.md` against the plan read hunk by hunk: each hunk does what its finding asked.
- Citations re-opened: `unattended.md:17` (merge default), `upgrade-run.mjs:312` (`checkDecisions()`).
- Cross-references: no step added or removed; steps 1-9 unchanged.
- Propagation: the answers-win rule is in Decisions and in the step 6 contracts row; the name rule is in step 1, step 6 and the bad-name test.
- Lane check after the last edit: `full (R1 size: 5 files, limit 4)`, unchanged.
- Unresolved problems: none.

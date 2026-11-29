# Validation round 3: 20261129-085801-hands-off-decision-policy

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES, 1 blocking, 8 concerns, 2 edge cases)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK, 4 blocking, 2 concerns)
- Regressions (step a, diff pre-round-2 → pre-round-3): 1 found and fixed before the validators ran: the `checkParams()` step introduced `P = pol ?? {}` but the next two bullets still read `pol.po` / `pol.backend` (propagation of round 2 X1). Fixed to `P.po` / `P.backend`.
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | Owner's "B" on a policy item does not survive the next rebuild | VALID | `/pr-feedback` writes `… Decided by the owner.` into the plan; the sheet treats it as a Decided in the plan note that replaces the policy item |
| X1 | Codex (blocking) | `decided in the plan` before `open decision`: naming a parent decision is not answering it | VALID | `open decision` is the first row; `decided in the plan` needs an explicit answer |
| X2 | Codex (blocking) | generic `choice nobody planned` swallows breaking changes, deploy steps, config keys | VALID | Row limited to a code convention or a merge side; the listed cases and plan-vs-code mismatches are `no rule` (also Claude concern) |
| X3 | Codex (blocking) | Security: needs validation block not collected | VALID | Step 1 reads it; each item is `access or security` |
| X4 | Codex (blocking) | A failed sheet never blocks, so a PR can lose its Needs you items | VALID | Step 13b: `decision sheet: failed`, `BLOCKED: decision sheet (<reason>)`; resume rebuilds; decision bullet, Breaking changes, test |
| C2 | Claude | Notes source: the template writes the Context "Decisions taken for this plan" line | VALID | Context decisions are notes too (Q1 names them) |
| C3 | Claude | No cap on notes | VALID | More than 5 notes go into one collapsed `<details>` block |
| C4 | Claude | `--report` path in `/pr-feedback` | VALID | Found through `git rev-parse --path-format=absolute --git-common-dir` |
| C5 | Claude | `<n> questions` meaning not written | VALID | Step 13b adds "(the Needs you items)" |
| C6 | Claude | Browser line 🔴 while status 🟢 | INVALID (by design) | Status counts only Needs you (parent Part B); the line shows the facts |
| C7 | Claude | Array `policy.backend.repo` passes | VALID | Type check added |
| C8 | Claude | Passing test case wording | VALID | Sets the whole `p.policy` |
| C9 | Claude (edge) | Timeline line twice after a resume | VALID | One item per question title |
| C10 | Claude (edge) | PO set, no ticket | VALID | `action: done (no ticket or no PO; this sheet is the record)` |
| X5 | Codex | Text-only tests; recheck after prerequisites | Already in plan | Harness constraints, Context, Open items |

## Validation response

Applied: C1 to C5, C7 to C10, X1 to X4. Not applied: C6 (by design, parent Part B), X5 (already covered). No owner question.

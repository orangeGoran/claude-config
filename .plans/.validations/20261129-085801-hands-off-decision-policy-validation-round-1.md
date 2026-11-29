# Validation round 1: 20261129-085801-hands-off-decision-policy

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES, 2 blocking, 12 concerns)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK, 6 blocking, 2 concerns)
- Regressions: none (first round of this run)
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | The run's own `Decided by policy: <kind>.` plan bullets come back as `decided in the plan` notes | VALID | Policy table row 1 excludes them; Step 3 maps them to their `policy:` Timeline item; new decision bullet |
| C2 | Claude (blocking) | `access or security` / `production data` match only built code, so an Implement question can be picked with option A (breaks Q1) | VALID | Both rows also match an open question whose option would change access or production data |
| X1 | Codex (blocking) | `choice nobody planned` precedes `product choice`, so the PO action is lost | VALID | Row order: specific policy rows first, `choice nobody planned` second to last; test checks the order |
| X2 | Codex (blocking) | Policy can take option A for an open parent-plan decision or an external-spec value | VALID | New Needs you kind `open decision` (13 kinds); Needs decision item 1 restates Owner decisions rule (3) |
| X3 | Codex (blocking) | Old sheet: `--out` file vs PR body, which wins | VALID | PR body wins when a PR is open, else `--out`; match by kind and subject |
| X4 | Codex (blocking) | Ticket-vs-plan and oscillation have no source | VALID | Step 1 reads the tickets (`gh issue view <n>`) and the `## Code review` section; Step 3 collects both |
| X5 | Codex (blocking) | `decided in the plan` would still run option A | VALID | Separate Implement branch: do what the plan says; table row says "also when that is not option A" |
| X6 | Codex (blocking) | checkParams does not short-circuit bad nested objects; no-board fixture not isolated | VALID | `isObj()` guard, skip nested checks; each reject case sets the whole `p.policy`; null and array cases |
| C3 | Claude | `/pr-feedback` Step 1 "Only a comment counts as no" conflicts with untick = no | VALID | Step 14 also rewrites that Step 1 sentence |
| C4 | Claude | Contracts names one Timeline form only | VALID | All Timeline forms listed in Contracts and Step 15 |
| C5 | Claude | Needs you from Test/Verify stops the run, no red PR (Q1) | VALID | In "to PR" mode such items do not stop; `needs you: <kind>:` Timeline line; Breaking changes updated |
| C6 | Claude | em dash test slice catches existing text | VALID | Test slices between the new item 1 and item 2 lines |
| C7 | Claude | "Fails today" count wrong (2 open boxes today) | VALID | Fixed |
| C8 / X7 | Both | `decision-sheet.yml` header comment goes stale | VALID | Step 14b changes the comment only; Affected files |
| C9 | Claude | `ticket against plan` needs the ticket text | VALID | Same fix as X4 |
| C10 | Claude | Status green while an unticked policy line keeps CI red | VALID | Unticked policy line counts as 🔴 |
| C11 | Claude | Parent plan still says "do you agree?" | VALID, not applied | This run may edit only parent entry 1; Q1 overrides; recorded under Decisions taken for the owner |
| C12 | Claude | `policy.backend.status` and `board.owner` accept a backtick or `@@` | VALID | Regexes tightened; backtick reject case |
| C13 | Claude | `: ` in the new frontmatter description breaks YAML | VALID | Description reworded without `: `; test checks it |
| C14 | Claude | Mixed heading styles | INVALID (style) | Old headings stay; only rewritten steps use `:` (em dash rule for new text) |
| C15 | Claude (edge) | Resume adds the policy bullet twice | VALID | "add the line only when it is not there yet" |
| C16 | Claude/Codex (edge) | Missing policy file | VALID | Old stop behavior plus `policy: file missing` Timeline line |
| X8 | Codex | Recheck merged prerequisites before implementation | Already in plan | Context says the implementer maps quoted text to merged text |
| X9 | Codex (edge) | Action text changes after untick | VALID | Match by kind and subject (text before `Rule:`) |

Only Codex found: X1, X2, X3, X5, X6. Only Claude found: C1, C2, C5, C10, C12, C13.

## Validation response

Applied: C1, C2, C3, C4, C5, C6, C7, C8/X7, C9, C10, C12, C13, C15, C16, X1 to X6, X9. Not applied: C11 (scope of this run), C14 (style), X8 (already covered). No owner question: each fix follows Q1 or the existing Owner decisions rule; new defaults are recorded in the plan's "Decisions taken for the owner".

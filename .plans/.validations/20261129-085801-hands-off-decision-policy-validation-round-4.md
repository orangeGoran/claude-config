# Validation round 4: 20261129-085801-hands-off-decision-policy

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, 2 blocking, 7 concerns)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK, 3 blocking, 1 concern)
- Regressions (step a, diff pre-round-3 → pre-round-4): 0 new. The two Claude blocking items below are half-done round 3 fixes (X4, C1); both validators found them.
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| B1 | Claude + Codex (blocking) | Sheet failure blocks only on item 5.4; items 5.5 and 5.6 still write `done` | VALID | Step 13b: one sheet check (file, markers, both headings) before every `done` write (5.4, 5.5, 5.6) |
| B2 | Claude + Codex (blocking) | `/pr-feedback` plan edit made after its fix commit, never committed | VALID | New Step 3 item 2b writes the `Decided by the owner.` line before the item 6 commit |
| X1 | Codex (blocking) | `decided in the plan` precedes `ticket against plan` | VALID | `ticket against plan` is now row 2, also against a choice the plan answers |
| C1 | Claude | Owner's "B" on a Needs you item comes back | VALID | `Decided by the owner.` replaces Needs you items too (item 2b, Step 3 rule) |
| C2 | Claude | Stray comma in 13b replacement | VALID | Replacement now starts at `, or` |
| C3 | Claude | Step order 13, 14, 13b, 14b | VALID | 13b moved before 14 (final edits check) |
| C4 | Claude | `@@NAME@@` in labels breaks the render | VALID | Label regex excludes `@` |
| C5 | Claude | `skill-5-ship` rebuilds pass no `--plan`/`--report` | Deferred to plan 2 (owns `skill-5-ship`) | None; nothing breaks now |
| C6 | Claude | `docs/roadmap.md:39` stale | Out of scope | This run may not edit `docs/roadmap.md` |
| C7 | Claude | Dashboard rendering of the `<details>` notes not verified | Accepted as a first-run check | Covered by Open items (first "to PR" run) |
| X2 | Codex | Recheck merged prerequisites | Already in plan | Context |

## Validation response

Applied: B1, B2, X1, C1 to C4. Not applied: C5 (plan 2), C6 (out of scope for this run), C7 and X2 (already covered).

## Final edits check

Diff `-pre-round-4.md` → plan, read hunk by hunk:
- Kind order list (Decisions), the order bullet and the table agree: `open decision`, `ticket against plan`, `decided in the plan`, then the other Needs you rows. The test bullet ("every Needs you row before `deferred finding`, `product choice` before `choice nobody planned`, `no rule` last") still holds.
- Fix made in this check: step 13b sat after step 14 (the Python move in round 4 put it back between 13 and 14); its last sentence said "a new sub-item … not as a new number" and now says "in the intro paragraph of item 5, with no new number".
- Fix made in this check (propagation of B2): Affected files names the new Step 3 item 2b of `/pr-feedback`; Contracts (step 15) names the owner answer line; the pr-feedback test checks `Decided by the owner.` before `6. Commit by path`.
- Anchors re-checked against the templates: `skill-auto-pipeline` item 5.4 has `, or \`decision sheet: done (failed: <reason>; tree: <mark>)\`. A sheet failure without a changed file never blocks the run.`; 5.5 has `write \`decision sheet: done (<status>, <n> questions, <n> fixed, <path>; tree: <mark>)\``; 5.6 has `write \`decision sheet: done (after the commit, no fixes; tree: <mark>)\``; `pr-feedback` Step 3 items 2 and 6 exist.
- Unresolved problems: none.

# Validation round 2 — 20261130-100001-watcher-lane-followups

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 (step a): 1 — the `merged` set in Step 6 did not include the candidate's own `blockedByActiveRun` slugs (a blocker with no `plans[]` entry could never be dropped). Fixed before the validators ran (snapshot taken again).
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude + Codex | Unit-test bullet "a holder with no entry → not in `by`" contradicts D19 | VALID | plan Tests → `laneHold()` | bullet fixed |
| C2 | Claude (blocking) | D7 cleanup placed after `canAutoLaunch()`, which already rejects parked/started plans, so it never runs | VALID | `watch.mjs` `canAutoLaunch()`; `server.mjs` step 6 loop | Step 6 (a): delete at the loop top; D7; end-to-end "park a held plan" check |
| C3 | Claude | A timeout or empty stderr leaves the `Command failed: <command line>` line as reason | VALID | Node `execFile` error message; `runLanes()` `String(err)` | D6 + Step 2: fixed `the checker stopped with no message`; unit test |
| C4 | Claude | Reason mapping not stated per input | VALID | Step 2 | Step 2 lists each input → reason; unit test asserts each |
| C5 | Claude + Codex (blocking) | D19 combine rules; holder entry without `hardFiles` | VALID | Step 2 | D19 + Step 2: `unknown: true`, combined, sorted; unit test |
| C6 | Claude | Registry `plansDir` other than `<root>/.plans` → every start held | VALID | `resolveProject()` `plansDir`; plan-lanes `PLANS_DIR` | D5/D6 + Step 6 (c): no lane check then; doc bullet |
| C7 | Claude | D18 control plan must not share files | VALID | Step 6 holders rule | end-to-end test text |
| C8 | Claude | `planWaits()` should take `slug` | VALID | `listPlans()` has `slug` | Step 8, Breaking changes |
| C9 | Claude | A failure reason that changes each tick notifies each tick | VALID | D7 | D7 key: `failed` for any failure; end-to-end test expects no second event |
| X1 | Codex (blocking) | D18 drops a merged blocker without checking the PR base, later commits or uncommitted work | VALID | `allByBranch` has `base`, `head`; plan-lanes `bySource` | D18 rewritten (base, local tip = PR head, `sources.uncommitted` 0; holders never dropped); Step 6 (d) with `gitRaw()`; end-to-end controls `zeta`, `eta` |
| X2 | Codex (blocking) | `runLanes()` discards stderr, so `lanes broke` is not reliable | PARTIALLY VALID | Node's `execFile` error message holds the stderr after the command line, so `String(err)` has it (Claude round 2 confirmed); the empty-stderr case is C3 | no `runLanes()` change; C3 fix covers the gap |
| X3 | Codex | Reason order depends on checker order | VALID | Step 2 | `by` sorted by slug; unit test |
| X4 | Codex | Recheck `conductor.mjs` after PR #21 merges | RAISED BEFORE (round 1, X4) | — | none |

Found by one validator only: C2, C3, C4, C6, C7, C8, C9 (Claude); X1, X2, X3 (Codex). Both: C1, C5.

## Validation response

Accepted and applied: C1–C9, X1, X3; X2 partly (covered by C3). X4 raised before. No owner question.

## Final edits check

`diff -u .plans/.validations/20261130-100001-watcher-lane-followups-pre-round-2.md .plans/20261130-100001-watcher-lane-followups.md`, read hunk by hunk.

- Citations: `gitRaw(wt, args, timeout)`, `prLists[...].allByBranch[...]` fields `state`, `base`, `head`, plan-lanes `plans[].base`, `plans[].branch`, `blockedByActiveRun[].sources`, `waitsOf`, `resolveProject()` `plansDir` opened again — they exist as used.
- Cross-references: D5 ↔ D6 ↔ Step 6 (c) (plansDir); D7 ↔ Step 6 (a)/(f); D18 ↔ Step 6 (d) ↔ end-to-end test; D19 ↔ Step 2 ↔ unit tests — consistent.
- Propagation fixes made in this check (no validator read them): the `held` shape in D7 and Contracts now has `unknown?` (Contracts section, D7); the docs bullet in Step 16 names the `<root>/.plans` rule (Steps).
- Unresolved: none.

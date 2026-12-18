# Validation round 2: 20261218-142752-test-stage-scope-and-gate

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-2.md`); it checked the round-1 fixes against the code and found them correct
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 (diff of `-pre-round-1.md` and `-pre-round-2.md`): none. Citations, step numbers (steps 14 to 18 renumbered; the one `step 15` reference was replaced) and propagation were checked.

## Findings

| ID | From | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B2 | Two files of one part with the same failing test name collapse into one entry, so a failure can be missed. | VALID | `failingTests()` keys a Map by test name | New `failurePlaces()` keeps every place with no dedup; one-part same-name case |
| F2 | Claude B2, Codex B3 | The line `- failed: scoped run part …` reads as a file in plan 3+4's partial fallback. | VALID | plan 3+4 `openWork()` takes each `- failed:` value as a file for the reason `tests failed: …` | An unplaced failure now gives `## Result: failed — tests incomplete (…)` and no `- failed:` line; `open` refuses that result line, so it is a full fallback |
| F3 | Codex B1 | Base failures need plan 3+4's sort; the two plans are not independent. | PARTIALLY VALID | `flakyFiles()` counts every scoped test as touched today | No code dependency. The Goal example and the parallel-plan decision now say what each merge order gives; the gate tests use only cases with the same result in both orders |
| F4 | Codex B4 | The gate accepts exit 0 with no check that every file ran. | INVALID | The `unit-suite.md` rule is for a model call that the shell cut (run `20261217-234828-plan-lanes-app-roots`: "the one call with 223 paths was too long for the shell parser"). The gate passes the files as separate `spawnSync` arguments with no shell text, and `check-slot.mjs` cuts them into parts in its own code. The scope already holds only the files that the runner finds (`pipeline.unitTestFiles`) | One sentence in step 8 states it |
| F5 | Codex B5 | The time limit covers only the first `check-slot` call; `0` turns it off. | VALID | `runAlone()` in `sortFailures()` has no timeout | One deadline for scope, run and each sort rerun; `0` gives 5400; cases for scope and sort timeouts and the guard values. Escalation: `check-slot.mjs` already sends TERM, then KILL after 10 s, to its part groups (`drainGroup()`) |
| F6 | Codex B6 | The gate's tests can change the tree after the hook checks. | VALID | the check loop of `codex_step()` runs before the planned gate | The gate now runs before the check loop, so the checks and the lint cover the gate's changes |
| F7 | Codex NB | Context calls plan 4's decision open; the owner decided it. | VALID | parent plan, Owner decision of 2026-12-18 | Context fixed |
| F8 | Codex NB | Plan 1 not merged; recheck after its merge. | VALID (already covered) | Waits-for line and step 1 | No change |
| F9 | Claude NB | The gate runs even when the block already falls back (`- sandbox:` lines). | VALID | `parseResult()` | Gate skips such a block; chain sandbox case asserts it |
| F10 | Claude NB | `test/test-line-guard.test.mjs` checks the skill description; not in How to verify. | VALID | test-line-guard test lines 112 to 126 | Added to How to verify; step 12 keeps the phrase |
| F11 | Claude NB | `test/bootstrap-project-run-base.test.mjs` keeps an old TEST_DONE; the helper comment becomes false. | VALID | run-base test line 225; helpers comment above `fakeCheckSlot` | Step 13 and Affected files |
| F12 | Claude NB | `openSync` needs `'w'`; the new `echo` needs `|| true`. | VALID | Node `openSync` default flag is `r` | Steps 8 and 11 |
| F13 | Claude NB | The place cases name a fixture file that `sortRepo()` lacks. | VALID | `sortRepo()` has `test/notes.test.mjs`, `alpha`, `beta`, `gamma`, `delta` | Cases use `test/notes.test.mjs` and `test/beta.test.mjs` |
| F14 | Claude NB | Placing needs node:test spec output; TAP and other runners always fall back. | VALID | — | `failurePlaces()` also reads TAP `location:` lines; the decision names the full fallback for other runners |
| F15 | Claude NB | Codex no longer fixes other scoped tests that the change broke. | VALID | — | New decision bullet |
| F16 | Claude NB | Breaking changes misses the template `codex-step.mjs`; `testsOf()` reads files twice; the AGENTS.md proof case method is vague. | VALID | — | Breaking changes bullet; decision on two graphs; proof case uses `importGraph(ROOT, files()).get('AGENTS.md')` |
| F17 | Claude NB | Plan 1's `no-folders` variant now gives the same list as `today`. | VALID, no change | — | Expected after a default flip; the `before` variant carries the old rule. No edit |

Found by one validator only: Codex F3 to F8; Claude F9 to F17.

## Validation response

Applied: F1, F2, F5, F6, F7, F9 to F16; F3 as wording. Rejected: F4 (evidence above). No owner question.

## Final edits check

Diff of `-pre-round-2.md` against the plan, hunk by hunk:
- The gate's place in `codex_step()` moved before the check loop: step 11, the decision "The gate runs before the hook checks", the Reference mirror and the Goal order agree. Fixed: the Reference implementation mirror still said "before `finish`"; it now names the check call.
- The unplaced-failure contract (`tests incomplete`) reached the decision, step 8, step 9, step 14 (docs), the Breaking changes bullet and the Tests. Fixed: step 14 did not name it; it does now.
- The deadline: the decision, step 8 (`runOne` throws `GATE_TIMEOUT`, `sortFailures()` cleans its base worktree in its `finally`), step 9 (guard), step 11 (shell guard with `0`) and the Tests agree.
- Fixture names: the place cases now use `sortRepo()` files only.
- Lane re-checked after the last edit: `full (R1 size: 15 files, limit 4)`.

Unresolved problems: none.

# Validation round 1: 20261218-142752-test-stage-scope-and-gate

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| ID | From | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B4 | A failing gate rewrites the result to `failed — tests failing`, but the chain test expects `tests failed: test/a.test.mjs`. | VALID | template `codex-step.mjs` `parseResult()` returns the failed-line reason before it reads the `- failed:` lines | Decision "A failing gate keeps `## Result: done`"; Goal example 5; steps 8 and 9; gateCommand tests |
| F2 | Claude B2, Codex B1 | `failingTests()` reads only the last `✖ failing tests:` summary, so a sharded run can lose failing files and still give done. | VALID | `failingTests()` uses `lastIndexOf('✖ failing tests:')`; `check-slot.mjs` `printParts()` prints each part after a `shard <i>/<n> exit <c>` line | Decision "The gate fails closed"; step 8 per-part read; selftest cases for two failed parts, the same test name in two files, an unplaced failure |
| F3 | Codex B2 | `at` holds `<file>:<line>`, but `normalizeFailed()` expects a file. | VALID | `failingTests()` builds `at` as `<file>:<line>`; `normalizeFailed()` compares whole paths | Step 8 cuts `:<line>` and `file://` first; cases for relative, absolute and file URL places |
| F4 | Codex B3, Claude B3 | Existing folder-rule selftest cases and plan 1's default-pinning tests break when the defaults flip; step 4 runs the graph test before step 5 edits it. | VALID | template `suite-mark.selftest.mjs` "scope full: a text that names a folder reaches every file below it" and `importersOf()`; plan 1 Tests (no options, with the default, `today` picks 3) | Breaking changes bullet; step 4 updates those cases and runs only the selftest; step 5 runs the graph test; step 6 updates plan 1's `today` count; option composition decision and selftest case |
| F5 | Claude B4 | The gate has no time limit; a hanging test keeps the run live and holds its ticket. | VALID | the watchdog loop of `codex_step()` covers only the Codex process; `check-slot.mjs` has no limit | Decision "The gate has a time limit"; step 8 `timeout`; step 11 `CODEX_GATE_TIMEOUT`; unit and process cases; docs step |
| F6 | Claude NB | `references/contracts.md` and `checklist.md` not updated. | VALID | `contracts.md` Codex result row; `checklist.md` codex-step row | Affected files; step 15 |
| F7 | Claude NB | Stale lines in `pipeline-test/SKILL.md` (description, No scoped run, sort words, the "two writes" text). | VALID | lines 3, 14, 26, 29 of the template skill | Step 12 bullets |
| F8 | Claude NB | The gate log is not in the remove lists nor in the cleanup test. | VALID | the two `rm -f` lists of the Codex files in the template `auto-pipeline.sh`; the list in `test/bootstrap-project-codex-steps.test.mjs` | Step 11 and step 13 |
| F9 | Claude NB | `sortFailures()` runs the launcher's `check-slot.mjs`, not the worktree's. | PARTIALLY VALID | `CHECK_SLOT` next to `codex-step.mjs` | Written as a deviation with its reason (same rendered file in a run; shared with plan 3+4) |
| F10 | Claude NB | The count format differs between the Goal, the selftest and the chain test. | VALID | Goal example vs Tests | One format in step 8, Goal and Tests |
| F11 | Claude NB | The rewrite is undefined for a fenced block or a block with no `## Test runs`. | VALID | `parseResult()` strips fences | Step 9 and gateCommand cases |
| F12 | Claude NB | The plan 3+4 compatibility claim holds only when the gate itself ran. | VALID | plan 3+4 `open` needs a `- scoped:` line | The parallel-plan decision says so |
| F13 | Claude NB, Codex edge | Support set start and cycles not defined; rule (d) worded differently from step 3; `isUnitTestPath` import unused. | VALID | — | Decision (c)/(d) wording, step 3, fixture cycle case, import list |
| F14 | Claude NB | The test-stage-cost assertion "smaller or the same" cannot fail. | VALID | — | Exact counts: before 3, today 2 |
| F15 | Claude NB | `test/bootstrap-project-run-base.test.mjs` runs the chain but is not in How to verify. | VALID | it uses `chainSetup()` | Added to step 13 and How to verify |
| F16 | Claude NB | Running the gate twice repeats the sort lines. | INVALID | `codex_step()` runs `rm -f "$last"` before each Codex session, so the gate never reads its own earlier lines | Step 9 notes it; no other change |
| F17 | Codex NB | Plan 1 not in the checkout yet; recheck its signatures. | VALID (already covered) | the Waits-for line and step 1 | No change |

Found by one validator only: Claude F5 to F16; Codex F3. Self-found while applying: the selftest fixture made `tools/runner.mjs` and `tools/reader.mjs` test support files (only tests imported them), so two cases could not pass; `app/main.mjs` now imports them.

## Validation response

Applied: F1 to F15 (F9 as a deviation). Rejected: F16 (evidence above). No owner question. The plan keeps its scope and the owner's decisions.

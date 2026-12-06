# Validation round 2 — 20261206-151536-handoff-default

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 (diff `pre-round-1` → `pre-round-2`): none. The citations, the step numbers (1–15) and the cross-references (`step 11`, `step 15`) still point at the right places; the cut-signal change reached Decisions, the Goal example, Reference implementation, Steps 3–4 and Tests.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | The gap between sessions: no continuous run ownership; a competing resume can overlap the next session | RAISED BEFORE (round 1, X3) | No new evidence: round 1 already named `pipelineLive()` and the `--resume` guard (`auto-pipeline.sh` `pgrep -f "claude -p /skill-auto-pipeline …"`) and recorded the gap as a known limit, shorter than today's compaction gap of the same kind. No plan change |
| X2 | Codex (should) | Recheck plan 2's merged Step 3 before the removal | Already applied (round 1, X5) | Step 9 now also greps every template for leftover pilot text |
| X3 | Codex (non-blocking) | The fake tests cannot prove a real model cuts | Already in the plan | Harness constraints and step 15 |
| C1 | Claude | `grep -c` with no match returns 1 and stops the block under `set -euo pipefail` | VALID | New `handoff_cuts()` (`grep -c -F … \|\| true`), used by `start_session()` and `next_fresh_phase()`; a unit test |
| C2 | Claude | `fresh_args` under `set -u`; `started` and `rc` initialisation | VALID | `${2:-}`, `${AUTO_PIPELINE_FRESH_SESSIONS:-1}`; `started=""` once, `rc=0` per pass; a unit test with the variable unset |
| C3 | Claude | The "document ends at VERIFIED → no fourth prompt" sub-test cannot fail (the cap stops it) | VALID | The sub-test starts at `VERIFIED` (a resume after Verify) and expects exactly two prompts |
| C4 | Claude | The chain tests cannot wait: `sleepMs` is deleted with the pilot block; `COMPACT_MIN_TOKENS` is outside `pipelineBash()` | VALID | Step 11 keeps `sleepMs`; each test sets `COMPACT_MIN_TOKENS` and polls for the compaction line |
| C5 | Claude | The fake's cut line format; the flaky "one `pipeline session started`" assertion; the early-exit test should add a cut line | VALID | All three fixed in Tests |
| C6 | Claude | Leftover pilot text in other templates after plan 2; the "see **Handoff pilot** below" cross-reference | VALID | Step 9 greps all templates; the test checks every rendered `.claude/` file; step 7 changes the cross-reference |
| E1 | Claude (edge) | The first session has zero cut lines | VALID | Test "first session, no cut line yet" |
| E2 | Claude (edge) | A resume after `VERIFIED` (only document left) | VALID | Covered by the new forward-only sub-test |
| E3 | Claude (edge) | The launcher dies between two sessions | VALID | Decisions: the status stays `TESTED`/`VERIFIED` with no `ENDED` mark; a resume continues |

Found by one validator only: X1–X3 (Codex); C1–C6, E1–E3 (Claude).

## Validation response

Applied: C1–C6, E1–E3. Rejected as raised before: X1 (round 1, X3). No owner decision needed.

## Final edits check

Diff `pre-round-2` → plan, read hunk by hunk:

- Problem: the "pilot parts gone" test said "contains none of", a double negative that inverts the check. Fixed (Tests): "contains any of".
- Problem: the "pilot (any case)" ban would also fail on a later word that contains "pilot". Fixed (Tests): a whole-word match `\bpilot\b`; `PILOT_GH_READONLY_TOKEN` is named on its own (the underscore is a word character, so `\b` does not match there). `grep -rlio "[a-z]pilot\|pilot[a-z]" skills/bootstrap-project/templates` prints nothing today.
- Cross-references: steps 7, 9 and 11 and their tests agree; the step numbers do not change.
- Unresolved: none.

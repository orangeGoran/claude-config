# Validation round 2 — 20261210-142534-fast-run.md

- Claude: ON (`20261210-142534-fast-run-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261210-142534-fast-run-validation-codex-2.md`, NEEDS REWORK)
- Regressions (step a, round-1 edits): 1 — the intro of `phase-fast.md` ("lane line not `fast` → leave this file") contradicted the round-1 fall-back resume rule (Claude B1). Fixed this round.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| G1 | Claude (blocking) | REGRESSION: a resume or compaction after a fall back leaves `phase-fast.md` before the fall-back rule | VALID | Intro sends a `lane: fast → full` report to **Resume** first |
| G2 | Claude (blocking) | A plain resume after `BLOCKED: fast guard (final run)` passes: the guard ran only after a Final-run fix | VALID | Last guard `fast guard (final)` always runs before Take over / commit / push, also on a resume; owner next step in Diagnosis |
| G3 | Codex (blocking) | No insertion point for the guard inside Ship before the push | VALID — `phase-ship-finish.md` item 7 follows `skill-5-ship` end to end | `skill-5-ship` Step 6 gets the guard as its first item (step 7) |
| G4 | Codex (blocking) | Step-gate marks `test` and `verify` are missing; Document needs them | VALID — `phase-document-commit.md` item 4 (`@@IF MOD_STEP_GATE@@`), `skill-3-test` Step 3 item 5, `skill-4-verify` | Items 3 and 4 write the marks inside `@@IF MOD_STEP_GATE@@`; tests |
| G5 | Codex (blocking) | Core Step 0 and item 8 send a resume with a `PR:` line to 7.5/7.6 | VALID — core Step 0 (sheet block), `phase-ship-finish.md` item 8 | Step 2 and step 7 add the fast-run exception; tests |
| G6 | Claude (blocking) | The sheet gives `deferred (pre-existing)` items the finish-step action | VALID — decision-sheet Step 3 policy kinds | Step 8: action `open (fast run: listed under Findings, no finish step)`; decision; test |
| G7 | Claude | `needs-decision.md` item 1 exists only with the sheet module | VALID | Item 1 text inside `@@IF MOD_DECISION_SHEET@@` |
| G8 | Claude | pr-mode Needs you item goes on, but no `fast: review done` | VALID | `fast: review done` when the run goes on |
| G9 | Claude | "commit and verify modes" wording | VALID | Rewritten in the **Last guard** text |
| G10 | Claude | Item 5.6 may drop `--no-codex` | VALID | Item 5 names item 5.6 |
| G11 | Claude | "Next — your part" names finish commits | PARTIALLY VALID | Kept: it names them as possible; recorded in step 7 |
| G12 | Claude | Finding numbers after a fall back collide in Insights | VALID — `insights.mjs` maps by number | Fall back: full Verify findings take the next free numbers |
| G13 | Claude | `docs/roadmap.md:39` says plans 2–4 not written | VALID, outside this plan | Not a plan edit (the lead chat may write only `.plans/`); reported to the conductor |
| G14 | Claude (edge) | CRLF / trailing spaces in the lane line; `fast_arg` per loop pass | VALID | Step 4, step 5 and a test case |
| G15 | Codex (non-blocking) | Behavioural launcher coverage | RAISED BEFORE (round 1, F16) | No change |

## Validation response

Accepted: G1–G10, G12, G14 (applied). Partially: G11. Outside the plan: G13. Raised before: G15. Owner decisions: none.

## Final edits check

Diff `pre-round-2` → plan read hunk by hunk.

- Fixed: the decision bullet "written only when no owner question is left" did not match the step text "only when the run goes on" (Decisions taken for the owner): reworded.
- Fixed: the Goal paragraph still said the guard runs "after the review fixes" only (Goal): it now names the guard after the review and the last guard before commit and push.
- Fixed: the Goal example step 7 did not show the last guard (Goal example): added.
- Fixed: the test assertions named `fast guard (final run)` and "only when no owner question is left" (Tests): renamed to `fast guard (final)` and "only when the run goes on".
- Checked: no `step 7b` reference left; Affected files lists `phase-ship-finish.md` and the `skill-5-ship` Step 6 change; Contracts names `fast guard (final)` and `BLOCKED: fast guard (final): <reason>`.
- Unresolved: none.

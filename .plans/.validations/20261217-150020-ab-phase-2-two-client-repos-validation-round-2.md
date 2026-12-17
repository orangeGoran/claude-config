# Validation round 2: 20261217-150020-ab-phase-2-two-client-repos

- Claude (plan-validator): ON — `20261217-150020-ab-phase-2-two-client-repos-validation-claude-2.md`, NEEDS REWORK (4 blocking, 17 non-blocking)
- Codex: ON — `20261217-150020-ab-phase-2-two-client-repos-validation-codex-2.md`, NEEDS REWORK (3 blocking, 2 non-blocking, 2 edge cases)
- Regressions from round 1 (step a): one, found by both validators — the control copy `judge/merge` of round 1 was an archive with no git work tree, so `check-slot.mjs` (`main()`, `git rev-parse --show-toplevel`) exits 2 there. Fixed (F1).
- Phase 1 changed during this round (its validation rounds): the judge runs `node <repo>/.claude/scripts/check-slot.mjs`, `unitFileCount({ repo, merge, run })` takes an options object, `parseTap(text, code)` gives `judged`, `unjudged` is a count, and the stop rule needs 5 counted tickets. The plan now follows those names.

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | `judge/merge` is not a git work tree; the control result is not defined | VALID (REGRESSION of round 1) | `git init`, `add -A -f`, one commit; per-test `excluded` rule; `baseline unknown` when the control is not judged; step 16; the fake check-slot runs `git rev-parse` so the test can fail |
| F2 | Claude B2 | `quality.hidden.unjudged` changed type from phase 1's count to a list | VALID | Count kept; new keys `unjudgedFiles`, `excluded`; `parseJestJson()` gives phase 1's `judged` shape |
| F3 | Claude B3, Codex N2 | per-target stop rule: phase 1's minimum of 5 counted tickets, wins from counted tickets, the 3-row test contradicts it | VALID | `stopRule(rows, { minCounted, winShare })`: per target 4 counted and 2/3, overall 8; phase 1 defaults kept; tests rewritten |
| F4 | Claude B4 | B's env has no `npm_config_store_dir`, so a pnpm call of B can stop on a store mismatch | PARTIALLY VALID (the validator did not run pnpm; the risk is real and the fix is cheap) | `envOf()` sets the store for a target; test |
| F5 | Codex B2, Claude N2 | `unitFileCount()` positional argument against phase 1's options object | VALID | `pattern` key in the options object; side-a test |
| F6 | Codex B3, Claude N3 | restore from the strip commit is not trusted after setup; phase 1 now runs the main checkout's check-slot | VALID | Runner `node <repo>/.claude/scripts/check-slot.mjs`; `bootstrap.json` restored from `main` (the sandbox base) |
| F7 | Claude N1 | `metrics.test.mjs` checks the exact key list | VALID | Affected file, step 11, test |
| F8 | Claude N4 | web example still `--outputFile={out}`; probe default differs | VALID | Fixed in Decisions; default probe `node -v` |
| F9 | Claude N5 | moving `const startedAt` into the inner `try` breaks `buildMetrics()` | VALID | `let startedAt` in place, set again after setup; failed-setup test checks `metrics.json` |
| F10 | Claude N6 | setup has no signal handling and no stop of leftover processes | VALID | Step 7; tests |
| F11 | Claude N7 | setup output that changes tracked files counts as B's diff | VALID | `git diff --quiet` after setup, else fail |
| F12 | Claude N8 | `rev-parse --git-dir` proves nothing; how the merge gitlink is read | VALID | `--show-toplevel` equals the folder; `git ls-tree <merge> -- <path>` |
| F13 | Claude N9 | wiring: report imports, `judge()` root, `checkTargets()` env | VALID | Wiring table and steps 15, 20 |
| F14 | Claude N10 | `--ticket is required` check of `main()` | VALID | Exemptions in step 19; test |
| F15 | Claude N11 | Jest `testResults` name is absolute; control outputs overwrite B's; Breaking changes incomplete; other `CHECK_SLOT_*` names; roadmap sentence wording | VALID | Match by `/` + file suffix; `merge-out/`, `merge-setup.log`; Breaking changes list; `CHECK_SLOT_` prefix refused; step 26 wording |
| F16 | Codex N1 | phase 1 not merged; private facts not re-run | RAISED BEFORE (round 1, F24) | No change: step 1 and Harness constraints already cover it |
| F17 | Codex edges | control run with no JSON; setup that changes a test-line file | VALID (same as F1, F6, F11) | Covered by those fixes |

Only Claude found F2, F3, F4, F7, F9–F15. Only Codex found F6 first (the trust of the strip commit). Both found F1 and F5.

## Validation response

All blocking findings are fixed in the plan. No finding needed an owner decision: the per-target counts of the stop rule (F3) are recorded as a decision with the reason (the same share of the tickets as phase 1).

## Final edits check

Read the round 2 hunks against their findings and ran the three checks of step a:
- Citations: the plan cites by symbol; `check-slot.mjs` `main()` was opened again (the `git rev-parse --show-toplevel` call) and the phase 1 plan lines for `unitFileCount()`, `parseTap()`, `runHidden()` and `stopRule()` were read again after its change.
- Cross-references: the steps were renumbered to 1–27 by script; the only step reference inside the steps (`as in step 6`, the submodule step) still points at step 6; Goal, Decisions, Contracts, Steps and Tests use the same names (`unjudgedFiles`, `excluded`, `b-<n>-out/<index>.json`, `judge/merge-out`).
- Propagation: a search for the old texts (`strip commit's`, `empty: true`, `b-<n>-<i>`, `spawnSync`, `real HOME`, `4 of 5`, positional `unitFileCount(repo`) finds none left. Fixes made in this check: none beyond the round 2 edits. Unresolved problems: none.

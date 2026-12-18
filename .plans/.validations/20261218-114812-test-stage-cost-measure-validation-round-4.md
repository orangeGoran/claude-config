# Validation round 4 — 20261218-114812-test-stage-cost-measure

Round k = 2 of 2 (the last of this run).

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK)

## Step a — round-3 edits

Checked `pre-round-3` → `pre-round-4`. No `worktree add` or `prune` left (`grep -n "worktree"`); the Reference implementation mirror and deviation match step 9; the moved 6-run command is only in **After the merge (hand run)**; the parent plan is no longer in Affected files; step numbers did not change. Claude round 4 checked the clone, the gitlink fixture, the `other` class and the Codex window against the code. Regressions: 0.

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | the `importGraph(..., { folders: false })` test puts the options in the third argument (`extra`) | VALID | `importGraph(root, files, [], { folders: false })` |
| F2 | Codex (blocking) | the new AGENTS.md row needs its allow rule in `.claude/settings.json` in the same change | INVALID | hand-run rows without an allow rule exist: the A/B rows of `AGENTS.md` Commands ("hand-run only", no rule in `.claude/settings.json`), and the bench row has `"run": false` in `.claude/bootstrap.json`; the row is marked "(hand-run only)", the command is not in How to verify, and round 2 F7 already decided this; a rule would need an owner-by-hand `.claude/` edit for a once-only command |
| F3 | Codex | `pathTexts()` joins a comma run of quoted texts with "/", so `path.join(root, '.plans', 'auto-runs')` is a folder text | VALID | decision rewritten (one name per call); new graph test of the new files |
| F4 | Codex | missing transcript detection not specified | VALID | step 7: `sessionsUnmeasured` and a `partial` note; test |
| F5 | Codex | the parent asks for Codex USD but has no Codex rate | VALID | parent plan item 1: Claude tokens and USD (estimate), Codex tokens |
| F6 | Codex | an unmeasured rollout next to measured ones | VALID | step 8: `rolloutsUnmeasured` and a `partial` note; test |
| F7 | Claude | a ref git cannot read throws | VALID | step 9: the git error is caught and becomes the reason; `main` test with the default `--ref` on a temp repo |
| F8 | Claude | no run log → no `to` for the Codex window | VALID | step 8: `n/a: no run log`; `main` test |
| F9 | Claude | hooks run in the temp clone | VALID | step 9: `-c core.hooksPath=/dev/null` and `--template=` |
| F10 | Claude | `- base failure:` and `- flaky:` lines not counted | VALID | step 6: `baseFailures`, `flaky`; test |
| F11 | Claude | the Goal example misses the `other` class | VALID | Goal: 0 other, 0 base failures, 0 flaky, with its source file |

Found by only one validator: Codex F1–F6; Claude F7–F11.

Raised before: 0 (F2 repeats round 2 F7 with a new rule reference, so it was checked again).

## Final edits check

Read the diff `pre-round-4` → plan.
- Problem: the new graph test reads the real repo, but **Harness constraints** said the tests never use the real repo. Fix (Tests → Harness constraints): the line now says that only that graph test reads the current file list and texts, read only, as `test/suite-mark-graph.test.mjs` does. Checked again: no other section says the tests never read the repo.
- Steps 6–9, Tests and the Goal name the same fields (`baseFailures`, `flaky`, `sessionsUnmeasured`, `rolloutsUnmeasured`, `n/a: no run log`). The lane check gives the same line.
- Unresolved: none.

## Validation response

11 findings: 10 VALID, 1 INVALID (Codex F2, with evidence). Status: READY (round 4 edits self-checked).

# Validation round 2: 20261210-151941-dotdot-folder-test-cost-render

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-2.md`, APPROVE WITH CHANGES, no blocking issue)
- Regressions from step a (diff pre-round-1 → pre-round-2): none. Before the snapshot, one wording fix in step 5 ("at most", the server.mjs hit is gone when the #124 plan merged first). Citations, step numbers 1–6 and propagation (Context, Steps, How to verify) checked.
- Raised before: 0.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude | Context said the existing `--set` symlink test uses an answers file outside the repo; it uses `.claude/bootstrap.json` (a symlink in case 2). | VALID | Context sentence corrected. |
| F2 | Claude | Step 5 should say that a grep with no hit (exit 1) is a good result. | VALID | Added. |
| F3 | Claude | Deviation not named: `outside()` drops `!rel` of `normalizeFailed()`. | VALID | Added to Deviations with the reason. |
| F4 | Claude | Hard rules leave out "Test data". | VALID | Added. |
| F5 | Codex | No test for the repo-root branch of `shown()`. | INVALID | A test file inside the repo would write into the checkout; both branches call the same `outside()` helper, so the current-folder test covers the logic. |
| F6 | Codex | Assert that a `..`/`../` path stays outside. | PARTIALLY VALID | Step 2 adds a second run from the repo root (file outside both) that asserts the base name. No render case added: that path is unchanged. |

Found by one validator only: F1–F4 (Claude), F5–F6 (Codex). No blocking finding: no accepted blocking fix this round.

## Validation response

Accepted: F1–F4, F6 (partly). Rejected: F5 (reason above). Owner questions: none.

## Final edits check

`diff -u pre-round-2 → plan`: each hunk does what its finding asked. Fix made in this check: step 2 now names the exact call `run(['--json', path.join(dir, '..cache', 'pass.test.mjs')])` (Steps), and the Tests bullet names the second run (Tests). Citations unchanged (no line numbers cited in the plan); step numbers unchanged. Unresolved problems: none.

# Validation round 1: 20261210-151941-dotdot-folder-test-cost-render

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, APPROVE WITH CHANGES)
- Regressions from step a: none (first round of the run).

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | The `grep` in How to verify cannot pass: it exits 1 on no match (Codex), and the unescaped `.` also matches `a.startsWith('--')` in render.mjs `main()` (Claude). | VALID | Removed the grep from How to verify; the two new tests are the check. The sweep moved to step 5 with `grep -F`. |
| F2 | Codex (blocking), Claude (non-blocking) | No changelog validation. | VALID | `changelog.d/AGENTS.md` line 8. Added `node .claude/scripts/changelog-validate.mjs --base origin/main` to step 6 and How to verify (allow rule in `.claude/settings.json`). |
| F3 | Codex (blocking), Claude (non-blocking) | Sibling `skills/browser-usability-test/scripts/publish.mjs` `publish()` has `project.startsWith("..")`. | PARTIALLY VALID | Real sibling (fails safe). Outside ticket #126 and the "keep it small" request: ticket orangeGoran/claude-config#127 created; Context names it; step 5 adds the sibling sweep. |
| F4 | Claude (non-blocking) | Step 4 should name the fs calls and also check AGENTS.md keeps its bytes. | VALID | Step 4 updated. |
| F5 | Codex (edge case) | A path that is exactly `..` must stay outside. | VALID | Both new checks keep `rel === '..'` outside; Context names the edge case and the existing tests that cover a real outside path. |

Found by one validator only: F1 regex part and F4 (Claude); F5 (Codex).

## Validation response

Accepted: F1, F2, F4, F5; F3 partially (ticket #127, sweep step). Rejected: none. Owner questions: none.

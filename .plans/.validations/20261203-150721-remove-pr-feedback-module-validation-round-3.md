# Validation round 3: 20261203-150721-remove-pr-feedback-module

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)

## Regressions (step a, edits of round 2)

None found. The round 2 hunks were checked: step numbers 1–23 and the cross-references (steps 3, 7, 8; step 23) still match; D9 reached Goal, step 22, Affected files and the roadmap line; the step 7 bullet text matches the `AGENTS.md.tmpl` follow-up list ("- Commit by path.").

## Findings (Codex)

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | `git rm` fails on an untracked retired file | PARTIALLY VALID | `upgrade-run.mjs` makes the worktree with `git worktree add` from `origin/<base>` or the run branch, so it holds only tracked files; the case cannot happen in a normal run | Step 16: `git rm -q --ignore-unmatch`, then `rmSync` per path as a guard; the Tests section says why no run test covers it |
| X2 | Codex (blocking) | `git add -A -- <path>` breaks the "never `git add -A`" rule | VALID | root `AGENTS.md` Git: "never `git add -A` or `git add .`" | Step 18: `git add -- <path>` (stages the delete of a tracked file) |
| X3 | Codex (blocking) | Every `lstatSync()` error counts as "not there" | VALID | Step 15 text | Step 15: only `ENOENT`/`ENOTDIR` mean absent; other errors throw; exported `retiredPresent(wt)`; unit test for `[]`, the path, and `EACCES` |
| X4 | Codex (should) | Six-project claim | RAISED BEFORE (round 1, F7; round 2, X4) | No new evidence | None |
| X5 | Codex (should) | The file-alone test keeps the key | VALID | `retire(t)` default `key = true` | Test uses `retire(t, { key: null })` and asserts no key |
| X6 | Codex (should) | How to verify lacks the changelog check | VALID | `changelog.d/AGENTS.md`: `node .claude/scripts/changelog-validate.mjs --base origin/main` must print `PASS` | Command added |

## Findings (Claude)

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude (should) | Hands-off parent current-flow lines still name `/pr-feedback` | VALID | `.plans/20261127-233245-hands-off-pipeline-parent.md` Findings and Part B lines | Step 22 rewrites the four lines; the done plans' Files lists stay |
| C2 | Claude (should) | "Each new test fails without the change" is wrong for the symlinked-parent test | VALID | that test passes on today's code | Sentence names the exception |
| C3 | Claude (should) | The retired symlink error says "upgrade this file by hand" | VALID | `upgrade-run.mjs` changed-file error text | Step 15 gives its own text: "delete this file by hand" |
| C4 | Claude (should) | Breaking changes names a test as a `MODULES` user | VALID | `collect-run.mjs` imports `MODULES`; no test does today | Line fixed |
| C5 | Claude (should) | The new step 7 bullet needs the list indent | VALID | `AGENTS.md.tmpl` follow-up list bullets start with 2 spaces | Step 7 and the test state the indent |
| C6 | Claude (edge case) | A later answer that goes back to the shipped option | VALID | — | Step 7 rule and test cover it |

## Validation response

Accepted and applied: X2, X3, X5, X6, C1–C6. Partially accepted: X1 (guard, no run test). Raised before: X4. Rejected: none.

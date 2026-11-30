# Validation round 4: 20261130-140001-global-skills-version-and-evidence

- Claude: ON (APPROVE WITH CHANGES), report `-validation-claude-4.md`
- Codex: ON (NEEDS REWORK), report `-validation-codex-4.md`
- Step a (diff of round 3 edits): Claude confirmed Step 2a, the four passes, the keep rule, the evidence key and dry run cases agree across sections. Regressions: R1 below.

## Regressions

- R1 (Claude + Codex blocking): the round 3 `HEAD^1` comparison used exit codes; in a step case `HEAD^1` always fails the version check, so a wrong Step 3a value would be pushed; on the "Already up to date" path `HEAD^1` is not a pre-merge commit. Fixed: no second run; the check's `x` lines decide (missing entry → report and push; version line → push only in a keep case; any other line → no push).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Pass 1 takes the whole version hunk; adjacent changes in the same hunk can be lost | VALID | Only the version value takes the parent's value; other changes kept; one-line JSON → stop |
| F2 | Claude | Step 2a: "exists on disk, but not in" error text | VALID | Fallback on both git texts |
| F3 | Claude | Resume hashes the marked `body.md` | VALID | Key saved in `key.txt` |
| F4 | Claude | Up-to-date path HEAD^1 | VALID | Covered by R1 fix |
| F5 | Claude | HEAD^1 worktree has no script, no node_modules, no allow rule | VALID | Covered by R1 fix (no second run) |
| F6 | Claude | Decision mentions a retry after a refused push that no longer exists | VALID | Removed |
| F7 | Claude | Case d check reads the local branch | VALID | `git ls-remote origin refs/heads/d` |
| F8 | Claude | No report form for "no version on either side" | VALID | Report line added |
| F9 | Claude edge | Broken parent entry blocks the push vs Step 4 item 3 | VALID | The changelog rule replaces Step 4 item 3 for this check; report names the fix |
| F10 | Codex | Fixture has no changelog validator | PARTIALLY VALID | Stated as not covered in round 3; the `x`-line rule is text, checked by the text test placement; no new fixture |
| F11 | Codex | Ajv skips | RAISED BEFORE (round 2, F13) | None |
| F12 | Codex | Plan 4 not built | RAISED BEFORE (round 1, F19) | None |

## Validation response

Accepted 10 findings and 1 regression, applied. 1 partly valid, 2 raised before. No owner decision needed.

## Final edits check

Diff of `-pre-round-4.md` against the plan, read hunk by hunk:

- The changelog decision: the `HEAD^1` text is gone, and no section still names `HEAD^1` (grep: none). Propagated to Breaking changes ("a failure line that blocks …") and Steps item 1, Step 5 bullet ("its `x`-line rule decides").
- Pass 1 wording, Step 2a error text, `key.txt`, case d `ls-remote` and the report line each do what their finding asked; Step 3 bullet, Step 3a and Tests need no change (they point at the decisions by name).
- Unresolved problems: none.

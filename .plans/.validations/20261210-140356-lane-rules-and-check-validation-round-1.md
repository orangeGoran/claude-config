# Validation round 1 — 20261210-140356-lane-rules-and-check

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from step a: none (round 1)

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | `git diff --numstat -z` without `--no-renames` loses the lines of a renamed file | VALID | `--no-renames` in the line rule and step 4; `git mv` test |
| C2 | Claude (blocking) | no test fails when tracked lines are not counted; the binary case cannot fail | VALID | `diffChange()` exported; committed and uncommitted 160-line cases; exact-count case |
| C3 | Claude | untracked binary, folder, symlink not defined; binaries contradict | VALID | line rule decision; Contracts point to it |
| C4 | Claude | version file new or deleted gives exit 2; non-JSON/TOML differs by mode | VALID | counts as a normal changed file; test |
| C5 | Claude | copied `changedPaths()` counts every index submodule | VALID | step 1/4: no index-submodule list; submodule rule (with X3) |
| C6 | Claude | step e can edit after the lane check | VALID | lane check after the last edit of the round |
| C7 | Claude | Codex preflight skipped when fast → full | VALID | merged with X1 |
| C8 | Claude | Claude OFF on a fast plan leaves no validator | VALID | full validation then; decision + step 8 |
| C9 | Claude | protectedPaths globs do not follow the gitignore form of the deny rules | VALID | glob decision; step 2; tests changed (`*.env` any depth) |
| C10 | Claude | R5 never fires for interactive /skill-1-plan plans | PARTIALLY VALID | documented in the R5 decision; no change of behaviour |
| C11 | Claude | plan mode misses a dependency edit in the version file | VALID | merged with X6 |
| C12 | Claude | null and ranges differ between `fastLaneOf()` and `checkParams()` | VALID | null = missing in both; tests |
| C13 | Claude | Goal example names a Sprint line the template lacks | VALID | example says "last header line" |
| C14 | Claude | `contractSource` keeps a leading `./` | VALID | step 2 strips it; test |
| C15 | Claude | example JSON edited after the test run | VALID | moved into step 6; step 9 runs again after step 10 |
| C16 | Claude | roadmap line still says plans 2–4 not written | INVALID | step 12 updates that line when built; the plan file is the written state today |
| X1 | Codex (blocking) | fast → full may end without full validation (`--max-rounds 1`, no accepted fix, no Codex preflight) | VALID | lane change = accepted fix, next round forced, preflight, no READY before a full round |
| X2 | Codex (blocking) | copied `versionlessJson()` needs `node:util` | VALID | hard rule and step 1 add `node:util`; nested-version test |
| X3 | Codex (blocking) | submodule contents not checked | VALID | submodule change → `R2 dependency: submodule <path>`; tests |
| X4 | Codex (blocking) | frontend defaults miss route files | VALID | new pattern (checked with node); tests |
| X5 | Codex (blocking) | `+` and numbered bullets of `ownerQuestions()` not covered | VALID | `BULLET_RE` for both sections; tests |
| X6 | Codex (blocking) | plan mode drops the version file even for a dependency edit | PARTIALLY VALID | not fail-closed for every listing (that would end the fast lane for every project with a version bump): dropped only when the item text says `version` and no dependency word; else R2; tests |
| X7 | Codex | the interview reads a JS constant by name | PARTIALLY VALID | the checklist row names the file path to read; no copy of the lists |
| X8 | Codex | runtime behaviour not verified by a read-only review | INVALID | the self-tests are the proof; Open point already lists the first real run |

Only Claude found: C1, C2, C3, C4, C6, C9, C12–C15. Only Codex found: X2, X4, X5. Both: submodules (C5/X3), fast → full (C7/X1), version file in plan mode (C11/X6).

## Validation response

Accepted and applied: C1–C9, C11–C15, X1–X6 (X6 partially), X7 (partially), C10 (documented). Rejected: C16 (step 12 covers it), X8 (no plan change possible). No owner decision needed.

# Validation round 3: 20261210-111919-unit-suite-covers

- Claude: ON (`20261210-111919-unit-suite-covers-validation-claude-3.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`20261210-111919-unit-suite-covers-validation-codex-3.md`, NEEDS REWORK, 2 blocking)
- Regressions from round 2 edits: none. The helpers `git`, `oneLine`, `ignored`, `changedPaths` exist with the used signatures (Claude); the Contracts phrase about `--base` with a mark was updated in round 2.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
|---|---|---|---|---|---|
| F1 | Codex (blocking) | A green `check full` reuses the run before `covers full`, so a change only under a named ignored path is not checked | PARTIALLY VALID | `check full` ignores `.plans/` and `changelog.d/` today (`changedEntries()` filters `ignored()`); this plan does not change the reuse rule. Not made worse | Decision text: the ignored-path rule is for `covers full` only; `check full` keeps today's rule (out of scope) |
| F2 | Codex (blocking) | A resume after a crash in a Fix round loses the "no skip" state | VALID | skill-auto-pipeline **Fix round**; round-2 known limit | Fix round writes `<gate>: full run failed — fix round`; Covers is skipped when the report has that line; decision, step 5, tests, harness |
| F3 | Claude (should 2) | Covers could skip after a failed full run of a Scoped gate fallback | VALID (resolved by F2) | the fallback's failed run goes to the Flaky rule, then the Fix round | The Timeline line covers both |
| F4 | Claude (should 1) | A pattern that names `changelog.d/` makes every run covered | VALID | each run adds a release note | Decision + checklist row note |
| F5 | Claude (should 3) | This repo's root `AGENTS.md` rows change only with its upgrade | VALID | `AGENTS.md` Commands table | Step 12 Open point |
| F6 | Claude (should 4) | Exit 2 prints to stderr | VALID | `main()` uses `console.error` for exit-2 messages | Step 5 "its output (stdout or stderr)" |
| F7 | Codex (should) | The checklist counts "seven `suite-mark` rows" | VALID | `references/checklist.md` "The repo's own command rows" row | Step 9 and Affected files: "eight" |

Only Codex found F1, F2, F7. Only Claude found F3–F6.

## Validation response

Applied: F2, F3, F4, F5, F6, F7; F1 partially (scope clarified, no flow change). No owner decisions.

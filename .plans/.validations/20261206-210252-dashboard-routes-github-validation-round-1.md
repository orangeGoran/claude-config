# Validation round 1: 20261206-210252-dashboard-routes-github.md

- Claude: ON (APPROVE WITH CHANGES) — `.plans/.validations/20261206-210252-dashboard-routes-github-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261206-210252-dashboard-routes-github-validation-codex-1.md`
- Snapshot: `.plans/.validations/20261206-210252-dashboard-routes-github-pre-round-1.md`
- Regressions: none (first round of this run).

## Findings

| # | Raised by | Finding | Verdict | Evidence | Change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | Step 6 deletes `localLocks`, which stays a `CTX` key and has other readers | VALID | `server.mjs:5226` declaration; readers at `:3884`, `:3921` (PR update), `:6304` (chat send) | Step 6 keeps `localLocks`; step 7 checks it is still declared |
| F2 | Codex (blocking) | Step 6 runs the route table tests before the Push/Discard row test reads the new module | VALID | `test/dashboard.test.mjs:2218` cuts the rows out of `server.mjs` | Step 6 changes that test before its run; step 7 keeps the other test changes |
| F3 | Claude (blocking) | The new source-text test's prefix `path: '/api/pr` also matches `/api/project-chat` rows that stay | VALID | `server.mjs:8107`, `:8112` | The test checks the twelve exact paths with the closing quote |
| F4 | Codex (blocking) | `cp -R` of a repo with linked worktrees keeps `.git` pointers into the first folder | VALID | git linked worktrees store an absolute `gitdir:` path | Browser test builds the fixture twice and checks `--git-common-dir` |
| F5 | Codex (blocking), Claude (concern) | Browser-test fixture commands (`cp -R`, `git worktree add`) have no headless allow rule | PARTIALLY VALID | `.claude/settings.json` allow list and `RUN_EXTRA_ALLOW` have no such rule; the browser-test notes already give the `git archive` fallback, and plans 1–3a use the same compare | Plan names the notes fallback and says to report a refused command, never to try it another way. No allow rule is added: `.claude/` is owner-only and the browser test is not a "How to verify" command |
| F6 | Claude | Board unit case gives sprint tickets as strings; `sprintOverlaps()` reads `.repo`/`.number` | VALID | `sprints.mjs` `sprintOverlaps()` lines 348–364 | Case uses `parseRef('acme/acme-api#42')` |
| F7 | Claude | `board.mjs` and `pr-images.mjs` headers name `server.mjs` sections that move | VALID | `board.mjs:1`, `pr-images.mjs:1` | Step 7 changes both headers; Affected files and Docs rule list them |
| F8 | Claude | Wait on 3a differs from the parent's "waits only for plan 2" without a reason | VALID | parent item 3 text | Decisions line gives the reason (`sprintsLoad`, shared `CTX` and `ROUTES` edits, conductor-given wait) |
| F9 | Claude | The two new cross-site asserts cannot fail because of the move | PARTIALLY VALID | `crossSiteReason()` runs before `findRoute()` | Kept as guards (plan 3a does the same); no change |
| F10 | Codex | Plans 2 and 3a are not merged, so their interfaces cannot be checked now | VALID (no change) | step 1 already reads the merged code first | No change |

Only Claude found F3, F6, F7, F8. Only Codex found F2 and F4.

## Validation response

- Accepted and applied: F1, F2, F3, F4, F6, F7, F8; F5 in part.
- Rejected or no change: F9 (kept as a guard), F10 (step 1 covers it).
- Owner decisions: none.

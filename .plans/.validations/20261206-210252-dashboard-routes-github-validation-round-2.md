# Validation round 2: 20261206-210252-dashboard-routes-github.md

- Claude: ON (APPROVE WITH CHANGES, no blocking issue) — `.plans/.validations/20261206-210252-dashboard-routes-github-validation-claude-2.md`
- Codex: ON (APPROVE WITH CHANGES, one blocking issue) — `.plans/.validations/20261206-210252-dashboard-routes-github-validation-codex-2.md`
- Snapshot: `.plans/.validations/20261206-210252-dashboard-routes-github-pre-round-2.md`

## Check of the round 1 edits (step a)

- Citations: `server.mjs:5226` (`localLocks`), `:3921`, `:6304`, `test/dashboard.test.mjs:2218`, `sprints.mjs` `sprintOverlaps()`, `board.mjs:1`, `pr-images.mjs:1` opened again: correct.
- Cross-references: step 6 now changes the Push/Discard row test; Breaking changes says "steps 6 and 7". Correct.
- Propagation: two leftovers found and fixed before the validators ran: Affected files `server.mjs` line now names `localLocks`; the browser test text said `<copy>` after the fixture stopped being copied, now `<folder>`.
- Regressions: 0. Claude confirmed all eight round 1 fixes landed.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Browser fixture needs `git init` / `git worktree add` allow rules; reporting a refusal leaves the compare unrun | RAISED BEFORE (round 1, F5) | Same evidence as round 1 (`.claude/settings.json`, `RUN_EXTRA_ALLOW`); no new fact. `.claude/` is owner-only; root `AGENTS.md` follow-ups say "It cannot run: say so on the Done and Open lines" | No change |
| F2 | Claude | Step 2 says `ctx.sprintsLoad` replaces `loadSprints(group)`, but after 3a the call is `sprints.load(group)`, and no check sees a copied `sprints.load` | VALID | plan 3a step 4 changes `readBoard()` to `sprints.load(group)` | Step 2 names `sprints.load(group)` and adds `grep -n "sprints\.load"` |
| F3 | Claude | Parent item 3b does not say it waits for 3a | VALID | parent item 3 text | Parent 3b line says it waits for 3a and why |
| F4 | Claude | Browser fixture lacks `auto-pipeline.sh`, the run worktree path and real PR head shas, so local changes shows an error on both sides | VALID | `server.mjs:258`, `:267` (`hasPipeline`), `:269` (`worktrees` path), `:5279`, `:5318` (head checks) | Fixture names all three, adds plan `demo-next` for the no-PR sibling, and requires the local changes view to show the edit before Discard |
| F5 | Claude | Step 6: the comment above `SHA` describes `localPrDiff`; the `GIT_OPTIONAL_LOCKS=0` reason is inside the head comment | VALID | `server.mjs:5183-5195` | Step 6 moves that comment with `localPrDiff`, gives `SHA` a one-line comment, and writes the lock reason as its own line |
| F6 | Claude | Unit test should name the imports of `contextProblems` and `routeProblems` | VALID | `router.mjs` exports both | Unit tests intro names all imports |
| F7 | Claude (edge case) | Commit shas differ between the two fixture folders | VALID | each folder makes its own commits | Compare masks 40- and 7-character shas |
| F8 | Codex (edge case) | An action that ends while a PR list read is in flight must wait for it, then read again | VALID | `server.mjs:3352-3354` | One unit case with a pending `loading` promise |
| F9 | Codex | Plans 2 and 3a are not merged; their interfaces cannot be checked | RAISED BEFORE (round 1, F10) | step 1 reads the merged code first | No change |

Only Claude found F2–F7. Only Codex found F8.

## Validation response

- Accepted and applied: F2, F3, F4, F5, F6, F7, F8 (none was a blocking finding).
- Raised before: F1, F9.
- Owner decisions: none.

## Final edits check

- Hunks read against their findings and against the three checks.
- Fixed in this check (no validator reads these):
  - Browser test → Account and data: `list.json` was written as `head.sha`; the fake gh gives `list.json` back as it is after `PR_JQ`, so it now names `headRefName`, `headRefOid`, `baseRefName`, `state` (as the `list.json` of `dashboard.test.mjs:249`).
  - Steps → step 2: "the test of step 7 cuts each row" → "the test that step 6 changes" (round 1 moved that test change to step 6).
  - Browser test → What to compare: the new sibling `demo-next` had no click; added "open Files changed of `demo-next`".
- Unresolved: none.

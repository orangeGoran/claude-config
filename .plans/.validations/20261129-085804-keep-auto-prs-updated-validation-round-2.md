# Validation round 2: 20261129-085804-keep-auto-prs-updated

- Claude (`plan-validator`): ON, APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (`validate-plan`): ON, NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 (diff `-pre-round-1.md` → `-pre-round-2.md`): none found. Checked: the example's step 4 now says a clean merge for equal versions and matches the decision "the version is always checked"; `prsFor()`/`byBranch` no longer appear in steps; the 409 texts carry `output`, which `post()` in `app.js` alerts (`app.js` `post()` → `answer()`); step numbers 1 to 13 unchanged.

## Findings

| ID | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | The "failed open-PR list" e2e case cannot pass: `fail-list` also fails the step-1 read | VALID | `FAKE_GH` fails every `/pulls?` call on `fail-list` (`watcher.test.mjs`). New fake file `fail-open-list` (only `state=open`), created before the merge; listed in Affected files |
| C-B2 | Claude | An empty `VERSION_FILE` means no version check, not root `package.json` | VALID | `.claude/scripts/changelog-validate.mjs` `const VERSION_FILE = ''` and `if (VERSION_FILE)`. `versionFileOf()` returns `''`, `versionFields('')` → `{ none: true }` (merge only); unit and e2e cases |
| C-S1 / X-B6 | both | Events and the stop notification are sent in step 7, after the queue entry is deleted | PARTIALLY VALID | Events and notifications now go out right after each update (`addEvents()` at once, the step-1 "written now" pattern). The "durable, idempotent delivery" part is rejected: the watcher's rule is at most once (`watchProject()` step 7 comment "a crash can lose an event, never repeat one"; `docs/plans-dashboard.md` "Events are written at most once") |
| C-S2 | Claude | Dead-PID temporary worktrees are never removed | VALID | Part 0 of `updateQueuedPrs()` cleans them and runs `worktree prune` |
| C-S3 | Claude | Fast-forward to the pushed SHA, not `origin/<branch>` | VALID | Step 6.6 |
| C-S4 | Claude | Read `VERSION_FILE` from `origin/<base>`, not the main checkout | VALID | `git show origin/<base>:.claude/scripts/changelog-validate.mjs` after the base fetch |
| C-S5 | Claude | Endpoint access rows for launch/resume/cleanup | VALID | Row added |
| C-S6 | Claude | Wait for the `pulls/41` call before the POSTs; test cleanup 409 | VALID | Lock case updated |
| C-S7 | Claude | A failed fetch should retry, not stop and ring | VALID | New `retry` result; decision bullet "A failed fetch waits" |
| C-S8 | Claude | Keeping `at` on re-queue starts the 24 h at the first merge | VALID | A later merge replaces `at` |
| C-S9 / X-B1 | both | Fork PRs with an `auto/` head; head identity and SHA | VALID | `OPEN_PR_JQ` with `headRepo`/`baseRepo`; `prsToUpdate()` keeps same-repo rows; start SHA checked after the fetch and before the push (`gh` head + `ls-remote`); unit and e2e cases |
| C-S10 | Claude | Timeouts for commit, worktree add, merge; LFS | PARTIALLY VALID | `prUpdateGit()` default timeout 300 s for every call. LFS: no special handling; a failed checkout is `stopped`, kind `git` (decision bullet) |
| C-S11 | Claude | Split step 6 (about 15 sub-steps) | INVALID | Step 6 is one function with 7 numbered sub-steps, each a few lines; renumbering would move every cross-reference for no gain |
| C-E1 | Claude | Merge base without a version, both sides with one | VALID | `targetVersion()` gives an error (unit case) |
| C-E2 | Claude | Lockfile v1 with no `packages` | VALID | `setVersion()` rule and unit case |
| C-E3 / X-B5 | both | More than 1000 open PRs | VALID | 10 full pages → incomplete → queue kept; e2e case |
| C-E4 | Claude | A run worktree that was not moved | VALID | `not moved: <reason>`; the docs paragraph tells the owner to pull before the next Push |
| C-E5 | Claude | One notification per merge for a non-`package.json` version file | VALID | The version file is checked once per base in part 1; one event with `number: null` |
| X-B2 | Codex | The slug is used in a removed path without validation | VALID | `safeName(slug)` and a resolved-path prefix check before any worktree or `rmSync` |
| X-B3 | Codex | `localLocks` is per process; a second dashboard of the same HOME does not see it | VALID | Lock file `<PR_UPDATE_DIR>/<slug>.lock` with the PID; `prUpdateHeld()` used by the 409 routes, `chatMessage()`, `localLocked()` and auto-start; e2e with a second server |
| X-B4 | Codex | Lock-file version stale while `package.json` already has the target | VALID | `setVersion()` on both files whenever a target exists, each field on its own; e2e case |
| X-S1 | Codex | A moved head does not always make a non-force push fail | VALID | Decision text states the exact guarantee; head check just before the push |

Only Claude found: C-B1, C-B2, C-S2 to C-S8, C-S10, C-S11, C-E1, C-E2, C-E4, C-E5. Only Codex found: X-B2, X-B3, X-B4, X-S1. Raised before: 0.

## Validation response

```text
Round 2 of .plans/20261129-085804-keep-auto-prs-updated.md: 24 findings, 20 VALID, 3 PARTIALLY VALID, 1 INVALID (splitting step 6). Applied: fail-open-list fake, empty VERSION_FILE = merge only, version file read from origin/<base> once per base, fork filter and head SHA checks, slug and path checks, a lock file seen by every dashboard of the HOME, events and stop notifications sent at once (at most once, as the watcher rule says), retry on a failed fetch, 300 s timeouts, stale lock-file version fix, >1000 open PRs keeps the queue.
```

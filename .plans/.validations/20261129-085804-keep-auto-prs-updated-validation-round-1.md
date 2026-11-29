# Validation round 1: 20261129-085804-keep-auto-prs-updated

- Claude (`plan-validator`): ON, APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (`validate-plan`): ON, NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round of this run)

## Findings

| ID | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | Two PRs that set the same version merge cleanly; the example claimed a conflict, so no e2e case ran the conflict path | VALID | git takes an identical change on both sides as resolved. Example step 4 rewritten; new e2e cases "a real version conflict" (1.4.1 → 1.5.1) and "a dependency line … is a real conflict" |
| C-B2 / X-B4 | both | A resolved conflict file may stay unstaged when it already has the target version | VALID | Step 6.5: `add --` every file in `U` plus every written file, then `diff --diff-filter=U` must be empty |
| C-B3 | Claude | The version file is per project (`VERSION_FILE` in `changelog-validate.mjs`), not always root `package.json` | VALID | `skills/bootstrap-project/templates/modules/changelog/dot-claude/scripts/changelog-validate.mjs` `const VERSION_FILE`; `render.mjs` `clVersionFile`. New helpers `versionFileOf()`, `versionFields()`; a non-`package.json` file stops (kind `version`); decisions bullets added; tests added |
| X-B1 | Codex | The PR cache holds only the newest 200 PRs and keeps stale rows after a failed read | VALID | `listPrs()` 2 pages, `refreshPrList()` keeps `c.byBranch` on error. New `listOpenPrs(proj, base)` (state=open&base, up to 10 pages) at update time; a failed read keeps the queue; e2e "a failed open-PR list keeps the queue" |
| X-B2 | Codex | A crash between the PR-state save and the queue save loses the update | VALID | `watchProject()` step 1 saves `next.prs` before the pull. Queue is now `prBases` set before that same save; e2e "a queue saved before a restart runs after it" |
| X-B3 / C-S4 | both | Busy check before the lock; launch/resume/cleanup ignore the lock | VALID | `localLocks` is checked only by `chatMessage()` and `localLocked()`. Lock first, busy check under the lock; 409 in `/api/launch`, `/api/resume`, `/api/cleanup`; step 6 auto-start skips; busy re-check before the ff; e2e with `delay-pr-<n>` |
| X-B5 / C-S5 | both | Fetch by name may not update `origin/*` with a custom refspec | VALID | Explicit `+refs/heads/X:refs/remotes/origin/X` refspecs |
| C-S1 | Claude | `git diff --check` is the wrong guard | VALID | Removed; written files must parse as JSON and no unmerged path may remain |
| C-S2 | Claude | The test server's commits have no git identity; commit signing | VALID | Test sets `user.name`/`user.email` in the main checkout; decision "the owner's git config stays" (a failed commit is `stopped`) |
| C-S3 | Claude | Two servers can share the temporary folder; no fence before the ff | VALID | Folder `<slug>.<pid>`; `fence()` before the ff |
| C-S6 | Claude | Unreadable conflict file (modify/delete); rerere | VALID | `text: null` → `other`; `-c rerere.enabled=false` in `prUpdateGit()` |
| C-S7 | Claude | Worktree filter should compare realpaths | VALID | `realpathOr()` in the `refreshWorktrees()` filter |
| C-S8 | Claude | Finish-step plan exists and names `--update`; roadmap line stale | PARTIALLY VALID | Context line updated. The finish-step plan and `docs/roadmap.md` are outside this skill's edit scope (and the caller forbade editing them): reported to the caller |
| C-S9 | Claude | Test helpers: `prRow` branch, fetch before merge | VALID | Helper text updated |
| C-S10 | Claude | `.pupd` class needs `app.css` | VALID | Class removed; Affected files say `app.css` does not change |
| C-S11 | Claude | Up-to-date path skips the version check; "several seconds" not measured | PARTIALLY VALID | The unmeasured claim is replaced by the timeout bound. Up-to-date stays without a version check (new decision bullet: the PR already holds the base, its CI changelog check covers the version) |
| X-S1 | Codex | Squash merge not tested | VALID | The chain case merges C with `--squash` |
| X-S2 | Codex | Every stop says "Fix conflicts" | VALID | `stopHint(kind)` with three texts; `kind` on the event |
| X-E1 | Codex | PR closed/retargeted/head moved during the update | VALID | PR check before the push; a moved head makes the non-force push fail (`stopped`, kind `git`); e2e case |
| X-E2 | Codex | Restart after push before save | VALID | Decision bullet: next tick gives `up-to-date`, no second push or notification |
| X-E3 | Codex | Deletion/rename/binary conflict | VALID | Covered by C-S6 (`text: null` → `other`) |
| X-E4 | Codex | Base has no version or bad JSON | VALID | `targetVersion()` separates `undefined` and `null`; unit cases |

Only Claude found: C-B1, C-B3, C-S1, C-S2, C-S3, C-S6 to C-S11. Only Codex found: X-B1, X-B2, X-S1, X-S2, X-E1 to X-E4.

## Validation response

```text
Round 1 of .plans/20261129-085804-keep-auto-prs-updated.md: 22 findings, 20 VALID, 2 PARTIALLY VALID, 0 INVALID. All fixes applied to the plan. The finish-step plan (.plans/20261129-085803-pipeline-finish-step.md) still names the --update argument that Q2 removed, and docs/roadmap.md says the hands-off plans are "none written yet": both are outside this plan's edit scope and need the owner or their own plan session.
```

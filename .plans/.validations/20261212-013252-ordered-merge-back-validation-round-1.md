# Validation round 1 — 20261212-013252-ordered-merge-back.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | Q1 open but the plan builds option A | PARTIALLY VALID | The gate (D5) serves options A and B; only C removes it. Q1 reworded to "who moves the pin"; the plan says which parts each option changes. Q1 stays under Questions for the owner (standing rule: the owner or the conductor answers it before the push). |
| X2 | Codex (blocking) + C1 Claude (blocking) | D4 counts every old done plan; does not prove the merge tree | VALID | D4 now computes the result tree with `git merge-tree --write-tree`, takes the candidates from `git diff --diff-filter=A <mb> sprint -- .plans/done/`, and checks each in the result tree. Unit case of old done plans moved to the e2e (`plans.moves` is exactly p1). |
| X3 | Codex (blocking) + Claude edge | `allByBranch` is bounded (200 PRs, one per head) | VALID | D6 uses `listOpenPrs(proj, 'sprint/<name>')` (complete, fails closed); D7 a filtered `gh api pulls?head=&base=` read with `PR_JQ`; new pure `mergeBackPr()`. |
| X4 | Codex (blocking) + Claude edge | Commits after a merged PR are lost | VALID | New D9: merged counts only when the sprint tip is covered by the PR's `headRefOid`; else a new PR opens for the rest. |
| X5 | Codex (blocking) | No serialization of the whole walk; in-flight refresh | VALID | D8: per-group `mergeBackBusy`; every GitHub read is a new call in the walk. Route test of two calls at once. |
| X6 | Codex (blocking) + Claude edge | A lost POST answer gives a duplicate try | VALID | D7: a failed POST reads the filtered list again; an open PR gives `opened`. Route test. |
| X7 | Codex (blocking) | No server-level 400/404 tests | VALID | e2e case added. |
| X8 | Codex (should) | 3d-2 interfaces not verifiable | VALID (already in plan) | Step 1 reads the merged 3d-2 code first; no change. |
| X9 | Codex (should) + Claude edge | No retry trigger after a hold / busy lock | VALID | D10 and step 7: retry rules in the conductor text. |
| C2 | Claude | Order test cannot fail (`api` < `web`) | VALID | Repos renamed `svc` (backend) and `app`. |
| C3 | Claude | Step 3 `remote get-url` vs D8 and the busy test | VALID | D8 lists the read-only calls before the lock; busy test asserts no fetch, ls-remote or merge-tree. |
| C4 | Claude | D3 "waits for" vs step 4 order | VALID | D3 and step 4: after a stop, no lock and no call. |
| C5 | Claude | 3d-3a exists and refuses an ended sprint | VALID | Context names 3d-3a; hold texts say "by hand", step 1/4 switch to `dash sprint-merge` only when it accepts an ended sprint. |
| C6 | Claude | `dash events` reads `eventLine()` | VALID | Contracts and Breaking changes list it. |
| C7 | Claude | D5 reads `.gitmodules` from the base, pin from the sprint | VALID | D5 reads both from `origin/sprint/<name>`; a `sprint/` branch in `.gitmodules` holds. |
| C8 | Claude | Test file size; cleanup of projects | VALID | New `watcher-merge-back.test.mjs`; `unregister()` in `finally`. |
| C9 | Claude | FAKE_GH backslashes | VALID | Step 9 doubled. |
| C10 | Claude | Vague order case | VALID | One exact list. |
| C11 | Claude | Q1 blocks dash push | VALID, no plan change | The intended gate: the owner or the conductor answers Q1 before the push. Named in the report. |
| C12 | Claude edge | Contracts repo not found when the submodule is not initialized | VALID | D2 reads the URL from `.gitmodules` with `config --blob`; e2e case. |
| C13 | Claude edge | Only base merge commits open an empty PR | VALID | `nothing to merge` = result tree equals the base tree; e2e case. |

Found by one validator only: X5, X7 (Codex); C2–C10, C12, C13 (Claude).

## Validation response

Accepted: X2–X7, X9, C2–C10, C12, C13. Partially accepted: X1 (wording; Q1 stays an owner question). No change: X8 (already in step 1), C11 (intended gate). Rejected: none.

Self-found while applying X2: a base-branch edit of a plan file merges with the rename (no conflict), so the D4 conflict e2e case now uses a code file, and the plan-file edit case checks that the move still holds.

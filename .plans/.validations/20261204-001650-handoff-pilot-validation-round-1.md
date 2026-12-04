# Validation round 1 — 20261204-001650-handoff-pilot

- Claude (`plan-validator`): ON — NEEDS REWORK — `.plans/.validations/20261204-001650-handoff-pilot-validation-claude-1.md`
- Codex (`validate-plan`): ON — NEEDS REWORK — `.plans/.validations/20261204-001650-handoff-pilot-validation-codex-1.md`
- Regressions from the previous round: none (first round).
- Owner changes during the round (not findings): 6 runs, 3 API and 3 web; checks "same end result" and "extra lookups" added to measure (owner, in chat).

The plan was rewritten as a whole, because most blocking findings changed the design of the arms.

## Findings

| ID | Source | Finding | Verdict | Evidence | Fix in the plan |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B4 | The launcher compacts the paused session before any arm runs | VALID | `auto-pipeline.sh:628-629` calls `compact_session` after every session; `:504` 150k threshold | Step 1: no compaction at the pilot pause |
| F2 | Claude B2 | Copies start from the main repo HEAD, not the run worktree HEAD | VALID | worktrees start from `$BASE_REF` (`auto-pipeline.sh:857`) | Step 6: `git -C <run worktree> worktree add … HEAD` |
| F3 | Claude B3 | Copies under `~/.claude/` cannot be written by a headless run | VALID | `skill-auto-pipeline/SKILL.md:39` | Arm worktrees under the worktrees root; pilot files under `.plans/auto-runs/pilot*/` |
| F4 | Claude B4, Codex B1 | Detached HEAD fails the `auto/` branch check; uncommitted work fails the clean-tree check; start point undefined | VALID | `SKILL.md:61-62` | Arm branches `auto/<slug>-pilot-a|b`; step 3 defines `--start-at=verify|document` and skips the clean-tree check |
| F5 | Claude B5 | Arm sessions get no run permissions | VALID | `start_session` at `auto-pipeline.sh:619-626` passes settings, allow and deny rules | Step 5: arms start through `auto-pipeline.sh --pilot-arm` |
| F6 | Claude B6, Codex B2 | Arm A can change the real report and marks; guard checks the worktree only; marks live next to the report | VALID | `auto-pipeline.sh:320-321`; `suite-mark.mjs:66-69` | Steps 5-7: arm report folders with copied marks, deny rules, manifest covers report, handoff, marks |
| F7 | Claude B7 | Client names and a real session id in a public repo | VALID | AGENTS.md "Public repo: no private data" | Names replaced with "an API repo / a web repo"; session id removed; parent plan item 3 too |
| F8 | Claude B8, Codex B9 | Missing template sections, harness constraints, changelog step | VALID | plan template | Contracts, Reference implementation, Wiring & registration, Breaking changes, Browser test, harness note, step 17 |
| F9 | Codex B3 | Guard compares untracked names, not contents; ignored files missed | VALID | old step 5 | Contracts: manifest with content hashes, skip list recorded by count and size |
| F10 | Codex B5, Claude S | Offline ship undefined (ticket evidence, gate, board, decision sheet) | VALID | `skill-5-ship/SKILL.md:186` | Step 4 lists each skipped write; pilot runs post ticket evidence after the PR body write |
| F11 | Codex B6 | Measurement windows differ between arms; dry run asked for three rows with two arms | VALID | `skill-5-ship/SKILL.md:194-196` | Step 13: all windows end at the PR body write; dry run runs all three arms offline |
| F12 | Codex B7 | No script-owned transitions for the second cut | VALID | `SKILL.md:38` | Steps 8-10: two sessions per arm, same prompts for all arms; step 11 failure and retry |
| F13 | Codex B8 | Unsafe fallback in the original worktree | VALID | old Open items | Step 8: stop the pilot for that run; owner decides on 0+B only |
| F14 | Claude S | Base branch can move between arms | VALID | ship merges `origin/<base>` | Step 6 pins the base; step 4 merges it |
| F15 | Claude S | Cold prompt cache after the pause | VALID | arm 0 resumes over an hour later | Step 13: cold-start column; arm 0 cold start counted as cache read |
| F16 | Claude S | Codex tokens not counted | VALID | — | Step 13: Codex column, reported outside the 30% sum |
| F17 | Claude S, Codex edge | Deleted files and submodule commits missed | VALID | old step 5 | Step 6: `git apply --index`/`git apply` and submodule checkout |
| F18 | Claude S | Pilot switch as an environment variable affects dashboard launches | VALID | old step 1 | `--pilot` launch flag |
| F19 | Claude S | Dashboard shows the pilot wrongly | PARTIALLY VALID | `server.mjs:543-550` | Known limit in Hard rules; status says "do not resume"; no dashboard change (restart rule) |
| F20 | Claude S | Dry run on this repo cannot run (old `.claude/` copies) | VALID | `grep -c suite-mark` gives 0 in `.claude/` copies | Dry run in the API repo after its upgrade |
| F21 | Claude S | No tests for template changes | VALID | — | `test/bootstrap-project.test.mjs` assertions |
| F22 | Claude S | Paperwork: roadmap line, Commands row, cleanup command | VALID | `docs/roadmap.md:37`; AGENTS.md Commands rule | Steps 16-17 |
| F23 | Codex S1 | Matching findings across arms undefined | VALID | — | Step 14: proposed groups, owner confirms; unjudged runs left out |
| F24 | Codex S2 | Codex refusal text needed | VALID | — | Open items |
| F25 | Codex edges | Existing destinations, retries, missing records, zero baselines, empty repo weights | VALID | — | Steps 6, 11, 13, 15 |
| F26 | Claude outside | `scripts/pipeline-projects.example.json` names a client | VALID (outside this plan) | `:5-7` | Open items, for the owner |

Found by one validator only: F2, F3, F5, F7, F14-F16, F18-F22, F26 (Claude); F9, F11-F13, F23 (Codex).

## Final edits check (self-check of my own rewrite)

- The new Breaking changes text first claimed ship would start writing a PR body file. `grep -rn pr-body` showed the file exists already (`skill-5-ship/SKILL.md:196`, `server.mjs:1605`). Fixed: Breaking changes now says none; step 4 uses the existing file; the ticket-evidence order changes only in pilot runs.

## Validation response

Accepted: F1-F26 (F19 partly). Rejected: none. Owner decisions needed: none new (open items: Codex refusal text; resume of a copied transcript, checked in the dry run). Next: round 2.

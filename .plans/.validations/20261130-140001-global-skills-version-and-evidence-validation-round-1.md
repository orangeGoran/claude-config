# Validation round 1: 20261130-140001-global-skills-version-and-evidence

- Claude: ON (APPROVE WITH CHANGES), report `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK), report `-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| # | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | A keep case with a "the version is still X" changelog failure makes Step 4 invent a step | VALID | `.claude/scripts/changelog-validate.mjs:143` | Changelog decision: fix only after the skill's own step; report the keep failure |
| F2 | Claude + Codex (blocking) | `evidence: auto` beats the pipeline's "No, not here" answer: double public comment | VALID | skill-3-test template table rows (post pictures) | New decision "A caller's answer wins"; section 9 step |
| F3 | Claude (blocking) | Section 7 still asks to upload evidence | VALID | `skills/browser-usability-test/SKILL.md:132`; also `references/report.md:57-59` (found while checking) | Steps 5 and 6; Affected files |
| F4 | Claude (blocking) | `set-evidence` tests fail without ajv in a fresh worktree | VALID | `profile.mjs:100-114`, `check()`; `node_modules` gitignored | Tests: skip guard for every case that reads or writes `project.json` |
| F5 | Codex (blocking) | Step 3a after Step 3 cannot pass the marker check; install meets markers | VALID | `skills/merge-parent/SKILL.md:50,60` | Decision "Order with conflicts"; Step 1 bullets |
| F6 | Codex (blocking) + Claude | Missing stop cases (bad path, no parse, undefined merge base), keep with conflict, non-package.json edit | VALID | plan 4 lines 156-157, 218 | Stop list = plan 4's; keep takes the side that moved; `package.json` only |
| F7 | Codex (blocking) | Changelog entry step must use `/changelog-entry` and `--base origin/main` | VALID | `changelog.d/AGENTS.md:8` | Step 8 |
| F8 | Codex (blocking) | Manual dry run not isolated (fetch and push) | VALID | `skills/merge-parent/SKILL.md:42,74` | How to verify: bare scratchpad remote only |
| F9 | Claude | `allowed-tools` has no `node` rule for the changelog check | VALID | `skills/merge-parent/SKILL.md:5` | Decision + Step 1 frontmatter bullet |
| F10 | Claude | Changelog command lives in `changelog.d/AGENTS.md`; custom command may not take `--skip-required` | VALID | `changelog.d/AGENTS.md:8` | Command rule order; `--skip-required` only for the script |
| F11 | Claude | Step 5 `git add` must name the version and lock files | VALID | `skills/merge-parent/SKILL.md:70` | Step 1 bullet |
| F12 | Claude | Step 4 item 1 text about a clean merge is stale with `--no-commit` | VALID | `skills/merge-parent/SKILL.md:64` | Step 1 bullet |
| F13 | Claude | README profile row lacks `set-evidence` | VALID | `skills/browser-usability-test/README.md:35` | Step 4; Affected files |
| F14 | Claude | Wrong ticket from a commit message becomes a public comment | VALID | `SKILL.md:137` (ticket search order) | Ticket-source limit in the auto decision |
| F15 | Claude | Saving `auto` from one phrase: say it and how to undo | VALID | | Decision + section 9 step |
| F16 | Claude | `docs/roadmap.md` says "Six plans" | INVALID for this plan | not a file of this plan; the parent session updates the parent plan and roadmap | None; reported to the caller |
| F17 | Codex | Retry after a failed read-back can post twice | VALID | `SKILL.md:185` | Decision "No double post" (hidden marker + read before post) |
| F18 | Codex | Tests for `resolve` output and `ask` after `auto` | VALID | | Tests |
| F19 | Codex | Plan 4 helpers are planned, not built | VALID | plan 4 not run | Context: "planned, not built yet; compare when it lands" |
| F20 | Claude | `slice(4, 13)` must become `slice(4, 14)` | VALID | `profile.mjs` `cli()` | Step 3 |
| F21 | Codex edge | Open findings never fixed with `auto` | VALID | | `auto` asks when a posted view has an open finding |
| F22 | Codex edge | Lock file missing a named field | VALID | | Set only fields that exist |

Only Claude found F1, F3, F4, F9 to F15, F20. Only Codex found F5, F7, F8, F17 to F19, F21, F22.

## Validation response

Accepted 21 findings, all applied to the plan. Rejected 1 (F16: outside this plan's files). No owner decision needed.

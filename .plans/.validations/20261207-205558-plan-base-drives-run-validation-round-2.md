# Validation round 2 — 20261207-205558-plan-base-drives-run

- Claude (plan-validator): ON — NEEDS REWORK (2 blocking, small fixes) — `.plans/.validations/20261207-205558-plan-base-drives-run-validation-claude-2.md`
- Codex (validate-plan): ON — NEEDS REWORK (2 blocking) — `.plans/.validations/20261207-205558-plan-base-drives-run-validation-codex-2.md`

## Regressions (step a: round-1 edits)

None. The round-1 rewrite was checked: citations by symbol, the step cross-references (`step 2`, `step 6`, `step 7`, `step 10`) point at the right steps, and each round-1 fix reached Goal, Context, Decisions, Affected files, Steps and Tests.

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Codex | A done file on any base marks the slug shipped | VALID | `plan-lanes.mjs` "did a run actually ship?" loop iterates every base and sets `shippedCommit` for any slug | Step 6: only on `baseOf(slug)`; two cross-base tests |
| C2 | Codex | An old report with no Base line keeps the plan header's base | VALID | step 6 overrode only on a good value; D4 says missing = `BASE_BRANCH` | Step 6: report present → its Base or `BASE`; test |
| C3 | Codex (should fix) | `/code-review` base not verified | PARTIALLY VALID | built-in skill, not in the repo | Harness constraints: implementer checks it once, else Open items |
| L1 | Claude | `/skill-6-finish` Part 4 and `/skill-5-ship` rebuild pass a bare base to `/decision-sheet` | VALID | `skill-6-finish/SKILL.md` Part 4 item 2; `skill-5-ship/SKILL.md` conflict rebuild; `decision-sheet/SKILL.md` `git merge-base <base> HEAD` | D5 + step 9: `/decision-sheet` resolves a bare base to `origin/<base>` |
| L2 | Claude | The end-to-end test would write the owner's real `~/.claude.json` | VALID | `--trust-worktree` rewrites `~/.claude.json`; the existing test sets `HOME: c.dir` | Test setup: `HOME` = temp folder on every call; wait for the session before `rmSync` |
| L3 | Claude (should fix) | Two existing assertions break | VALID | `test/bootstrap-project.test.mjs` assertions on `--base=$BASE_BRANCH$related_arg` and `Base: develop\.` | Step 11 names them |
| L4 | Claude (should fix) | Item 3 has one form, not two | VALID | `skill-auto-pipeline/SKILL.md` item 3 | Step 9 text fixed |
| L5 | Claude (should fix) | `/changelog-entry` compares with `origin/@@BASE_BRANCH@@` | VALID | `changelog-entry/SKILL.md` four lines | D5, step 9, Affected files, test |
| L6 | Claude (should fix) | `plan_base_line()` must accept `*` bullets and leading spaces | VALID | `field()` of `plan-lanes.mjs`, `planBase()` of `server.mjs` | Step 1; tests |
| L7 | Claude (edge cases) | `RUN_BASE` leak; quoted Base line in the body; commit on `develop`; `--chat-rules` on an old report | VALID | — | Step 4 (every pass), step 1 (header only), test setup, new tests |

Only Codex found C1, C2. Only Claude found L1, L2, L5, L6.

## Validation response

Applied: C1, C2, C3 (as a constraint), L1–L7. Rejected: none. Raised before: none. No owner question.

## Final edits check

- Diff `pre-round-2` → plan: 15 insertions, 10 deletions, plus one Breaking changes bullet added during this check.
- Propagation: the `/decision-sheet` and `/changelog-entry` changes reached D5, Affected files, Steps (9), Tests and Breaking changes (fixed in this check: Breaking changes had no bullet for them — added).
- Cross-references: `step 6`, `step 7`, `step 10` still point at plan-lanes, skill-4-verify and `localTarget()`.
- Unresolved problems: none.

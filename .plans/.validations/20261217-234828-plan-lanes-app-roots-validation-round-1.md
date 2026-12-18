# Validation round 1: 20261217-234828-plan-lanes-app-roots

- Claude: ON (`-validation-claude-1.md`, NEEDS REWORK)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round of the run)

## Findings

| ID | Validator | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | Steps 1–2 | A headless run cannot write `.claude/`; the cited precedent (8bd16c38) was a hand commit | VALID | Steps 1–2 became step 0 (owner, by hand, on main before launch); decision bullet rewritten; owner question added (who makes step 0) |
| F2 | Claude + Codex (blocking) | How to verify | `node .claude/scripts/plan-lanes.mjs --json` has no headless allow rule and cannot fail | VALID | Removed; it is step 4 (owner, after the merge) with an explicit check |
| F3 | Claude (blocking), Codex (non-blocking) | Step 1 | The `node -e` JSON check is invented and not allowed | VALID | Removed (unit test 1 parses the file) |
| F4 | Claude + Codex (non-blocking) | Decisions, Steps | Order reason wrong: AGENTS.md has `apps/ab-test/` before `apps/plans-mac/` | VALID | Entries go after `apps/scout/`, before `apps/plans-mac/`, in all three places |
| F5 | Claude (non-blocking) | Step 0 | Hand edit of bootstrap.json leaves renderHash stale | VALID | `render.mjs . --rehash` added to step 0; Affected files says so |
| F6 | Codex (non-blocking) | Breaking changes | One shared file does not join lanes (MINOR_MAX_SHARED) | VALID | Text corrected |
| F7 | Claude (non-blocking) | Tests | Test 2 cannot fail without the fix; "in plans" is always true | VALID | Test 2 marked as a guard of the rule; asserts absence from `excluded` and `hardFileCount` 1 |
| F8 | Codex (edge case) | Tests | A tracked file under a new root must count as hard too | VALID | Test 2 adds plan `bea-worker-fix` on a tracked file |
| F9 | Claude (point 4) | Tests | Regex needs `m`; root from import.meta.url | VALID | Test 1 text updated; also compares the render rule (folders + docs/, scripts/, .github/) |
| F10 | Codex (edge case) | Tests | Test the 1/2/3 shared-file overlap threshold under the new roots | INVALID | The overlap rule is unchanged code with its own tests; this plan changes only config values |

Only Claude: F5, F7, F9. Only Codex: F6, F8, F10.

## Owner decisions

- Who makes step 0 (the `.claude/` edits): written under `## Questions for the owner` of the plan (A owner by hand on main, then launch; B owner makes the whole change by hand).

## Validation response

Accepted: F1–F9. Rejected: F10 (no code change to the overlap rule). Lane: full (R6 risky path) → full (R5 owner question: 1 open).

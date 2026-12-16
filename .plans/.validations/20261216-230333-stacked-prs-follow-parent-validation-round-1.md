# Validation round 1 — 20261216-230333-stacked-prs-follow-parent.md

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | C9 adds an import to conductor.mjs; the test "conductor.mjs has no imports" fails | VALID (conductor-pure-conductor.test.mjs:5-8 checked) | C9 now allows exactly one import from ./event-pr.mjs (no imports itself); test change in Breaking changes, Affected files, step 3, Tests |
| F2 | Claude B2, Codex B2 | already-moved path: PR number source unnamed, no queue of the update, crash after PATCH not covered; B merged into the parent first gives a wrong event | VALID | C7: fresh listOpenPrs(parent base), same-repo row, rewrite + queue + event only when open there; else done 'none'; tests added |
| F3 | Claude B3, Codex B3 | stacks entry repeats work each tick; closed-parent entry lost on crash between children | VALID | C4: done map per PR and report, saved before each event; C8 per child; idempotency test with two PRs |
| F4 | Claude B4 | C1 failing-list test needs test/dashboard-helpers.mjs fake changes | VALID (dashboard-helpers.mjs:61 checked) | file added; fail-open-list and fail-pr switches; tests restore in finally |
| F5 | Codex B1 | PATCH even when Final base differs from the parent base | VALID (parent D6) | C6 step 2: no PATCH, failed event, notification; test changed |
| F6 | Codex B4, Claude N7 | headMoves takes fork rows | PARTIALLY VALID: no fork code can enter (the update merges origin/auto/<x>), but it costs reads | WATCH_PR_JQ gets headRepo/baseRepo; headMoves skips forks; test added |
| F7 | Codex B5 | no fresh child read right before PATCH | VALID | C6 step 3: fresh pulls/<n> read; remaining race named; test added |
| F8 | Codex B6 | grep verify command not in Commands table | INVALID: skill-1-plan Step 3.5 allows plain tools (grep, git); settings.json allows Bash(grep *) | none |
| F9 | Codex N1, Claude N2 | Hard rules say no skills/ change, but contracts.md changes | VALID | line corrected |
| F10 | Codex N2 | changelog validate command missing | VALID (changelog.d/AGENTS.md:8) | step 12 and How to verify |
| F11 | Codex N3, Claude N1 | movedReport signature differs | VALID | 3-argument form everywhere |
| F12 | Claude N3 | Telegram does not use eventLine | VALID | claim removed; Context fact |
| F13 | Claude N4 | C1 close note never shows on the page | VALID | known limit; close answers { ok, notes }; Browser test None with reason |
| F14 | Claude N5 | wc -l has no allow rule | VALID | grep -c "" |
| F15 | Claude N6 | REST PATCH vs parent gh pr edit has no reason | VALID | reason in C6 |
| F16 | Claude N8 | busy check narrower than prUpdateBusy | VALID | prUpdateBusy returned by the PR update module and passed to the stack step |
| F17 | Claude N9 | two tests pass without the feature | VALID | gh log asserts added |
| F18 | Claude N10 | setPrs overwrites pr-<n>.json | VALID | Tests and step 4 say parentPr runs after setPrs |
| F19 | Claude N11 | no expiry test | VALID | test added |
| F20 | Claude N12 | docs after cell and roadmap line out of date | VALID | step 11; docs/roadmap.md added |
| F21 | Claude N13 | chain edge with B merged into auto/A first | VALID | known limit documented |
| F22 | Claude N14 | updated_at on push not verified | VALID | C3, step 13, Harness constraints |
| F23 | Claude N15 | C1 head read failure; kept branch never deleted | VALID | C1 and known limits |
| F24 | Claude N16 | parent scope word "hold" | VALID | Goal item 3 says "hold" = not moved |
| F25 | Claude edge | parent closed outside the dashboard with branch deleted; reopened parent | VALID | known limit; reopened test line |

Findings only one validator raised: Codex F5, F7, F8; Claude F1, F4, F12–F25.

## Validation response

Applied: F1–F7, F9–F25. Rejected: F8 (plain grep is an allowed verify command). No owner decision needed: each fix follows the parent plan's decisions (D3, D4, D6, D12) or the repo rules.

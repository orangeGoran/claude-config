# Validation round 2: 20261214-145138-test-workers-shipyard-view

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits (step a): none. The diff `pre-round-1` → `pre-round-2` was read: the step numbers did not move, the pill rule and the remote-only rule agree in Goal, Decisions, step 5, step 7 and Tests (the Claude round-2 report confirms it).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex + Claude (blocking) | Browser test step 1 runs `git init` and `git remote add`; no allow rule | VALID (`.claude/settings.json` allows only read git; `RUN_EXTRA_ALLOW` has none) | The run worktree is the project root; origin by `git remote get-url origin` (allowed); HOME in the gitignored `.plans/auto-runs/` |
| F2 | Claude (blocking) | The Browser test offer has no `args`; plan 1 answers 400 | VALID (plan 1 Contracts, the offer body) | Full offer body with `"args":[]` |
| F3 | Codex (blocking) | Pill `workers 4/6` while `pc` is live → `4/12`; the first poll blocks 50 s | VALID | Both polls in the background; `4/12` with both live, `4/6` after the free worker is off |
| F4 | Codex (blocking) | Settings with no `workers.json` is said to look as before, but the card shows the start hint | VALID | The comparison now names the card with the start hint |
| F5 | Codex | The outer catch of `server.mjs` answers `String(e)` | VALID (`server.mjs` request handler) | Step 3: own `try`/`catch` with the fixed text and `redact()`; the test checks no path in the answer |
| F6 | Claude | 10 s confirm and 30 s beat limits in a hand-driven test; `not seen` after 60 s | VALID | Step 6 "at once"; step 7 a beat and a poll before each screenshot, retry with the next id |
| F7 | Claude | Wrong reason for the `4243-1-1` 204 | VALID | Reason reworded (off skip, and 2 free cores < min(4, 6)) |
| F8 | Claude | `3 s ago` vs `3 s` | VALID | Step 5 and the test use `3 s ago` |
| F9 | Claude | `withRemote()` with a local run of `project: null` gives two rows | VALID | The project is compared only when both are not null; test |
| F10 | Claude | The consumer grep matches the other plan-1 paths | VALID | The grep uses the exact quoted path |
| F11 | Claude | The plan-1 routes test may change with the answer shape | VALID | Breaking changes line |
| F12 | Claude | `workers-view.js` must export only functions | VALID | Step 5 line |
| F13 | Codex | The coordinator code is not on main | RAISED BEFORE (round 1, F16) | No change |

Only Codex found F3, F4, F5. Only Claude found F2, F6–F12.

## Validation response

All blocking findings (F1–F4) are VALID and fixed in the plan. No finding needs an owner decision.

## Final edits check

- `diff -u pre-round-2 <plan>` read hunk by hunk. The step numbers did not move; Goal, Decisions, Contracts and Tests still agree with step 5 and step 7.
- One problem found and fixed: the first rewrite of the Browser test said "no live poll of `<w>`" for the `4243-1-1` offer, but step 7 polls `<w>` again before each screenshot. Fix (Browser test, What to compare): the 204 reason is now the off skip plus the 2 free cores of `<w>`, which holds with or without a live poll of `<w>`.
- Unresolved: none.

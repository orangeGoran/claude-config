# Validation round 4 — 20261209-104406-lessons-from-run-signals.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (no blocking finding) — `.plans/.validations/20261209-104406-lessons-from-run-signals-validation-claude-4.md`
- Codex (validate-plan): ON — NEEDS REWORK — `.plans/.validations/20261209-104406-lessons-from-run-signals-validation-codex-4.md`
- Regressions from step a (round 3 edits): Claude found that four round 3 fixes did not reach every section (J1–J3 below; the Contracts `last`, the Context `needsYou` sentence, the doc sentences). Fixed in this round.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| J1 | Claude (should fix, REGRESSION) | Contracts says `last` is always an ISO time; Step 10 allows `null` | VALID | plan Contracts vs Step 10 | Contracts: `null` allowed, sorts after every date |
| J2 | Claude (should fix, REGRESSION) | Context says a missing report or Timeline gives `null`; Step 4 keeps the previous part | VALID | plan Context vs Step 4 | Context reworded |
| J3 | Claude (should fix, REGRESSION) | Two `docs/plans-dashboard.md` sentences go stale ("a few ticks", "keeps its `v: 1` line") | VALID | `docs/plans-dashboard.md` line 917 | Step 12 names both |
| J4 | Claude (should fix) | `refusedShape()` throws on `tool_input: null`; `syncLedger()` then never writes the run's line | VALID | `insights.mjs` `syncLedger()` catch (617–620) | Step 1: never throws, every field guarded; tests |
| J5 | Claude (should fix) | The 4-word cap of `stoppedKey()` is not tested | VALID | plan Tests | New test status with 6 plain words |
| J6 | Claude (should fix) | Exit 2 deviates from `insights.mjs` (exit 1) with no reason | VALID | `insights.mjs` `main()` | Deviation with reason: `suite-mark.mjs` and `run-report.mjs` use exit 2 for a usage error (checked with grep) |
| J7 | Claude (should fix) | "The run log is empty" with `--since` on a full run log | VALID | — | Step 10: separate `no run since` and `No signal is in N or more runs` texts; tests |
| J8 | Claude (should fix) | A trailing line end counts as compound | VALID | — | Step 1: trim first |
| J9 | Claude (should fix) | "Any other tool" keeps its name with no form check | VALID | — | Step 1: `/^[\w.-]+$/` else `(tool)`; tests |
| J10 | Claude (edge) | `needs you:` with no title colon; count text when `--limit` does not cut; `.claude/` relative and absolute | VALID | — | Steps 1, 3, 10; tests |
| J11 | Codex (blocking) | Credentials can still match accepted forms: `npm sk-test-0000` (sub-command regex), `tool --hunter2-test` (long flag), kinds and stopped words are free | VALID | plan Step 1, Step 3 | Sub-commands only from the fixed `SUBCOMMANDS` list per tool, else `(sub-command)`; every long flag `--(flag)`; command name refuses 4+ digit runs and token prefixes; `needs you:` kinds only from `POLICY_KINDS` (read from the decision-policy template, the contract); the stopped key is not stored (built from the `status` the line already holds); tests for each form |
| J12 | Codex (concern) | Per-turn semantics of `permission_denials` not verified | PARTIALLY VALID | Verified in planning on two logs (round 1 F19); the count is right either way because an id counts once per log | Context states both |
| J13 | Codex (concern) | Keep the owner-by-hand `bootstrap.json` entry visible in the run report | VALID (already planned) | plan Step 12 says the run report lists it under Open items | none |

Only Claude found: J1–J10. Only Codex found: J11–J13.

## Validation response

All findings are applied, except J13 (already in the plan) and the part of J12 that is already verified. No finding needs an owner decision.

## Final edits check

`diff -u .plans/.validations/20261209-104406-lessons-from-run-signals-pre-round-4.md .plans/20261209-104406-lessons-from-run-signals.md`, read hunk by hand:

- Citations: the only new file references are `.claude/scripts/suite-mark.mjs` and `.claude/scripts/run-report.mjs` (exit 2 for a usage error; checked with grep: `run-report.mjs` "A bad call or an error: exit 2", `suite-mark.mjs` "exit 2: usage") and the decision-policy template path (exists; 13 kinds in its first column, checked with grep). A first draft cited `.claude/scripts/plan-size.mjs`, which does not exist yet: fixed in this round (Reference implementation, Deviations).
- Cross-references: Context → "Step 4" (the `runSignals()` step) and "Step 1" (the `SUBCOMMANDS` list) are right; no step was added, removed or renumbered.
- Propagation: `SUBCOMMAND_TOOLS` is gone from every section (grep); the long-flag rule reached the tests (`node --check` → `node --(flag)`, `deploy --token=…` → `deploy --(flag)`); the kind rule reached Context, Step 3 and Tests; `last: null` reached Contracts, Step 10 and Tests; the new texts of `formatLessons()` reached Step 10 and Tests.
- A clumsy test line written in round 3 (a `deploy --token-hunter2-test` sentence that described itself as "not possible") was already replaced in round 3; no trace is left.
- Unresolved problems: none.

Status: round 4 is the last round, it had accepted fixes, and this check ran → READY (round 4 edits self-checked).

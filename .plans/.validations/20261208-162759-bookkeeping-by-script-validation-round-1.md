# Validation round 1 — 20261208-162759-bookkeeping-by-script

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)
- Run stop: the owner asked (plan chat, 2026-12-08) to end this run after round 1, add the measurement notes, and run one new round (`--max-rounds 1`).

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B1 | Part 1 results written only after the commit; the Step 0 recovery after a commit expects them in `## Finish` | VALID | `skill-6-finish/SKILL.md` Step 0 item 4 ("the results are in `## Finish`") | Example 2, Step 4 Part 1 item 6 (results before the commit), items 10/11 (hash after), Step 0 recovery runs `--fixed-hash`; resume tests |
| F2 | Codex B2 | A live box with no match in the new sheet can drop an owner decision | VALID | `skill-6-finish/SKILL.md` Part 4 item 2 ("Keep the owner's ticks and unticks by box text") | Contracts fallback list; Decisions; fallback tests and a drop test |
| F3 | Codex B3, Claude B2 | Exit 0 path loses the no-backend-route Findings lines and the release rule under After merge | VALID | `skill-6-finish/SKILL.md` Part 2 items 2 and 5, Part 4 item 3 | Contracts (Findings, After merge rules); Step 4 Part 4 item 3 text; tests |
| F4 | Codex B4 | `Checks:` line not recalculated after `--row` and a new sheet | VALID | `skill-5-ship/SKILL.md` Step 5, the `Checks:` rule | Contracts Checks rule; Decisions; tests |
| F5 | Claude B1 | `--out`/`--report` accept any path while the allow rule is in the shared list | VALID | `render.mjs` deny list of protected paths (`Edit(...)`, `Write(...)` only) | Contracts path rule; Decisions; path tests |
| F6 | Claude SF | Other asserted finish sentences (unit-suite test, sheet test) not listed | VALID | `test/bootstrap-project.test.mjs` "one full unit-suite run per pipeline run" and the sheet test | Breaking changes lists every asserted sentence; Context says this plan does not edit that file |
| F7 | Claude SF | Module-off check "no rendered file names `run-report.mjs pr-body`" fails on the script itself | VALID | the script is a core file | Test narrowed to rendered skills |
| F8 | Claude SF | `--row` exact first cell with backticks; `=` split | VALID | real Verification rows hold backticked commands | `--row '<check>|<result>'`, backticks removed, prefix match, two matches → exit 2 |
| F9 | Claude SF | Missing defects block added "before Checks:" but item 7.5.6 says "at the end" | VALID | `skill-auto-pipeline/SKILL.md` item 7.5.6 | At the end of the body |
| F10 | Claude SF | `edit --changed` records files that never ship | VALID | `skill-5-ship` Rules list | Excludes `.env*`, `.claude/settings.local.json`, `.plans/**`; test |
| F11 | Claude SF | Part 1 item 8 and Part 3 item 6 not covered | VALID | `skill-6-finish/SKILL.md` | Step 4 bullets |
| F12 | Claude SF | `templates/core/AGENTS.md.tmpl` standard-rows sentence not updated | VALID | `AGENTS.md.tmpl` Commands paragraph | Affected files, Step 5a, render test |
| F13 | Claude SF | `references/contracts.md` run report section lacks the new lines | VALID | `contracts.md` run report bullets | Affected files, Step 5a |
| F14 | Claude SF | How to verify uses `npm test`, not the "Test (full)" row | VALID | AGENTS.md Commands | `node .claude/scripts/check-slot.mjs full` |
| F15 | Codex SF | `gh pr view` path untested | VALID | — | Fake `gh` on `PATH` test; Harness constraints |
| F16 | Codex SF | Concurrent writers | PARTIALLY VALID | the Edit tool has the same limit today | Decision: one writer at a time, stated |
| F17 | Claude edge | option value starting with `-`, `q1` vs `q10`, idempotent resume, empty live body | VALID | — | Contracts sentences and tests |
| F18 | Claude edge | owner tick between the body read and `gh pr edit` | INVALID (no change) | today's limit, AGENTS.md follow-up rule already asks the owner to check | none |

Found by one validator only: F1, F2, F4, F15, F16 (Codex); F5–F14, F17 (Claude). Both: F3.

## Validation response

All blocking findings (F1–F5) are VALID and fixed in the plan. Should-fix items F6–F17 applied; F18 rejected (existing limit, no new risk).

## Final edits check

Run after the owner notes; see the round 2 log for the diff check of these edits.

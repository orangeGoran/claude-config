# Validation round 1 — 20261213-002653-bootstrap-suggest-values

- Claude: ON (`-validation-claude-1.md`, NEEDS REWORK)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round)

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | `render.mjs . --gaps` in How to verify has no allow rule | both | VALID (`.claude/settings.json` has no render.mjs rule) | removed; the CLI tests cover it |
| F2 | Restart rule wrong: dashboard imports render.mjs | Claude | VALID (`apps/dashboard/features/fleet/routes.mjs:8`, `watcher-helpers.mjs:19`) | Hard rules: restart under Open items; findGaps never runs at import or in --status |
| F3 | Worker limits in config files ignored | Claude | VALID (`checklist.md:81` "leave it out when the project limits its workers itself") | step 1/3: config files and words per runner; tests |
| F4 | Unit paths drop folders that match e2ePaths / risky exclusions | both | VALID (`bootstrap.example.json` e2ePaths `^test/`; `checklist.md:84`) | step 5 conservative: no e2ePaths exclusion, only Markdown-only folders + .plans/changelog.d/.github; `excluded` shown in the report; tests |
| F5 | pretest/posttest skipped by a direct runner call | Codex (Claude should-fix) | VALID | step 3 reason; test |
| F6 | Shards need the command: order/atomic | both | VALID (`render.mjs:211`) | `needs` field; --take refuses shards without the command in the same call; workers-mark-without-shard case |
| F7 | Decline idempotent vs "not a gap" | Codex | VALID | --decline accepts any SUGGEST_FIELDS key, a repeat is a no-op |
| F8 | --take result handling (mergeByHand/config/rehash), order, rollback | both | VALID (`unattended.md` --set rule) | step 13b/13c |
| F9 | Fresh setup: --gaps before a valid answers file; firstPlanTs | both | VALID (`render.mjs` main lenient + firstPlanTs) | step 10 lenient, return before firstPlanTs; step 13a after the answers check; tests |
| F10 | Proof misses testScoped; unreadable count | both | VALID | step 13c |
| F11 | Quotes or $ in the script | Claude | VALID (`render.mjs:188`) | step 3 reason; test |
| F12 | repoFacts failures (maxBuffer, invalid package.json) | Claude + Codex edge case | VALID | step 2 never throws, maxBuffer 64 MB, factsError; tests |
| F13 | writeValues signature mismatch; JSON head key | Claude | VALID | Mirror and step 8 aligned (`head`) |
| F14 | Fixture details (git add, delete example values, exec from lockfile) | Claude | VALID | Unit tests intro, step 4 |
| F15 | --json consumers include tests | Codex | VALID | Contracts and Breaking changes |
| F16 | Example: 4 parts of 3 cores do not fit in 10 | Codex | VALID (`needOf()`) | Goal example step 5 |
| F17 | Changelog validator missing from verify | Codex | VALID (`changelog.d/AGENTS.md`) | step 16 and How to verify |
| F18 | Folder names need regex escaping | Codex | VALID | step 5; test `a+b` |
| F19 | Recomputed suggestion differs from approved | Codex | VALID | --take prints values; step 13b compares |
| F20 | Nits: big-file reason wording; checklist reply line 198; removed SUGGEST_FIELDS key breaks old files; --take + --set; second --take | Claude | VALID | Deviations reworded; step 12c both lines; checkParams only checks a list, findGaps ignores unknown; one write mode per call; second --take documented |

## Validation response

All 7 Codex blocking and 4 Claude blocking findings are valid and fixed in the plan; every should-fix and nit is applied. No finding needed an owner decision: each fix follows the parent plan's decisions (conservative, save after OK).

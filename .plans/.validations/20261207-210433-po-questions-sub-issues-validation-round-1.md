# Validation round 1 — 20261207-210433-po-questions-sub-issues

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: none (first round)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | Part 2 acts only on items with `action: open`; release coupling has none, so D1/D2 are dead | VALID (skill-6-finish template Part 2 opening line; decision-policy.md release coupling row) | D1: the new item takes every ticked release-coupling item; policy row action updated; decision-policy.md in Affected files and step 7 |
| C2 | Claude (blocking) | Title in double quotes is not shell-safe | VALID (skill-auto-pipeline item 7.5 "Create" rule) | D3 and step 7: single quotes, strip `'` `"` backticks `$` `\` |
| C3 / X3 | Claude + Codex (blocking) | `node --check` and `node -e` have no allow rule | VALID (`.claude/settings.json` allows `node --test*`, not `node --check`) | Steps 1, 3, 4 and How to verify use `node --test` |
| X4 | Codex (blocking) | changelog-validate not run | VALID (`changelog.d/AGENTS.md`) | Step 10 and How to verify |
| X1 | Codex (blocking) | Fallback comment after an ambiguous failure can duplicate the question | VALID | D5: fallback only on `unknown flag: --parent`; any other failure runs the D4 search first |
| X2 | Codex (blocking) | A marked member reply can become the sub-issue's question when the body is ineligible | VALID (`ticketQuestions()` accepts any member marker comment) | D7 and step 1: body checked first; item id must equal the body marker id; unit test |
| C4 | Claude | Reply cache can hide an edited answer / a lagging list | VALID | D9 and step 4: reuse only with `replies.length === comments` and age < `QUESTION_REPLY_MS` |
| C5 | Claude | Test race: comments file after subs file | VALID | Step 5 note |
| C6 | Claude | Same id in two sub-issues gives two events | VALID | D11, step 1, unit test |
| C7 | Claude | "(for example 1A)" misleads on q2 | VALID | D7, step 7: `<n>A` |
| C8 | Claude | Full-item deepEqual breaks; doc comment | VALID | Steps 1 and 2 |
| C9 / X-nb1 | Claude + Codex | "PO comment" text left in templates and AGENTS.md; sheet edit vs parent line 105 | VALID | Affected files + step 7: skill-6-finish description/output, decision-policy, AGENTS.md.tmpl, root AGENTS.md, contracts.md row 24; reason for the sheet label edit |
| C10 | Claude | Missing tests | VALID | Four watcher cases added |
| C11 | Claude | Sub-issue in another repo reads comments from the wrong repo | VALID | `SUB_JQ` `repo` from `repository_url`; step 4 |
| C12 | Claude | 404 on sub_issues stops 4a reads | VALID | D9 and step 3: 404 = empty list; watcher test |
| C13 | Claude | `failed (sub-issue not linked: <url>)` never retried | VALID (on purpose) | D4 says so |
| C14 | Claude | Goal example uses `--repo` for `#31` | VALID | Goal step 2 |
| X-nb2 | Codex | Keep the real GitHub check and record its result | VALID | Harness constraints |

Found only by Claude: C1, C2, C4 to C14. Found only by Codex: X1, X2, X4. Both: C3/X3, C9.

## Validation response

All findings accepted; no owner decision needed. 6 blocking findings fixed in the plan.

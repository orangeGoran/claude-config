# Validation round 3: 20261130-140002-follow-up-turns-end-clean

- Claude: ON (APPROVE WITH CHANGES), report `-validation-claude-3.md`
- Codex: ON (NEEDS REWORK), report `-validation-codex-3.md`
- Regressions from round 2: 1 (Claude): the tests checked texts that hands-off plans 1 and 2 replace, so the second plan to merge would get a red `npm test`. Fixed this round.

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| 1 | Tests assert texts that hands-off plans 1/2 replace (cross-plan red test) | Claude | VALID (regression) | Tests check only this plan's texts, `--body-file <file>`, "This rule overrides" and the `**Keep the owner's ticks:**` prefix; Context: merge order and "keep the other plan's replacement text" |
| 2 | Existing rule commits and pushes before the new browser-test step | Codex | VALID | "and `git push`, in the order of the steps below"; order in Decisions; test |
| 3 | pr-feedback keep-bullet does not override the remove rule | Codex | VALID | The new bullet says "Exception to the remove rule above", works with today's and plan 1's text |
| 4 | Evidence when the browser test cannot run | Codex | VALID | Post nothing; "no evidence" on the Open line |
| 5 | Retry by SHA can match an unrelated comment | Codex | VALID | Marker `<!-- follow-up-evidence plan=<slug> sha=<short sha> ticket=<n> -->`; only missing tickets are posted |
| 6 | Answer-only turn may skip the state check | Claude, Codex | VALID | Intro names exactly what it skips and that it still runs the state check; state check its own sub-bullet; failure "nothing changed" |
| 7 | skill-3-test Step 2.5 scope in a chat (plan section, siblings, ticket row) | Claude | VALID | Items 1 to 6 on the changed screens, also when the section is `None`, plan in `.plans/done/`, ticket row answered by the follow-up's ticket step |
| 8 | Tick step before the live read | Claude | VALID | Body-read sub-bullet first, then "In that edit, tick …" |
| 9 | Meaning of "before" | Claude | VALID | Decisions: before = old code on the app link (base), as skill-5-ship Step 4 |
| 10 | Concurrent body edit not fully closed | Codex | VALID | Read again after the edit; restore a lost tick and say so |
| 11 | A browser-test finding of the turn | Codex | VALID | One clear fix inside the change → fix before the commit; else Open line |
| 12 | Parent entry file list misses pr-feedback and the partial | Claude | VALID | Context line |
| 13 | Plan 140001's reason text for the `evidence` setting | Claude | VALID, other plan | Reported to the caller; not edited here |
| 14 | Render tests cannot prove chat behaviour | Codex | VALID (already stated) | Harness constraints keep it |

## Validation response

All findings applied, except 13 (another plan's file).

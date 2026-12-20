# Validation round 2: 20261220-103525-every-sprint-on-its-branch

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions of round 1 edits: the fresh check of round 1 (X1) was incomplete (a failed branch fetch could leave an old ref; the race path after a refused push skipped the check). Fixed this round (X1/C1 below).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex + Claude | The fresh check skips the race path and reads a stale ref when the branch fetch fails | VALID (REGRESSION of round 1 X1) | Step 4: both exists paths, fetch must be ok, `gitRaw` named. Tests added. |
| X2 | Codex | Confirm can succeed with no event when no dashboard holds the watcher lock | INVALID | Today's rule (D8: only the watcher's dashboard writes events) does not change; the branches are made at Confirm, so the conductor has no first step that needs the event. Step 7 now says so. |
| X3 | Codex | The catch logs the redacted error text; the rule asks fixed texts for git work | VALID | Step 7: fixed log line; test with a fake secret. |
| X4 | Codex | No time check after the git work | VALID | Step 7: deadline and checkpoints checked again before the write. Test added. |
| X5 | Codex | Tests only in feature folders; the root rule asks apps/<app>/test/ | INVALID | `package.json` `test` runs `apps/dashboard/features/*/*.test.mjs`; `apps/dashboard/AGENTS.md` puts a feature's tests in its folder. |
| X6 | Codex | Browser test lacks the own-dashboard check before writes | VALID | Browser test data line. |
| X7 | Codex | Docs status paragraph says only the Status line changes | VALID | Step 18. |
| X8 | Codex | sprints.test.mjs engines assert expects Kind long | VALID | Tests. |
| C1 | Claude | Docs step misses the sprint merge and merge-back paragraphs with the old refusal texts and the end event kind | VALID | Step 18. |
| C2 | Claude | Step 4 does not name gitRaw; goodGit gives code 2 for every gitRaw call | VALID | Step 4 names gitRaw; the tests override merge-base. |
| C3 | Claude | redact and writeIfUnchanged imports are not named for the new module | VALID | Step 6. Plus the built-ins import test. |
| C4 | Claude | world() origin and github options clash | VALID | Step 17: both together throw. |
| C5 | Claude | About a dozen more test asserts break (typo tests, PR body line, dash ledger demo line, page attribute and sentence, weak negative asserts, watcher-sprints s1 loop, second is-short assert) | VALID | Tests section lists each. |
| C6 | Claude | Page harness must cut out openSprintConfirm | VALID | Tests. |
| C7 | Claude | The Esc guard on the shared #boarddlg can stay and block the other forms | VALID | Step 15: AbortController signal; test. |
| C8 | Claude | Parent child list and 3d-2 line | PARTIALLY VALID | Step 19 adds a 3d-4 item; the 3d-2 item keeps its text (a built plan). |
| C9 | Claude | Edge: daily sprint merge after an e2e Confirm can break an exact notification count | VALID | e2e test line: count only the checkpoint notes. |
| C10 | Claude | Edge: e2e plans with Base main are held after Confirm | VALID | Step 17: sprint plans in an origin world use Base sprint/<name>. |

Only Codex found X2 to X8. Only Claude found C1 to C10.

## Validation response

Valid findings applied to the plan. Rejected: X2 (existing event rule, no new effect), X5 (feature tests run in `npm test`). No owner decision. Lane: `full (R1 size: 24 files, limit 4)`.

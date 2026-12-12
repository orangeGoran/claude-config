# Validation round 4: 20261207-212429-quota-guard.md

- Run: 2026-12-12, round k=2 of 2 (`--max-rounds 2`).
- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issue (`-validation-claude-4.md`)
- Codex (validate-plan): ON — no blocking issue (`-validation-codex-4.md`)

## Step a: check of the round 3 edits

- REGRESSION R1 (citation): step 9 said the notify test waits "with `until()`", but `features/watcher/routes-watcher-notify.test.mjs` has no `until()` helper. Fixed before the validators ran (a short poll loop); the snapshot `-pre-round-4.md` was taken again after the fix, so the validators read the fixed text.
- Cross-references: steps 7, 11, 12a, 14, 19 are cited correctly; no step was renumbered (12a is new and cited by name).
- Propagation: `apiAt` reached D2, D2b, Contracts, Affected files, steps 6–8, Tests, docs step 23. `watcher-quota.test.mjs` reached D11, Hard rules, Affected files, step 21, Tests, How to verify.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude S1 | `test/budget-card.test.mjs` asserts the end of `settingsDirty` (:97) and the save order (:92) | VALID | Step 19 places `gateQuota !== gateQuotaSaved` after `gateMax !== gateSaved`; Breaking changes; Affected files; How to verify |
| F2 | Claude S2 | `wc -l` has no allow rule | VALID | `grep -c ""` in step 12 |
| F3 | Claude S3 | step 12a does not name the key list at `routes-launch.test.mjs:220` | VALID | Named in step 12a |
| F4 | Claude S4 | fleet calls `ctx.launchNow().quotaHoldNow()` with no fallback | VALID | Step 16 uses the `routes/usage.mjs` fallback |
| F5 | Claude S5 | `watcher-quota.test.mjs` must not import from `features/launch/`; `watcher-helpers.mjs` is at 790 lines | VALID | Step 21 |
| F6 | Claude minor | test for raising `quotaPct` during a hold | VALID | New e2e bullet |
| F7 | Claude minor | page unit test for the `⏸` chip | REJECTED (scope) | No test reads `#hdusage` today; the browser test checks the chip. Not a blocking gap |
| F8 | Codex S1 | future timestamps pass the age checks | VALID | Steps 2 and 8: `at > now + 60000` is no valid reading; unit test |
| F9 | Codex S2 | real account switch cannot be checked read-only | NOTED | Covered by the Browser test and the fake API tests; a live switch is a manual check after merge |

Only Claude found F1–F7. Only Codex found F8–F9.

## Validation response

No blocking finding in this round (no accepted fix in the sense of step d). The non-blocking fixes F1–F6 and F8 are applied. F7 rejected (scope). F9 noted. Owner decisions: none.

## Final edits check

Diff `-pre-round-4.md` → plan read hunk by hunk: each hunk does what its finding asked. Citations re-opened: `budget-card.test.mjs:92,97`, `routes-launch.test.mjs:220`, `panel.js:219,335-338`. The raise-limit test walks through D2 correctly (94 % < 95 % → gate null, saved `seven_day`, fresh reading below the limit → `quota-open`). Fixes made in this check: none. Unresolved problems: none.

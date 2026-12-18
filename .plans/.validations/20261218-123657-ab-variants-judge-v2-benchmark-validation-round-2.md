# Validation round 2: 20261218-123657-ab-variants-judge-v2-benchmark.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES, 3 blocking, 10 should-fix, 3 edge cases (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK, 7 blocking, 2 should-fix, 5 edge cases (`-validation-codex-2.md`)
- Regressions from the round 1 edits: 3 (C2-B1 review copies restore the agent config; C2-B2 the leak tree excludes the review files; X2-B6 the `.try` accounting conflicted with the removal of failed folders). All 3 fixed in this round.
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C2-B1 / X2-B4 | Claude, Codex | Review and recheck copies made by `makeResultCopy()` get `CLAUDE.md` and the `.claude/settings.json` hooks back (`judge.mjs:78-79`) — REGRESSION of round 1 | VALID | `restoreConfig` option (false for model sessions, true for test copies); tests (steps 2, 3, 11, 15, 16) |
| C2-B2 | Claude | Leak tree = copy, but `plan.md` and `change.patch` sit one folder up: false leak — REGRESSION | VALID | The stage folder is the cwd, `tree` and `ownDir`; the copy is `code/`; test (steps 11, 15, 16) |
| C2-B3 | Claude | `--permission-prompts none` may not exist | INVALID | `claude --help` (run in this session, 2026-12-18) lists `--permission-prompts <target>` with the choices `host` and `none`; the plan now cites it |
| X2-B1 | Codex | `makeResultCopy()` for A fails: A has no run tree (`side-a.mjs:387`) | VALID | A uses the merge control copy for its hidden result and the base and merge commits for its folder; test (steps 18, 19) |
| X2-B2 / C2-S3 | Codex, Claude | Fix tree has no `gitCmdFiles()` before `commitResult()` (`sandbox.mjs:400-434`) | VALID | Kept before the session, passed to `commitResult()`; test (steps 14, 16) |
| X2-B3 | Codex | `runSession()` does not stop processes left after a normal exit (`side-b.mjs:218-227` does) | VALID | Cleanup after a normal exit, with the note; test (steps 1, 4); Breaking changes line |
| X2-B5 | Codex | Control applied only to failing files; TAP text not parsed before `applyControl()` (`judge.mjs:128,274`) | VALID | Parse every item, pair every runnable file with its control, unjudged control → unjudged also when passing; test (steps 18, 19) |
| X2-B6 | Codex | Removing failed folders loses the lost-try tokens — REGRESSION | VALID | Rename to `.try-<k>`, report reads them; test (step 16) |
| X2-B7 | Codex | Success rule lets a variant pass with worse hidden results than A; no regression comparison | VALID | New rate ≥ A − 0.05 and ≥ 0.9; existing rate ≥ A; reason for the tolerance written; tests (step 21) |
| X2-S1 | Codex | dualAnswer with no pairs or no added value | VALID | `not decided` under 3 tickets, `not needed` with no added value; tests |
| X2-S2 | Codex | Keep the smoke check as a prerequisite | VALID (already) | Runbook line 3 stops the run on a failure |
| C2-S1 | Claude | Judge v2 Codex has no `-m` and effort | VALID | Same model and effort values |
| C2-S2 | Claude | `authLinkOk()` only after impl and fix | VALID | After every Codex session |
| C2-S4 | Claude | Status line has no Codex tokens | VALID | Claude and Codex tokens on the new lines (step 22) |
| C2-S5 | Claude | `removeBelow()` is private (`judge.mjs:386`) | VALID | Export; Breaking changes |
| C2-S6 | Claude | `report --exp 2` alone is refused today (`ab.mjs:165`) | VALID | Exactly one of the 3 options (step 22) |
| C2-S7 | Claude | Wall time 6-9 h; file count 29 | PARTIALLY VALID | Wall time changed to 6 to 9 hours; the file count stays 28 (measured by `lane-check.mjs plan`) |
| C2-S8 | Claude | Row name differs from the parent's | VALID | The row names the parent's term and its definition |
| C2-S9 | Claude | Hidden-new 0 rule worded two ways | VALID | One wording in the decision; step 21 follows it |
| C2-S10 | Claude | Step 15 too long | VALID | Split into 15 and 15a |
| C2-E1 | Claude | Parallel fixes of one snapshot both fail on a snapshot change | VALID | Named in the fork decision (cannot attribute; both fail) |
| C2-E2 | Claude | Codex impl with an empty diff | VALID | Kept `done` with the note `empty diff` |
| C2-E3 | Claude | `splitHidden()` reads TAP only | VALID | Named in the hidden-test decision |
| X2-E* | Codex | Edge cases of the blocking items | VALID | Covered by the fixes above |

Only Claude found: C2-B1 (also Codex), C2-B2, the status and option items. Only Codex found: X2-B1, X2-B3, X2-B5, X2-B6, X2-B7.

## Final edits check

- Read every hunk of `diff -u` of the round 2 snapshot against the plan.
- Citations: `judge.mjs:78-79` (config restore), `judge.mjs:386` (`removeBelow`), `ab.mjs:165` (report options), `side-b.mjs:218-227` (group cleanup) were opened in this session; the plan cites by symbol.
- Cross-references: the owner question names steps 10, 11, 14, 15, 17 and 18 (all still use `makeCodexHome()` or `authLinkOk()`); the Tests section names steps 3, 4, 7, 9, 12, 16, 19, 21 and 23; the runbook names step 24. The new step 15a is not referenced elsewhere.
- Propagation: `restoreConfig` is in the review decision, Reference implementation (signature), Breaking changes, steps 2, 3, 11, 15 and 16; the stage folder layout is in the review decision, the leak needle decision, steps 11, 15 and 16; the success rule change is in the decision and step 21.
- Fixes made in this check: Breaking changes got the `removeBelow()` export and the `runCodex()` cleanup line.
- Unresolved: none.

## Validation response

```text
Round 2 applied: review and recheck copies keep the agent config stripped; the stage folder is the session folder and the leak tree; A judged from the merge control and the main checkout commits; gitCmdFiles before the fix commit; session cleanup after a normal exit; every hidden file paired with its control; failed tries kept as .try folders; success rule compares new and existing hidden rates with A; dual answer has not decided and not needed cases. Rejected: --permission-prompts does not exist (claude --help lists it).
```

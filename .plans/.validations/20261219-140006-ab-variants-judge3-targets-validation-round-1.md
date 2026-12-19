# Validation round 1: 20261219-140006-ab-variants-judge3-targets.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (1 blocking, 13 non-blocking)
- Codex (validate-plan): ON — NEEDS REWORK (6 blocking, 2 non-blocking)
- Regressions: none (first round of the run)

## Findings

| # | By | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | judge3 base or merge copy setup failure has no rule (makeMergeCopy() gives ok: false, judge.mjs makeMergeCopy) | VALID | Setup decision and step 12: exit 1 with `judge3 setup failed: v3/<name> …` before any run or triage; signal exit code; test |
| F2 | Codex (blocking) | Owner rule "never delete or move" vs the harness's removals of scratch copies and `.try-<k>` renames (variants.mjs retestRun(), moveToTry()) | PARTIALLY VALID | Owner scope question: decision "The harness keeps its own scratch removals" + Questions for the owner (A recommended); plan written for A |
| F3 | Codex (blocking) | Archive copies (makeMergeCopy) have no origin/main, so the merge copy uses the merge's bootstrap.json | VALID | New field `bootstrapFrom` of makeMergeCopy(); judge3 passes ticket.base; test with a merge that changes bootstrap.json |
| F4 | Codex (blocking) + Claude | makeRequirements() has no leak scan and no deny paths | VALID | `others` field, leak scan of codexToolUses(), `leak` in requirements.json marks both suites; test |
| F5 | Codex (blocking) + Claude | Requirements cost on failure/retry and on a second judge3 call | VALID | usage on every outcome, `requirements-tries.json`, cost.json stage rebuilt on every call; test of 3 calls |
| F6 | Codex (blocking) + Claude | An all-skipped Jest/Vitest file is `judged: false` (judge.mjs parseJestJson()) | VALID | All-skipped file judged with `skipped`; docs name the uncollected-file case; tests |
| F7 | Codex (blocking) | parseJestJson() keeps only the first failure line; name check misses later lines | VALID | comments = lines 2 to 21 of the message; Breaking changes note for classify(); tests |
| F8 | Claude | Context says no targets.json and no target sandbox; 10 exist; prepare refuses an existing sandbox (sandbox.mjs prepare()) | VALID | Context fixed (ls at 14:10); runbook skips prepare, run-b and side-a when done |
| F9 | Claude | `.git/info/exclude` lines not anchored | VALID | anchored, escaped lines; test with `gen.txt` and `src/gen.txt` |
| F10 | Claude | Setup in a copy of B's/x's result can fail `setup changed tracked files` | VALID | Named as a known failure in the decision and docs |
| F11 | Claude | engines.test.mjs, judge.test.mjs deepEqual, the removed judge v3 target refusal not listed | VALID | Affected files, Contracts, Breaking changes, step 11 and 12, new decision |
| F12 | Claude | A reused done claude-config writer with no suffix | VALID | Decision: reused with no new check |
| F13 | Claude | Cost ranges C3/C4 and the B 10-ticket range; file count | VALID | Table and 10-ticket numbers recomputed (×1.5 low, ×2 high, ×10); file count 22 |
| F14 | Claude | A signal during a copy setup becomes `retest setup failed` | VALID | Signal ends the chain with its exit code (decision, step 7); test |
| F15 | Claude | Writer prompt lacks the path rule | VALID | Prompt names testPattern and judge rule matches; test |
| F16 | Claude | Fake pnpm modes not listed | VALID | Step 8: `FAKE_PNPM_FAIL_AT`, `FAKE_PNPM_DEBUG` |
| F17 | Claude | Missing test cases | VALID | Added (fix-tree setup failure, x-1 signal, TS forms, suffix length, `--target nope`) |
| F18 | Claude | prepareTargetCopy() "when origin/main has the file" differs from judge() | VALID | Checkout always runs, as today |
| F19 | Claude | Wiring table lacks new imports of variants.mjs | VALID | Rows added |
| F20 | Codex (non-blocking) | Judge v3 names unverified | VALID (already covered) | Step 1 reads the merged code; no change |
| F21 | Codex (non-blocking) | Cost numbers not verified | INVALID | The numbers carry their command; Claude re-measured and confirmed them |

Found by one validator only: F1, F8 to F19 (Claude); F2, F3, F7 (Codex). Both: F4, F5, F6.

## Validation response

Applied: F1, F3 to F19 to the plan. F2 goes to the owner as a question (recommended option A, plan written for it). F20 needs no change; F21 rejected with evidence. Lane after the edits: full (R1 size: 21 files, limit 4).

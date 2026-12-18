# Validation round 1: 20261218-123657-ab-variants-judge-v2-benchmark.md

- Claude (plan-validator): ON — NEEDS REWORK, 5 blocking, 14 should-fix, 8 edge cases (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK, 6 blocking, 1 should-fix, 3 edge cases (`-validation-codex-1.md`)
- Regressions: 0 (first round of the run)
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | Fix tree cloned from the snapshot tree has no `origin/main`; `makeResultCopy()` fails (`judge.mjs:78`, `sandbox.mjs:365`) | VALID | Decision "How a fix pass forks": fix tree by `addRun()` + fetch of the snapshot branch + checkout; new `makeFixTree()` (step 13); real-git test (step 16) |
| C-B2 | Claude | Codex sessions can read `judge/` (hidden tests, round 1 review of the same diff); only impl was leak-scanned | VALID | Leak scan on every stage of both engines, `leak` in every metrics, a leak disqualifies the variant's ticket; needle test with a fake judge file (steps 11, 12, 15, 16, 21) |
| C-B3 / X-B2 | Claude, Codex | A's blind `code/` holds `.plans`, `changelog.d`, `.claude/` config | VALID | Decision "The blind judge folder": BLIND_EXCLUDES + STRIP + CLAUDE.md left out for all 6; confirm quote checked against `git show`; test (step 19) |
| C-B4 | Claude | Claude reviewer/confirm keep `acceptEdits` from `claudeArgs()` (`side-b.mjs:93-96`) | VALID | readonly mode: no acceptEdits, `--permission-mode default --permission-prompts none`, deny Edit/Write/NotebookEdit/Bash; test asserts the deny entries (steps 6, 7) |
| C-B5 | Claude | Snapshot retest runs in the snapshot tree; clean check then fails all fixes | VALID | Every retest on a `makeResultCopy()` copy; snapshot check compares porcelain and HEAD (steps 11, 14, 16) |
| X-B1 | Codex | Judge v2 never writes the merge's hidden files into the result copy (`judge.mjs:83,482`) | VALID | `writeHidden()` of every hidden path before each run; test with a hidden test that the variant also changed (steps 18, 19) |
| X-B3 | Codex | "all 6 variant results" is wrong (5 variants); no minimum counted tickets or missing-data rules | VALID | Success rule: per variant A + that variant, 5 counted tickets (`RULE.minTickets`), missing tokens, empty requirements, unjudged files, zero denominators, leaks; tests (step 21) |
| X-B4 | Codex | Answers are shape-checked only; ids may be missing or repeated | VALID | New decision and `checkCoverage()` for judge, recheck and confirm answers; tests (steps 6, 7, 15, 16, 18, 19) |
| X-B5 / C-S14 | Codex, Claude | The Codex login question is open but the plan implements option A; `dash push` needs no owner questions | PARTIALLY VALID | The question stays (an access question the lead may not decide); the plan now names the only helpers that depend on it, says B or C changes only them, and says the conductor cannot push the plan before the answer. Not removed: the lead rules keep the recommended option written in the plan with the question listed. |
| X-B6 | Codex | No cost estimate shown before the benchmark (parent item 8) | VALID | New section "Cost estimate"; runbook line 0 |
| C-S1 | Claude | Rechecks keyed by variant reuse a stale recheck | VALID | `rechecks/<cN>-<n>-<engine>/` |
| C-S2 | Claude | Summing `turn.completed` may double count; resume includes snapshot total | VALID | Tokens from the rollout `token_count` delta after the session start; `turn.completed` only as fallback; smoke check |
| C-S3 | Claude | Codex stages get no active minutes | VALID | `activeMin` from the rollout (one open span) |
| C-S4 / X-S1 | Claude, Codex | AGENTS.md check through `rollouts()` cannot work; `AGENTS_TEXT` not exported | VALID | `codexLoadedAgents()`; export `AGENTS_TEXT` (steps 6, 8) |
| C-S5 | Claude | Codex review lacks `--json` | VALID | review `args` of `codexArgs()` hold `--json` |
| C-S6 | Claude | `planningOf()` not exported | VALID | export `page`, `planningOf`, `variantTotal`; Breaking changes |
| C-S7 | Claude | Other-run needle matches only `[ab]` | VALID | Wider needle + `ownDir`; metrics.mjs and tests added (steps 8, 9) |
| C-S8 | Claude | Two signatures of runCodex options and makeResultCopy | VALID | One signature in every section |
| C-S9 | Claude | Judge v2 Codex uses the real `~/.codex` | VALID | Fresh `judge/v2/codex-home` |
| C-S10 | Claude | Codex cannot write the test line pool folder | VALID | `writable_roots` with the pool folder; network difference named, smoke check |
| C-S11 | Claude | `writeSideA()` drops `quality2` | VALID | keeps `quality2` (step 8) |
| C-S12 | Claude | Steps 11 and 14 too long | VALID | Split into steps 13-15 and 17-18 |
| C-S13 | Claude | Step 13 isolation test cannot fail | VALID | Needle file in `fakeVariantSandbox()` |
| C-S15 | Claude | Lost tries tokens | VALID | Listed as lost tries in the report |
| E1 | Claude | variants after judge2 | VALID (covered) | The leak scan with the sandbox and `..` needles flags reads of `judge/`; no refusal added |
| E2 | Claude | Non-done stage folder on rerun | VALID | Removed below the sandbox only |
| E3 | Claude | mergeFindings in one list, transitive | VALID | Only across reviewers, not transitive |
| E4 | Claude | splitHidden name in another form | VALID | Counts as new; docs say so |
| E5 | Claude | dualAnswer order | VALID | `always` checked first; tested |
| E6 | Claude | Codex state database keeps the old path | VALID (covered) | Smoke ticket checks; `failed: resume` stops the runbook |
| E7 | Claude | Transcript home paths not rewritten | VALID | Accepted, named in the decision |
| X-E1 | Codex | Newer snapshot after done stages | VALID | `stageReusable()` with `snapshot` and `snapshotCommit` |
| X-E2 | Codex | Load failure or unjudged control counts as pass | VALID | Counted as unjudged; test |
| X-E3 | Codex | Snapshot change by staging or commit | VALID | HEAD check besides porcelain; test |

Only Claude found: C-B1, C-B4, C-B5 and most should-fix items (wiring and measurement detail). Only Codex found: X-B1 (hidden files never written), X-B3 (scoring rule), X-B4 (id coverage), X-B6 (cost estimate).

## Validation response

```text
Round 1 applied: fix tree through addRun(); leak scan on every stage with a wider needle and ownDir; the same exclusions for all 6 blind folders; read-only Claude review, recheck and confirm; retests on copies; hidden files written before each judge run; success rule with complete-data and 5-ticket rules; id coverage checks; cost estimate and runbook line 0; rollout-based Codex tokens and minutes; rechecks keyed by fix run; split long steps. Kept: the owner question on the Codex login link (access), with its dependent helpers named.
```

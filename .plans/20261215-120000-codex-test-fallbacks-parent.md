> **Master plan.** This file holds no implementation steps. Only child plans can run.

# Codex test fallbacks — the Codex Test and Test review steps finish on Codex

## Goal

A pipeline run with the test engine `codex` and the test-review engine `codex` finishes both steps on Codex in most runs. Today most of them fall back to a Claude session that does the whole step again, which costs Claude tokens and time.

## Findings (2026-12-15)

Data: the run reports, the `-codex-test.txt` result blocks and the `.plans/.test-review/*-codex.txt` messages of 11 Codex test steps and 4 Codex test reviews in one bootstrapped project (a TypeScript API with Jest). An outside audit listed nine problems; each one below was checked against the code of this repo and the run files.

| # | Problem | Checked against | Status |
| --- | --- | --- | --- |
| 1 | Codex falls back when the plan has end-to-end tests (34 `- sandbox: <file> — end-to-end` lines in the 11 result blocks). | `templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md`, rule "End-to-end tests and 'Test (end to end)'": "Do not run them. List each end-to-end test file … as `- sandbox: <file> — end-to-end`". The rule dates from the workspace-write sandbox with no network. Since #112 the launcher runs the step with `danger-full-access`, so the reason is gone. | Confirmed. Child 2. |
| 2 | Unit test shards fail with "No tests found" (4 result blocks name it). | `suite-mark.mjs` `isUnitTestPath()` counts every file whose name matches `TEST_FILE_RE` and is not end to end. In the project, `scope full` takes 28 `test/live/*.live-spec.ts` files, 1 `*.test.mjs` file and 1 `.py` file that the Jest unit config (`rootDir: src`, `testRegex: .spec.ts$`) never runs. A shard of only such files exits with "No tests found". The Claude test session uses the same scope, so this also costs Claude runs. | Confirmed. Child 1. |
| 3 | Codex stops before it wrote all planned tests (3 runs: "tests incomplete", "incomplete tests", "incomplete test coverage"). | The result blocks give only the summary line. The cause is not known. | Needs the investigation. Child 4. |
| 4 | After a partial Codex test step, Claude does the whole step again. | `codex-step.mjs` `finish` returns `ok: false` for any `- sandbox:` or `- failed:` line. `auto-pipeline.sh` then starts `--start-at=test --handoff=…` with no word about the tests that Codex already wrote and ran. | Confirmed. Child 3. |
| 5 | The Codex test review falls back in 4 of 4 runs with `Test review: OFF (independent reviewer pass incomplete)`. | `skill-4-verify` "Test review on Codex" runs `codex exec --sandbox workspace-write` with the network off, while the Codex test step runs with full access. The 4 messages give no reason; the Claude review later wrote the report again, so the Codex report is lost. | Cause not known. Child 4. |
| 6 | `scope full` exits with `unknown submodule: contracts` (2 runs). | Fixed in commit 05177f09 and in the project. | Done. |
| 7 | An owner-only AI output check sends the step back (1 run). | Fixed in commit dbe5e7e3 (`- owner gate:` line). | Done. |
| 8 | Base failures and flaky tests send the step back. | Fixed in commit 5769a931 (`codex-step.mjs sort`). | Done. |
| 9 | The Codex steps run with full access. | Issue #220 is open. Child 2 adds end-to-end runs, so the needed rights grow; #220 comes after it. | Open. Child 6. |

## Child plans in order

Each child names this file in its `- **Parent**:` line. Write one child at a time.

1. **Unit test files that the runner finds** — [.plans/20261215-120100-unit-test-discovery.md](20261215-120100-unit-test-discovery.md). A new `pipeline.unitTestFiles` list in `.claude/bootstrap.json` (regular expressions of the test files that the "Test (one file)" row can run). `suite-mark.mjs` counts only those files as unit tests when the list is set. The bootstrap interview finds the value from the runner config. Fixes problem 2 for Claude and Codex.
2. **Codex runs the end-to-end tests** — not written yet. The Codex test skill runs the "Test (end to end)" row through the test line, as the Claude test skill does, and fixes failures in the fix loop. A port or permission error stays a `- sandbox:` line. Fixes problem 1.
3. **Partial fallback** — moved to #383: plan 4 of [.plans/20261218-114812-test-stage-cost-parent.md](20261218-114812-test-stage-cost-parent.md). When the Codex result has `- sandbox:` or `- failed:` lines next to passed work, the launcher gives the Claude test session the Codex result block, and Claude runs only the open items. Fixes problem 4.
4. **Read-only investigation of the stops** — not written yet. Read the Codex session logs of the 3 "tests incomplete" runs and the 4 test reviews that said OFF. Find why each stopped (time limit, sandbox, context, skill text). Keep the Codex test-review message and report before the Claude review writes the report again. Writes the findings into this file.
5. **Fixes from the investigation** — not written yet. One child per cause that child 4 finds (problems 3 and 5).
6. **Smallest Codex sandbox** — not written yet. Issue #220, after child 2, with the end-to-end needs on the list.

## Owner decisions

- **Owner (2026-12-18), child 3:** after a Codex test fallback, Claude repeats only the open part and trusts the passed Codex runs; it runs the scoped gate again only when it changes another file. Built in [.plans/20261218-140958-test-stage-base-failures-partial-fallback.md](20261218-140958-test-stage-base-failures-partial-fallback.md).

## Open decisions

- None.

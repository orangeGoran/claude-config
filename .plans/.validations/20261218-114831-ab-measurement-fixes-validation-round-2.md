# Validation round 2 — .plans/20261218-114831-ab-measurement-fixes.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: OFF — `codex exec` exit 1 again: 400 `model_not_found` for the configured model `gpt-6.3-astra` with a ChatGPT login. Failed 2 rounds in a row: OFF for the rest of the run.
- Regressions from round 1 (step a: citations, cross-references, propagation): none found. The round 2 validator found one leftover of a round 1 edit (F6 below: `split.plan.sessions` still named `file` in one decision); it is counted as a finding, not as a regression of a wrong edit.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Planning is added to a B run with no plan (#311 `b-1`, ticket text) | VALID | `report.mjs` `ticketTable()` builds a `text` column from `bText`; `ticketRow()` picks `bText` from runs with no `plan` | Decision "…every side that started from the plan"; step 12 `variantTotal()` adds planning only when `m.plan` is set; step 13 test |
| F2 | Claude (blocking) | A Codex rollout as points only: a long command with 2 lines still counts as a pause | VALID | `fakeRollout()` in `apps/ab-test/test/ab-helpers.mjs` writes few lines; the 10 min cap cuts the gap | Decision: each run rollout is an open span (first to last line), same for planning windows; step 8; step 9 test with 2 lines 40 min apart |
| F3 | Claude (blocking) | Step 8 shrank the `rollouts()` range of the test-time split without saying so; the fixture rollout at +600 s would fall out | VALID | `sideAMetrics()` → `rollouts({ …, from: runStart, to: logMtimeMs, slackMs: RUN_SLACK_MS })` | Step 8 keeps `to: logMtimeMs`; the activity uses the same rollouts; step 9 keeps the `runSec` and `calls` asserts |
| F4 | Claude | The status regex in `ab-command.test.mjs` breaks with the new status text | VALID | `/^9001 {2}b 1 {2}done {2}wall .* tokens 460 …/m` | Step 11 and Breaking changes name it |
| F5 | Claude | What happens to `findPlanSession()` | VALID | Imported and tested in `apps/ab-test/test/side-a.test.mjs` | Decision and Breaking changes: it stays, `planSessions()` uses it |
| F6 | Claude | The `sessions` decision says `file`, the rest says `sessionId` | VALID | Decision "`activeMin` is a new top-level key …" | Fixed to `{ sessionId, from, to, notes }` |
| F7 | Claude | The targets summary `costB` has no planning | VALID | `summaryOf()` sums `r.b?.claude?.cost` | Decision and step 12 |
| F8 | Claude | The Minutes row compares A with its planning against B without it | VALID | A's `activeMin` = run + plan | Decision and step 12: variant minutes = flow + planning for plan runs |
| F9 | Claude | The new `planning not measured` reason overlaps the existing check | VALID | `missingParts()` checks `finite(a.split?.plan?.claude?.total)` (`A Claude total not measured`) | Step 12 adds no new reason; Tests line changed |
| F10 | Claude | `rescan` uses today's worktrees, so a hit on a gone worktree is lost | VALID | `otherWorktrees(repo)` lists the worktrees of now | New key `leakBefore` (rescan keeps the old result); decision, Contracts, steps 5, 10, 12, 14 |
| F11 | Claude | No exit code for `rescan --n` with no log or no metrics | VALID | — | Decision and step 10: exit 2; step 11 test |
| F12 | Claude | `docs/roadmap.md` and `changelog.d/` are outside the owner's literal scope | VALID | Owner: "only apps/ab-test/, its docs and tests"; `AGENTS.md` Plans and the Changelog Gate need them | New decision "Scope exceptions named" |
| F13 | Claude | The header says 13 files but Affected files has 14 | INVALID | The lane line is the output of `node .claude/scripts/lane-check.mjs plan …` (`full (R1 size: 13 files, limit 4)` after this round); the skill says to write its output, never a hand count | None |
| F14 | Claude (edge) | A tool result after a resume would make the whole pause count | VALID | Claude Code `--resume` writes a new `system` `init` line | Decision and step 1: a span is cut at the next `init` line; Unit test |
| F15 | Claude (edge) | `--file=../../x` is not split | VALID | — | Decision and step 3: split at `=`; step 4 hit case |
| F16 | Claude (edge) | A `grep`/`rg` search text with `..` gives a false alarm | VALID | — | Decision and step 3: the search text is skipped; step 4 no-hit cases |
| F17 | Claude (edge) | An absolute `..` path outside the sandbox (`/usr/local/bin/../lib`) is a hit | VALID | — | Decision: absolute tokens count only when they start with the sandbox path; step 4 no-hit case |
| F18 | Claude (edge) | One or two lines for a call that matches 2 checks | VALID | — | Decision and step 3: one line per call; step 4 case |
| F19 | Claude (edge) | The planning window can start at a task notification line | VALID | Lead chats get `<task-notification>` user lines | Decision: the definition of a typed user line; step 9 case |
| F20 | Claude (edge) | A lead chat window can hold unrelated subagent work | PARTIALLY VALID | True, but a finer split needs data the transcripts do not hold (which subagent served which task) | Decision names it as a known limit; the report lists each window |

Findings only one validator found: all (Codex was OFF).

## Validation response

Applied: F1–F12, F14–F20. Rejected: F13 (the lane line is tool output). Owner decisions needed: none.

## Final edits check

`diff -u` of `-pre-round-2.md` against the plan, then searches for old wording. Problems found and fixed in this check (no validator read these fixes):
- Affected files, `apps/ab-test/report.mjs` line: still said "added to every variant column" → now "every variant column of a run with a plan", plus the targets summary and the leakBefore text.
- Steps, step 14 (`docs/ab-test.md`): The report and metrics.json parts did not name the plan-only rule and `leakBefore` → added.
- Tests, Unit tests, `report` line: still named the removed `planning not measured` reason → now the existing `A Claude total not measured` reason.
- Goal, example step 4: said planning goes to "each side" → now "each run that started from the plan".
Citations: the cited functions and test lines (`ticketTable()`, `ticketRow()`, `summaryOf()`, `missingParts()`, the status regex and `split.run.min` asserts) were opened again this round. Cross-references: the step numbers 1–15 did not move; `step 4`, `step 5`, `step 12` references still point at the right steps. Unresolved problems: none.

Lane after the edits: `full (R1 size: 13 files, limit 4)` (unchanged).

# Validation round 1 — .plans/20261218-114831-ab-measurement-fixes.md

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: OFF — `codex exec` exit 1: 400 `model_not_found`, the configured model `gpt-6.3-astra` is not supported with a ChatGPT login. Retry in round 2.
- Regressions from the previous round: none (first round of the run).

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The new leak rule misses an absolute path in the own run folder with `..` (`<sandbox>/runs/b-1/tree/../../../ticket.json`): the sandbox needle skips text that goes on with `/runs/<own>` | VALID | `apps/ab-test/metrics.mjs` → `leakNeedles()`: `ownPart` = `(?!/runs/<own>…)`; today only the `../..` needle catches it | Decision "resolves every path that has a `..` segment" (absolute too); step 3; step 4 hit cases; Unit tests |
| F2 | Claude (blocking) | `rescanRun()` takes `activeMin` from `scanLog()`, which has no timestamps; its signature has no `root` for the target deny paths | VALID | `scanLog()` returns `{ toolUses, toolErrors, results, models }`; `runB()` gets `target` through `targetOf(root, ticket.target)` | Step 5 uses `logActivity()` and takes `root`; step 10 passes `root` |
| F3 | Claude (blocking) | `rescan` needs a Commands row in `AGENTS.md` | VALID | Root `AGENTS.md` Commands: "Add it here … in the same change that adds it"; every A/B command has a hand-run row | New decision; `AGENTS.md` in Affected files; step 14; Hard rules (Docs) |
| F4 | Claude | Existing tests that assert the old minutes and the old `a-1:` line are not in the steps | VALID | `apps/ab-test/test/side-a.test.mjs` and `apps/ab-test/test/ab-command.test.mjs` assert `m.split.run.min` 10; `ab-command.test.mjs` matches `^a-1: n\/a min…` | Steps 9 and 11 update them; step 13 names the crossSummary case |
| F5 | Claude | Planning added inside `tokensOf()` counts A's planning twice | VALID | `sideAMetrics()` adds `plan.claude` to `claude.total`; `tokensOf()` is used for the A column and the ratio | Decision text; step 12 uses `variantTotal()` for variant columns only; Unit test "A column not changed" |
| F6 | Claude | The phase 2 targets report changes too | VALID | `summaryOf()`, `crossSummary()` and `targetsReportHtml()` use `stopRule()`, `ticketTable()`, `timeTable()` | Breaking changes and Contracts consumers name it |
| F7 | Claude | The grep claim for `planSession` is wrong: the dashboard has an unrelated `planSessions` | VALID | `apps/dashboard/features/chat/routes.mjs` | Breaking changes: scoped grep and the note |
| F8 | Claude | The 10 min cap treats long test runs and Codex steps as pauses, so A's active minutes are too low | VALID | A test call or a `check-slot.mjs wait` can run over 10 min inside one tool call; a Codex step between Claude sessions writes no log line | Decision "Active minutes": open tool calls count in full, A adds its run rollouts' timestamps; steps 1, 2, 8; tests |
| F9 | Claude | The decision text and step 8 give 2 rules for A's active minutes | VALID | Decision said one combined set, step 8 said the sum of 2 parts | Decision "A's run time …" now says the sum; step 8 matches |
| F10 | Claude | Planning windows: a rollout in 2 windows counts twice; a session that only Edits the plan is missed; a validation's Codex rollout in another worktree is missed | VALID | `planSession()` reads rollouts per window with `roots: [repo]`; `findPlanSession()` looks only at Write | Decision and step 7: Write or Edit, each rollout file once, roots include each `cwd` of the writer transcript |
| F11 | Claude | Folder tracker gaps: a `cd` outside the tree; an absolute `cd` should end the unknown state; `<<-EOF`; `bash -c`; the Grep `pattern` is not a path | VALID | Claude Code keeps a `cd` for the next call only inside the project; `pattern` is a regex | Decision rule and step 3; step 4 cases |
| F12 | Claude | A log with no timestamps gives `endedAt` 1970 | VALID | `activeMinutes()` of no points | Decision and step 8: null minutes, the log change time and a note |

Findings only one validator found: all (Codex was OFF).

## Validation response

Applied: F1–F12 (all valid). Rejected: none. Owner decisions needed: none (F3 adds one hand-run Commands row in `AGENTS.md`, which the root rules require for a new command; it is a harness doc, not pipeline code, so it stays in the owner's scope "only apps/ab-test/, its docs and tests").

Lane after the edits: see the lane check of this round.

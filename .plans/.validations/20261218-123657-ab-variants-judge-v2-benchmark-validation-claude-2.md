**Validation round:** 2

## Plan validation: 20261218-123657-ab-variants-judge-v2-benchmark.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes landed in every section I checked: Decisions, Contracts, Reference implementation, Affected files, Breaking changes, Steps 1-25, Tests, runbook and cost estimate. The step cross-references after the renumbering are right: the owner question names steps 10, 11, 14, 15, 17 and 18; Tests names steps 3, 4, 7, 9, 12, 16, 19, 21 and 23. The edits brought in 3 new defects that would give wrong or broken benchmark data. Each one is a local fix.

### Blocking issues

- [Isolation / wrong data] The review and recheck copies get the agent config back, so the Claude reviewer loads the project's `CLAUDE.md` (which loads `AGENTS.md`) and the `.claude/settings.json` hooks, and the Codex reviewer does not get them. — Step 11 makes the review copy with `makeResultCopy()`, and step 15 makes the recheck copy the same way. That function "take[s] back the stripped config from `origin/main`" (step 2; today `apps/ab-test/judge.mjs:78-79`). `isStripped()` covers `.claude/settings.json` and every `CLAUDE.md` (`apps/ab-test/sandbox.mjs:56-62`). `.claude/settings.json:72-94` has PreToolUse and PostToolUse hooks that run `$CLAUDE_PROJECT_DIR/.claude/scripts/*.mjs|.sh`. `.claude/scripts/` is never stripped, so these are the scripts of the change under review. The Claude reviewer runs with cwd = the copy (step 11). — The decision says the Claude reviewer is "an isolated `claude -p` like B" (plan line 38), and that is not true here. The Claude reviewer gets the repo rules and the Codex reviewer does not (`project_doc_max_bytes=0`), so C1 against C3 and C2 against C4 compare reviewers with different inputs. The session also runs hook code from the reviewed diff. — Fix: make the review and recheck copies without the config restore. Add an option such as `makeResultCopy({ …, restore: false })`. Only the retest copies (the tests need `.claude/`) and `makeJudgeCopy()` keep the restore. Add a step 12 test: the review copy has no `.claude/settings.json` and no `CLAUDE.md`.
- [Leak scan / wrong data] The review leak scan uses the copy as `tree`, but the review inputs are outside the copy. — Step 11: "`plan.md` and `change.patch` … in `reviews/<snap>-<engine>/`, never inside the copy … the leak scan with `ownDir: 'reviews/<snap>-<engine>'` and `tree` the copy". Step 15 puts `findings.json` and `fix.patch` next to the copy in the same way. Plan 1's tree rule makes a call a hit "when a resolved path is outside `tree`" (`.plans/20261218-114831-ab-measurement-fixes.md:115`). — A reviewer that runs `cat ../change.patch` or `cat ../plan.md` from its copy (the files it was told to read) gets `leak.suspect`. Each variant that uses that review becomes `leak suspected`, and its ticket drops out of the success rule (plan line 35), so the benchmark can lose most of its counted tickets to false alarms. The cwd of the Codex review (`runCodex({ cwd })`) is not named either. — Fix: for the review, the recheck and their leak scans, set `tree` to the own stage folder (`reviews/<snap>-<engine>/`, `rechecks/<cN>-<n>-<engine>/`), which holds the copy and the input files. Name the cwd of each engine. Add a step 12 test: a reviewer that reads `../change.patch` from its copy gives no hit.
- [CLI flag not verified] The read-only Claude mode adds `--permission-prompts none`. — Plan line 38 and step 6. The plan's CLI facts (line 25) list only `--resume`, `--fork-session` and `--json-schema`. The repo nowhere uses a `--permission-prompts` flag; the dashboard uses `--permission-prompt-tool stdio` (`apps/dashboard/features/chat/chat-session.mjs:375`). I could not run `claude --help` within the review limits. — If the flag does not exist, `claude` exits on an unknown option. Then every Claude review, recheck and confirm step fails on the smoke ticket, and the fake `claude` of the tests cannot catch it. — Fix: drop the flag. In `-p` mode, a call that needs a permission is denied with no prompt, and `--disallowedTools` already denies `Edit`, `Write`, `NotebookEdit` and `Bash`. Or add the flag to the "CLI facts checked" line, with the `claude --help` output that shows it.

### Non-blocking concerns

- [Model of the judge] The judge v2 Codex calls run in a fresh `CODEX_HOME` with no `config.toml` and no `-m` or effort args. — Steps 17 and 18 call `runCodex()` with only the schema and the fresh home. Step 6 makes `-m`/`-c model_reasoning_effort` only for the `impl`, `fix` and `review` modes, and `judge2` has no `--codex-model` option (step 22). — The requirements and the 6 judges then run on the CLI's built-in default model and effort, not on `gpt-6.1-terra`/`xhigh`. Pass the review-mode `args` of `codexArgs()` (model, effort, `project_doc_max_bytes=0`, `--json`) to the judge v2 calls too. Take the values from `codexDefaults()`, with `--codex-model` and `--codex-effort` on `judge2`.
- [Codex login check] Option A of the owner question says "a check after each Codex session". Only steps 10 and 14 call `authLinkOk()`. Steps 11, 15, 17 and 18 make fresh Codex homes but do not check the link after the session. — Add `authLinkOk()` after each Codex review, recheck, requirements and judge session. Use the same `failed: codex login changed in <folder>` result.
- [Git safety of the fix tree] Step 14 calls `commitResult()` on the fix tree, but it takes no `gitCmdFiles()` before the session. Step 10 and `runB()` both take it (`apps/ab-test/side-b.mjs:167,243`). — A fix session can then leave a `core.fsmonitor` or filter setting in `.git/config` that runs in the harness git calls. Take `gitCmdFiles(tree)` in `makeFixTree()` after the checkout, and pass it to `commitResult()`.
- [Status line] Runbook line 3 asks the owner to compare "the `c2-1` fix tokens below the `x-1` tokens" from `status`. `ticketLines()` prints only `m.claude?.total` (`apps/ab-test/ab.mjs:125`), so a Codex run shows `tokens n/a`. — In step 22, make the status line show `codex` tokens for a run with `engine: 'codex'`, and test it in step 23.
- [Private helper] Decision line 42 uses "the `removeBelow()` rule of `judge.mjs`". `removeBelow` is a private `const` (`apps/ab-test/judge.mjs:386`). — Export it, or name a copy in `variants.mjs`, and list the change under Contracts.
- [report option check] Today `report` refuses a call that gives neither `--round` nor `--targets` (`apps/ab-test/ab.mjs:165`). Step 22 says only "`--exp` with `--round` or `--targets` exits 2". — Say that the first check changes so that `--exp 2` alone passes, and add a step 23 case.
- [Estimate] Wall time: per ticket, 70-115 min of `variants` plus 45-60 min of `judge2` is 1.9-2.9 h. The smoke ticket and then 2 waves of at most 3 tickets give about 6-9 h, not "5 to 8 hours". The file count is 29 in Affected files, but the Lane line and the cost section say 28.
- [Parent wording] Parent item 8 asks for "the tokens per confirmed defect fixed" (`.plans/20261216-113912-pipeline-ab-test-parent.md:55`). The report row is "Tokens per fixed finding" (step 20). Either say why a recheck-fixed finding replaces a confirmed defect, or name the difference in the docs.
- [Wording] Decision line 49 says a ticket counts "only when … a hidden new denominator above 0 (else the hidden new rate of that ticket is left out of the median …)". The first half excludes the ticket, and the second half keeps it. Step 21 has the right rule ("out of that median only"). Write the decision the same way.
- [Step size] Step 15 holds `runRecheck()` and all of `runVariants()`. Split it into 2 steps.

### Edge cases the plan should address

- Parallel fixes of one snapshot: C1 and C3 (and C2 and C4) run in parallel and each checks the same snapshot tree. A change by one fork makes both variants `failed: changed the snapshot tree`. Name this (both fail, the log names which session wrote), or run the 2 forks of one snapshot one after the other.
- A Codex implementation that ends `done` with an empty diff (exit 0, no change): say if `x-<n>` counts as a snapshot, or fails with `failed: no change`.
- `parseJestJson()` results have no `passes` (`apps/ab-test/judge.mjs:221`). This is fine for the 6 claude-config tickets. Say that `splitHidden()` is for TAP only, so a later target run does not count every jest test as failed or missing.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (`removeBelow()` is private; `--permission-prompts` is not verified)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `leakNeedles`, `parseTap`, `hiddenResult`, `makeJudgeCopy`, `runCodex`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the Codex login question stays open on purpose)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API; the CLI exit codes are covered)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change; only an import of `transcriptDir()`)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`; all are test-line rows)

```
Update the plan at .plans/20261218-123657-ab-variants-judge-v2-benchmark.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the review and recheck copies without the agent config restore (for example makeResultCopy({ ..., restore: false })). Only the retest copies and makeJudgeCopy() keep the restore. Then the Claude reviewer loads no CLAUDE.md/AGENTS.md and no .claude/settings.json hooks, like the Codex reviewer with project_doc_max_bytes=0. Add a step 12 test: the review copy has no .claude/settings.json and no CLAUDE.md. (evidence: apps/ab-test/judge.mjs:78-79, apps/ab-test/sandbox.mjs:56-62, .claude/settings.json:72-94, plan step 11 and line 38)
2. Set the leak scan tree of each review and recheck to its own stage folder (reviews/<snap>-<engine>/, rechecks/<cN>-<n>-<engine>/), which holds the copy and the input files. Name the cwd of the Claude and Codex review sessions. Add a step 12 test: a reviewer that reads ../change.patch from its copy is no hit. (evidence: plan step 11 "tree the copy", step 15; .plans/20261218-114831-ab-measurement-fixes.md:115)
3. Remove --permission-prompts none from the read-only Claude mode (in -p mode a call that needs a permission is denied, and the deny list covers Edit, Write, NotebookEdit and Bash). Or add it to the CLI facts line with the claude --help evidence. (evidence: plan line 25, line 38, step 6; apps/dashboard/features/chat/chat-session.mjs:375 uses --permission-prompt-tool)

SHOULD FIX:
1. Give the judge v2 Codex calls (makeRequirements, judgeDiff) the model, effort, project_doc_max_bytes=0 and --json args of codexArgs() review mode, from codexDefaults() or --codex-model/--codex-effort on judge2. (evidence: plan steps 6, 17, 18, 22)
2. Call authLinkOk() after every Codex session (review, recheck, requirements, judge), not only impl and fix. (evidence: plan line 60 option A; steps 11, 15, 17, 18)
3. Take gitCmdFiles() of the fix tree in makeFixTree() and pass it to commitResult() in runFix(). (evidence: apps/ab-test/side-b.mjs:167,243; plan step 14)
4. Show the Codex tokens in the status line of a run with engine codex, and test it. (evidence: apps/ab-test/ab.mjs:125; runbook line 3)
5. Export removeBelow() of judge.mjs (list it under Contracts), or name a copy in variants.mjs. (evidence: apps/ab-test/judge.mjs:386; plan line 42)
6. Say in step 22 that the report check "give --round or --targets" lets --exp 2 pass alone, and add a step 23 case. (evidence: apps/ab-test/ab.mjs:165)
7. Correct the wall time to about 6 to 9 hours, and the file count to 29 in the Lane line and the cost estimate. (evidence: plan lines 8, 65, 67, Affected files)
8. Say why the report shows "tokens per fixed finding" in place of the parent's "tokens per confirmed defect fixed". (evidence: .plans/20261216-113912-pipeline-ab-test-parent.md:55; plan step 20)
9. Write the hidden-new-denominator rule of decision line 49 the same way as step 21 (left out of that median only). Split step 15 into runRecheck and runVariants.

ADD THESE EDGE CASES:
- Parallel forks of one snapshot (C1 and C3, C2 and C4): a snapshot change by one fails both; name it, or run them one after the other.
- A Codex implementation that exits 0 with an empty diff.
- splitHidden() is for TAP results only (parseJestJson gives no passes).

Do not change anything the validation did not flag.
```

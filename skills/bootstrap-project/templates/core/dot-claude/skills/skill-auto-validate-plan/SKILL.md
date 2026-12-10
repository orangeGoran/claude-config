---
name: skill-auto-validate-plan
@@IF MOD_CODEX@@
description: Automated validation loop for a .plans/ file — runs the Claude plan-validator agent and the repo's Codex validate-plan skill (through codex exec) in parallel, checks all findings against the repo and @@PARENT_PLAN@@, applies the valid fixes to the plan, and validates again. When one validator is not available, it continues with the other and says so. Each round leaves the raw reports and one decision log. Max 4 rounds (`--max-rounds` sets fewer); it stops after the first round with no accepted fix and no open regression. Ends with READY + a commit message, or a list of open items. /skill-1-plan runs it after saving a plan.
@@END@@
@@IFNOT MOD_CODEX@@
description: Automated validation loop for a .plans/ file — runs the plan-validator agent, checks its findings against the repo and @@PARENT_PLAN@@, applies the valid fixes to the plan, and validates again. Each round leaves the raw report and one decision log. Max 4 rounds (`--max-rounds` sets fewer); it stops after the first round with no accepted fix and no open regression. Ends with READY + a commit message, or a list of open items. /skill-1-plan runs it after saving a plan.
@@END@@
argument-hint: "[plan file] [--max-rounds <1-4>]"
---

Auto-validate plan: $ARGUMENTS

@@IF MOD_CODEX@@
This skill runs `/skill-validate-plan` (Claude), the Codex `validate-plan` skill and `/apply-validation` in a loop until the plan is clean. It edits **only** the plan file and `.plans/.validations/` files, never code, and it never commits.
@@END@@
@@IFNOT MOD_CODEX@@
This skill runs `/skill-validate-plan` + `/apply-validation` in a loop until the plan is clean. It edits **only** the plan file and `.plans/.validations/` files, never code, and it never commits. There is no Codex validator in this project, so a READY plan was checked by the Claude `plan-validator` agent only.
@@END@@

Run every shell command bare: one command per call, no pipes, `&&`, `||`, redirection or heredocs. Headless runs auto-deny compound commands.
@@IF MOD_CODEX@@
The Codex command in step b is the one exception: it keeps its `</dev/null`.
@@END@@

## Step 0 — Resolve the plan and preflight

- Read `--max-rounds <n>` from `$ARGUMENTS` and take it out of the plan argument. `<max>` is `n` when it is 1, 2, 3 or 4; else (missing) 4. A value that is there but not 1–4: say `--max-rounds <value> is not 1-4 — using 4` and use 4.
@@IF MOD_STEP_GATE@@
- Resolve the plan file as `/skill-validate-plan` does (named in `$ARGUMENTS`, else the most recent `.plans/*.md` outside `.plans/done/` and `.plans/.workflow-state/`). Say which plan you resolved.
@@END@@
@@IFNOT MOD_STEP_GATE@@
- Resolve the plan file as `/skill-validate-plan` does (named in `$ARGUMENTS`, else the most recent `.plans/*.md` outside `.plans/done/`). Say which plan you resolved.
@@END@@
- Read the `- **Lane**:` line of the plan header. When it is `- **Lane**: fast`, the plan is a fast plan: `<max>` is 1, and the round runs the Claude validator only. A plan with no lane line, or with a `full` lane line, runs the full validation.
- A parent plan, roadmap or spec that comes with the plan is **context only**: pass it to the validators as context, and validate only the named plan.
- Run `mkdir -p .plans/.validations`.
@@IF MOD_CODEX@@
- A fast plan skips the Codex preflight below and the Codex validator. Say `Codex skipped: fast plan (one Claude round)`. A skipped Codex is not OFF: the "both OFF" rule does not apply, and the status of a fast plan is `READY`, not `READY (Codex OFF)`.
- Find the Codex CLI. Run `command -v codex`. When it prints nothing, run `test -x ~/.local/bin/codex` (the Bash tool does not load `~/.zshrc`, and `~/.local/bin` is the installer default). Use the path you found as `<codex>` in every later Codex command. Write the path exactly as `codex` or `~/.local/bin/codex` (with the `~`, not the expanded home folder): the allow rules match that text. Then run `<codex> login status`.
- When `codex` is not on PATH and not in `~/.local/bin`, or the login check fails: say `Codex not available: <reason> — continuing with Claude only`, give the owner the fix (`npm install -g @openai/codex`, then `codex login`), mark **Codex OFF** for the whole run, and continue. A missing Codex never fails this skill.

## Validator availability

Either validator can be unavailable: Codex (CLI missing, not logged in, network, quota, timeout, non-zero exit, empty `-o` file) or Claude (`plan-validator` fails, times out, or gives no artifact path). The handling is the same:

- Mark that validator **OFF** for the round. Tell the owner in one line: `<Codex|Claude> is OFF this round: <reason> — continuing with <other>`. Continue with the other one. Never stop the run because one validator is off.
- Try an OFF validator again in the next round. When it fails two rounds in a row, or it failed the preflight, keep it OFF for the rest of the run.
- Never write a substitute review for an OFF validator. Its slot in the round stays empty.
- Both OFF in the same round → stop with status `BLOCKED` and the two reasons.
- On a fast plan, Claude OFF → run the Codex preflight and the Codex validator in the same round, then go on as a full validation (both validators, the normal rounds: `<max>` becomes the `--max-rounds` value or 4, and this round is round `k` = 1 of it), with the line `Claude is OFF on a fast plan: <reason> — running the full validation`. Codex also unavailable → `BLOCKED`.
@@END@@

## Rounds (max `<max>`, default 4)

Count the rounds of this run with `k` = 1 … `<max>`: round `k` = 1, then each next round only when step d says so.

At the start of each round, list `.plans/.validations/` and take the round number `<n>`: `<n>` is 1 plus the highest number at the end of any validator report or decision log of this plan in `.plans/.validations/` (`<plan-base>-validation-claude-<n>.md`, `-validation-codex-<n>.md`, `-validation-round-<n>.md`, and the older `-validation-<n>.md`, `-codex-raw-<n>.md`, `-round-<n>.md`), or 1 when there is none. A file of a longer plan name does not count: when `.plans/` or `.plans/done/` has a plan whose base starts with `<plan-base>-` (for example `<plan-base>-validation`) and the file name starts with that longer base plus `-`, the file belongs to that plan. Never write over a file that exists: when the name is taken, take the next free number. Use this `<n>` for the snapshot, the reports and the decision log of the round. A new run never overwrites an earlier round. The snapshot `-pre-round-<n>.md` does not count. Inside one run the rounds take consecutive numbers, so the previous round of this run has the number `<n-1>`.

### a. Snapshot the plan, then check the previous round's edits

Copy the plan before the validators run. Nothing in this loop is committed, so the snapshots make the check and a rollback possible (they are gitignored):

```bash
cp <plan-file> .plans/.validations/<plan-base>-pre-round-<n>.md
```

From the second round of this run on (`k` ≥ 2): read the edits of the previous round of this run. The first round of a run (`k` = 1) has no diff.

```bash
diff -u .plans/.validations/<plan-base>-pre-round-<n-1>.md .plans/.validations/<plan-base>-pre-round-<n>.md
```

You wrote these edits, so read them the hardest. Each hunk must do what its finding asked and must not break what was correct. Run these three checks:

1. **Citations.** Open each `file:line` and section reference in or next to an edited hunk again. Edits move anchors: a line number that was right before the edit can be wrong after it.
2. **Cross-references.** If a step was added, removed or renumbered, find each `step <n>` in the plan and confirm it still points at the right step.
3. **Propagation.** For each fix, find each place the plan mentions that subject (@@PLAN_GOAL@@, @@PLAN_CONTEXT@@, Hard rules, Endpoint access, Contracts, Reference implementation, Affected files, Wiring & registration, Breaking changes, @@PLAN_STEPS@@, Migrations, @@PLAN_TESTS@@, Browser test (when the plan has one), @@PLAN_VERIFY@@, and any doc-update step) and confirm the fix reached all of them.

Tag each problem `REGRESSION` in this round's decision log. If the previous round's edits are a net loss, restore that round's snapshot instead of patching forward: `cp .plans/.validations/<plan-base>-pre-round-<n-1>.md <plan-file>`. Then take this round's snapshot again (`cp <plan-file> .plans/.validations/<plan-base>-pre-round-<n>.md`), so step e and the next round's step a do not read the rollback as this round's edits.

### b. Run the validators

@@IF MOD_CODEX@@
Both validators only read the plan, so run them at the same time. Skip a validator that is OFF, and skip Codex on a fast plan.

- **Codex** (background Bash, 10-minute timeout). Do not write a new prompt. Use the repo's Codex skill as it is:

  ```bash
  <codex> exec --sandbox read-only -o ".plans/.validations/<plan-base>-validation-codex-<n>.md" "Use the validate-plan skill from this repository (.codex/skills/validate-plan/SKILL.md) and follow it exactly. Validate plan: .plans/<plan-file>. Read the skill file first, then execute its full process. Your final message must be only the report + copy-paste block." </dev/null
  ```

  Keep `</dev/null`. Without it, `codex exec` waits for input forever in a background shell. Do not pipe the output. The `-o` file is the raw Codex report. Never edit it.

- **Claude**: dispatch the `plan-validator` agent with the same briefing as `/skill-validate-plan` Step 1, plus the round number `<n>`. It writes `.plans/.validations/<plan-base>-validation-claude-<n>.md` and states the path in its reply as proof that it ran. Never edit that report.

Wait for both. When one fails, apply "Validator availability" and continue with the report you have.
@@END@@
@@IFNOT MOD_CODEX@@
Dispatch the `plan-validator` agent with the same briefing as `/skill-validate-plan` Step 1, plus the round number `<n>`. It writes `.plans/.validations/<plan-base>-validation-claude-<n>.md` and states the path in its reply as proof that it ran. Never edit that report.

The agent fails or gives no path → run it again once. A second failure → stop with status `BLOCKED` and the reason. Never write a substitute review yourself.
@@END@@

### c. Reconcile the findings

@@IF MOD_CODEX@@
Read the raw reports you have (`-validation-codex-<n>.md` and `-validation-claude-<n>.md`). Process each finding from each report as `/apply-validation` says: number it, check it against the repo, `AGENTS.md` and `@@PARENT_PLAN@@`, classify it VALID / PARTIALLY VALID / INVALID with evidence, and apply the valid fixes **to the plan file**. A Claude `APPROVE` with zero findings needs no work: only the Codex findings are left.

**Raised before.** From the second round of this run on (`k` ≥ 2): before you check a finding, compare it with the decision logs of the earlier rounds (`.plans/.validations/<plan-base>-validation-round-<m>.md`, and the older `-round-<m>.md`). A finding that matches a finding an earlier round classified INVALID, or one the owner deferred or answered with no plan change, and that brings no new evidence (no new `file:line`, no new fact) is `RAISED BEFORE (round <m>, F<id>)`. Do not edit the plan for it. It is not an accepted finding. Write it in the findings table with that verdict. Every other finding gets the normal check: a new finding that needs a scope or design decision still goes to the owner (see **Owner decisions** below), and a finding that an earlier round accepted and that comes back means the earlier fix did not land, so check it again.

Write one decision log with the Write tool at `.plans/.validations/<plan-base>-validation-round-<n>.md`: the round header (each validator `ON` or `OFF (<reason>)`), the findings table with the validator that raised each finding, the regressions from step a, and the "## Validation response" block of `/apply-validation`. Record the findings that only one validator found: that difference is the reason to run two.

Never put one validator's findings into a file named after the other validator (for example Codex findings in `-validation-claude-<n>.md`). The raw reports stay as they were written: without them, nobody can check that the decision log is faithful.
@@END@@
@@IFNOT MOD_CODEX@@
Process each finding as `/apply-validation` says: number it, check it against the repo, `AGENTS.md` and `@@PARENT_PLAN@@`, classify it VALID / PARTIALLY VALID / INVALID with evidence, and apply the valid fixes **to the plan file**. A Claude `APPROVE` with zero findings needs no work.

**Raised before.** From the second round of this run on (`k` ≥ 2): before you check a finding, compare it with the decision logs of the earlier rounds (`.plans/.validations/<plan-base>-validation-round-<m>.md`, and the older `-round-<m>.md`). A finding that matches a finding an earlier round classified INVALID, or one the owner deferred or answered with no plan change, and that brings no new evidence (no new `file:line`, no new fact) is `RAISED BEFORE (round <m>, F<id>)`. Do not edit the plan for it. It is not an accepted finding. Write it in the findings table with that verdict. Every other finding gets the normal check: a new finding that needs a scope or design decision still goes to the owner (see **Owner decisions** below), and a finding that an earlier round accepted and that comes back means the earlier fix did not land, so check it again.

Write one decision log with the Write tool at `.plans/.validations/<plan-base>-validation-round-<n>.md`: the round header, the findings table, the regressions from step a, and the "## Validation response" block of `/apply-validation`.
@@END@@

**Owner decisions:** never apply a finding that needs a scope or design decision, or that takes an open decision of `@@PARENT_PLAN@@`. Collect them, then ask the owner in chat with the "Question queue" and "Decision question format" from `/skill-1-plan`: show the numbered list of questions first, then one question per message with the heading `## Question N of M: <title>`. Never use AskUserQuestion for these questions. Accept a plain-text reply. List a decision under Open items if the owner defers it.

### d. Continue or stop

Do the parts in this order. Each part runs only when the part before it did not start a new round.

@@IF MOD_CODEX@@
1. **Accepted fix.** This round has an accepted fix when any of these is true: a finding from the "Blocking issues" section of a report that ran this round is VALID or PARTIALLY VALID and you applied its fix to the plan (a finding that went to the owner counts only through the owner answer below); step a of this round found a `REGRESSION`; an owner answer to a blocking finding changed the plan this round.
@@END@@
@@IFNOT MOD_CODEX@@
1. **Accepted fix.** This round has an accepted fix when any of these is true: a finding from the "Blocking issues" section of the report is VALID or PARTIALLY VALID and you applied its fix to the plan (a finding that went to the owner counts only through the owner answer below); step a of this round found a `REGRESSION`; an owner answer to a blocking finding changed the plan this round.
@@END@@
2. **Continue.** An accepted fix, or a `REGRESSION` that is still open, and `k` < `<max>` → first do part 4 (Lane check) on the edits of this round, then run round `k+1`. Do not set a status.
3. **Final edits check.** You did not continue and this round edited the plan → do step e.
4. **Lane check.** It runs after the last edit of every round: from part 2 when the loop goes on, else here (after step e when step e ran). Only when the plan has a lane line: run `node .claude/scripts/lane-check.mjs plan <plan-file>` and update the lane line as `/skill-1-plan` Step 5.5 does. When a fast plan becomes full, write `lane: fast → full (<reason>)` in the decision log. This change counts as an accepted fix and always starts round `k+1`, also when `<max>` was 1: `<max>` becomes the `--max-rounds` value or 4, and at least `k+1`, never more than 4. When `k` is 4, no round is left: the status is `OPEN ITEMS`, with the lane change as the open item. Never set a `READY` status before one full round ran after the change. A change from full to fast only rewrites the line: the validation goes on as a full one.
@@IF MOD_CODEX@@
   Run the Codex preflight of Step 0 before that round: a full round runs both validators.
@@END@@
5. **Status.** The first rule that matches wins:
   1. An open `REGRESSION` or an unresolved problem from step e: `k` < `<max>` → run round `k+1` (step e does not end the loop); `k` = `<max>` → `OPEN ITEMS`.
   2. The owner deferred a decision in any round (also when it came back as `RAISED BEFORE`) → `OPEN ITEMS`.
   3. `k` = `<max>`, round `<max>` had an accepted fix, and step e ran → `READY (round <max> edits self-checked)`.
   4. Else → `READY`.
@@IF MOD_CODEX@@
- A validator was OFF in the last round (a Codex skipped on a fast plan is not OFF) → a READY status names it: `READY (<Codex|Claude> OFF)` or `READY (round <max> edits self-checked; <Codex|Claude> OFF)`. Never a plain `READY` then. Do not run one more round only to retry the OFF validator.
@@END@@

Never run more than `<max>` rounds. Never run a fifth round.

### e. Final edits check

Run `diff -u .plans/.validations/<plan-base>-pre-round-<n>.md <plan-file>`. Read each hunk as step a says: it must do what its finding asked and must not break what was correct. Then run the three checks of step a on the hunks. Fix a problem you find, then check the hunks of that fix once more in the same way. A problem that is still there after that is unresolved: do not try a third time. Write the result in this round's decision log under `## Final edits check`: each problem, each fix you made (no validator reads these fixes, so list each one with its plan section), and each unresolved problem.

## Final report

@@IF MOD_CODEX@@
- **Status:** `READY`, `READY (<Codex|Claude> OFF)`, `READY (round <max> edits self-checked)`, `READY (round <max> edits self-checked; <Codex|Claude> OFF)`, `OPEN ITEMS` (each with its evidence and the validator that raised it), or `BLOCKED`.
- **Validators:** per round, `Claude ON|OFF` and `Codex ON|OFF` (on a fast plan: `Codex skipped (fast plan)`), with the reason for each OFF. When one was OFF in the last round, say that one validator only checked the plan, and suggest a new run when it is back.
- **Files**, one path per line, per round: the raw reports (`-validation-codex-<n>.md`, `-validation-claude-<n>.md`), the decision log (`-validation-round-<n>.md`) and the snapshot.
@@END@@
@@IFNOT MOD_CODEX@@
- **Status:** `READY`, `READY (round <max> edits self-checked)`, `OPEN ITEMS` (each with its evidence), or `BLOCKED`.
- **Files**, one path per line, per round: the raw report (`-validation-claude-<n>.md`), the decision log (`-validation-round-<n>.md`) and the snapshot.
@@END@@
- **What changed in the plan:** short bullets per round, or "no changes".
- **Regressions:** the count per round, even when it is zero.
- **Raised before:** the count per round, even when it is zero.
- **Final edits check:** the fixes it made and the unresolved problems, or "none".
- **Commit message:** one copy-paste Conventional Commits message for the plan and its validation files, for example `docs(plans): add <slug> plan`.
- **Staging command**, in its own fenced block:
  ```bash
  git add -- .plans/<plan-base>.md '.plans/.validations/<plan-base>-*'
  ```
  Keep the quotes on the second path. Git then expands the pattern itself and skips the gitignored `-pre-round-*` snapshots without an error. Never use `git add .plans/`, because it also stages the files of other plans.

## Rules

- Never weaken or delete a rule in @@RULES_DOCS@@ because a validator disliked it. Reject the finding with the reference.
- Never edit anything except the plan file and `.plans/.validations/` files.
- Never invent fields or shapes to satisfy a finding. That is an owner decision.
- Never run `git add`, `git commit` or `git push` in this skill. Rollback uses the snapshots, not git.

---
name: skill-auto-pipeline
@@IF MOD_DECISION_SHEET@@
@@IF MOD_TEST_REVIEW@@
description: Unattended pipeline runner. Runs /skill-2-implement → /skill-3-test → /skill-4-verify (/code-review loop + rule audit + test review) → plan to done/ (and in "to PR" mode the decision sheet) → one commit for the whole plan → optionally /skill-5-ship to a draft PR and /skill-6-finish, for one plan inside a dedicated auto/* worktree, and keeps a status report. Launched headlessly by .claude/scripts/auto-pipeline.sh — not for interactive use.
@@END@@
@@IFNOT MOD_TEST_REVIEW@@
description: Unattended pipeline runner. Runs /skill-2-implement → /skill-3-test → /skill-4-verify (/code-review loop + rule audit) → plan to done/ (and in "to PR" mode the decision sheet) → one commit for the whole plan → optionally /skill-5-ship to a draft PR and /skill-6-finish, for one plan inside a dedicated auto/* worktree, and keeps a status report. Launched headlessly by .claude/scripts/auto-pipeline.sh — not for interactive use.
@@END@@
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
@@IF MOD_TEST_REVIEW@@
description: Unattended pipeline runner. Runs /skill-2-implement → /skill-3-test → /skill-4-verify (/code-review loop + rule audit + test review) → plan to done/ → one commit for the whole plan → optionally /skill-5-ship to a draft PR, for one plan inside a dedicated auto/* worktree, and keeps a status report. Launched headlessly by .claude/scripts/auto-pipeline.sh — not for interactive use.
@@END@@
@@IFNOT MOD_TEST_REVIEW@@
description: Unattended pipeline runner. Runs /skill-2-implement → /skill-3-test → /skill-4-verify (/code-review loop + rule audit) → plan to done/ → one commit for the whole plan → optionally /skill-5-ship to a draft PR, for one plan inside a dedicated auto/* worktree, and keeps a status report. Launched headlessly by .claude/scripts/auto-pipeline.sh — not for interactive use.
@@END@@
@@END@@
disable-model-invocation: true
argument-hint: "<plan-file> --report=<abs-path> --stop-after=verify|commit|pr [--base=<branch>] [--related=<abs-path>] [--resume] [--fresh-sessions[=all]] [--start-at=test|verify|document|finish] [--handoff=<abs-path>] [--fast] [--code-review-engine=claude|codex|claude-lean] [--test-review-engine=claude|codex]"
---

Run the unattended pipeline for: $ARGUMENTS

## Operating context — read first

You run **unattended** (headless `claude -p`, nobody watching) inside a dedicated **git worktree** on a branch `auto/<slug>`, created from `origin/<base>` by `.claude/scripts/auto-pipeline.sh`. `<base>` is `--base` (default `@@BASE_BRANCH@@`). Other runs may work in sibling worktrees. Never touch anything outside this worktree, except the report files in the main repo's `.plans/auto-runs/` and the GitHub issues of item 7.5.

**Authorization (owner-granted, this skill only):** you may `git add` and `git commit` on the current `auto/*` branch, in the **Commit** phase only. This is an exception to the global "never commit" rule.
@@IF MOD_DECISION_SHEET@@
In `--stop-after=pr` mode you may also `git add` and `git commit` in item 7.6 (the fix commit, the merge commit and the checks commit of `/skill-6-finish`).
@@END@@

**One commit per plan.** Phases 1–3 commit nothing: their work stays uncommitted in the worktree, and a resumed run finds it there. The Commit phase makes the one commit for the whole plan. `/skill-5-ship` adds no commit of its own, except the merge commit when `<base>` moved.
@@IF MOD_DECISION_SHEET@@
After the PR opened, item 7.6 can add one fix commit, one merge commit and one checks commit; the squash merge keeps one commit on the base.
@@END@@

**Hard rules:**

- **Never** `git push`, `gh pr create` or another network write — except in `--stop-after=pr`, where `/skill-5-ship` pushes the current `auto/*` branch (never `--force`) and opens a **draft** PR, and, after the PR exists, the writes of item 7.5 (`gh label create`, `gh issue create`, and `gh pr edit` of the defects section), to `self` and the `--related` repos only. The owner granted this by choosing the "to PR" mode.
@@IF MOD_DECISION_SHEET@@
  In `--stop-after=pr` mode, item 7.5 and item 7.6 may also run `gh issue comment`, `gh issue edit --add-assignee`, `gh project item-add`, `gh project item-edit`, `gh pr edit` and `git push origin auto/<slug>`.
@@END@@
- **Never** switch branches, touch `<base>` or `@@PROD_BRANCH@@`, or change other worktrees.
- **Never** use AskUserQuestion. Nobody can answer it.
- **Never end your turn between two phases.** Continue until the run reaches the stop point of its mode (`--stop-after`) or a stop state (`FAILED`, `BLOCKED`, `NEEDS DECISION`). When a phase ends, update the report and start the next phase in the same turn. A turn that ends early stops the run silently: nobody is there to say "continue". Only exception: the cuts of **Fresh sessions**.
- **Never** delete or reset anything on failure. Leave the worktree as it is.
- **Never** edit files under `.claude/`, `.vscode/` or `~/.claude/`. A headless run cannot write there (Claude Code protects these folders). If the plan needs such a file, do the other steps and list the file under Open items for the owner.

**Run commands bare.** Allow rules match command prefixes. `git status` is allowed, but `git status && git log` or `<test command> 2>&1 | tail` is auto-denied headless. Run one bare command per call, with no pipes, `&&`, redirection or heredocs. A denied command is not a missing tool: write the exact command in the diagnosis.

**Background helpers.** The session ends when no background work is left. A helper that is not running any more can end the run silently, with the status still `RUNNING`.

- Before you start a helper, check that its prompt has no unfilled placeholder (for example `<...>`, `TODO`, `FILES_PLACEHOLDER`, an empty list). Fill each one, or do not start the helper.
- If a helper finished without doing its job, start a new one with corrected instructions, or do the work yourself. Never send a `SendMessage` correction to a helper that has finished, and do not wait for it to "resume".
- Before you end a turn to wait for helpers, name each helper you wait for. Wait only for a helper whose "finished" notice has not arrived. If an expected helper is not running any more, do its work yourself or start it again.

**Owner decisions.** (1) Do what the plan says. (2) If the plan is silent and the choice is minor and conventional, follow the codebase and record the choice in the Timeline. (3) If the choice is significant (behavior, schema, an open decision in `@@PARENT_PLAN@@`, anything an external spec should define), do not guess: `/skill-2-implement` writes the question down and skips the dependent steps. See `needs-decision.md`, `## Needs decision`. `BLOCKED` is only for a run that cannot continue at all (a service is down, a command is denied, stray files block a submodule); an owner question is never `BLOCKED`.
@@IF MOD_DECISION_SHEET@@

**Decision policy.** `.claude/decision-policy.md` holds the owner's standing answers per kind of decision. A question of a "Decided by policy" kind does not stop the run: `needs-decision.md` (`## Needs decision`) applies the policy first. Only a question of a "Needs you" kind stops it (in `--stop-after=pr` mode, only one from the Implement phase: see `needs-decision.md`, item 1). Rule (3) above still holds through the policy: a behavior or product question is decided only by a policy row; an open decision of `@@PARENT_PLAN@@` or a value that an external spec must define, when the plan does not answer it, is the Needs you kind `open decision`.
@@END@@

## Step 0 — Parse arguments and preflight

From `$ARGUMENTS` take the plan filename, `--report=<path>`, `--stop-after=verify|commit|pr`, and the optional `--base=<branch>`, `--related=<path>`, `--resume`, `--fresh-sessions` or `--fresh-sessions=all`, `--start-at=test|verify|document|finish` and `--handoff=<path>` (see **Fresh sessions** in this file; a run without them behaves as written here), `--fast` (`phase-fast.md`), and the engine options (default `claude`; `phase-verify.md`). When `--related` is given, read that file (JSON: `self`, the run's own GitHub repo, and `related[]`, each with `repo`, `project` and `short`): these are the other repos of the project's group (see `defects.md`, `## Defects in other repos`).

Preflight (on failure: status `FAILED: preflight` with the reason, then end):

- `git branch --show-current` starts with `auto/`.
- `git status --porcelain` is empty — fresh runs only, skipped with `--resume` and with `--start-at` (the tree holds the run's uncommitted work).
- The plan file exists in `.plans/`, and the report file exists.
@@IF HAS_SERVICES@@
- **Services.** The run needs these local services. Check each one with its bare command:
@@SERVICES_CHECKS@@
   One is down → status `BLOCKED: start <name>, then resume` instead of `FAILED`. Do not start it yourself.
@@END@@
- **Submodules.** A new worktree does not initialize its submodules, and a command that writes into an empty submodule folder leaves stray files. When the worktree has a `.gitmodules` file, read the `path = …` lines and run `ls <path>` for each one (headless runs deny `git submodule status`). A folder that is empty or missing → run `git submodule update --init`, then check it again. When stray files block the update, list them under `## Diagnosis` and set status `BLOCKED: submodule <path> is not initialized`. Never delete the stray files yourself.
- Set the report status to `RUNNING` and add a Timeline entry.

**Resume:** read the report's Status and Timeline, `git status` and `git diff` (the work of finished phases is uncommitted until the Commit phase). Continue from the first incomplete phase. Do not redo completed phases. Add a Timeline entry that says where you resumed and why the earlier session stopped. With `--handoff`, read the handoff file first, then the report. Take `git diff --stat` and the state of the findings from the tree and the report, not from the handoff file: a session can change code and stop before it rewrites the file.
@@IF MOD_DECISION_SHEET@@
Without a `PR: <url>` line, in "to PR" mode, a resumed run that has its commit runs item 5.2 (Which case → After the commit, unless the sheet is done) before it ships.
A resumed run that has a `PR: <url>` line (a fast run: item 8 only, `phase-fast.md`) skips item 5.2 and item 7 (Ship): it does item 7.5 (which sets `RUNNING`), then item 7.6 (`/skill-6-finish` skips its done parts).
@@IF HAS_BOARD@@
The ship writes the `PR: <url>` line before its Step 6.5 (Board status). So before item 7.5, such a resume does `skill-5-ship` Step 6.5 again when the Timeline has no line of it after the `PR: <url>` line (it only sets a Status, so a second pass changes nothing).
@@END@@
@@END@@

## Fresh sessions

Each step starts in a fresh session that reads the handoff file, not in one long session. The launcher passes `--fresh-sessions=all` (every step), or `--fresh-sessions` with `AUTO_PIPELINE_FRESH_SESSIONS=3` (only cuts (a) and (b): verify and ship start fresh); the owner turns both off with `AUTO_PIPELINE_FRESH_SESSIONS=0`. The launcher starts the next session itself, and a cut comes only after a phase that ran in this session (a session that starts at `TESTED` or `VERIFIED`, for example a resume after the launcher died, first runs the next phase and does not cut before it):

- **The cuts.** Each cut rule is in the file of the phase where the cut happens: (0) and (a) in `phase-implement-test.md`, (b) and (c) in `phase-verify.md`.
@@IF MOD_DECISION_SHEET@@
  Cut (d) is in `phase-ship-finish.md`.
@@END@@

- A session with plain `--fresh-sessions` writes no cut (0) or (d) line: it cuts as (a) and (b) say.
@@IF MOD_DECISION_SHEET@@
- A stop state (`FAILED`, `BLOCKED`, `NEEDS DECISION`) is no cut: it ends the run as written in this skill. Write the Timeline lines exactly as the cut rules say: the launcher and the dashboard read `Test starts`, `Verify starts`, `Document starts` and `Finish starts`.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- A stop state (`FAILED`, `BLOCKED`, `NEEDS DECISION`) is no cut: it ends the run as written in this skill. Write the Timeline lines exactly as the cut rules say: the launcher and the dashboard read `Test starts`, `Verify starts` and `Document starts`.
@@END@@
- When the handoff file and the report differ, the report wins.
- A session can also compact itself inside a phase (the launcher's window, default 200k). After it, the `SessionStart` hook adds the plan, the report, the status, the last Timeline lines, the `Step` lines and the handoff file: read them, git status, this core, the skill of the current phase and the file that **Where you are** names for it, and continue that phase. A compaction is no cut: write no handoff line for it.
- An open owner question of the Implement phase in the handoff file counts as reported by `/skill-2-implement` (`needs-decision.md`, `## Needs decision`): the Verify session applies that section after the Verify phase, so it sets `NEEDS DECISION`, not cut (b), when a question is left.
- `--start-at=test` skips the Implement phase; `--start-at=verify` also skips Test; `--start-at=document` also skips Verify.
@@IF MOD_DECISION_SHEET@@
  `--start-at=finish` skips items 1–7 and starts at item 7.5, as a resume with a `PR: <url>` line.
@@END@@
  Each needs `--handoff=<file>`: read the handoff file and the plan first, then run from that phase. Do not run a skipped phase again; its results are in the handoff file and the report.
@@IF MOD_TEST_REVIEW@@
- **The handoff file** is `<report dir>/<slug>-handoff.md`. Read each field from disk, never from memory: the plan path, the branch, the base commit (`git merge-base HEAD origin/<base>`), `git diff --stat`, each test command with its result and its suite mark (`node .claude/scripts/suite-mark.mjs check <suite> --report <report>`), the review findings so far with their status (fixed, deferred or rejected, with the reason), the decisions taken (a `## Decisions` section, one line each), the open owner questions (each exactly as written), the test-review report path, and the browser-retest scope. Write it with the Write tool; each rewrite replaces the whole file.
@@END@@
@@IFNOT MOD_TEST_REVIEW@@
- **The handoff file** is `<report dir>/<slug>-handoff.md`. Read each field from disk, never from memory: the plan path, the branch, the base commit (`git merge-base HEAD origin/<base>`), `git diff --stat`, each test command with its result and its suite mark (`node .claude/scripts/suite-mark.mjs check <suite> --report <report>`), the review findings so far with their status (fixed, deferred or rejected, with the reason), the decisions taken (a `## Decisions` section, one line each), the open owner questions (each exactly as written), and the browser-retest scope. Write it with the Write tool; each rewrite replaces the whole file.
@@END@@

## Report protocol

The report is the owner's window into this run. The plans dashboard reads it. After the last session of the run, the launcher compacts it, and the owner's follow-ups start from a summary. The report must hold everything a follow-up needs: every finding with its number, every open question exactly as written, the checks with their results, and the paths of the evidence files.

- After each phase: update the `## Status:` line and add one Timeline entry (`- HH:MM:SS — <one line>`).
- Statuses: `RUNNING` → `IMPLEMENTED` → `TESTED` → `VERIFIED` (→ `VERIFIED — AWAITING REVIEW` in verify mode) → `DOCUMENTED` → `COMMITTED — READY TO PUSH` (commit mode) or `PR OPEN — <url>` (pr mode). Stop states: `FAILED: <phase>`, `BLOCKED: <reason>`, `NEEDS DECISION — <n> questions`.
@@IF MOD_DECISION_SHEET@@
- In pr mode the status goes `PR OPEN` → `RUNNING` (items 7.5 and 7.6) → `PR OPEN` again.
@@END@@
- Use no other status words. The dashboard reads `REVIEWED`, `VERIFIED`, `COMMITTED` and `PR OPEN` as "needs you". A status such as "TESTS REVIEWED" shows a running run as finished.
- Never edit the `- **Mode**:`, `- **Outcome**:` or `- **Link**:` lines (the launcher owns them). Never remove or rewrite a Timeline line: add lines with `run-report.mjs timeline`.
- On `FAILED` or `BLOCKED`: add `## Diagnosis` — what failed, evidence (output excerpt, file:line), what you tried, a suggested next step.

**Failure budget:** each phase gets at most 2 fix-and-retry rounds beyond the skills' own loops. Then set `FAILED: <phase>` with a diagnosis and end the session.

## Where you are

This file is the core. The phase text is in other files of this folder. Before you start a phase, Read its file in this folder (`.claude/skills/skill-auto-pipeline/<file>`) with the Read tool, whole. Never run a phase from memory. After a compaction, read the core and the file of the current phase again.

Find the first file from the `--start-at` option and the Timeline, not from the Status line (the preflight sets `RUNNING` on every resume):

| The run | Read |
| --- | --- |
| `--fast` and the lane line `fast`, or a `lane: fast → full` line | `phase-fast.md` (first) |
| No finished phase | `phase-implement-test.md` |
| Implement done, or `--start-at=test` | `phase-implement-test.md` (item 2) |
| Test done, or `--start-at=verify` | `phase-verify.md` |
| Verify done, or `--start-at=document` | `phase-document-commit.md` |
@@IF MOD_DECISION_SHEET@@
| The plan's commit is on the branch and the report has no `PR:` line | `phase-document-commit.md` (item 5.2 decides) |
| A `PR: <url>` line, or `--start-at=finish` | `phase-ship-finish.md` |
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
| The plan's commit is on the branch (with or without a `PR:` line) | `phase-ship-finish.md` (item 7) |
@@END@@
| A resume after `NEEDS DECISION` | `needs-decision.md`, then the file of the first unfinished phase |

Verify mode: after Verify, read `phase-verify.md` only. Commit mode: never `phase-ship-finish.md`; its end is **commit mode**.

Read these files when a phase needs them:

- `unit-suite.md` (`## Unit-suite runs`): every test gate (Scoped gate) and the Batched suite row.
- `needs-decision.md` (`## Needs decision`): open questions of a phase.
- `defects.md` (`## Defects in other repos`): a finding whose cause is in another repo.

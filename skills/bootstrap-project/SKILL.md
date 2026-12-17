---
name: bootstrap-project
description: Set up the full Claude Code scaffolding for a new or existing project repo in one go — AGENTS.md + CLAUDE.md, README.md, .claude/settings.json, the plan-validator agent, the numbered skill chain (skill-1-plan → skill-5-ship, skill-auto-pipeline, skill-validate-plan, skill-auto-validate-plan, apply-validation), optional modules (Codex, changelog, decision sheet, test review, step gate, post-edit lint, plans-parallel, run-skill, contracts-jump (off by default)), auto-pipeline.sh, plan-lanes.mjs, the .plans/ folders, .gitignore lines, the plans-dashboard registration and the browser-usability-test profile. Asks a short interview one question at a time, saves the answers to .claude/bootstrap.json, renders the templates, verifies the dashboard readiness checks, and hands off copy-paste git commands. With --upgrade, renders the templates again for a repo that already has the setup and shows the diff of each file. Use when the user says "bootstrap this project", "set up Claude Code for this repo", "new project setup", "add the pipeline/skills like in <other repo>", "make this repo ready for the plans dashboard", "upgrade the project scaffolding", or invokes /bootstrap-project.
argument-hint: "[--upgrade] [--unattended <task.json>] [--collect --unattended <task.json>]"
---

Bootstrap this repo: $ARGUMENTS

## Unattended mode

When `$ARGUMENTS` has `--collect --unattended <task.json>`, `scripts/collect-run.mjs` runs this skill, not a person. Read `refs/collect.md` next to `task.json` and follow only it; skip the rest of this file. Else, when `$ARGUMENTS` has `--unattended <task.json>`, `scripts/upgrade-run.mjs` runs this skill. Read `refs/unattended.md` next to `task.json` and follow only it; skip the rest of this file.

`SKILL_DIR` is the folder of this file (`~/.claude/skills/bootstrap-project`). The scripts are `node $SKILL_DIR/scripts/<name>.mjs`. Read `references/lessons.md` before step 1: every rule there is a real failure from an earlier setup.

## Rules

- **Never** run `git add`, `git commit`, `git push`, `git stash`, `git reset`, `git add -N` or `git rm --cached`. To preview new files, use `git status --untracked-files=all` and `git diff --no-index`. The hand-off prints the git commands; the owner runs them.
- **Never** create a GitHub repo or branch, and never change GitHub settings. Print the commands.
- **Never** write under `~/.claude` with Edit or Write (Claude Code refuses). `register.mjs` prints shell commands with a backup; run them only after the owner says yes.
- **Never** replace an existing file without showing its diff and getting a yes for that file.
- Never invent a command, a field or a rule. A command that does not exist yet is "not available yet".
- After a hand edit of `.claude/bootstrap.json` whose effect is already in the repo files (for example an allow rule removed from both `bootstrap.json` and `settings.json`), run `node $SKILL_DIR/scripts/render.mjs <repo> --rehash`. Without it, the dashboard shows "bootstrap update" again.
- Ask decision questions one per message, in the owner's format (`## Question N of M`, the facts, one example step by step with real values, Option A (recommended) and Option B, why A; ASD-STE100; end with "Please reply with A or B"). Do not use the AskUserQuestion popup for them.
- Run shell commands bare, one command per call.

## Step 0 — Detect

1. `git rev-parse --show-toplevel`. Not a git repo → ask the owner whether to run `git init -b <base branch>` (that is the only git write this skill may do, and only after a yes).
2. Collect the facts that pre-fill the interview: `git remote get-url origin`, `git branch -a`, the manifest (`package.json` scripts, `Package.swift`, `pyproject.toml`, `Cargo.toml`, `go.mod`), lock files, top-level folders, `.env.example`, an existing `AGENTS.md` / `CLAUDE.md` / `README.md` / `PLAN.md` / `docs/ARCHITECTURE.md`, and `.claude/`.
3. Decide the mode and say it in one line:
   - `.claude/bootstrap.json` exists, or `$ARGUMENTS` has `--upgrade` → **upgrade** (Step 1 asks only for missing answers).
   - `.claude/` exists without `bootstrap.json` (a repo that was set up by hand) → **adopt**: full interview, pre-filled from the existing files, then the same diff step as an upgrade.
   - Otherwise → **new**.

## Step 1 — Interview

Follow `references/checklist.md`, section "Interview". Ask only what the owner alone can decide (max 5 questions, one per message). Start each question with one plain sentence that says what you need and why. Never use internal words or field names in a question. In upgrade and adopt mode, each question shows what changes as a before/after table (item, now, after, change), not only the new list. In adopt and upgrade mode, also copy each hard rule's detailed checks and tests, and the validator limits, from the repo's existing skills into `bootstrap.json` (`details`, `tests`, `validatorLimits`), so no file needs a hand merge. Find everything else in the repo yourself, and show it once in a short plain summary before the render ("reply OK, or name what is wrong"). Save each answer to `<repo>/.claude/bootstrap.json` at once, in the shape of `references/bootstrap.example.json`. Then run `node $SKILL_DIR/scripts/render.mjs <repo>` once: it checks the answers file and fails with a list of problems.

In new and adopt mode the summary comes after this save and check: run `render.mjs <repo> --gaps`, then `--take <keys>` for every suggested key except `pipeline.shards.*` (it writes only `bootstrap.json`), then show the summary with the saved values and the shard value as "after the proof". After Step 4 (the test line exists then), run **The proof** (below); a put-back value goes through `render.mjs <repo> --upgrade` and the normal diff step.

## Step 2 — Render

1. `node $SKILL_DIR/scripts/render.mjs <repo>` (add `--upgrade` in upgrade mode). It renders into a fresh stage folder and prints `new | same | changed | config | merge | orphan` per file. It writes nothing in the repo, except `firstPlanTs` in `bootstrap.json` on the first render. In upgrade mode, an `owner value missing` line names a value the templates need and `bootstrap.json` lacks (the part stays off until then): ask the owner for it, save it to `bootstrap.json` (Step 1 rules), then render again, so the part is on in the normal diff step.
2. For each `changed` file, compare it with the stage file **feature by feature**, not line by line. Read both files in full and list three things: (a) features the template has and the repo file lacks (a section, a flag, a check, a step, a failure path), (b) project content the template does not know (project rules, commands, extra steps), (c) template text that is wrong for this repo. Then recommend one of:
   - **Merge (the default):** the repo file stays the base, and each feature from (a) moves in, adapted to the project (its commands, paths and names). Content from (b) stays. Text from (c) is left out. Write the merged file into the stage folder, show `diff -u <repo>/<path> <stage>/<path>` of the merge, then apply it like an approved change.
   - **Keep:** only when (a) is empty, for example only comments or wording differ. Say so, with the evidence.
   - **Replace:** only when (b) is empty.
   "The repo file has project text" is never on its own a reason to keep a file: that loses every feature in (a). **The template decides the workflow:** (b) is only project facts (commands, paths, folder lists, services, test data, domain rules, the base branch). A different workflow choice of the repo (push and commit rules, changelog form, headless issue creation, permission rules, review rounds, report names) takes the template's behaviour, and the report lists it under "What changes in your current setup". Fix a clear defect of the merge yourself (a file over its size limit, a command that no allow rule matches) and list it under "Fixed without asking". Show one upgrade report in the chat as rendered Markdown, not a fenced block (counts, TLDR, a table of only the files that need a decision, one line for the safe ones, then the per-file details), in the format of `references/checklist.md`, section "Upgrade report", and ask once.
   Also check direction (b) for the template: a feature the repo has that every project needs (for example a run lock in `auto-pipeline.sh`) goes back into the template under `templates/`, written without project names (lesson 16). List these in the hand-off as "Template updates" and make them after the owner says yes, so the next project and the next `--upgrade` get them. A script in `.claude/scripts/` keeps its own CONFIG block; a setting or helper that a template update added is appended to it when the script reads it (for example `areaOf` in `plan-lanes.mjs`). When the answers give other values, the file shows `config` (or `changed` with a note). CONFIG values (install, lint and type-check commands, extra run rules, folder lists) are project facts: keep the repo's values, name the files in one line, and never ask about them. Only a changed base branch is a question.
3a. Each `orphan` file of a module that is off goes in the REMOVE group of the same report: say that it is no longer used and ask whether the owner deletes it. Never delete it yourself. An orphan whose note says its module was removed from the templates (`retired`) is not a question: delete it in the apply step and put its path in the `git add` handoff (`git add -- <path>`, which stages the delete of a tracked file). When its note says the path is a symlink or lies under one, do not delete it: tell the owner, as the upgrade run does. Put the path in the `git add` handoff only when git tracks it (`git ls-files --error-unmatch -- <path>` exits 0 before the delete); an untracked file is only deleted.
3. Write: `node $SKILL_DIR/scripts/render.mjs <repo> --apply new` (new files and the `.gitignore` merge), then `--apply <path,path>` for the changed files the owner approved.
4. `.claude/settings.json` is a permission file. If the session refuses to write it ("Self-Modification"), print the `--apply .claude/settings.json` command and ask the owner to run it with `!` in front.
5. **Values saved from the repo (upgrade mode).** Before the render of item 1, run `render.mjs <repo> --gaps` and `--take` once for every suggested key except `pipeline.shards.*`. The report shows them in the 💡 table (`references/checklist.md`, "Upgrade report"), each with "proof: after the apply".
   An undo in the reply: write the `before` value back into `bootstrap.json` by hand (delete the key when it was null); an undo of `stack.commands.test` also leaves out the shard step (the parts need its `<shard>` mark); "undo and decline" also runs `--decline <key>`; then render again.
   After the apply of item 3 (so the proof uses the current `check-slot.mjs` and rows), run **The proof**. Then run `render.mjs <repo> --upgrade` again: no `changed` file outside the ones the owner kept → `--rehash`; else (a value was put back, or the shard value changes a file) show the diff of only the paths that item 3 applied and ask once; for `.claude/settings.json` print the `--apply` command as item 4 says. End with the proof lines. The skill never commits, so the `bootstrap.json` diff shows a value of an interrupted proof.

### The proof

It runs only when a test command or a shard value was saved. Run each test row in the background and wait for its end before the next one: never two at the same time. Wait for the machine with `render.mjs <repo> --line-free --wait 900` in the background with a Bash timeout of 1200000 ms (the default of 600000 ms stops the wait before its end; no foreground `sleep`). The wall time of a timed run is the `at` of the `--line-free` call right after it minus the `at` of the call right before it.

1. One piece (only when `stack.commands.test` was saved or the shards gap has a suggestion; else go to 3): `--line-free --wait 900`; "Test (full)" with the new command and no shard value; `--line-free --tickets-only`. It must pass; read its test count from the runner output.
2. In parts (only when the shards gap has a suggestion and the test command was not undone or put back): `--take pipeline.shards.full`; `--line-free --wait 900`; "Test (full)"; `--line-free --tickets-only`. The counts of all parts together must equal the one-piece count, and no part may fail.
3. "Test (one file)" on one test file when `testScoped` changed; "Test (end to end)" when `testE2e` changed. Each must pass. These rows run also when 1 and 2 did not run.

Time: keep the shard value only when all four line checks said free and the parts run took less wall time; parts slower → set `pipeline.shards.full` to 1 and report both times; a check not free → put the shard value back to empty and report "speed not judged: <why>; the next upgrade measures again". When `pipeline.shards.full` was set before the upgrade, step 1 runs the suite as it is set, and step 2 and the time compare are left out.
A failed run, a count that cannot be read, or parts whose counts together differ from the one-piece count → put back the `before` values of the keys of that row (the command, and the shard value for "Test (full)") and report it. A one-piece run that fails runs once more with the `before` command: when that fails too, the report says the suite failed before the upgrade (the value is still put back). A runner that does not know a flag fails the run, so its value goes back the same way.

## Step 3 — Register

1. `node $SKILL_DIR/scripts/register.mjs <repo>`. It prints the commands for the plans dashboard registry (`~/.claude/pipeline-projects.json`, merge with a backup, `launchers: []`) and the browser-usability-test profile.
2. Show the commands and the entry. Run them one per call after the owner says yes. The dashboard reloads the registry on each request: no restart.

## Step 4 — Verify

`node $SKILL_DIR/scripts/verify.mjs <repo>`. Every required check must pass, and the dashboard level must be green. Fix each failure at its cause (usually the answers file, then render again), not in the rendered file. The tip "Tooling is on origin/<base>" stays open until the owner pushes: that is expected.

## Step 5 — Hand-off

Use the template in `references/checklist.md`, section "Hand-off". It has: the file tree (new / changed / kept), the verify result, one copy-paste block with the git and GitHub commands in order, the Conventional Commits message, the reload note (new skills and agents load only after a session reload), and the next steps: push the tooling to `origin/<base>`, launch the first plan ("Check the pipeline end to end") in "to PR" mode from the dashboard, then `/skill-1-plan <first small task>`.

The hand-off ends with **Not used**: run `node $SKILL_DIR/scripts/render.mjs <repo> --unused` and show its numbered list in plain words (modules that are off, registrations that are off, commands not found, settings left empty, things this skill never makes). Add the template features that a **Keep** decision left out in Step 2. End with "Reply with the numbers you want to add, or 'none'."

## Step 6 — Add what the owner picks

When the owner replies with numbers from **Not used**, for each pick:

- A module, registration, command or setting: ask only for the value the skill cannot find (a command, a board number, a dev server link), save it to `bootstrap.json`, then run Step 2 (`--upgrade`), Step 3 when a registration changed, and Step 4. Show only the files that changed.
- A "not made by this skill" item: suggest the `/skill-1-plan` line for it. Do not write it now.
- A template feature left out by **Keep**: merge it into the file as in Step 2.

Then give the updated `git add` line and a commit message for the added files only (for example `chore(claude): add the Codex checks`).

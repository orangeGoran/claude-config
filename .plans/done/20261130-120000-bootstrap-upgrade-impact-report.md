# Plan: Upgrade PR leads with impact, and answers apply at once

- **Base**: main
- **Parent**: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md

## Goal

The owner reads an upgrade PR in one minute and answers it in one message. The PR body starts with what changes in the current setup, what is new, what was left out and what was fixed without asking. Then it asks at most 6 grouped A/B questions, with the recommended answer ticked. A continued upgrade chat applies each answer on the upgrade PR and pushes it, with no second round.

## Context

- Three upgrade runs on 2026-11-29 (an end-to-end test repo, a frontend and a backend) each needed several follow-ups. The owner had to ask "join the questions" in each chat. One PR body had about 70 checkboxes: one per differing CONFIG line. 4 of 8 recommendations kept the repo's own workflow choice, and the owner picked the template for all 4.
- The continued chats thought the run still waited for them (it had ended 8 hours before). So they moved answers to side branches, a later plan or a prompt for a new session. One side PR closed when the upgrade PR merged, and the base branch got the upgrade without its lint fix.
- Owner decisions (2026-11-30, in chat): the template decides the workflow, because every project runs the same pipeline; project commands are never a question; questions are grouped by default; "Fixed without asking" is a section; an answer is a go and ships to the upgrade PR.

## Steps

1. `references/unattended.md`: the template decides the workflow (only project facts keep the repo's form); CONFIG values are never a question; `decisions.json` gets `impact` (changes, added, leftOut, fixed) and question objects (title, facts with one concrete example, 2 options, A recommended); a section for the continued session (read the run status file, work on the upgrade PR branch, commit and push each answer, make an approved template update in the same turn).
2. `scripts/upgrade-run.mjs`: `checkDecisions()` normalizes `impact` and the questions with a new `question()`; `prBody()` gives TLDR, the impact sections, the questions, Verify, After the merge, then a Reference list and collapsed `<details>` blocks for the CONFIG lines and the per-file table; `task.json` names `repo` and `status`.
3. `SKILL.md` and `references/checklist.md`: the same rules for an interactive upgrade.
4. `references/lessons.md`: lesson 31.
5. Tests in `test/bootstrap-upgrade-run.test.mjs`: CONFIG lines are never a question, the impact sections and grouped questions render, `question()` shapes its input, `task.json` names the repo and status file.
6. `changelog.d/20261130-bootstrap-upgrade-impact-report.yaml`.

## How to verify

- `node --test test/bootstrap-upgrade-run.test.mjs test/bootstrap-project.test.mjs` passes.
- `node .claude/scripts/changelog-validate.mjs changelog.d/20261130-bootstrap-upgrade-impact-report.yaml` passes.

## Follow-ups

- The run checks the repo's lint and type check before it opens the PR, and saves the kept CONFIG values into `bootstrap.json` itself: `.plans/20261130-120100-bootstrap-upgrade-ends-clean.md`.

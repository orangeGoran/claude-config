# claude-config

A Claude Code setup in one repo: a local dashboard that runs plan files in the background, plus global rules and skills linked into ~/.claude/. Required reading: `docs/roadmap.md` (the parent plan: goals, architecture, open decisions).

Instruction files are `AGENTS.md`. Each one has a one-line `CLAUDE.md` (`@AGENTS.md`) next to it. Never write rules into a `CLAUDE.md`. When a folder gets its own rules, add an `AGENTS.md` + `CLAUDE.md` pair in that folder: a new folder `AGENTS.md` needs both files and a line in this root file that names it.

## Hard rules

- **Restart after dashboard changes.** After a change to apps/dashboard/server.mjs, the page files in apps/dashboard/page/ or anything they import lands in the main checkout (a merge and git pull, or an edit there), run npm run restart. The live chats run under the chat relay, so a restart keeps them. A pipeline run in a worktree does not restart: the service runs the main checkout, so its report lists the restart under Open items.
- **No npm dependencies.** The scripts use only Node built-ins; package.json has no dependencies, and the page loads browser libraries (Monaco, Mermaid) from a CDN.
- **Public repo: no private data.** The repo is public: files hold no client names, private paths or secrets, and the templates in skills/bootstrap-project/templates/ stay generic (project values come from the interview).
- **Global rules affect every project.** The root CLAUDE.md and the skills/ folders are symlinked into ~/.claude/, so a change there changes every project; keep them short and generic.
- **Never stop processes by name.** Stop a test dashboard or server by its port or PID, never with pkill or killall by name: that once stopped the real dashboard and a live chat.
- **Tests for logic changes.** A change to server or script logic gets a test in the app's test/ folder (apps/<app>/test/) or in the root test/, run with npm test.
- **Docs: current state only.** READMEs and docs describe the current state in simple English (ASD-STE100), one line per paragraph, no change history.
- **Contracts.** The project has no shared contract source yet. When one exists, add it here and take types and enum values only from it.
- **Test data.** Use made-up test data only. Never put real customer data, real names, real addresses or real secrets in a test or a fixture. Example: `"Ana Example"`, `ana@example.test`, a fake key `sk-test-0000`.

## Layout

| Path | What |
| --- | --- |
| `apps/dashboard/` | The dashboard server (server.mjs), the chat relay and the restart command; rules in `apps/dashboard/AGENTS.md` |
| `apps/dashboard/page/` | The dashboard page (page.html, app.js, app.css) and its section modules (`page/js/`) |
| `apps/scout/` | The scout: finds problems in the projects and writes plan proposals |
| `apps/plans-mac/` | Shipyard, the Mac app of the dashboard (Swift shell around the page); rules in `apps/plans-mac/AGENTS.md` |
| `test/` | node --test tests of the skills (each app has its own test/ folder) |
| `scripts/` | Setup, service templates and helper scripts |
| `skills/` | Global skills, symlinked into ~/.claude/skills/ |
| `docs/` | User docs and screenshots |

## Code rules

- Follow the existing pattern. Before you design something new, find how the repo solves the same problem and match it. If you diverge, say why.
- Never hardcode a value that a contract, an enum, a config or an API response gives. Import it.
- After you fix a defect, search sibling code for the same defect, and fix it or report it.
- Doc comments on public functions, in ASD-STE100.
- Add a package only with the owner's yes. Then install its latest version with the package manager, never type a version by hand.
- No secrets in code, config fallbacks or fixtures.

## Plans

- Plans live in `.plans/`, named `YYYYMMDD-HHMMSS-<kebab-slug>.md`. Finished plans move to `.plans/done/`.
- Validation reports live in `.plans/.validations/`. Run reports live in `.plans/auto-runs/` (gitignored).
- `docs/roadmap.md` is the parent plan. Child plans are written one step ahead.
- A big piece of work that needs several plans has its own parent plan: `.plans/YYYYMMDD-HHMMSS-<slug>-parent.md`, which starts with `> **Master plan.**` (no steps, never launched) and holds the ordered child plans, the owner's decisions and the open decisions. A child plan with no file yet is one list item that says `not written yet`. `docs/roadmap.md` links each parent plan. A child plan names its parent plan in its header (`- **Parent**:`).
- Every plan starts only after an explicit "go" from the owner, or when the plans dashboard starts it because the `- **Waits for**:` condition in its header became true (that line is the go). One plan per run.
- When a plan needs an owner decision, do not guess. Write the question down and continue with the steps that do not depend on it.

## Workflow

`/skill-1-plan <what>` (writes the plan, then validates it) → push the plan to `main` → launch it in the plans dashboard → review the draft PR → merge → `bash .claude/scripts/auto-pipeline.sh --cleanup <slug>`.

- `/skill-1-plan` asks the owner one decision at a time, saves `.plans/<file>.md`, then runs `/skill-auto-validate-plan`.
- `/skill-auto-validate-plan` loops (max 4 rounds, or `--max-rounds <1-4>`; it stops after a round with no accepted fix and no open regression): the `plan-validator` agent and Codex (when `codex` is installed) each write a report in `.plans/.validations/`, the valid findings go into the plan, and each round leaves a `-validation-round-<n>.md` decision log. `/skill-validate-plan` is one Claude round with no edits.
- `/apply-validation` checks a pasted review (another agent, another session, a person) against the repo and writes `-external-<n>.md`.
- The dashboard runs `.claude/scripts/auto-pipeline.sh <mode> <plan>`. It creates a worktree `../worktrees/claude-config/<slug>` on branch `auto/<slug>` from `origin/main` and runs `/skill-auto-pipeline` headless: `/skill-2-implement` → `/skill-3-test` → `/skill-4-verify` (`/code-review` loop + rule audit, then `/test-review --fix`) → plan to `.plans/done/` → `/decision-sheet` ("to PR" mode) → one commit for the whole plan → `/skill-5-ship` (draft PR) → `/skill-6-finish`. Modes: stop at verify (nothing committed), full (one local commit), to PR. The report is `.plans/auto-runs/<slug>.md`.
- `/skill-2-implement <plan file>` alone implements one plan in the current tree, with no commits.
- `/skill-3-test` and `/skill-4-verify` also run alone, after a manual `/skill-2-implement`.
- `/skill-4-verify` runs a review loop of max 2 rounds (round 2 only after a behaviour fix), each round one Claude `/code-review` and then one Codex review (`.codex/skills/validate-implementation`, when `codex` is installed; `--no-codex` skips it), then the rule audit. A missing Codex never blocks it.
- `/skill-5-ship` merges `main`, runs the checks, pushes the branch and opens a draft PR. Only when the owner asks.
- `/test-review` checks the tests of a change against the plan (the `test-reviewer` agent). The pipeline runs it inside `/skill-4-verify`.
- `/changelog-entry` writes the `changelog.d/` entry of a change. Every PR adds one, or carries the `no-changelog` label.
- `/decision-sheet` writes the decisions of a change for the reviewer. In "to PR" mode the pipeline runs it before the commit (its fixes go into the one commit); `/skill-5-ship` adds it to the PR.
- `/skill-6-finish <PR#>` finishes a "to PR" run: it fixes the deferred findings, posts the PO comments and the backend issues of the decision policy, merges `main` when the PR has a conflict, tests again and pushes. The pipeline runs it after the PR opened.
- `/plans-parallel` reads `node .claude/scripts/plan-lanes.mjs --json` and proposes which plans can run at the same time.
- The skill names are a contract with the plans dashboard (it looks for `/skill-auto-pipeline <slug>.md` to see a live run, and copies `/skill-auto-validate-plan`). Do not rename them.
- Every skill runs shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs. Headless runs auto-deny compound commands.

## Git

- Branches: main only. `main` is the base branch. PRs go to `main`.
- Never wait for or watch GitHub CI runs (no `gh pr checks --watch`, no polling). After a push the step is done.
- Push only when the owner says so, or as a follow-up on an open PR (next rule). The "to PR" mode counts as that permission, for its own `auto/<slug>` branch only. Never push `main` from an automated run. The exception is `dash push` of the plans dashboard's conductor: one commit with only files below `.plans/`, of a validated plan, or a parent plan, with no questions for the owner. Never force-push.
- **Follow-ups on an open PR: commit and push without asking.** When the current branch is not `main` and has an open PR (`gh pr view --json number,state` says `OPEN`), each change the owner asks for in the chat ships to that PR. Do not hand over `git add` or `git commit` commands. Run the scoped tests and the check-only lint for the touched files; a failure → fix it or report it, and do not push. Stage by path (never `git add -A` or `git add .`; never `.env*`, `.claude/settings.local.json` or the files of another plan), commit with a Conventional Commits message, and `git push origin <branch>`, in the order of the steps below. Name the branch: the run's push rule allows only `git push origin auto/<slug>`, so a plain `git push` asks for permission. When the change makes the PR body wrong (Summary with its links line, Needs you, Findings, Architecture, After merge, the Checks line and its details block), update the body with `gh pr edit <number> --body-file <file>`. This rule overrides a personal "never commit unless asked" rule for this case only.
  A follow-up turn that changes code or answers an open question of the PR (for example a decision box) ends with these steps, in this order. A turn that only answers skips the tests, the lint, the browser test, the commit and the push; it still runs the state check before its PR body edit. An answer that picks an option the PR does not ship (for example "1B" when the PR ships A) is a code change: build and check that option first, then tick its box.
  - Run the scoped tests and the check-only lint for the touched files (above).
  - Run `/skill-3-test` Step 2.5 items 1 to 6 on each screen that the changed files render, also for a code-review fix, and also when the plan's Browser test section is `None` or names other screens. The routes are those screens; the siblings are the other screens that use the same changed component; the plan (in `.plans/done/` after the run) gives only the account and the test data rules. The old code on the app link is before, this tree is after. Answer the skill's other questions from the Step 2.5 table, so it never asks to upload; the routes, the siblings and the findings follow this step, not the table or items 4 and 5. Test at 1440 px and at 390 px. When the change is about live events, use two tabs: change the data in one, check that the other updates. For a fix of a browser-test finding, retake its shots with `QA_PHASE=after` and run `compare.mjs` again. A finding with one clear fix inside this change: fix it and test again before the commit; any other finding goes on the Open line. No screen changed: write "no browser test: no screen changed" on the Done line. It cannot run: say so on the Done and Open lines.
  - An answer that picks another option than the one the PR ships, that goes back to the option the PR ships after an earlier "no", or that unticks a Decided by policy line: write the line `- <question title>: option <letter> (<choice in plain words>), from the owner's answer in the plan chat. Decided by the owner.` under `## Decisions taken for the owner` of `.plans/done/<plan file>` (make the section when it is missing; when a line of that question title is there, replace it, so the newest answer wins). Such a turn is not an answer-only turn: it commits the plan file in the next step and pushes it, with the state check before the push; it runs the tests, the lint and the browser test only when code changed. A branch with no plan in `.plans/done/` keeps the answer only as the box note (`answered: …`).
  - Commit by path.
  - Right before the first remote write (the push; for a turn that only answers, the PR body edit): `gh pr view <number> --json state --jq .state`. Not `OPEN`, or the command fails: push nothing, post nothing, edit no PR body, and report the local commit (or that nothing changed). A push after the merge makes the deleted branch again. A failed push, post or body edit stops the remote steps after it: add the run report Timeline line `follow-up pending: <short sha> — <steps left>` (a turn that only answers writes `no commit` in place of the sha), and say on the Open line what is left. A retry reads that line, reuses that commit (no new commit), runs this state check again before its first remote write, and runs only the steps left.
  - Push: `git push origin <branch>` (never `--force`). A turn that only answers has no push.
  - Read the live PR body (`gh pr view <number> --json body --jq .body`) right before you edit it. Update the sections that this turn made wrong (the verification counts, the findings, the browser-test results and links) and keep every other line and every tick. After the edit, read it again: put back a tick that the edit lost, and say so. A tick made between your read and your edit cannot be seen: ask the owner to check the boxes they ticked in that time.
  - In that edit, tick each box that this turn fixed (append `fixed in <short sha>`) or that the owner answered in this chat (append `answered: <the answer>`). Change no other box. Never untick a box, and never tick a box that still needs the owner.
  - Update the run report (`.plans/auto-runs/<slug>.md` of the main checkout, for an `auto/<slug>` branch): the state of each finding and one Timeline line.
  - End with one short block: `Done:` (what changed, the commit, the checks), `Open:` (what is still open), `Who acts:` (you, the PO on the ticket, another repo's ticket, or nobody: ready to merge).
- Merge style: squash (a squash merge keeps main to one commit per PR).
- Commit messages use Conventional Commits, with no AI attribution.

## Commands

The stack: Node.js 18+ ES-module scripts with no dependencies (`npm test` needs Node 20.11+ for `--test-timeout`), Bash, and a plain JS/CSS browser page. Package manager: npm.

| What | Command |
| --- | --- |
| Install | not available yet |
| Refresh (after a merge) | not available yet |
| Test (full) | `node .claude/scripts/check-slot.mjs full` (runs `npm test` in a check slot) |
| Test (one file) | `node --test <file>` |
| Test (end to end) | not available yet |
| Lint | not available yet |
| Format | not available yet |
| Type check | not available yet |
| Build | not available yet |
| Run usage (one pipeline run) | `node .claude/scripts/run-usage.mjs <run .log>` |
| Test run-usage.mjs | `node --test .claude/scripts/run-usage.selftest.mjs` |
| Suite mark: start (pipeline runs) | `node .claude/scripts/suite-mark.mjs start <suite> --report <report .md> --base <ref>` |
| Suite mark: record (pipeline runs) | `node .claude/scripts/suite-mark.mjs record <suite> --report <report .md>` |
| Suite mark: check (pipeline runs) | `node .claude/scripts/suite-mark.mjs check <suite> --report <report .md>` |
| Suite mark: covers (pipeline runs) | `node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>` |
| Suite mark: scope (pipeline runs) | `node .claude/scripts/suite-mark.mjs scope full --base <ref>` |
| Suite mark: flaky (pipeline runs) | `node .claude/scripts/suite-mark.mjs flaky full --base <ref> --file <path>` |
| Test suite-mark.mjs | `node --test .claude/scripts/suite-mark.selftest.mjs` |
| Run report: lines and finish PR body (pipeline runs) | `node .claude/scripts/run-report.mjs <timeline or edit or finish or pr-body> --report <report .md>` |
| Test run-report.mjs | `node --test .claude/scripts/run-report.selftest.mjs` |
| Test compact-hooks.mjs | `node --test .claude/scripts/compact-hooks.selftest.mjs` |
| Test check-slot.mjs | `node --test .claude/scripts/check-slot.selftest.mjs` |
| Measure /api/state under load | `node apps/dashboard/state-load.mjs load <port>` |
| Compare /api/state of two dashboards | `node apps/dashboard/state-load.mjs compare <portA> <portB>` |
| Migrate the run history to the insights run log | `node apps/dashboard/insights.mjs --migrate` |
| Backfill the old chat turns into the chat usage log | `node apps/dashboard/insights.mjs --backfill-chats` |
| Restart the dashboard service | `npm run restart` (the live chats keep running) |
| Read a group's checklist from the CLI | `node apps/dashboard/dash.mjs ledger <group>` |
| Build and install the Mac app (Shipyard) | `npm run build-app` |
| Run a test dashboard by hand | `DASH_PORT=4911 DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (stop it by its PID) |
| Test cost per file (one at a time) | `node scripts/test-cost.mjs` (options: --json, --busy N, --fail-log FILE, test files; default: the npm test files) |

Skills take commands from this table and from `package.json`. A command that is "not available yet" does not exist: never invent one. Add it here (and to `.claude/settings.json` `permissions.allow`) in the same change that adds it. A pipeline run may use a project row of this table (a row after the standard rows Install to Build, the run-usage rows, the suite-mark rows, the check-slot row and the run-report rows, plus the compact-hooks row) only when an allow rule matches it. A row whose entry in `.claude/bootstrap.json` `stack.extraCommands` has `"run": true` gets that rule, and the launch checks it. The standard rows keep their rules.

The "Test (full)" and "Test (end to end)" rows run their command in a machine-wide check slot (`.claude/scripts/check-slot.mjs`); the note after each shows the command it runs. Without extra arguments the row can wait for a free slot: start it in the background (Bash `run_in_background: true`, `timeout: 7200000`). With a file filter it runs at once.

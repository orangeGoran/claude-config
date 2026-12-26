# claude-config

A Claude Code setup in one repo: a local dashboard that runs plan files in the background, plus global rules and skills linked into ~/.claude/. Required reading: `docs/roadmap.md` (the parent plan: goals, architecture, open decisions).

Instruction files are `AGENTS.md`. Each one has a one-line `CLAUDE.md` (`@AGENTS.md`) next to it. Never write rules into a `CLAUDE.md`. When a folder gets its own rules, add an `AGENTS.md` + `CLAUDE.md` pair in that folder: a new folder `AGENTS.md` needs both files and a line in this root file that names it.

## Hard rules

- **Restart after dashboard changes.** After a change to apps/dashboard/server.mjs, the page files in apps/dashboard/page/, apps/dashboard/features/ or anything they import lands in the main checkout (a merge and git pull, or an edit there), run npm run restart. The live chats run under the chat relay, so a restart keeps them. A pipeline run in a worktree does not restart: the service runs the main checkout, so its report lists the restart under Open items.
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
| `apps/dashboard/` | The dashboard server (server.mjs), the QA report server (features/qa/qa-reports.mjs), the chat relay and the restart command; rules in `apps/dashboard/AGENTS.md` |
| `apps/dashboard/core/` | Shared dashboard server code. |
| `apps/dashboard/bin/` | Hand-run commands; old paths are forwarders. |
| `apps/dashboard/features/` | Feature modules and assets; listed page files use `/features/<name>/<file>`. |
| `apps/dashboard/page/` | The dashboard page (page.html, js/main.js, styles.mjs) and its section modules and CSS files (`page/js/`) |
| `apps/scout/` | The scout: finds problems in the projects and writes plan proposals |
| `apps/ab-test/` | The A/B test harness: the pipeline against a plain Claude session on merged tickets; guide docs/ab-test.md |
| `apps/test-worker/` | The test worker: takes test jobs from the dashboard's test line and runs them on another computer (worker.mjs, start.mjs, bench.mjs) |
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
- **Mac-only tests carry the mark.** A test file that needs macOS (a macOS tool such as `plutil`, `launchctl` or `swiftc`, or a skip on another OS) has the line `// test-worker: macos-only` (or `# test-worker: macos-only`) alone in its first 10 lines, so only a Mac test worker runs it (`.claude/scripts/check-slot.mjs` and `.claude/scripts/check-slot-remote.mjs` read it). See "The Mac-only mark" in `docs/plans-dashboard.md`; `apps/plans-mac/test/build.test.mjs` shows it.
- When `docs/code-conventions.md` exists, read it before you write code. It holds the project's code conventions.

## Plans

- Plans live in `.plans/`, named `YYYYMMDD-HHMMSS-<kebab-slug>.md`. Finished plans move to `.plans/done/`.
- Validation reports live in `.plans/.validations/`. Run reports live in `.plans/auto-runs/` (gitignored).
- `docs/roadmap.md` is the parent plan. Child plans are written one step ahead.
- A big piece of work that needs several plans has its own parent plan: `.plans/YYYYMMDD-HHMMSS-<slug>-parent.md`, which starts with `> **Master plan.**` (no steps, never launched) and holds the ordered child plans, the owner's decisions and the open decisions. A child plan with no file yet is one list item that says `not written yet`. A child plan names its parent plan in its header (`- **Parent**:`).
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
- `/skill-6-finish <PR#>` finishes a "to PR" run: it fixes the deferred findings, posts the PO questions and the backend issues of the decision policy, merges `main` when the PR has a conflict, tests again and pushes. The pipeline runs it after the PR opened.
- `/plans-parallel` reads `node .claude/scripts/plan-lanes.mjs --json` and proposes which plans can run at the same time.
- The skill names are a contract with the plans dashboard (it looks for `/skill-auto-pipeline <slug>.md` to see a live run, and copies `/skill-auto-validate-plan`). Do not rename them.
- Every skill runs shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs. Headless runs auto-deny compound commands.

## Git

- Branches: main only. `main` is the base branch. PRs go to `main`.
- Never wait for or watch GitHub CI runs (no `gh pr checks --watch`, no polling). After a push the step is done.
- Push only when the owner says so, or as a follow-up on an open PR (next rule). The "to PR" mode counts as that permission, for its own `auto/<slug>` branch only. Never push `main` from an automated run. The exception is `dash push` of the plans dashboard's conductor: one commit with only files below `.plans/`, of a validated plan, or a parent plan, with no questions for the owner. Never force-push.
- **Follow-ups on an open PR: commit and push without asking.** When the current branch is not `main` and has an open PR (`gh pr view --json number,state` says `OPEN`), each change the owner asks for in the chat ships to that PR. Do not hand over `git add` or `git commit` commands. Run the scoped tests and the check-only lint for the touched files; a failure → fix it or report it, and do not push. Stage by path (never `git add -A` or `git add .`; never `.env*`, `.claude/settings.local.json` or the files of another plan), commit with a Conventional Commits message, and `git push origin <branch>`, in the order of the steps of `.claude/skills/skill-5-ship/follow-ups.md`. Name the branch: the run's push rule allows only `git push origin auto/<slug>`, so a plain `git push` asks for permission. When the change makes the PR body wrong (Summary with its links line, Needs you, After merge, Findings, Architecture, the Checks line and its details block), update the body with `gh pr edit <number> --body-file <file>`. This rule overrides a personal "never commit unless asked" rule for this case only. Before the first such turn, read `.claude/skills/skill-5-ship/follow-ups.md` and end each such turn with its steps, in order.
- Merge style: squash (a squash merge keeps main to one commit per PR).
- Commit messages use Conventional Commits, with no AI attribution.

## Commands

The stack: Node.js 18+ ES-module scripts with no dependencies (`npm test` needs Node 20.11+ for `--test-timeout`), Bash, and a plain JS/CSS browser page. Package manager: npm.

| What | Command |
| --- | --- |
| Install | not available yet |
| Refresh (after a merge) | not available yet |
| Test (full) | `node .claude/scripts/check-slot.mjs full` (runs `npm test` in the test line) |
| Test (one file) | `node .claude/scripts/check-slot.mjs one <file>` (runs `node --test <file>` in the test line) |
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
| Suite mark: covers e2e (pipeline runs) | `node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>` |
| Suite mark: covers full (pipeline runs) | `node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref>` |
| Suite mark: scope (pipeline runs) | `node .claude/scripts/suite-mark.mjs scope full --base <ref>` |
| Suite mark: flaky (pipeline runs) | `node .claude/scripts/suite-mark.mjs flaky full --base <ref> --file <path>` |
| Test suite-mark.mjs | `node --test .claude/scripts/suite-mark.selftest.mjs` |
| Run report: lines and finish PR body (pipeline runs) | `node .claude/scripts/run-report.mjs <timeline or edit or finish or map or pr-body or sheet> --report <report .md>` |
| Test run-report.mjs | `node --test .claude/scripts/run-report.selftest.mjs` |
| Ship: git facts, tree mark, commit, merge and stacked base (pipeline runs) | `node .claude/scripts/ship.mjs <preflight or case or commit or merge or base> --report <report .md>` |
| Test ship.mjs | `node --test .claude/scripts/ship.selftest.mjs` |
| Test compact-hooks.mjs | `node --test .claude/scripts/compact-hooks.selftest.mjs` |
| Test big-file-guard.mjs | `node --test .claude/scripts/big-file-guard.selftest.mjs` |
| Test test-line-guard.mjs | `node --test .claude/scripts/test-line-guard.selftest.mjs` |
| Test check-slot.mjs | `node --test .claude/scripts/check-slot.selftest.mjs` |
| Lane check: plan | `node .claude/scripts/lane-check.mjs plan <plan .md>` |
| Lane check: diff (pipeline runs) | `node .claude/scripts/lane-check.mjs diff --base <ref>` |
| Test lane-check.mjs | `node --test .claude/scripts/lane-check.selftest.mjs` |
| Review patch (lean reviewer of verify) | `node .claude/scripts/review-patch.mjs --base <ref> --out <.plans/ file>` |
| Test review-patch.mjs | `node --test .claude/scripts/review-patch.selftest.mjs` |
| Codex step: mark, check, stays, finish, sort and open (pipeline runs) | `node .claude/scripts/codex-step.mjs <mark or check or stays or finish or sort or open>` |
| Test codex-step.mjs | `node --test .claude/scripts/codex-step.selftest.mjs` |
| Revert checks (test review) | `node .claude/scripts/revert-checks.mjs --checks <checks .json> --report <report .md>` (option: --baseline) |
| Measure /api/state under load | `node apps/dashboard/state-load.mjs load <port>` |
| Compare /api/state of two dashboards | `node apps/dashboard/state-load.mjs compare <portA> <portB>` |
| Migrate the run history to the insights run log | `node apps/dashboard/insights.mjs --migrate` |
| Backfill the old chat turns into the chat usage log | `node apps/dashboard/insights.mjs --backfill-chats` |
| Restart the dashboard service | `npm run restart` (the live chats keep running) |
| Set up Telegram messages (after the token is in `~/.claude/pipeline-dashboard/telegram.json`) | `node apps/dashboard/features/telegram/setup.mjs` |
| Read a group's checklist from the CLI | `node apps/dashboard/dash.mjs ledger <group>` |
| Read the request totals of the dashboard | `node apps/dashboard/dash.mjs requests` (options: --hours N, --json) |
| Build and install the Mac app (Shipyard) | `npm run build-app` |
| Run a test dashboard by hand | `DASH_PORT=4911 DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (stop it by its PID) |
| Test cost per file (one at a time) | `node scripts/test-cost.mjs` (options: --json, --busy N, --fail-log FILE, test files; default: the npm test files) |
| Test stage cost of finished runs (main checkout) | `node scripts/test-stage-cost.mjs --run <slug>:<pr> [--run …] [--cut <path>] [--json]` (hand-run only) |
| Start a test worker (asks for the settings, saves them, a later start uses them) | `npm run worker` (options after `--`: `--ask`, `--yes`, `--config <file>`) |
| Speed benchmark (this computer) | `node apps/test-worker/bench.mjs` (options: --runs N, --json) |
| A/B test: prepare a ticket | `node apps/ab-test/ab.mjs prepare --ticket <n> --pr <n>` (hand-run only) |
| A/B test: run side B | `node apps/ab-test/ab.mjs run-b --ticket <n>` (hand-run only) |
| A/B test: run side B with a plan | `node apps/ab-test/ab.mjs run-b --ticket <n> --plan <repo path>` (hand-run only) |
| A/B test: side A of a merged run | `node apps/ab-test/ab.mjs side-a --ticket <n> --slug <slug>` (hand-run only) |
| A/B test: judge a ticket | `node apps/ab-test/ab.mjs judge --ticket <n>` (hand-run only) |
| A/B test: the round report | `node apps/ab-test/ab.mjs report --round <1 or 2> --notes <file>` (hand-run only) |
| A/B test: status | `node apps/ab-test/ab.mjs status` (hand-run only) |
| A/B test: re-measure the B runs and the experiment 2 stages | `node apps/ab-test/ab.mjs rescan --ticket <n>` (hand-run only) |
| A/B test: remove a sandbox | `node apps/ab-test/ab.mjs cleanup --ticket <n>` (hand-run only) |
| A/B test: check the targets | `node apps/ab-test/ab.mjs targets --check 1` (hand-run only) |
| A/B test: experiment 2 variants of a ticket | `node apps/ab-test/ab.mjs variants --ticket <n>` (hand-run only) |
| A/B test: judge v2 of a ticket | `node apps/ab-test/ab.mjs judge2 --ticket <n>` (hand-run only) |
| A/B test: judge v3 of a ticket | `node apps/ab-test/ab.mjs judge3 --ticket <n>` (hand-run only) |
| A/B test: experiment 2 variants of a target ticket | `node apps/ab-test/ab.mjs variants --target <key> --ticket <n> --only C3,C4` (hand-run only) |
| A/B test: judge v3 of a target ticket | `node apps/ab-test/ab.mjs judge3 --target <key> --ticket <n> --variants B,C3,C4` (hand-run only) |
| A/B test: the experiment 2 report of the targets | `node apps/ab-test/ab.mjs report --exp 2 --targets <k1,k2>` (hand-run only) |
| A/B test: the experiment 2 report | `node apps/ab-test/ab.mjs report --exp 2 --notes <file>` (hand-run only) |

Skills take commands from this table and from `package.json`. A command that is "not available yet" does not exist: never invent one. Add it here (and to `.claude/settings.json` `permissions.allow`) in the same change that adds it. A pipeline run may use a project row of this table (a row after the standard rows Install to Build, the run-usage rows, the suite-mark rows, the check-slot row, the run-report rows, the ship rows, the lane-check rows, the review-patch rows, the codex-step rows and the revert-checks row, plus the big-file-guard row, the test-line-guard row and the compact-hooks row) only when an allow rule matches it. A row whose entry in `.claude/bootstrap.json` `stack.extraCommands` has `"run": true` gets that rule, and the launch checks it. The standard rows keep their rules.

The three test rows ("Test (full)", "Test (one file)" and "Test (end to end)") run their command in the machine-wide test line (`.claude/scripts/check-slot.mjs`); the note after each shows the command it runs. The running tests of the machine together hold at most the core budget. A row can wait in the line first, also with a file filter: start each of the three rows in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`. That call returns when the run ends, with its exit code and the last 40 lines; exit 124 means still running, so run the same wait again. Never write a sleep or until loop that greps the output file: the test output has no `# pass` line, so such a loop runs to its timeout. A Claude hook (`.claude/scripts/test-line-guard.mjs`) blocks a test runner command outside the line (`node --test`, `npm test`, the commands of these rows) and names the row to run. Codex gets no hook: it runs only these rows.

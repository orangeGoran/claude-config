# Shipyard

<img src="apps/dashboard/page/icon.svg" alt="Shipyard logo" width="96">

**Shipyard is not a harness. It is one layer higher: an orchestrator that starts harnesses (Claude Code, Codex) and tells them what to do, step by step: plan, implement, test, review, open a PR.**

You give it your repos and your priorities. It writes plans, runs them in the background, several at once, each in its own git worktree, and hands you draft PRs to merge. You decide; the agents do the typing.

This repo (`claude-config`) holds three things: the Shipyard dashboard (in the browser or as a Mac app), global rules and skills linked into `~/.claude/`, and the pipeline scripts that each project gets.

https://github.com/user-attachments/assets/bb0094ab-ea6c-46b2-bf78-75e14dfaa7d3


## How it works, in one example

Ana has three repos of one product: `acme-api`, `acme-web` and `acme-e2e`. Today she wants language support (ticket #41), then a language picker (#42).

1. **Add the projects.** The guide on the dashboard finds her repos, checks each one, and adds them with one click. A repo that is not ready gets a prompt that fixes it.
2. **Group them.** She clicks **Group these repos**: the three repos become the group `acme`, with one checklist and one **conductor**, an AI chat that runs the group.
3. **Make a sprint.** She types in the conductor chat: "Today: #41 language support, then #42. If time runs out, #41 first." The conductor proposes the sprint `lang-demo` with a goal, a deadline and a checkpoint. She clicks **Confirm**.
4. **The work starts.** The conductor asks each repo's lead chat for a plan, validates it, and starts it. Each plan runs in its own worktree through the same steps: implement → test → review (Claude and Codex) → draft PR.
5. **Tests on more machines.** A Mac mini on the desk runs as a test worker. When the laptop's cores are busy, waiting test parts go to the Mac mini.
6. **She reviews.** "Needs you now" shows `Merge PR #12 (#41)`. She reads the decision sheet in the PR, merges it, and the conductor starts the next plan. At 14:00 she gets one notification: "Checkpoint reached".
7. **Her own questions.** Any time, she opens a chat in a project ("Where do we load the translations?") next to the running work.

## Why

| Problem | What this repo does |
| --- | --- |
| **You babysit it.** One task runs in your terminal, and you approve each step. | Plans run in the background, with their permissions set up front, several at once, each in its own git worktree. You come back to a draft PR. |
| **You are the orchestrator.** You decide which repo does what next, start each step, and copy results from one chat to the next. | A conductor per group of repos turns your priorities into a sprint, starts the plans in order, and tells you only what needs you. |
| **You lose track.** Plans, runs and PRs are spread across repos and clients. | One page shows every project, what runs, and what waits for you, pinned to the top. |
| **One harness, one opinion.** Code that one model wrote, the same model reviews. | Each step can use Claude or Codex. By default each review round has one Claude review and one Codex review. |
| **Tests are slow on a busy laptop.** | One test line shares the cores of the computer, and test workers on other machines take the parts that wait. |
| **Your setup drifts.** Rules and skills get copied by hand to each machine. | `CLAUDE.md` and the skills live here, under version control, and are symlinked into `~/.claude/`. A template change upgrades every project, one project first. |

## Quick start

The three commands below download this repo and set it up. Setup asks which parts you want: the global rules and skills, the dashboard, or both. It asks again before each change, so nothing happens without your yes.

You need [Claude Code](https://claude.ai/code), git and Node 18 or newer. The dashboard part also needs macOS and [Homebrew](https://brew.sh). On Linux, you can still run the dashboard by hand: `node apps/dashboard/server.mjs`. [Codex](https://github.com/openai/codex) is optional: without it, Claude does every step.

```bash
# Download this repo to ~/Workspace/claude-config
git clone https://github.com/orangeGoran/claude-config.git ~/Workspace/claude-config

# Go into it
cd ~/Workspace/claude-config

# Set it up: asks which parts you want and confirms each change (--yes skips the questions)
scripts/setup.sh
```

### After setup

Setup opens your dashboard at **[https://shipyard.test](https://shipyard.test)** (or the domain you typed), in Shipyard (the Mac app) when you built it, else in the browser. Next:

1. **Add your projects.** The guide on the dashboard finds your repos and walks you through it. Step by step with screenshots: [Add a project to the dashboard](docs/add-project.md).
2. **Give a project the pipeline.** In Claude Code, in the project, run `/bootstrap-project`. It asks a short interview and adds the plan → implement → test → verify → ship skills and scripts.
3. **Write a plan.** Press ⌃N, pick **New plan**, and say what you want. The chat asks its questions and saves the plan in `.plans/`. Or put a Markdown file there by hand.
4. **Launch it.** Open the plan and click **▶ Launch now**. Come back to a draft PR.
5. **Group repos that share work.** Click **Group these repos** in the sidebar, turn on the conductor, and tell it your priorities.

Skipped the dashboard part? Run `node apps/dashboard/server.mjs` and open [http://127.0.0.1:4899](http://127.0.0.1:4899).

To change your choices later, run `scripts/setup.sh` again. Every question it asks: [docs/setup.md](docs/setup.md).

## What's inside

### The dashboard (Shipyard)

The full guide: [docs/plans-dashboard.md](docs/plans-dashboard.md).

- **Plans and runs**: the plan files of all your projects on one page, a board by step, a launch queue, and a live view of each run with its report and its Claude session. [Guide](docs/plans-dashboard.md#how-a-plan-gets-launched)
- **The pipeline**: each plan runs in its own worktree: implement → test → verify (code review and test review) → draft PR → finish. Pick where it stops: after verify, one local commit, or a draft PR. [Guide](docs/plans-dashboard.md#pipeline-modes-and-run-reports)
- **Claude or Codex per step**: one setting picks the engine for implement, test, code review and test review. [Guide](docs/plans-dashboard.md#engine-per-pipeline-step)
- **Groups and the checklist**: repos that share work get one checklist: what needs you, each ticket across the repos, with its plans and PRs. [Guide](docs/plans-dashboard.md#groups-and-the-checklist)
- **The conductor**: one AI chat per group. It reads every event of the group (merged PRs, finished runs), sends work to the lead chat of each repo, and starts validated plans. [Guide](docs/plans-dashboard.md#the-conductor)
- **Sprints**: a short, ordered list of tickets with a goal, a deadline and checkpoints. The conductor proposes it, you confirm it, and sprint plans get the run slots first. [Guide](docs/plans-dashboard.md#sprints)
- **Chats**: your own Claude chat in any project, in tabs and split panes, next to the running work. Start in the background and come back later. [Guide](docs/plans-dashboard.md#new-session)
- **Test line and test workers**: one line of test runs per computer, inside a core budget. Other computers (for example a Mac mini or a Linux box) join as test workers and run the parts that wait. [Guide](docs/plans-dashboard.md#test-workers)
- **Alerts**: a notification when a run needs you, and optional Telegram messages. [Guide](docs/plans-dashboard.md#alerts)
- **Insights**: what the runs cost and how far the plans got, per project and period. [Guide](docs/plans-dashboard.md#insights)
- **Fleet waves**: a template change upgrades every project by itself, one project first. [Guide](docs/plans-dashboard.md#fleet-waves)
- **Shipyard** (optional Mac app): the dashboard in its own window, with the ⌘ keys that a browser keeps for itself. Closing the window only hides it, so runs and chats keep going. `npm run build-app` builds it. [Guide](docs/plans-dashboard.md#mac-app)

### Scout

Looks for work every morning (red CI, flaky tests, stuck PRs, security alerts, production errors, slow endpoints) and proposes it on the dashboard. You confirm before anything is planned. [Guide](docs/scout.md)

### Global rules and skills

- **`CLAUDE.md`**: global rules, loaded in every project.
- **Skills**: each one is optional. A project skill with the same name wins over the global one.

| Skill | What it does |
| --- | --- |
| [`/bootstrap-project`](skills/bootstrap-project/SKILL.md) | Sets up a repo for the dashboard in one go: AGENTS.md, the numbered skill chain, the pipeline scripts, `.plans/` and the registration. Asks a short interview first. `--upgrade` shows what changed in the templates. |
| [`/commit-message`](skills/commit-message/SKILL.md) | Writes a Conventional Commits message for your changes. Never commits. |
| [`/pr`](skills/pr/SKILL.md) | Opens a pull request from one branch into another. For `staging`, in a project with the package script `changelog:release`, it checks the version first and, when it is wrong, asks before it pushes the right one. |
| [`/hand-review`](skills/hand-review/SKILL.md) | Walks you through a diff one stop at a time. |
| [`/merge-review`](skills/merge-review/SKILL.md) | Explains a merge: what users see, what to check, what changed inside. |
| [`/merge-parent`](skills/merge-parent/SKILL.md) | Merges the parent branch (usually `develop`) in, fixes conflicts, checks and pushes. |
| [`/browser-usability-test`](skills/browser-usability-test/SKILL.md) | Tests a page of your local app in a real browser and reports bugs with evidence. Needs `npm install --prefix skills/browser-usability-test` once. |

To install a skill that was added after your setup, run `scripts/setup-claude.sh` again, or link it by hand: `ln -s ~/Workspace/claude-config/skills/<name> ~/.claude/skills/<name>`. Start a new Claude Code session after that.

## Working on this repo

This repo uses its own pipeline. The rules for each change are in [AGENTS.md](AGENTS.md), and the parent plan is [docs/roadmap.md](docs/roadmap.md) (with links to the parent plans of big work).

The stack: Node.js 18+ ES-module scripts with no dependencies (`npm test` needs Node 20.11+ for `--test-timeout`), Bash, and a plain JS/CSS browser page. Package manager: npm.

1. `/skill-1-plan <what>` writes the plan in `.plans/` and validates it.
2. Push the plan to `main` and launch it in the dashboard.
3. The run implements, tests and verifies the plan in its own worktree, then opens a draft PR.
4. Review and merge the PR, then run `bash .claude/scripts/auto-pipeline.sh --cleanup <slug>`.

| What | Command |
| --- | --- |
| Test (full) | `node .claude/scripts/check-slot.mjs full` (runs `npm test` in the test line) |
| Test (one file) | `node .claude/scripts/check-slot.mjs one <file>` (runs `node --test <file>` in the test line) |
| Restart the dashboard service | `npm run restart` (the live chats keep running) |
| Build and install the Mac app (Shipyard) | `npm run build-app` |
| Start a test worker on another computer | `npm run worker` |
| Run usage (one pipeline run) | `node .claude/scripts/run-usage.mjs <run .log>` |
| Run a test dashboard by hand | `DASH_PORT=4911 DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (stop it by its PID) |
| Record the screenshots and the demo video | `node scripts/docs-media.mjs` (screenshots), `node scripts/docs-media.mjs --video` (video) |

`AGENTS.md`, section **Commands**, has the full list. Plans live in `.plans/` (rules: the **Plans** section of [AGENTS.md](AGENTS.md#plans)). Run reports live in `.plans/auto-runs/`, which git ignores.

## Author

Goran Tubic ([@orangeGoran](https://github.com/orangeGoran))

## License

[FSL-1.1-ALv2](LICENSE) (Functional Source License 1.1, Apache 2.0 future license, a [Fair Source](https://fair.io/) licence). You can read, use, change and share the code for any purpose except a competing commercial product or service. Each version becomes available under Apache 2.0 two years after its release. Versions published before 2026-12-08 stay available under the MIT licence.

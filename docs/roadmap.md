# claude-config: roadmap

A Claude Code setup in one repo: a local dashboard that runs plan files in the background, plus global rules and skills linked into ~/.claude/.

This is the roadmap: the goals and the architecture of the repo, and the list of parent plans. Each change gets its own child plan in `.plans/`. A big piece of work gets its own parent plan, `.plans/<YYYYMMDD-HHMMSS>-<slug>-parent.md`, listed below. `/skill-1-plan` and the `plan-validator` agent read this file.

## Goals

- Run Claude Code plans in the background, several at once, each in its own git worktree, and come back to a finished draft PR.
- Show the plans of every registered project on one page: what runs, what waits for the owner, what is done.
- Keep the global rules (`CLAUDE.md`) and skills (`skills/`) under version control, linked into `~/.claude/`, so a `git pull` brings a change to every machine.
- Let the owner drive the dashboard from the keyboard, in a native Mac app, Shipyard (the "Shipyard" phases below).

## Architecture

- **Server:** `apps/dashboard/server.mjs`, one Node process with no dependencies. It reads the registry (`~/.claude/pipeline-projects.json`), the plan files, the run reports and `gh`, and serves the page and the `/api/*` endpoints on 127.0.0.1:4899. It accepts only local host names and same-origin requests.
- **Page:** `apps/dashboard/page/` (`page.html`, `app.js`, `app.css`), inlined into one page by the server. It polls `/api/state` every 5 s. All clients share one state build for 1 s from its start by default (`DASH_STATE_CACHE_MS`). It keeps per-viewer settings in `localStorage`.
- **Service:** a launchd login service (`scripts/launchd/com.plans-dashboard.plist.template`) runs the main checkout's server; Caddy (`scripts/caddy/plans.caddy.template`) serves it as https://shipyard.test. `npm run restart` restarts it.
- **Mac app:** `apps/plans-mac/` (`npm run build-app`) is an optional AppKit + WKWebView window around the page, with the ⌘ menu keys; it calls the page only through `window.dashboard`.
- **Chats:** each plan's chat runs `claude` under `apps/dashboard/chat-relay.mjs`, outside the service, so chats survive a restart.
- **Runs:** a project's `.claude/scripts/auto-pipeline.sh` starts a worktree on `auto/<slug>` and runs `/skill-auto-pipeline` headless; the report goes to `.plans/auto-runs/<slug>.md`.
- **Scout:** `apps/scout/scout.mjs` (its own launchd job) looks for problems in the projects and writes plan proposals.
- **Skills:** `skills/` holds the global skills; `skills/bootstrap-project/` sets up a project for the dashboard from templates.

## Parent plans

- **Shipyard (Mac app)** — [.plans/20261122-151056-plans-mac-app-parent.md](../.plans/20261122-151056-plans-mac-app-parent.md): a native Mac app around the dashboard, with keyboard shortcuts for sessions. Phase 1 (session tabs and ⌘K, see [plans-dashboard.md](plans-dashboard.md#tabs-and-keyboard-shortcuts)) is built; phase 2 is split into 2a and 2b (the native parts); 2a (the app shell) is built ([plans-dashboard.md](plans-dashboard.md#mac-app)); 2b (the native parts, `.plans/20261127-230104-plans-mac-native-parts.md`) is planned; phase 3 is not written yet.

- **Move the apps out of `scripts/`** — built: [.plans/done/20261122-152506-move-apps-out-of-scripts.md](../.plans/done/20261122-152506-move-apps-out-of-scripts.md). The dashboard (`apps/dashboard/`: `server.mjs`, `page/`, `chat-relay.mjs`, `restart.mjs`) and the scout (`apps/scout/scout.mjs`) live in `apps/`, each with its own `test/` folder; `scripts/` holds setup and helper scripts. Each Mac runs `scripts/setup-macos.sh` again, so the login service starts `apps/dashboard/server.mjs`. It runs before Mac app phase 1 (owner decision 2026-11-22).

- **Orchestrator** — [.plans/20261123-100855-orchestrator-parent.md](../.plans/20261123-100855-orchestrator-parent.md): one parent session per project group that gives work to a lead session per repo, reacts to merges and contracts commits by itself, sends product questions to the PO on GitHub, and brings the owner only decisions and draft PRs. Full autopilot from a new ticket to a draft PR (owner decision 2026-11-23). Five phases; phase 1 (event watcher and `Waits for:` plans, `.plans/done/20261123-102654-event-watcher-and-waits-for.md`) is done; phase 2 is split into 2a (groups, the ledger and the checklist, `.plans/20261127-195706-groups-ledger-checklist.md`, planned) and 2b (`plan-lanes.mjs` waiting state, `.plans/20261127-224222-plan-lanes-waiting-state.md`, planned); phase 5 (contracts autopilot and template fixes, `.plans/20261127-230101-contracts-jump-autopilot.md`) is planned; phase 3 has its own parent plan, [.plans/20261129-172836-conductor-parent.md](../.plans/20261129-172836-conductor-parent.md) (the conductor chat, lead chats, sprints, sprint branches), and its plan 3a (`.plans/20261129-172837-conductor-chat-and-events.md`) is planned; phase 4 is not written yet; the watcher follow-ups (lane holds, `Waits for:` resets, saved wait results, `.plans/20261130-100001-watcher-lane-followups.md`) are planned. The conductor acts for the owner; only PR merges stay with the owner. Open decisions are in the parent plan.

- **Bootstrap fleet upgrade** — [.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md](../.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md): every registered project upgrades its bootstrap-project scaffolding by itself, in a worktree, and ends in a draft PR; template updates come back as one collector PR per wave. Canary first, questions in the PR, auto-merge last (owner decisions 2026-11-24). Five phases; phase 1 (`.plans/20261124-123513-bootstrap-upgrade-run.md`) is built (PR #8); phase 2 (template updates collector, `.plans/20261127-230103-template-updates-collector.md`) is planned; phase 3 (waves: canary first, then the followers, and a Fleet drawer, `.plans/20261130-100003-fleet-waves.md`) is planned; phases 4–5 are not written yet.

- **Pipeline diet** — done: [.plans/done/20261124-225819-pipeline-diet-parent.md](../.plans/done/20261124-225819-pipeline-diet-parent.md): fewer tokens per unattended run in every bootstrapped project, and Codex findings that are fixed before the commit; a defect whose cause is in another repo becomes a ticket there by itself (owner decisions 2026-11-24). Three plans; plan 1 (`.plans/done/20261124-161043-pipeline-diet-templates.md`) is done, plan 2 (tickets for defects of another repo, `.plans/done/20261127-230102-cross-repo-defect-tickets.md`) is done, plan 3 (`.plans/done/20261125-210049-review-loop-caps.md`: plan validation max 4 rounds with an early stop, Codex in verify by default) is done.

- **Plans Insights** — [.plans/20261126-113131-plans-insights-parent.md](../.plans/20261126-113131-plans-insights-parent.md): an Insights page on the plans dashboard with the spend per week and per project, the cost per phase and the plan counts, read from a run log of finished runs that the dashboard writes (owner decisions 2026-11-26). Plan 1 (`.plans/done/20261126-113132-insights-ledger.md`: the insights run log) and plan 2 (`.plans/done/20261127-230105-insights-page.md`: the Insights page) are done; plan 3 (more panels: most expensive runs, run outcomes, speed, waiting for you, quota, scout, `.plans/20261130-100004-insights-more-panels.md`) is planned; plan 4 (quality panels) is not written yet.

- **Hands-off pipeline runs** — [.plans/20261127-233245-hands-off-pipeline-parent.md](../.plans/20261127-233245-hands-off-pipeline-parent.md): after a "to PR" run the owner only looks at the screens and merges. A decision policy answers the standing questions, a finish step fixes the deferred findings, posts the PO comments and backend issues and merges the base, and open auto/* PRs stay up to date by themselves. Six plans, all planned (owner decisions Q1 to Q3 of 2026-11-29): 1 the decision policy (`.plans/20261129-085801-hands-off-decision-policy.md`), 2 the PR body leads with the evidence (`.plans/20261129-085802-pr-body-evidence-first.md`), 3 the finish step (`.plans/20261129-085803-pipeline-finish-step.md`), 4 open PRs stay up to date (`.plans/20261129-085804-keep-auto-prs-updated.md`), 5 the permission gaps (`.plans/20261129-085805-pipeline-permission-gaps.md`), 6 the dashboard PR tab (`.plans/20261129-094556-dashboard-pr-tab-evidence-first.md`).

- **Project picker** — [.plans/20261129-154259-project-picker-parent.md](../.plans/20261129-154259-project-picker-parent.md): one header control narrows the dashboard to one project or one group of repos (sidebar, run strip, counters, open-plan tabs, Board), a link or an alert of another project switches to it, and a mute per project silences its alerts (owner decisions 2026-11-29). Two plans: 1 the picker (`.plans/done/20261129-154300-project-picker.md`) is done, 2 the mute per project (`.plans/20261130-100002-mute-per-project.md`) is planned.

## Open decisions

- None at the repo level. Each parent plan lists its own open decisions.

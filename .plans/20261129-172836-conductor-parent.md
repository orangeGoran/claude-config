# Plan: The conductor and sprints (orchestrator phase 3) — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main
- **Parent**: .plans/20261123-100855-orchestrator-parent.md (phase 3)

## Goal

One AI chat per project group, the conductor, does the coordination that the owner does by hand today: it gets every watcher event, gives work to up to 3 lead chats per repo, and works through sprints (a short, ordered list of tickets with a deadline). The owner pastes a priority request, confirms the sprint, and comes back to draft PRs.

## Example, end to end

1. The group `acme` has the repos `acme-api` and `acme-web`. The owner turned the conductor on.
2. The owner pastes a request: "Today: #41 language support, then #42. If time runs out, #41 first. MUST bugs after that: #50, #51."
3. The conductor writes the sprint file `sprints/lang-demo.md` (3c): goal, deadline, ordered tickets, checkpoints, holds, cut rule.
4. The conductor tells the `acme-api` lead chat to plan #41 (3b). The plan gets `- **Sprint**: lang-demo`.
5. The run opens a PR; the owner merges it on GitHub. The watcher writes `pr-merged acme-api #7`.
6. The server sends the conductor one message with the events since its last turn (3a). The conductor tells the `acme-web` lead chat to plan the frontend part of #41.
7. The owner sees one notification per checkpoint and one draft PR per plan.

## Decisions taken by the owner (2026-11-29)

- **Q1 A — a new chat kind.** The conductor is a "group chat" with the key `group:<group>` and the slug `conductor`. It runs in the group folder `~/.claude/pipeline-dashboard/groups/<group>/`, next to `ledger.md`. No placeholder plan file. This also takes the Shipyard parent plan's open decision "where a chat without a plan lives".
- **Q2 A — events in one batch.** The server collects the events of the group in a queue file and sends one message when the conductor is idle. It never sends an event into a turn that runs.
- **Q3 A — the server wakes the conductor.** When the conductor's `claude` process is stopped (15 minutes idle), the next batch starts it again. Only a group with the conductor turned on (a group setting, off by default) gets this.
- **Q4 A — a fresh session at a token limit.** When the conductor's context reaches a fixed number of tokens (a group setting, default 200,000, not a percent of the 1M window), the server first asks the old session to write its notes to `ledger.md`, then starts a new session that reads the files. Claude Code's auto-compact is not the plan.
- **Sprints: one conductor per group.** A sprint is a file, not a chat. One conductor handles all sprints of its group, and gives run slots (the launch queue's limit for the whole computer) to the sprints in priority order.
- **Sprint branches: chosen per sprint, default "on the base branch".** A short sprint works on the repo's base branch, as today. A long sprint with breaking changes (contracts move, the frontend does not follow yet) gets a branch `sprint/<name>` in each repo of the group, gets the base branch merged in daily, and merges back once, in order. The conductor proposes the kind; the owner confirms.
- **A plan with no sprint works exactly as today.** It gets a worktree from the repo's base branch, a branch `auto/<slug>` and a PR to the base branch. Launch, `Waits for:` and the launch gate do not change. Every plan below keeps this.

## Decisions taken by the owner (2026-12-03)

- **1A — up to 3 lead chats per repo.** The conductor can run up to 3 planning sessions in one repo at the same time, one chip per lead chat in the checklist (plan 3f).
- **2A — the conductor answers the plan questions that the sprint decides.** When an active sprint, an earlier owner answer or the owner's request decides a question under `## Questions for the owner`, and it is not about data loss, security or access, a breaking contract, production impact or a fact only the owner or the PO knows, the conductor answers it and lists it under `Decided by me:` (plan 3f).

## Plans, in order

1. **3a — The conductor chat and event delivery** — `.plans/done/20261129-172837-conductor-chat-and-events.md` (built). The group chat kind (Q1 A), the group settings file (on/off, fresh-session limit), the event queue and the batch message (Q2 A), the wake-up (Q3 A), the fresh session at the limit (Q4 A), a `dash` CLI (`ledger`, `events`, `plan` read; `note` appends a line to the ledger's `## Notes`), and the conductor chat beside the ☑ Checklist. The conductor reads and advises; it writes only ledger notes and does not launch anything yet. The owner can try it alone: turn the conductor on, merge a PR, and the event arrives in the chat.
2. **3b — Lead chats and conductor actions** — `.plans/done/20261130-130001-conductor-lead-chats.md` (built). One lead chat per repo (a group-chat-like chat in the repo root), `dash send <project> <text>`, `dash launch <project> <slug>`, engineering decisions batched into one owner message, the "how many validation rounds?" question (`--max-rounds`, orchestrator phase 3 owner input), and the plan's `## Decisions taken for the owner` shown before launch. Decided in the plan (D1, the owner let the planner decide, 2026-11-30): `dash launch` has no confirm step; it has the same access as every route (4A), refuses a plan that is not pushed and validated or that has questions for the owner, and starts the plan through the watcher's guards at the next tick.
3. **3c — Sprints on the base branch** — `.plans/done/20261130-150001-conductor-sprints.md` (built). The sprint file `groups/<group>/sprints/<name>.md` (goal, deadline, ordered tickets, checkpoints, holds, cut rule, "everything else waits"), the plan header line `- **Sprint**: <name>`, the conductor turning a pasted priority request into a sprint the owner confirms, run slots by sprint priority, one notification per checkpoint, and the sprint view in the ☑ Checklist. It replaces the daily ticket proposal of orchestrator decision Q5. The order comes from the owner's request, as the ordered tickets of the sprint that the owner confirms; a ticket that is already in another proposed or active sprint is noted, not refused (D18, owner 2026-12-02).
   - **3c-2 — Sprints from a board column** — `.plans/done/20261202-214358-conductor-board-columns.md` (built). One GitHub Projects board per group (`conductor.json` `board`), `dash board <group> ["<column>"]` (the `Status` column's open issues, with the tickets already in a sprint marked), and the conductor proposing a sprint from a column (owner decision 2026-12-02, "B").
   - **3e — The go** — `.plans/done/20261203-205827-conductor-go.md` (built). The conductor acts on its own: `dash push` (one commit of validated plan files to the base branch, owner decision Q1 = A, 2026-12-03), `dash upgrade`, `dash jump`, `dash merge-parent`, the upgrade and contracts lines in `dash ledger`, a changed intro sent to a running session, and less event noise. It writes to the owner only for a merge, a failure, or a decision with big consequences that the ticket and the plan do not answer; only such a message ends with numbered `[conductor]`/`[you]` steps and the go (`go all`, `go 1-3, skip 4`). Owner decision 2026-12-04, at the merge of main's own one-plan `dash push`: keep the stricter push of 3e, and push READY plans with no go. It replaces 3b D18 (the owner pushes plans).
   - **3f — Lead slots and sprint answers** — `.plans/done/20261203-222518-conductor-lead-slots.md` (built). Up to 3 lead chats per repo (`lead`, `lead-2`, `lead-3`: `dash send --new` takes a free one, `--lead <1-3>` names one, one checklist chip per slot), and the conductor answering the plan questions that an active sprint, an earlier owner answer or the owner's request decides (`Decided by me:` in its owner message, `- **Conductor (<source>):**` in the plan).
4. **3d — Long sprints on a sprint branch.** Not written yet. A plan's `- **Base**:` line becomes the base of its run (`auto-pipeline.sh` today uses one fixed `BASE_BRANCH` per repo), with no `Base:` line meaning the repo's base branch as today; `sprint/<name>` in every repo of the group; the contracts on a sprint branch; the daily merge of the base branch into the sprint branch (`/merge-parent`); the ordered merge-back (backend, contracts, frontend). Deploy branches (owner, 2026-12-07): by default staging deploys from `staging` and production from `main`; a project setting can change them. Contracts (checked in a real group, 2026-12-07): the contracts are a git submodule in a separate contracts repo; the backend CI publishes them only after a merge to the base branch; a manual sync command on a backend branch makes a contracts branch with the same name, and the frontend moves its submodule to it and generates its types again. So a sprint branch gets its contracts from the manual sync on `sprint/<name>`, not from CI.
5. **Later — the coordinator above all groups.** One view (and later one chat) that shows what each group's conductor does: its sprints, the runs in flight and what is blocked. It reads each group's sprint files and ledger. Not planned yet.

## Open decisions

- ~~3c: whether a project still needs named priority columns or labels once sprints exist.~~ Decided by the owner (2026-12-02, "B"): the sprint's ordered tickets are the priority, and a sprint can take its tickets from a board column (plan 3c-2).
- ~~3d: deploy branches and contract publishing.~~ Decided by the owner (2026-12-07): staging deploys from `staging` and production from `main` by default, with a project setting to change them. Checked in a real group (2026-12-07): CI publishes contracts only from the base branch; a manual sync makes a same-name contracts branch, which a sprint branch can use.

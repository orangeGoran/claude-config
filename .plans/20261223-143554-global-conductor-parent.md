# Plan: The global conductor and slot shares between project groups — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main
- **Parent**: .plans/20261129-172836-conductor-parent.md (item 6, the coordinator above all groups)

## Goal

All project groups share one computer and one owner. Today the run slots go to the plan that asks first, and the owner copies the same message into two or three conductor chats. After these plans, each group has a place in one order and a share of the run slots, one page shows all groups with one merge list, one chat passes the owner's messages to the group conductors, and the owner can let the dashboard merge the PRs of one sprint.

## Example, end to end

1. The groups are `acme`, `beta` and `gamma`, in that order. The limit is 10 runs, so their shares are 6, 2 and 2 slots.
2. Only `acme` has plans that are ready. It uses all 10 slots: 6 of its own and 4 lent ones.
3. Two plans of `beta` become ready. No run is stopped. The next free slot goes to `beta`, and the one after it too. A waiting `acme` plan says `waits for beta: 0 of its 2 slots are in use (slot shares)`.
4. The owner opens the page for all groups: the runs and the blocked work of each group, and one list of the PRs to merge.
5. The owner writes one message in the global conductor chat: "Until 15:00 only the demo counts". The chat passes it to the conductors of `acme` and `beta`.
6. `gamma` is a throwaway project. For its sprint `try-out`, the owner set that the dashboard merges the PRs into `sprint/try-out`. The PR from `sprint/try-out` to `main` stays with the owner.

## Decisions taken by the owner (2026-12-23)

- **Q1 A — lent slots come back at the next free slots.** A group gets its lent slots back when runs end. No run is stopped.
- **Q2 — use all slots.** The limit for the whole computer does not change. The shares divide the limit that is set, and they still work when it changes. A share counts only when runs of other groups wait. Free slots are always lent, and one group alone can use all slots.
- **Q3 B — the global conductor chat gets built too.** It does not wait for a test of the page.
- **Q4 A, with a setting per sprint — the owner merges by default.** The owner can set for one sprint that the dashboard merges its PRs, for example for a throwaway project.

## Decisions taken by the conductor (2026-12-23), not owner answers

- **(a) Start values.** With a limit of 10, the first, second and third group get 6, 2 and 2 slots, in that group order, and the owner can change them in Settings. The form of the setting follows a changed limit: plan 1 uses weights.
- **(b) The order of the plans** is the list below. The code asks for no other order (lead, 2026-12-23): plan 2 shows the shares of plan 1, plan 3 uses the facts that plan 2 collects, and plan 4 needs none of them.
- **(c) The limits of plan 4.** The dashboard merges only into `sprint/<name>`, never into the base branch, and only with green checks, no conflict and no open question. The PR from the sprint branch to the base branch stays with the owner. Only the owner changes the setting, not a conductor.

## Plans, in order

1. **Group order and slot shares in the launch queue** — `.plans/20261223-143555-group-slot-shares.md`. One group order with a weight per group in Settings, one share check for every automatic start (the launch line, the watcher starts, the resumes after Pause all and after a usage limit), and the reason on each waiting row.
2. **The page for all groups with one merge list** — not written yet. One page: per group its sprints, its runs, its used and owned slots, and what is blocked; one list of the open PRs of all groups that wait for the owner's merge, the oldest first. It adds no new action except the merge that the PR view has today. It is the largest gain: from 9 to 23 December 2026, finished PRs waited longer for a merge than plans waited for a slot.
3. **The global conductor chat** — not written yet. One chat above the group conductors. It reads the facts of plan 2 and passes the owner's messages to the group conductors. It does not plan, push, launch or merge.
4. **The merge setting per sprint** — not written yet. The rules are in (c) above. It needs none of the other plans and can move earlier.
5. **The slow slot check** — not written yet. A gate check that takes `DASH_GATE_SLOW_MS` or longer had a median of 42 s on 22 December 2026 and a maximum of 21 minutes from 9 to 23 December (the `launch gate: slow check` lines of the server log). Most of that time is the live check of finished plans that still have a worktree (`globalRunning()`). Plan 1 does not need this item: it adds no check of its own. It needs none of the other plans and can move earlier.

## Open decisions

- **Plan 4, for the owner, when it is written: does the setting also cover the PR from the sprint branch to the base branch?** The conductor decision (c) says no. A throwaway project can want a wider meaning. Options: A (recommended): no, the owner merges that PR. B: yes, for a sprint where the owner sets it separately.

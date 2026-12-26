# Plan: the dashboard answers from memory — parent plan

> **Master plan.** This file holds no implementation steps.

- **Base**: main

## Goal

The group view, the plan list and the Groups page open at once, also while many runs load the computer. Today almost each request builds the state of all plans from disk again, on the one thread of the server. At the end of this work the server keeps the plan state in memory, updates only the plan that changed, and answers each request from memory.

## Measured on 2026-12-25 (live dashboard, 6 projects, 1,344 plans of which 1,031 archived, load average 25 to 67 on 14 cores)

- `GET /api/state` took 0.6 s to 15.3 s, and `GET /api/ledger` of the largest group 0.4 s to 2 s.
- During a request of 15.3 s, the event loop was blocked for about 12.7 s in total, and up to 3.7 s at a time.
- One build with warm caches makes about 22,900 file and process calls.
- Slow answers came often together with 20 to 40 `git` child processes of the worktree list.
- The launch gate log shows checks of 24 s to 425 s. The gate check calls `listPlans()` too.

## Plans (in order)

1. **The page gets the last state at once** (#514) — `.plans/done/20261225-203043-page-gets-last-state.md` (built)
   - Scope: the page reads the last finished build while a new one runs, the group view uses that same build, the build gives the event loop free between rows, and the worktree list runs at most 4 `git` processes at a time.
2. **Plan rows stay in memory** (#515) — `.plans/done/20261226-021806-plan-rows-stay-in-memory.md` (built)
   - Scope: a plan row is built again only when one of its sources changed (plan file, report, chat, pull request, worktree). Archived rows come first, because they are most of the rows. No synchronous child process (`lsof`) in a state build.
3. **Changes come from file events** — not written yet
   - Scope: `fs.watch` on the plan, report and chat folders marks the changed rows, and a slow full check in small steps finds a missed event. The page, the watcher and the launch gate read the same rows. The check for live processes before a start stays.

## Decisions

- 2026-12-25: the owner saw the three-part direction (last answer at once, then rows in memory with updates per plan) and asked for the plan.
- The plan files stay the source of truth. There is no database.
- No worker thread for now: it frees the page but keeps the unnecessary work.

## Open decisions

None.

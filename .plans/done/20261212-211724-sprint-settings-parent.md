# Plan: Sprint settings in the dashboard — parent plan

> **Master plan.** Closed 2026-12-20: plans 1 and 3 are built, plan 2 is dropped (owner decision 2026-12-20).

> This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

Each sprint gets its own settings, and the owner changes them in the dashboard (and in Shipyard) with one click, not by opening the sprint file in VS Code. The first setting is the engine per pipeline step (Claude or Codex). Then the existing header fields (priority, deadline, everything else) get controls of their own. The ✎ Edit text editor opens inside the dashboard, for the parts that stay text.

## Problems this solves (owner, 2026-12-12)

1. The engine per pipeline step (⚙ Settings, "Engine per pipeline step (all projects)") is one setting for the whole computer. The owner wants, for example, test and test-review on Codex for one sprint only.
2. A sprint field (priority, deadline, everything else) changes only through ✎ Edit, which opens the sprint file in a new VS Code window, not in Shipyard. One change needs one click, a pick or a drag, each field on its own.

## Example, end to end

1. Ana Example opens ⚓ Ship, group `acme`, tab **Sprint**. The card of sprint `lang-demo` shows `Engines: implement global, test global, code-review global, test-review global`.
2. Ana picks `test` → `Codex` and `test-review` → `Codex` on the card. The dashboard writes `- **Engines**: test codex, test-review codex` into the sprint file.
3. The watcher starts `20261212-090000-language-picker.md` (`- **Sprint**: lang-demo`). The Timeline gets `engines requested: implement claude, test codex, code-review claude, test-review codex (sprint lang-demo)`. A plan with no sprint, started at the same time, keeps the global ⚙ setting.
4. Ana drags `lang-demo` above `bugs-dec` in the sprint pills. The priorities swap. She does not open VS Code.

## Decisions taken by the owner (2026-12-12, in the chat)

- **1A — a sprint replaces only the steps it names.** A step that the sprint does not name uses the global ⚙ setting. A sprint with no `Engines` line acts as today. The Codex guard (a window at 90 % or more sets each `codex` step back to `claude`) applies to the sprint values too.
- **2 — both ways to set it:** the conductor sets it with an option of `dash propose-sprint` (and a `dash` command for a sprint that exists), and the sprint card has dropdowns, as the ⚙ Settings card has.
- **The file line plus ✎ Edit in VS Code is not the UI** for sprint fields. Each field gets its own control on the card.

## Plans, in order

1. **Engines per sprint** — `.plans/done/20261212-211909-sprint-engines.md` (built). The `- **Engines**:` header line of the sprint file (parse, check, errors), the launch reads the sprint of the plan and lays its engines over the global ones (1A), the Timeline note `(sprint <name>)`, `dash propose-sprint --engines` and a `dash` command for an existing sprint, a POST route, and the four dropdowns on the sprint card (`global`, `Claude`, `Codex`). The owner can try it alone.
2. **Sprint header fields on the card** — dropped by the owner (2026-12-20): the in-page ✎ Edit of plan 3 covers priority, deadline and everything else, and `dash sprint-deadline` also sets the deadline. Old scope: Controls for priority (drag of the sprint pills or cards), deadline (date and time pick) and everything else (`waits` or `runs`), each with its own POST route and `dash` command, written into the sprint file. Uses the card layout of plan 1.
3. **✎ Edit inside the dashboard** — built directly on main (commit 9f4be26b, fixed by PR #431, route `POST /api/sprint/text`), with no child plan file. ✎ Edit opens the sprint file in a text editor in the page (Monaco, from the CDN as today), in Shipyard too, with save and the error list of the file. Tickets, checkpoints, holds and the cut rule stay text.

## Decisions taken for the owner

- **Owner (2026-12-20):** plan 2 is dropped; the in-page ✎ Edit covers the sprint header fields. The parent plan is closed and moves to `.plans/done/`.

## Dropped decisions

These were the open decisions of plan 2. They are dropped with plan 2 (owner, 2026-12-20).

- Plan 2: can the owner change `Kind` (`short` or `long`) on an active sprint? A long sprint has its own branch (`sprint/<name>`), so a change after the start can strand plans.
- Plan 2: priority by drag of the pills, by drag of the cards, or by a number pick.

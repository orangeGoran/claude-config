> **Master plan.** This file holds no implementation steps.

# Parent plan: Project picker and mute per project

The dashboard shows all projects at once. The owner wants one header control that narrows the whole page to one project or one group of repos, and a mute per project for the alerts the owner does not want to hear. Mockup (owner-approved, 2026-11-29): `http://localhost:4898/plans-dashboard/artifacts/2026-11-29-project-picker-mockup.html`.

## Owner decisions (2026-11-29)

- The picker sits in the header between **Code** and the **Plan | Files** switch. Its default is "All projects". A click opens a dropdown; a pick changes the view.
- The open-plan tabs follow the pick: only the tabs of the picked project or group show. The other tabs stay open, hidden, and come back with "All projects".
- A link to a plan of another project (a page notification, a server notification, a link, a palette result) switches the pick to that plan's project and opens the plan and its tab.
- A group can be picked too (1A of the mockup questions). Picking a group shows the group's ☑ checklist in the main area. Picking a single project of a group does not open the checklist.
- The **Plan | Files** switch never moves when the pick changes: the picker has a fixed width, a long name is cut with "…" and shows in full on hover. With no plan open, the switch shows greyed.
- The title **Plans** becomes **Shipyard**. In a narrow window the title shows only the Shipyard icon, and **Code** shows only its icon.
- Question 1 → A: the page keeps all plans in memory; each view checks "is this project in the pick" where it draws. Alerts keep reading all projects.
- Question 2 → A: the Board loses its own Project dropdown and follows the header picker.
- Question 3 → A: 🔕 silences everything for that project: the page sound, the browser notification and the server's macOS notifications. The mute is stored in the project's registry entry, so Shipyard and the browser share it.

## Plans, in order

1. **Project picker** — done: `.plans/done/20261129-154300-project-picker.md` (PR #20). Page only (`apps/dashboard/page/`). The picker (projects and groups), the header title and narrow mode, the scope of the sidebar, run strip, header counters, worktrees, open-plan tabs and Board, `?proj=` in the address bar, the switch to the plan's project on any link or alert. Decisions: all of the above except the mute. Open decisions: none.
2. **Mute per project** — done: `.plans/done/20261130-100002-mute-per-project.md` (PR #44). A registry field `mute` (saved through a small `POST /api/mute`, so a full registry save cannot lose it; `POST /api/registry` keeps the stored value), `notifyMac` in `apps/dashboard/server.mjs` skips a muted project, the page alerts (`alertUser`) skip a muted project, a 🔔/🔕 bell on each picker row (a group row mutes all its repos) and 🔕 on a muted project's sidebar header. Decisions: 3A. Open decisions: none yet.

## Open decisions

- None.

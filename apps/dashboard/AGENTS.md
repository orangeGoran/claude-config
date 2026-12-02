# Dashboard

Rules for `apps/dashboard/` (the server and the page). The root `AGENTS.md` applies too.

- **Every view follows the project picker.** A view that lists plans, worktrees, tabs or run counts checks `scopeHas(projScope, <project>, state)` where it draws; it keeps all plans in memory. Alerts, the tab icon (`setMood`) and the ⌘K palette read every project on purpose. Example: `visiblePlans()` and `renderBoard()` in `page/app.js`, the `// --- project scope ---` block.
- **Allow / Deny in a notification only for an input shown in full.** A permission ask gets the notification buttons only when the notification shows the whole tool input unchanged. File tools show only the path, so they get no buttons. Example: `ASK_BUTTONS` and `noteAsk()` in `server.mjs`.

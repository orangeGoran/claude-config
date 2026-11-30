# Dashboard

Rules for `apps/dashboard/` (the server and the page). The root `AGENTS.md` applies too.

- **A modal is a `<dialog>` that owns the keys.** Add each new dialog to `keysOwned()` in `page/app.js`, so the global keys and the Shipyard hooks do nothing while it is open; Esc closes it natively, and the page-wide Esc handler returns while any `dialog[open]` exists. Example: `#newdlg` and `openNewSession()`.
- **Every view follows the project picker.** A view that lists plans, worktrees, tabs or run counts checks `scopeHas(projScope, <project>, state)` where it draws; it keeps all plans in memory. Alerts, the tab icon (`setMood`) and the ⌘K palette read every project on purpose. Example: `visiblePlans()` and `renderBoard()` in `page/app.js`, the `// --- project scope ---` block.

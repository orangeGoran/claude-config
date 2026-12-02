# Dashboard

Rules for `apps/dashboard/` (the server and the page). The root `AGENTS.md` applies too.

- **A modal is a `<dialog>` that owns the keys.** Add each new dialog to `keysOwned()` in `page/app.js`, so the global keys and the Shipyard hooks do nothing while it is open; Esc closes it natively, and the page-wide Esc handler returns while any `dialog[open]` exists. Example: `#newdlg` and `openNewSession()`.
- **Server tests with the watcher on set the launch gate.** With `DASH_WATCH_MS` > 0, ▶ Launch and `Waits for` starts go through the launch gate, which reads the real CPU load and memory. A test harness that starts pipeline plans sets `DASH_LOAD_FILE` to a calm load file and `DASH_LAUNCH_GAP_MS: '0'`, or a busy machine holds the start. Example: `envFor()` in `test/watcher.test.mjs`.
- **Every view follows the project picker.** A view that lists plans, worktrees, tabs or run counts checks `scopeHas(projScope, <project>, state)` where it draws; it keeps all plans in memory. Alerts, the tab icon (`setMood`) and the ⌘K palette read every project on purpose. Example: `visiblePlans()` and `renderBoard()` in `page/app.js`, the `// --- project scope ---` block.
- **Allow / Deny in a notification only for an input shown in full.** A permission ask gets the notification buttons only when the notification shows the whole tool input unchanged. File tools show only the path, so they get no buttons. Example: `ASK_BUTTONS` and `noteAsk()` in `server.mjs`.

# Dashboard

Rules for `apps/dashboard/` (the server and the page). The root `AGENTS.md` applies too.

- **Server tests with the watcher on set the launch gate.** With `DASH_WATCH_MS` > 0, ▶ Launch and `Waits for` starts go through the launch gate, which reads the real CPU load and memory. A test harness that starts pipeline plans sets `DASH_LOAD_FILE` to a calm load file and `DASH_LAUNCH_GAP_MS: '0'`, or a busy machine holds the start. Example: `envFor()` in `test/watcher.test.mjs`.
- **Every view follows the project picker.** A view that lists plans, worktrees, tabs or run counts checks `scopeHas(projScope, <project>, state)` where it draws; it keeps all plans in memory. Alerts, the tab icon (`setMood`) and the ⌘K palette read every project on purpose. Example: `visiblePlans()` and `renderBoard()` in `page/app.js`, the `// --- project scope ---` block.

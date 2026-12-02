# Dashboard

Rules for `apps/dashboard/` (the server and the page). The root `AGENTS.md` applies too.

- **Server tests with the watcher on set the launch gate.** With `DASH_WATCH_MS` > 0, ▶ Launch and `Waits for` starts go through the launch gate, which reads the real CPU load and memory. A test harness that starts pipeline plans sets `DASH_LOAD_FILE` to a calm load file and `DASH_LAUNCH_GAP_MS: '0'`, or a busy machine holds the start. Example: `envFor()` in `test/watcher.test.mjs`.
- **Run the server test files one at a time.** Two runs at the same time (for example `npm test` and one test file) load the machine, and the timing tests fail (a chat that does not get idle in 60 s, a count that is one short). Start the next run after the last one ends. Example: the "Test (full)" row of the root `AGENTS.md`.
- **A real claude under a throwaway HOME needs the keychain.** macOS finds the Claude Code login through `HOME`, so a test dashboard with a throwaway HOME and the real `claude` says "Not logged in". Link `<test home>/Library/Keychains` to the real `~/Library/Keychains` (a symlink, never a copied credential). Example: a browser test of a lead or conductor chat.
- **Every view follows the project picker.** A view that lists plans, worktrees, tabs or run counts checks `scopeHas(projScope, <project>, state)` where it draws; it keeps all plans in memory. Alerts, the tab icon (`setMood`) and the ⌘K palette read every project on purpose. Example: `visiblePlans()` and `renderBoard()` in `page/app.js`, the `// --- project scope ---` block.

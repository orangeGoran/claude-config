# apps/plans-mac

Shipyard, the Mac app of the plans dashboard: a Swift window (`src/main.swift`) around the dashboard page, and `build.mjs`, which builds, signs and installs it. User docs: `docs/plans-dashboard.md` → "Mac app".

## Rules

- Plain AppKit and WebKit only. No SwiftUI, no Swift packages, no Xcode project.
- Build only with `npm run build-app` (`node apps/plans-mac/build.mjs`). Tests use `--out <tmp> --no-install`.
- The app calls the page only through the `window.dashboard` hooks in `apps/dashboard/page/js/shell/keys.js`. A new hook needs a page entry and a line in the hook contract test (`test/build.test.mjs`). Add it before `newSession`: the hook object ends with `appStatus, openUrl };`, and `test/dashboard-notifications.test.mjs` reads that end.
- Each menu item is one `NSMenuItem(title:action:keyEquivalent:)` line, and each menu action is one `@objc func … { call("…") }` (or `{ setZoom(…) }`) line: the key tests read them.
- **A menu key that the page also handles runs once.** When a menu item takes a key that the page's own key handler also takes, the page handler skips it while `nativeMenu` is set (`useNativeMenu()`), else a toggle runs twice. Example: ⌘B in `apps/dashboard/page/js/shell/keys.js` and View → Side Bar.
- The header title bar is the app's own script (`headerScript` in `src/main.swift`), not page code. It reads only `header.mainhd`, its parts (`.hdl`, `#hdtabs`, `#stabs`, `.hright`) and its layout box (the title bar test checks that `page.html` still has them). The header stays in every view, also in Files changed. The script posts `"header"`, `"drag"` and `"zoom"` to the `plans` message handler. The app takes them only from the main frame of its origin.
- Links to other origins open in the default browser. The menu calls go only to a page of the app's origin, and only while the window is visible.
- Closing the window hides it. It never stops a run or a chat. A page `alert()` or `confirm()` shows the hidden window first (`showForPanel()`), so the page never waits on a sheet that nobody sees.
- An API newer than macOS 13 needs `#if compiler(…)` around its `if #available` block, so the app still builds with an older SDK.
- The app never stops another process. After a done Build and install, it quits itself and a helper opens the new build when the old PID is gone (`relaunch()`). `build.mjs` never stops processes.
- The app calls the server natively only for `GET /api/app`, `POST /api/app/build` and `POST /api/chat/answer`, and only on `appURL`.
- `appStatus()` is read every 5 s, also while the window is hidden; it must stay read-only.

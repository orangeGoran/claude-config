# Plan: Shipyard title bar script follows the page header that stays in Files changed

- **Base**: main
- **Tickets**: orangeGoran/claude-config#106
- **Sprint**: pipeline-diet-3

## Goal

Make the full suite green on `main` again (defect D1). The title-bar test `the page header is the title bar: the window buttons sit in it, and its empty part drags and zooms the window` in `apps/plans-mac/test/build.test.mjs` fails on `origin/main` since commit c9f2123. That commit kept the main header (`header.mainhd`) visible in Files changed, removed the Files bar's own switch (`<div class="rsw">`) and removed the `--hdl` size from `apps/dashboard/page/app.css` and `app.js`. The Mac app's own script (`headerScript` in `apps/plans-mac/src/main.swift`) still reads `.rbar .rsw` and `--hdl`, and the test still pins both. This failure blocks the Final run of the #102 run and of every later PR (run report `.plans/auto-runs/20261209-024005-compaction-inside-a-step.md`, section Diagnosis).

This plan updates `headerScript`, its doc comment, the test and the rule line in `apps/plans-mac/AGENTS.md` to the page as it is now. The page files do not change. One PR.

## Context

- Source: the Diagnosis of `.plans/auto-runs/20261209-024005-compaction-inside-a-step.md` (failure 2, "older defect", follow-up ticket D1).
- What the page does now (read in c9f2123 and in the current files):
  - `apps/dashboard/page/app.css`: `body.review aside, body.review #asplit { display:none; }`. The rule `body.review > header` is gone, so the main header stays in Files changed. `:root` has `--scw` and `--asw`, no `--hdl`. `.rbar` has 3 grid columns (`auto minmax(0,1fr) max-content`) and no `.rsw`.
  - `apps/dashboard/page/app.js`: the Files bar (`renderLocalTab()`, `renderPrTab()`) has `.rleft`, `.rname` and `.rright`, no `.rsw`. The Plan / Files switch is only in `#hdtabs` (`drawHdTabs(p, tab)`). The `ResizeObserver` that wrote `--hdl` is gone. `alignHeaderSwitch()` measures the boxes, so "any header padding works (the Mac app adds room for the window buttons)"; in review mode it returns and keeps the last width.
  - `apps/dashboard/test/dashboard.test.mjs` pins `!/class="rsw"/` ("the Files bar has no switch of its own") and `!/body\.review > header/` ("the header stays in Files changed"). So the "restore the old names" option of the ticket is not possible without breaking that test and the c9f2123 design.
- What `headerScript` does wrong today (beyond the red test):
  - `.shipyard .rbar { padding-left: var(--macinset, 80px); }` gives the Files bar 80 px of extra left room in Shipyard, but the bar is no longer at the top of the window: the header is above it.
  - `empty()` lists `.rbar`, `.rbar .rleft`, `.rbar .rsw` and `.rbar .rright`, so a mouse-down on an empty part of the Files bar (under the header) drags the window, and a double-click zooms it.
  - `.shipyard #hdtabs { min-width: calc(var(--asw) - var(--macinset, 80px) - var(--hdl) - 20px); }`: `--hdl` is not defined any more, so the `calc()` is invalid at computed-value time and the browser drops the declaration. The rule has no effect today. `alignHeaderSwitch()` now does its job (the switch starts at the plan list's right edge, measured with the Mac padding).
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: None.
- Old data: not relevant (no stored data; the script runs on each page load).

## Decisions taken for the owner

- Fix direction: point `headerScript` and the test at the page as it is now (the header is the title bar in every mode), not restore `.rsw` / `--hdl` in the page — `dashboard.test.mjs` pins that the Files bar has no switch and that the header stays in Files changed, so a restore breaks another test and the c9f2123 design.
- The Files bar (`.rbar`) is no longer part of the title bar: no Mac padding, no drag, no zoom — it sits under the header now; the window buttons and the drag area are the header only.
- Remove the `.shipyard #hdtabs { min-width: … var(--hdl) … }` rule — it has no effect today (undefined `--hdl` makes it invalid), and `alignHeaderSwitch()` in the page aligns the switch with the Mac padding.
- Fix the stale Files changed sentence of `docs/plans-dashboard.md` in this PR — it describes the same header change, and docs hold the current state.
- Changelog `audience: both` — Shipyard users see the Files bar change (README: a changed behavior is `both`).
- The test keeps a check that the page still has every part the script reads (the `header.mainhd` parts in `page.html`), and adds a check that the script reads no part the page lost (`.rbar`, `.rsw`, `--hdl`), so the next page rename fails the same test with a clear message.

## Hard rules

- Restart after dashboard changes: not touched for the server. The plan changes no file in `apps/dashboard/`. The Mac app needs `npm run build-app` after the merge (the installed Shipyard keeps the old `headerScript` until then). The run report lists it under Open items.
- No npm dependencies: kept. No package change.
- Public repo: no private data: kept. Only code, a test and a rule line; no names, paths or secrets.
- Global rules affect every project: not touched. No change in the root `CLAUDE.md` or `skills/`.
- Never stop processes by name: kept. No step stops a process. `npm run build-app` is the owner's step after the merge; the app relaunches itself by PID (`relaunch()`).
- Tests for logic changes: kept. `apps/plans-mac/test/build.test.mjs` changes in the same PR and runs in `npm test` (`apps/*/test/*.test.mjs`).
- Docs: current state only: kept. The rule line in `apps/plans-mac/AGENTS.md` and the doc comment of `headerScript` say what the script reads now. `docs/plans-dashboard.md` → "Mac app" already says "The page's header row is the window's title bar" and needs no change; `docs/plans-dashboard.md` → "Pull requests" still says that Files changed hides the page header (wrong since c9f2123), and step 6 corrects it.

## Contracts

None. The app and the page share only the `window.dashboard` hooks (unchanged) and the parts that `headerScript` reads (this plan makes that list smaller).

## Reference implementation

- Closest existing pattern: the current `headerScript` and its test (commit 96e7689 changed the same pair when the switch alignment moved into the page).
- Files read end to end: `apps/plans-mac/src/main.swift` → `headerScript` and its doc comment; `apps/plans-mac/test/build.test.mjs` → the title-bar test; the c9f2123 diff of `apps/dashboard/page/app.css` and `app.js`; `apps/dashboard/test/dashboard.test.mjs` → the Files changed header checks; `apps/plans-mac/AGENTS.md`.
- Mirror: `headerScript` → the same `headerScript` with fewer selectors; the test's page-parts loop → the same loop with the parts the script still reads.
- Deviations: None.

## Affected files

- `apps/plans-mac/src/main.swift` — modified: `headerScript` and its doc comment.
- `apps/plans-mac/test/build.test.mjs` — modified: the title-bar test.
- `apps/plans-mac/AGENTS.md` — modified: the header title bar rule line.
- `docs/plans-dashboard.md` — modified: the Files changed sentence in "Pull requests" (it still says the page header is hidden).
- `changelog.d/20261209-shipyard-title-bar-page-names.yaml` — new: the changelog entry.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `headerScript` stays registered with `config.userContentController.addUserScript(WKUserScript(source: headerScript, …))` (unchanged).

## Breaking changes

None. Consumers of `headerScript`: only `addUserScript` in `main.swift`. The messages it posts (`"header"`, `"drag"`, `"zoom"`) do not change.

## Steps

1. In `apps/plans-mac/src/main.swift` → `headerScript`, change the style text to only the header padding:
   `st.textContent = '.shipyard header.mainhd { padding-left: var(--macinset, 80px); }';`
   (remove `, .shipyard .rbar` and the whole `.shipyard #hdtabs { min-width: … }` part).
2. In the same script, remove the comment line `// Files changed hides the header: …` and change `empty` to:
   `const empty = (t) => t === hd || (t.matches && t.matches('.hdl, #hdtabs, #stabs, .hright'));`
3. In the doc comment above `headerScript`: replace the sentence (it runs across two `///` lines) "In Files changed the page hides the header, and the review bar (.rbar) gets the same room and the same drag and zoom." with "The header stays in every view, also in Files changed." Replace the last line with: "It reads only header.mainhd, its parts (.hdl, #hdtabs, #stabs, .hright) and its layout box in apps/dashboard/page/." Change (also across two `///` lines) "room on the left for the window buttons (--macinset), the open-plan tabs still at the sidebar's right edge, and a drag …" to "room on the left for the window buttons (--macinset; the page's alignHeaderSwitch() keeps the switch at the plan list's right edge), and a drag …".
4. In `apps/plans-mac/test/build.test.mjs`, title-bar test:
   - Change the `empty` regex to match the step 2 line: `/const empty = \(t\) => t === hd \|\| \(t\.matches && t\.matches\('\.hdl, #hdtabs, #stabs, \.hright'\)\);/`.
   - Replace the comment `// Files changed hides the header: its bar (.rbar) gets the same room …` and its regex with `// the header is the title bar in every view: only it gets the room for the window buttons` and `assert.match(SWIFT, /st\.textContent = '\.shipyard header\.mainhd \{ padding-left: var\(--macinset, 80px\); \}';/);`.
   - Remove the `PAGE_JS` read, its `for` loop over `.rbar` / `.rleft` / `.rsw` / `.rright`, the `PAGE_CSS` read and the `for` loop over `--asw:` / `--hdl:`. Keep the `PAGE_HTML` loop (`<header class="mainhd">`, `class="hdl"`, `id="hdtabs"`, `id="stabs"`, `class="hright"`).
   - Add, after the `PAGE_HTML` loop: the script reads no part that the page dropped — `const at = SWIFT.indexOf('let headerScript = """');` then `assert.ok(at >= 0, 'main.swift has headerScript');` then `const script = SWIFT.slice(at, SWIFT.indexOf('"""', at + 22));` then `assert.ok(script.includes('header.mainhd'), 'the slice is the script');` then `for (const gone of ['.rbar', '.rsw', '--hdl', '--asw']) assert.ok(!script.includes(gone), 'headerScript does not read ' + gone);`.
5. In `apps/plans-mac/AGENTS.md`, the header title bar rule: replace "It reads only `header.mainhd`, the Files changed bar `.rbar`, their layout boxes and the `--asw` / `--hdl` sizes (the title bar test checks that the page still has them), and posts" with "It reads only `header.mainhd`, its parts (`.hdl`, `#hdtabs`, `#stabs`, `.hright`) and its layout box (the title bar test checks that `page.html` still has them). The header stays in every view, also in Files changed. The script posts"; the rest of the line (`"header"`, `"drag"` and `"zoom"` …) stays.
6. In `docs/plans-dashboard.md` → "Pull requests", replace "**Files changed** opens in review mode: the plan list and the page header are hidden, and one bar holds **‹ Plan** (or Esc), the plan name, the tabs and that next step. The **Plan · PR** / **Files changed** switch is at the same place in this bar as in the page header." with "**Files changed** opens in review mode: the plan list is hidden, and the page header stays, with the **Plan · PR** / **Files changed** switch at the same place. One bar under the header holds **‹ Plan** (or Esc), the plan name and that next step."
7. Add `changelog.d/20261209-shipyard-title-bar-page-names.yaml` with `/changelog-entry`: `kind: fixed`, `audience: both`, `scope: dashboard` (as the earlier Shipyard entries 20261125-plans-mac-app-shell.yaml and 20261127-shipyard-native-parts.yaml); summary: in Shipyard the Files changed bar no longer gets the 80 px window-button room and no longer drags or zooms the window, because the header now stays above it; the title-bar test is green again. `customer.en`: "Shipyard: in Files changed, the bar under the header no longer has an empty space on the left, and dragging it no longer moves the window." Internal: `headerScript` drops `.rbar`, `.rsw`, `--hdl` and the dead `#hdtabs` min-width rule; the test checks that the script reads no dropped part; run `npm run build-app` after the merge.

## Tests

### Unit tests

- `apps/plans-mac/test/build.test.mjs` → the title-bar test, changed as in step 4:
  - The `empty` regex and the padding regex pin the new script lines. With the old script (the `.rbar` selectors back) both fail.
  - The new `gone` loop fails when the script reads `.rbar`, `.rsw`, `--hdl` or `--asw` again (revert check: put `, .shipyard .rbar` back into the style text → the test fails, first at the padding regex; with that regex also reverted, at "headerScript does not read .rbar").
  - The `PAGE_HTML` loop still fails when `page.html` loses a header part that the script reads.
- No other test changes: `apps/dashboard/test/dashboard.test.mjs` already pins the page side.

### End-to-end tests

None — the project has no end-to-end harness ("Test (end to end)" is "not available yet"), and the plan changes no endpoint.

### Harness constraints

The node tests read `main.swift` as text: they cannot run the script in WKWebView. The real check (window buttons, drag, zoom) is the owner's look after `npm run build-app` (see How to verify, last item).

### AI output

None.

## Browser test

None — no page file changes (`apps/dashboard/page/` is untouched), and the changed script runs only inside the Shipyard WKWebView, which the headless browser cannot open. The owner checks Shipyard after `npm run build-app` (How to verify).

## How to verify

```bash
node --test apps/plans-mac/test/build.test.mjs
node --test apps/dashboard/test/dashboard.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```

- The first two print 0 failures (the title-bar test also checks that `headerScript` reads no `.rbar`, `.rsw`, `--hdl` or `--asw`). The changelog check prints `PASS`. The full run has 0 failures.
- After the merge (owner): `npm run build-app`, then in Shipyard open a plan with a PR and switch to Files:
  - The window buttons sit in the header; the Files bar under it starts at the normal 14 px left padding.
  - A drag on an empty part of the header moves the window, and a double-click there does the action of System Settings → Desktop & Dock (zoom, minimize or nothing). A drag or a double-click on the Files bar does nothing to the window.
  - A click on **Plan** / **Files** in the header switches the tab and does not move the window.
  - Full screen: the header has its normal padding; after leaving full screen, the window buttons sit in the header again.
  - A narrow window: the header wraps, and the window buttons still sit in its first row.

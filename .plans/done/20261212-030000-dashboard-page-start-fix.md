# Plan: The dashboard page starts again after the app.js split

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (follow-up of item 16)
- **Tickets**: none (defect found after the merge of #179)
- **Waits for**: nothing

## Goal

After the merge of #179 the dashboard page and Shipyard showed no plans: the page script stopped at start. The page starts again and shows the plans.

Example, end to end:

1. The owner opens http://localhost:4898/ (or Shipyard) after `npm run restart`.
2. Today the side list stays empty; the browser console shows "ReferenceError: Cannot access 'ckGroups' before initialization" at `app.js:353`.
3. After this fix the side list shows the projects and their plans, as before #179.

## Decisions taken for the owner

- Root cause: the review fix of #162 (7a101cf) moved `linkActions` to `shell/router.js` and passed `ckGroups` to `initRouter({ … })` as a plain value. That call runs while `app.js` loads, above the line `const ckGroups = …`, so reading it throws and the module stops. The fix passes a getter (`get ckGroups() { return ckGroups; }`), as the other init contexts do for values declared later.
- Why the tests did not see it: the page tests read the code as text; none runs the page start. A new test in `page-modules-c.test.mjs` checks every top-level `init*({ … })` call and `*Operations` object of `app.js`: a const or let it reads as a plain value must be declared above it. It fails on the code before the fix (it names `ckGroups`, line 352 vs 400) and passes after it.

## Hard rules

- No behaviour change besides the start of the page.
- No new npm dependency.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/page/app.js` — `initRouter` gets `ckGroups` through a getter.
- `apps/dashboard/test/page-modules-c.test.mjs` — the new early-read test.
- `changelog.d/20261212-dashboard-page-start-fix.yaml` — the changelog entry.

## Steps

1. Load the page in headless Chromium against a test dashboard and read the page error. Done.
2. Pass `ckGroups` through a getter. Done.
3. Add the early-read test and prove it fails before the fix. Done.

## How to verify

- A test dashboard (port 4912) from this branch, loaded in headless Chromium: no page error, the side list shows the plans.
- `node --test` on every test file that reads the page code (57 files): 501 tests, 501 pass.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.

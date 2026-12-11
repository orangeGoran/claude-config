# Plan: Feature folders 17d: checklist, insights, settings, palette and tabs in their folders

- **Base**: main (stacked on split/features-4, piece 17d-0, until its PR merges)
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 17, phase 17d)
- **Tickets**: #163 (part 4 of 6)
- **Waits for**: nothing (stacked on 17d-0)

## Goal

Five more features move to `apps/dashboard/features/<name>/`, each with its server code, page code, CSS and tests, wired through one `FEATURES` entry like sprints. Nothing changes for the user; no endpoint goes away; every moved page file keeps its old URL.

Example, end to end:

1. Today the checklist lives in `routes/ledger.mjs`, `questions.mjs`, `page/js/checklist/panel.js`, `view.js`, `cards.css`, `sidebar.css` and its tests, and the sprint and jump card rules are mixed into `cards.css`.
2. After this plan all of them are in `features/checklist/`, the sprint rules are in `features/sprints/sprints.css` and the jump rules in `features/contracts-jump/jump-card.css`. `main.js` reads the checklist functions from `FEATURE_PAGES.checklist`. Ana Example opens the checklist and sees the same cards, sprint box and jump card.

## Decisions taken for the owner

- **Same pattern as 17c.** `git mv`, fix every import and path string, one list entry with `oldPage`, the hand wiring leaves `server.mjs` and `main.js`, the outside users go on `KNOWN_USES` (the list only gets shorter).
- **`main.js` stays free of feature imports** (17d-0): each moved page module is read from `FEATURE_PAGES` with a fallback.
- **Checklist includes questions** (`questions.mjs` and its tests), because the checklist is its only page.
- **Settings includes onboarding** (`routes/onboarding.mjs`, `page/js/setup/*`, `page/js/settings/*`).
- **CSS moves only after a specificity check**, as in 17c: each moved rule is checked against the rules of the core CSS files that now come after it.
- **Parallel with 17e and 17f.** The three branches all add lines to `features/index.mjs`, `KNOWN_USES`, `server.mjs` and `main.js`. Those list conflicts are resolved when the three branches are merged into one tree for the full suite.

## Hard rules

- No behaviour change, no endpoint removed, old page URLs keep working.
- No new npm dependency, no build step. Public repo, made-up test data only.
- Each file stays under about 800 lines (`insights.mjs` has 934 lines: split it in its piece).
- Restart after dashboard changes: `npm run restart` after the merge.

## Pieces (one Codex session each)

1. **checklist.** `routes/ledger.mjs` → `features/checklist/routes.mjs`, `questions.mjs`, `page/js/checklist/{panel,view}.js`, `cards.css`, `sidebar.css`, tests `routes-ledger`, `dashboard-ledger`, `dashboard-page-checklist`, `questions`, `watcher-questions` (and the ledger tests that only test this area). The sprint rules of `cards.css` → `features/sprints/sprints.css`, the jump rules → `features/contracts-jump/jump-card.css`, with the specificity check.
2. **insights.** `insights.mjs` (split under 800 lines), `page/js/stats/*`, `page/js/insights-math.js`, `routes/history.mjs` if only insights uses it, tests `insights`, `dashboard-insights`, `insights-math`, `stats-panels`, `watcher-insights`, `routes-history`.
3. **settings.** `routes/onboarding.mjs`, `page/js/settings/*`, `page/js/setup/*`, tests `routes-onboarding`, `dashboard-upgrade` and the page tests of settings and setup.
4. **palette.** `page/js/shell/palette.js`, `palette.css`, test `dashboard-palette`.
5. **tabs.** `page/js/shell/session-tabs.js`, `tabs.css`, test `dashboard-tabs`.

Each piece first lists its exact files with grep (importers, path strings, tests that read the files) and writes that list into the Result.

## How to verify

- After each piece: `node --test` on the moved tests, `test/features.test.mjs` and every test that reads page code; the import check; a test dashboard from the worktree in headless Chromium (no page error, the plans show); GET of each moved page file at its new and old URL.
- The full suite runs once on the merged tree of 17d, 17e and 17f.

## Result

- **checklist** → `features/checklist/`: `routes.mjs` (was `routes/ledger.mjs`), `questions.mjs`, `panel.js`, `view.js`, `cards.css`, `sidebar.css` and the tests `routes-ledger`, `dashboard-ledger`, `dashboard-page-checklist`, `questions`, `watcher-questions`. The sprint rules of `cards.css` are in `features/sprints/sprints.css`, the jump rules in `features/contracts-jump/jump-card.css`. The specificity check found no rule whose result changes: in `cards.css`, `.instable td.bad` crosses an identical Insights rule (same colour); the `sprints.css` table rules and the Insights table rules style different tables; `sidebar.css`, `jump-card.css` and `guide.css` have no overlapping core rule.
- **insights** → `features/insights/`: `insights.mjs` is split into `ledger.mjs`, `backfill.mjs`, `cli.mjs` and `routes.mjs` (each under 800 lines); `apps/dashboard/insights.mjs` is a forwarder, so `node apps/dashboard/insights.mjs --migrate` and `--backfill-chats` keep working. `page/js/stats/*`, `insights-math.js` and `insights.css` moved; the `insights` test is split in two. `routes/history.mjs` stays, because chat uses it. The router reads `pageFromUrl` from `FEATURE_PAGES.insights`.
- **settings** → `features/settings/`: `routes.mjs` (was `routes/onboarding.mjs`), `panel.js`, `launcher.js`, `guide.js`, `guide.css`, `tour.js` and the tests `routes-onboarding`, `dashboard-upgrade`.
- **palette** → `features/palette/` (`palette.js`, `palette.css`); **tabs** → `features/tabs/` (`session-tabs.js`, `tabs.css`). Their tests `dashboard-palette` and `dashboard-tabs` stay in `test/`, because they use the shared server helpers. The palette imports the tabs directly (a `KNOWN_USES` pair).
- Every moved page file answers 200 at its old and new URL. `server.mjs` has 775 lines, `main.js` 771; the context check still runs before the features are built.
- Checks: after each piece `node --check`, the import check and a test dashboard in headless Chromium (no page error, the moved CSS rules are in the page). Scoped tests on the lane tree: 1,056 tests; 5 failed on stale paths of moved files in tests (fixed), and the fixed files pass (31 of 31).
- Codex review round 1: REQUEST CHANGES. Fixed: the router fallback of `pageFromUrl` returns `'dashboard'` when Insights is not listed (a test in `test/features.test.mjs`; a revert check proves that it fails without the fix), and the checklist CSS check above. Not fixed, listed under Open items: `shell/keys.js` and `palette.js` import settings and tabs files directly (on `KNOWN_USES`).
- Codex review round 2: APPROVE, no findings.
- Found when the three lanes were merged: in the combined feature list the checklist is built before chat, and the checklist builder read `chats`, `loadChat` and `chatFile` at build time. It now reads them from `ctx` at call time.
- The full suite runs once on the combined tree of 17d, 17e and 17f.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.
- `shell/keys.js` imports settings files, and `palette.js` imports tabs and settings files directly (on `KNOWN_USES`), so a list without settings or tabs cannot load the page. Pass these functions through the page context when those features become optional.
- `watcher-insights` and `routes-history` stay in `test/`: the watcher tests belong to 17f, and `routes/history.mjs` is shared with chat.

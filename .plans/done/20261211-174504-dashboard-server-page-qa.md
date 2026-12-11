# Plan: Move the page serving and the QA report server out of server.mjs

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 18)
- **Tickets**: #174
- **Waits for**: nothing (runs in parallel with #162, which changes only `page/` and the page tests)

## Goal

Two blocks of `apps/dashboard/server.mjs` move out: the page serving goes to the route module `apps/dashboard/routes/page.mjs`, and the QA report server on port 4898 goes to its own module `apps/dashboard/qa-reports.mjs`. Each file stays under 800 lines.

Example, end to end:

1. Today a fix to the Download button of a QA report (the bar on each page at http://localhost:4898/<project>/<file>.html) means a search in `server.mjs` (1,197 lines) for `qaBar`, `pageDownload` and `reportServer`.
2. After this plan, the QA report server is in `apps/dashboard/qa-reports.mjs` (340 lines), the page serving is in `routes/page.mjs` (62 lines), and `server.mjs` is 799 lines.

## Decisions taken for the owner

- `routes/page.mjs` follows the route module pattern: `PAGE_NEEDS` and `pageRoutes(ctx)`, built from the frozen `CTX` and checked with `contextProblems`. `CTX` gets `chat` and `shipyard` as getters and `QA_PORT`; `pageCss`, `LEAD_SLUG` and `EVENTS_HEAD` are module imports in `page.mjs`. `server.mjs` keeps thin local names (`PAGE_MODULES`, `sendJs`, `pageRoute`, `APP_JS`), so the route table does not change.
- `qa-reports.mjs` is a second server, not a route module. It exports `startQaReports({ QA_PORT, QA_REPORTS, CLAUDE_TMP, safeName, crossSiteReason })`, which `server.mjs` calls at the same place in the start order; it returns the server. It also exports `COPY_DIR`, `CLIPBOARD_IMAGE_JXA` and `pngBytes`, which the dashboard still uses.
- `server.mjs` is 799 lines, not the 680 lines that the ticket expected: the two blocks were smaller than the estimate.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each file under 800 lines.
- No new npm dependency.
- No change below `apps/dashboard/page/` (the page lane #162 owns it).
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/server.mjs` — the two blocks leave; it builds `routes/page.mjs` from `CTX` and starts `qa-reports.mjs`.
- `apps/dashboard/routes/page.mjs` — new.
- `apps/dashboard/qa-reports.mjs` — new.
- `apps/dashboard/test/dashboard-route-modules.test.mjs` — also checks `PAGE_NEEDS`.
- `apps/dashboard/test/routes-page.test.mjs`, `qa-reports.test.mjs` — new unit tests of the modules.
- `AGENTS.md`, `apps/dashboard/AGENTS.md` — name `qa-reports.mjs`.

## Steps

1. Move the page serving to `routes/page.mjs`. Done.
2. Move the QA report server to `qa-reports.mjs`. Done.
3. Add the unit test files. Done.

## How to verify

- `node --test --test-timeout=600000` on every `*.test.mjs` file that reads `server.mjs`, `routes/` or the QA report server: 529 tests, 529 pass.
- `node --test apps/dashboard/test/routes-page.test.mjs apps/dashboard/test/qa-reports.test.mjs`: 6 tests, 6 pass.
- Every quoted text of the old `server.mjs` is still in `server.mjs`, `routes/*.mjs` or `qa-reports.mjs`.
- The full suite runs once at the end of the lane.

## Open items

- `server.mjs` is 799 lines, just under the 800-line limit. The next server change that adds lines must move code out first (feature folders, #163).
- After the merge: `npm run restart`.

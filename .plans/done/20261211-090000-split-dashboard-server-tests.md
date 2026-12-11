# Plan: Split the conductor, watcher and dashboard test files into feature files

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 3g)
- **Tickets**: #150
- **Waits for**: none (owner, 2026-12-11)

## Goal

`apps/dashboard/test/dashboard.test.mjs` (about 7,630 lines), `watcher.test.mjs` (about 6,070 lines) and `conductor.test.mjs` (about 3,470 lines) are too big to read or review, and each runs as one long queue. Their tests move, unchanged, into feature files of at most 800 lines, named as in PR #151.

Example, end to end:

1. Today a change to the ledger route runs `node --test apps/dashboard/test/conductor.test.mjs apps/dashboard/test/dashboard.test.mjs apps/dashboard/test/watcher.test.mjs`: about 10 minutes.
2. After this plan, the change runs `node --test apps/dashboard/test/conductor-ledger.test.mjs apps/dashboard/test/conductor-pure-ledger.test.mjs`: seconds. The full suite also runs more files at the same time (425 s, before 615 s).

## Decisions taken for the owner

- Names as in PR #151: `<old file>-<feature>.test.mjs`, with one `<old file>-helpers.mjs` per old file (owner, 2026-12-11, chat).
- One PR apart from the server code moves (3d, #130), so the diff of each PR shows one kind of change.
- A test that crosses features goes to the feature of its first request.
- The test named "conductor.test.mjs asks for ticks: …" keeps its name: tests move only, names stay the same.

## Hard rules

- Move tests only: no test is changed, added or removed.
- Each new file under 800 lines.
- No new npm dependency; `npm test` globs `apps/*/test/*.test.mjs`, so the new files run with no config change, and the helper files (no `.test.mjs` end) are not run as tests.

## Affected files

- `apps/dashboard/test/conductor.test.mjs`, `watcher.test.mjs`, `dashboard.test.mjs` — deleted.
- `apps/dashboard/test/conductor-*.test.mjs`, `watcher-*.test.mjs`, `dashboard-*.test.mjs` — new feature files.
- `apps/dashboard/test/conductor-helpers.mjs`, `watcher-helpers.mjs`, `dashboard-helpers.mjs` — new, the shared code as named exports.
- `apps/dashboard/test/conductor-tick-guard.test.mjs` and the watcher source guard — read all split files of their group, so they cover the same tests as before.
- `apps/dashboard/AGENTS.md`, `test/browser-usability-qa-icon.test.mjs` — the file names in the rule text and a comment.
- `.plans/20261205-210714-dashboard-split-parent.md` — item 3g.
- `changelog.d/20261211-split-dashboard-server-tests.yaml` — new.

## Steps

1. Split `conductor.test.mjs` (129 tests). Done.
2. Split `watcher.test.mjs` (201 tests) and make the conductor tick guard read all `conductor-*.test.mjs` files. Done.
3. Split `dashboard.test.mjs` (222 tests) in three parts by test order. Done.
4. Update the file names in `apps/dashboard/AGENTS.md`, the QA icon test comment and two helper comments. Done.

## How to verify

- Test count per group: the sum of `grep -cE '^\s*test\('` over the new files equals the old count (129, 201, 222), and the sorted name lists before and after are equal. Result: equal for all three.
- Full suite on the branch after the merge of `main`: 1539 tests, 1530 pass, 0 fail, 9 skipped (425 s).

## Open items

- 14 open plans in `.plans/` name the old test files (for example "add a test to conductor.test.mjs"). A run of such a plan uses the new feature file of the same area.

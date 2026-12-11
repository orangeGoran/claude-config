# Plan: a store project folder named ..x is inside the reports store (publish.mjs)

- **Base**: main
- **Tickets**: #127

## Goal

Fix one defect in `skills/browser-usability-test/scripts/publish.mjs` → `publish()`: the check `project.startsWith("..")` on the first segment of `relative(STORE, abs)` counts a store project folder named `..cache` or `..x` as outside the store, so `publish()` gives no http link (`url: null`) for a report that lies inside the store. Only a first segment that is exactly `..` (or an absolute relative path) is outside. The defect fails safe today (no link, never a wrong link). Ticket #127, a sibling of #124 and #126.

Scope: this plan corrects the classification in `publish()` only. It does not make a `..cache` report reachable through the real dashboard: the dashboard's QA reports route (`apps/dashboard/server.mjs` → `qaPageFile()`) only takes a project name whose first character is in `[A-Za-z0-9_-]`, and its reports list leaves out names that start with `.`, so in real use the new URL gets a 404 (`reportServer`: no `qaPageFile()` match → `res.writeHead(404)`) and `publish()` still returns `url: null`. That is safe and stays as it is: the server hides dot folders on purpose. The user sees no change; the fix removes the wrong `..` check, so `publish()` gives a link whenever the report server answers for the folder.

## Context

- Parent plan sections: none (a small fix from a ticket; `docs/roadmap.md` has no section for it).
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.
- Siblings outside this ticket (listed here; no new tickets, as the request says): `apps/dashboard/server.mjs` (the `rel.startsWith('..')` push check, ticket #124, plan `.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md`); `scripts/test-cost.mjs` → `shown()` and `skills/bootstrap-project/scripts/render.mjs` → `setValues()` (ticket #126, plan `.plans/20261210-151941-dotdot-folder-test-cost-render.md`). Measured with `grep -rnE "startsWith\(['\"]\.\.['\"]\)" apps scripts skills .claude test` (5 matching lines in 4 files: `server.mjs` 1, `test-cost.mjs` 2, `render.mjs` 1, `publish.mjs` 1). The dashboard's QA reports route (`apps/dashboard/server.mjs` → `qaPageFile()`, the server behind `http://localhost:4898/<project>/<file>.html`) refuses a project name that starts with `.`; this plan does not change it (see Goal → Scope).
- Edge case: a report file one folder above the store, at `<parent of STORE>/reports/r.html`, has the relative segments `..`, `reports`, `r.html`; only the project check stops it, so the new test asserts `url: null` for it (the outside case that the fix must keep).
- Old data: none. The fix changes only how a path is classified at run time; no stored data has the old shape.
- Merge hazard: none known. No other open plan (top level of `.plans/`) changes `publish.mjs` or `test/browser-usability-profile.test.mjs` (checked with `grep -rln "publish.mjs\|browser-usability-profile" .plans --include=*.md`; the top-level hits are only this plan and the #126 plan, which names `publish.mjs` only as a sibling; the other hits are in `done/`, `.validations/` and `auto-runs/`).

## Decisions taken for the owner

- Approach: write the correct check inline, the same way as `normalizeFailed()` in `.claude/scripts/suite-mark.mjs` (`rel === '..'` on the first segment, plus `isAbsolute(rel)`), and no shared helper module. Reason: the same choice as the #126 plan; the skill folder is global and a shared import across trees adds wiring for a one-line check.
- Keep `isAbsolute(rel)` in the check (the old check did not have it). Reason: it mirrors the reference; on macOS and Linux `relative()` never gives an absolute path, so there is no behavior change there; on Windows a file on another drive stays outside.
- Narrow the goal to the classification in `publish()`, and do not change the dashboard's reports route so it serves dot folders. Reason: the request keeps this plan to one check + one test; the route hides dot folders on purpose, and both validators of round 1 found that the real route gives 404 for `..cache` (the user-visible result is unchanged and safe).
- The test goes into `test/browser-usability-profile.test.mjs` (no new test file). Reason: that file already sets `QA_HOME` to a temp store before it imports `profile.mjs` (which fixes `STORE`), and already imports `node:http`.

## Hard rules

- Restart after dashboard changes: not touched — no file in `apps/dashboard/` changes, and `publish.mjs` is not imported by the dashboard (`grep -rn "publish.mjs" apps` gives no hit).
- No npm dependencies: kept — only `node:path` (`isAbsolute` is added to the existing import).
- Public repo: no private data: kept — the test uses a temp store and made-up names (`..cache`, `r.html`).
- Global rules affect every project: `skills/browser-usability-test/scripts/publish.mjs` is in a global skill; the change is a generic one-line bug fix and changes no rule text.
- Never stop processes by name: kept — the test stops its own `node:http` server with `server.close()`.
- Tests for logic changes: kept — one new test in `test/browser-usability-profile.test.mjs`.
- Docs: current state only: kept — no doc changes; the changelog entry describes the fix.
- Test data: kept — made-up folder and file names only.

## Contracts

None.

## Reference implementation

- Closest existing pattern: `.claude/scripts/suite-mark.mjs` → `normalizeFailed()` (the same check, already correct), and the inline fix of the #126 plan.
- Files read end to end: `skills/browser-usability-test/scripts/publish.mjs` (all 30 lines); `skills/browser-usability-test/scripts/profile.mjs` → `STORE` (`process.env.QA_HOME ?? …`, read once at import); `test/browser-usability-profile.test.mjs` → the header (sets `process.env.QA_HOME = store` before the `profile.mjs` import), the test `'launch({ signIn: false }) opens a signed-out page, …'` (its `http.createServer` / `server.listen` / `server.close()` pattern); `test/browser-usability-qa-icon.test.mjs` (the only other caller path: `compare.mjs` → `publish()` with `QA_REPORTS_PORT: '1'`).
- Mirror: `suite-mark.mjs` `normalizeFailed()` check `rel === '..' || rel.startsWith(\`..${path.sep}\`) || path.isAbsolute(rel)` → `publish.mjs` `project === ".." || isAbsolute(rel)` (the path is already split on `sep`, so `project === ".."` is the same as the first two terms).
- Deviations: no empty-path test (`!rel`) — an empty relative path (the store folder itself) gives `folder` undefined, which the existing `folder !== "reports"` check already stops. The test imports `publish.mjs` in-process with a dynamic `import()` after it sets `process.env.QA_REPORTS_PORT` — `PORT` is read once at import, and no other test in the file imports `publish.mjs`.

## Affected files

- `skills/browser-usability-test/scripts/publish.mjs` — modified: `publish()` keeps `rel = relative(STORE, abs)` and returns `local` when `project === ".." || isAbsolute(rel)` (in place of `project.startsWith("..")`); `isAbsolute` added to the `node:path` import.
- `test/browser-usability-profile.test.mjs` — modified: one new test (store project folder `..cache`).
- `changelog.d/20261210-dotdot-folder-publish.yaml` — new: the changelog entry.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `test/browser-usability-profile.test.mjs` is already in `npm test` (`test/*.test.mjs`).

## Breaking changes

None. `publish()` keeps its signature and return shape (`{ url, file, served }`). Its callers (`skills/browser-usability-test/scripts/compare.mjs`, and the CLI form) can see a link for a project folder whose name starts with `..` but is not `..` only when the report server answers for it (the dashboard does not; Goal → Scope).

## Steps

1. `skills/browser-usability-test/scripts/publish.mjs`: change the import to `import { isAbsolute, relative, resolve, sep } from "node:path";`. In `publish()`, replace `const [project, folder, name, ...rest] = relative(STORE, abs).split(sep);` with `const rel = relative(STORE, abs);` and `const [project, folder, name, ...rest] = rel.split(sep);`, and replace `project.startsWith("..")` with `project === ".." || isAbsolute(rel)`, with a short comment above the `if` ("only `..` itself is outside: a project folder named `..cache` is inside the store").
2. `test/browser-usability-profile.test.mjs`: after the test `'launch({ signIn: false }) opens a signed-out page, …'`, add the async test `'publish() links a report in a store project folder named ..cache, and still no report one folder above the store'`: keep `const oldPort = process.env.QA_REPORTS_PORT`; start `http.createServer((req, res) => { res.writeHead(200); res.end('ok'); })` with `await new Promise((ok) => server.listen(0, ok))` (awaited, so `server.address()` is set; the `try` starts right after it, as in the `launch({ signIn: false })` test; no host, so `localhost` reaches it over IPv4 or IPv6; this stand-in server answers 200 for every path, so the test proves the classification in `publish()`, not the real dashboard route); set `process.env.QA_REPORTS_PORT = String(server.address().port)`; then `const { publish } = await import('../skills/browser-usability-test/scripts/publish.mjs')`. Write `path.join(store, '..cache', 'reports', 'r.html')` (with `mkdirSync(…, { recursive: true })`) and assert `await publish(that file)` deep-equals `{ url: \`http://localhost:${port}/..cache/r.html\`, file: that file, served: true }`. Then check the outside case without writing a file (`publish()` reads no file; it only resolves the path, so nothing is written next to the temp store): assert `(await publish(path.join(path.dirname(store), 'reports', 'r.html'))).url === null`. In `finally`: `server.closeAllConnections()`, `await new Promise((ok) => server.close(ok))`, and restore the port: `if (oldPort === undefined) delete process.env.QA_REPORTS_PORT; else process.env.QA_REPORTS_PORT = oldPort;`. Run `node --test --test-name-pattern "publish" test/browser-usability-profile.test.mjs`.
3. Sibling sweep: run `grep -rnE "startsWith\(['\"]\.\.['\"]\)" apps scripts skills .claude test`. Expected hits after step 1, at most: `apps/dashboard/server.mjs` (the #124 plan), `scripts/test-cost.mjs` and `skills/bootstrap-project/scripts/render.mjs` (the #126 plan); each is gone when its plan merged first. Any other hit: report it in the run report under Open items (no fix and no new ticket in this plan). A grep with no hit prints nothing and exits 1: that is a good result.
4. Add the changelog entry with `/changelog-entry` (`changelog.d/20261210-dotdot-folder-publish.yaml`): a fix, `audience: internal`, no customer note; the entry says that the dashboard's reports route still serves no dot folder, so no report gets a new link in real use. Run `node .claude/scripts/changelog-validate.mjs --base origin/main`; it must print `PASS`.

## Tests

### Unit tests

- `test/browser-usability-profile.test.mjs` → `'publish() links a report in a store project folder named ..cache, and still no report one folder above the store'`: with the old check, `project.startsWith("..")` is true for `..cache`, so `publish()` returns `url: null, served: false` and the first assert fails without the fix. The second assert keeps the outside case: a path one folder above the store has the first segment `..` and gets no link.
- The existing test `'a report that compare.mjs writes has the QA reports icon'` in `test/browser-usability-qa-icon.test.mjs` still passes (no report server answers on port 1, so no link).

### End-to-end tests

None — the project has no HTTP API change and no end-to-end command ("Test (end to end)" is not available yet).

### Harness constraints

The test cannot assert a link through the real dashboard: its reports route (`apps/dashboard/server.mjs` → `qaPageFile()`) refuses a `..cache` project name, so the test's own `node:http` server (200 for every path) stands in for it. The test proves the classification in `publish()` only; the real-route behavior is out of scope (Goal → Scope).

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node --test --test-name-pattern "publish" test/browser-usability-profile.test.mjs
node --test test/browser-usability-qa-icon.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```

The new test is the check of the fix: it fails on the old code (see Tests). The changelog check must print `PASS`.

# Plan: Fix the stale tests on main and remove a client name from two public files

- **Base**: main
- **Tickets**: #348, #320, #328, #323
- **Sprint**: night-1217
- **Lane**: full (R1 size: 8 files, limit 4)

## Goal

Every pipeline run of this repo reports the same old test failures as "older defects" (#348, #320, #328), and each run spends time to prove that they are not its own. This plan makes those tests green again, so that a red test means a new defect. It also removes the last real client name from two public files (#323), as the hard rule "Public repo: no private data" asks.

What is still wrong on current main (commit 60a2fde5, run on 2026-12-16 with `node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs apps/dashboard/test/dashboard-scope-page.test.mjs test/ship-script.test.mjs`: 54 tests, 51 pass, 3 fail):

| Ticket | Test | Result on main | Cause | What changes |
| --- | --- | --- | --- | --- |
| #328, #348 | `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` "checklist chat tabs read the current fallback slot getter" | fails | Stale test: the open lead tab now has `aria-current="true"` (commit 67baed10), like every other tab strip of the page | the test |
| #320, #348 | `apps/dashboard/test/dashboard-scope-page.test.mjs` "project scope on the page: …" (the assert "a hidden preview tab is kept, not replaced") | fails | Stale test: renderDetail() in `apps/dashboard/features/plans/plan-detail.js` now has `if (look && p.kind !== 'ck')` (a pinned checklist tab is never a preview tab) | the test |
| #320, #348 | `apps/dashboard/test/dashboard-scope-page.test.mjs` "project scope wiring: …" (the shownTabs regex) | fails | Stale test: shownTabs moved to `apps/dashboard/features/tabs/session-tabs.js` and now calls tabsPinFirst(tabs, isCkKey) (commit baf842ba) | the test |
| #348 | `test/ship-script.test.mjs` "ship script renders with its self-test, rows and read permissions" (subtest "case lists secret settings and other plan as left out") | passes here; failed on a test worker | The test is not sealed from the machine's git settings: with a global git ignore file that lists `.env*` or `.claude/settings.local.json`, git status does not show those files, so the subtest fails. Reproduced on 2026-12-16: `env GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.excludesFile GIT_CONFIG_VALUE_0=<repo>/.gitignore node .claude/scripts/check-slot.mjs one .claude/scripts/ship.selftest.mjs` gives 73 tests, 71 pass, 2 fail ("case lists secret settings and other plan as left out" and "commit refuses a staged env file and preserves the index") | the self-test file (test code), not ship.mjs |
| #323 | — | — | A comment in `apps/dashboard/page/js/ship/plan-rows.js` (above matchesQ) uses a real project tag as its example, and the first entry of `scripts/pipeline-projects.example.json` has a real client name and real local paths | the comment and the example entry |

In all 4 test cases the code is correct and the test is wrong. Reasons:

- aria-current: all tab strips of the page mark the open tab with `aria-current="true"` (`features/tabs/session-tabs.js`, `features/checklist/dock.js`, `features/checklist/view.js`), and their other tests already assert it (`features/checklist/dock.test.mjs`, `features/sprints/dashboard-page-sprints-b.test.mjs`).
- The pinned checklist tab: the comment next to the code says it ("a checklist tab is pinned (features/tabs/session-tabs.js): never a preview tab"), and commit ca7c1e74 / bbf2fe5b made it so on purpose.
- ship.mjs: it reads `git status --untracked-files=all` (statusEntries()). A file that the global ignore file hides is not in the status, and git refuses to stage it, so it cannot ship. The code is right; only the test must not depend on the machine.

## Context

- Parent plan sections: none. `docs/roadmap.md` has no section for test cleanup. Sprint night-1217.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None.
- Old data: none. No data shape changes.
- Outside this plan: older committed files under `.plans/` (validation reports and plans of other work) still name the same client. They belong to other plans, so this plan does not edit them; ticket #355 records it. The name also stays in git history.

## Decisions taken for the owner

- **Fix the tests, not the code, in all 4 test cases.** Reason: in each case the code change was intended (see the reasons in ## Goal), and sibling tests already assert the new behavior.
- **Keep what each old assert proved.** The aria-current assert still proves that the tab of the current slot is the marked one; the preview assert still proves that a hidden preview tab is kept and adds that a checklist tab never becomes a preview tab; the shownTabs assert still proves that each tab shows only inside the pick and adds the pin-first call.
- **The ship self-test gets a sealed git setup (no inherited GIT_CONFIG_ keys, then GIT_CONFIG_GLOBAL=/dev/null, GIT_CONFIG_NOSYSTEM=1 and core.excludesFile=/dev/null through GIT_CONFIG_COUNT/KEY_0/VALUE_0), set once at the top of the file.** Reason: the same pattern exists in `test/merge-parent-script.test.mjs` (its ENV) and `apps/test-worker/test/warm-folders.test.mjs` (it deletes the inherited GIT_CONFIG_ keys); setting it once in process.env reaches every git call of the file, also the calls without an env (the git init of the first test). `node --test` runs each test file in its own process, so the change does not reach other files.
- **This repo's own copy `.claude/scripts/ship.selftest.mjs` (byte-identical to the template today, checked with `git diff --no-index --stat`: 0 insertions, 0 deletions) is a step "(owner, by hand)".** Reason: a pipeline run cannot write `.claude/`. The run changes the template; `test/ship-script.test.mjs` renders and runs the template, so it proves the fix.
- **Made-up values for #323:** the tag `acme-api`, `"client": "Acme"`, root `~/Workspace/acme/acme-api`, plans folder `~/Workspace/acme/acme-api/.plans`, name `acme-api`. Reason: the ticket proposes them; the tests and docs use acme names already (`docs/plans-dashboard.md`, `apps/dashboard/page/js/main.js` comment "acme-solver-api → api").
- **A guard test for the example file.** Reason: the hard rule is checked by nobody today. The test checks that `scripts/pipeline-projects.example.json` has at least one project, every `client` value is `Acme`, every `group` starts with `acme` and every path starts with `~/Workspace/acme/`, so a new real entry fails. It names no real client.

## Hard rules

- Restart after dashboard changes: the only dashboard file that changes is a comment in `apps/dashboard/page/js/ship/plan-rows.js`. It still counts as a page file: after the merge and git pull in the main checkout, run npm run restart. The pipeline run lists the restart under Open items, together with Step 6 (the owner copies the self-test template to `.claude/scripts/ship.selftest.mjs`).
- No npm dependencies: not touched; only tests, a comment and an example JSON change.
- Public repo: no private data: this plan removes a real client name and its local paths from two files and uses made-up acme values. The plan text names no client. Test data stays made-up (Ana Example, acme names).
- Global rules affect every project: the ship self-test template in `skills/bootstrap-project/templates/` reaches every project at its next upgrade; the change only seals the test from the machine's git settings, which helps every project.
- Never stop processes by name: not touched; no process is started or stopped.
- Tests for logic changes: no logic changes. The changes are test fixes, plus one new guard test for the example file.
- Docs: current state only: no doc changes. `docs/plans-dashboard.md` already uses acme values.

## Contracts

None.

## Reference implementation

- Closest existing pattern:
  - aria-current asserts: `apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs` (the lead tab is the open one: `data-slot="lead" aria-current="true"`) and `apps/dashboard/features/checklist/dock.test.mjs`.
  - Source-text asserts of the page: the other asserts of `apps/dashboard/test/dashboard-scope-page.test.mjs`.
  - Sealed git env: `test/merge-parent-script.test.mjs` (ENV with GIT_CONFIG_GLOBAL '/dev/null' and GIT_CONFIG_NOSYSTEM '1') and `apps/test-worker/test/warm-folders.test.mjs` (deletes each inherited GIT_CONFIG_ key except GIT_CONFIG_GLOBAL and GIT_CONFIG_NOSYSTEM).
- Files read end to end: the failing tests named above, renderDetail() in `apps/dashboard/features/plans/plan-detail.js`, shownTabs in `apps/dashboard/features/tabs/session-tabs.js`, ckChatTabsHtml() in `apps/dashboard/features/checklist/view.js` (its aria-current line), the repoTest() helper and the first test of `skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs`, statusEntries() in `skills/bootstrap-project/templates/core/dot-claude/scripts/ship.mjs`, `scripts/pipeline-projects.example.json`.
- Mirror: warm-folders GIT_CONFIG_ key delete + merge-parent ENV → one block at the top of ship.selftest.mjs.
- Deviations: the block also sets core.excludesFile=/dev/null (through GIT_CONFIG_COUNT, as merge-parent sets protocol.file.allow) — the references only drop the config files, and git still reads the default ignore file. The sealed env goes into process.env once, not into each env object — the file has git calls without an env object (the first test's git init and two spawnSync calls), and one block covers all of them.

## Affected files

- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — modified: the aria-current assert
- `apps/dashboard/test/dashboard-scope-page.test.mjs` — modified: the preview-tab assert and the shownTabs assert
- `skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs` — modified: sealed git env at the top
- `test/ship-script.test.mjs` — modified: new test with a made-up global ignore file
- `.claude/scripts/ship.selftest.mjs` — modified (owner, by hand): copy of the template
- `apps/dashboard/page/js/ship/plan-rows.js` — modified: the example tag in the comment above matchesQ
- `scripts/pipeline-projects.example.json` — modified: the first entry uses made-up acme values
- `test/pipeline-projects-example.test.mjs` — new: guard test for the example file
- `changelog.d/20261217-stale-tests-and-client-name.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new test file is found by `npm test`: the test script of `package.json` names `test/*.test.mjs`.

## Breaking changes

None. The example JSON is read by no code (`git grep -n "pipeline-projects.example"` finds only comments and docs that tell the owner to copy it: `apps/dashboard/server.mjs`, `docs/add-project.md`, `docs/plans-dashboard.md`).

## Steps

1. `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`, test "checklist chat tabs read the current fallback slot getter": change `assert.match(html, /data-slot="lead-two" aria-pressed="true"/);` to `assert.match(html, /data-slot="lead-two" aria-current="true"/);`. After the first assert (the call `view.ckChatTabsHtml(data, null)`), add `assert.doesNotMatch(view.ckChatTabsHtml(data, null), /aria-current/);`: with no open lead chat, no tab is marked (ckChatTabsHtml() in `apps/dashboard/features/checklist/view.js` sets `cur` only when the second argument names the lead), so the mark follows the open slot.
2. `apps/dashboard/test/dashboard-scope-page.test.mjs`, the first test: change the regex of the assert with the message `'a hidden preview tab is kept, not replaced'` to match `if (look && pv && !scopeHas(projScope, pv.project, state)) previewTab = null;`, then the comment line that starts with `// a checklist tab is pinned`, then `if (look && p.kind !== 'ck') ({ tabs: sessionTabs, preview: previewTab } = tabsPreview`. Write the gap as `\n\s*\/\/ a checklist tab is pinned[^\n]*\n\s*`. Keep the message, and add `, and a checklist tab is never a preview tab` to it.
3. Same file, the second test: change the shownTabs regex to match `const shownTabs = (tabs = sessionTabs) => tabsShown(tabsPinFirst(tabs, isCkKey), (k) => { const p = find(k);` + newline + `return !!p && (p.kind === 'ck' ? ckTabInScope(projScope, p.ckGroup, state) : scopeHas(projScope, p.project, state)); });`. The `page` text already holds `features/tabs/session-tabs.js` with `ctx.` and `export ` removed, so the text matches as written.
4. `skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs`: after the imports, add one block with a short comment ("the tests read git status: no global or system git config (a global ignore file hides .env files) may change them"): `for (const k of Object.keys(process.env)) if (k.startsWith('GIT_CONFIG_')) delete process.env[k];` then `Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.excludesFile', GIT_CONFIG_VALUE_0: '/dev/null' });`. The last three keys are needed: with no global config file, git still reads its default ignore file (`$XDG_CONFIG_HOME/git/ignore`, else `~/.config/git/ignore`); `core.excludesFile=/dev/null` turns that off too. The env objects of the file spread process.env, so they inherit it. The block can stay after the imports: `ship.mjs` reads process.env only inside its git calls, not when it loads.
5. `test/ship-script.test.mjs`: add a test "ship self-test ignores the machine's global git ignore file". It renders with `bootstrapRepo()` (as the first test of the file does) and writes two made-up ignore files in the test's temp folder `dir`, each with the lines `.env*` and `.claude/settings.local.json`: `<dir>/excludes` and `<dir>/xdg/git/ignore`. It runs `node --test --test-reporter=tap --test-name-pattern "left out|staged env" .claude/scripts/ship.selftest.mjs` in the rendered repo twice. For each case it starts from `base = { ...process.env }` with NODE_TEST_CONTEXT deleted (as the first test does) and every inherited `GIT_CONFIG_` key deleted (a test worker can have GIT_CONFIG_COUNT keys of its own). Case A: `{ ...base, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.excludesFile', GIT_CONFIG_VALUE_0: <dir>/excludes }` (a config that names an ignore file). Case B: `{ ...base, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: <dir>/xdg }` (no config file at all, so the default ignore file `<dir>/xdg/git/ignore` is the one git reads). The test removes `dir` in a `finally`, as the first test does. Each case asserts exit 0, `# fail 0` and `# pass` ≥ 3 (the pattern matches 3 tests: "left out paths exclude secrets and other plans", "case lists secret settings and other plan as left out", "commit refuses a staged env file and preserves the index"). Without Step 4 case A fails 2 subtests, as the reproduction of ## Goal showed; with Step 4 but without the core.excludesFile keys, case B fails.
6. (owner, by hand) Copy the template to `.claude/scripts/ship.selftest.mjs`, so the repo copy stays byte-identical. Check: `cmp skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs .claude/scripts/ship.selftest.mjs` prints nothing and exits 0.
7. `apps/dashboard/page/js/ship/plan-rows.js`: in the comment above matchesQ, change the example short tag to `("acme-api")`. Change nothing else.
8. `scripts/pipeline-projects.example.json`: in the first entry, set `"name": "acme-api"`, `"client": "Acme"`, `"root": "~/Workspace/acme/acme-api"`, `"plansDir": "~/Workspace/acme/acme-api/.plans"`. Keep `"launchers": []` and the second entry as they are.
9. Add `test/pipeline-projects-example.test.mjs` (see Tests). Use `node:test`, `node:assert/strict` and `readFileSync`, as the other files in `test/` do.
10. Add `changelog.d/20261217-stale-tests-and-client-name.yaml` with `/changelog-entry` (kind: fixed, audience: internal, scope: tests; no `customer` key). Run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`: the open slot `lead-two` has `aria-current="true"`, and the call with no open lead has no `aria-current`. Fails on main today (before Step 1) and passes after; it would fail if the code stopped marking the open tab.
- `apps/dashboard/test/dashboard-scope-page.test.mjs` (2 tests): the preview assert and the shownTabs assert match the current source. They would fail if the code dropped the scope check, the pin-first call or the `p.kind !== 'ck'` guard.
- `test/ship-script.test.mjs`, the new test of Step 5: the rendered self-test passes with an ignore file named by a global config (case A) and with the default ignore file under `XDG_CONFIG_HOME` (case B), each hiding `.env*` and `.claude/settings.local.json`. Without Step 4 case A fails 2 subtests ("case lists secret settings and other plan as left out", "commit refuses a staged env file and preserves the index"); without the core.excludesFile keys of Step 4, case B fails the same 2. The existing first test still runs the whole self-test with the machine's own settings.
- New `test/pipeline-projects-example.test.mjs`: it parses `scripts/pipeline-projects.example.json`; `projects` is a non-empty array; every project has `client` equal to `Acme`; every `group` that is set starts with `acme`; every `root`, `plansDir` and `doneDir` that is set starts with `~/Workspace/acme/`. It fails on main today (the first entry) and passes after Step 8. It does not check `name` and `short` (free made-up words such as `docs-site`, `docs`); a real name there is caught only by review.

### End-to-end tests

None — the change adds or changes no endpoint, and the project has no end-to-end suite.

### Harness constraints

The two scope-page tests are source-text tests: they prove the code text, not the page behavior. That is the existing pattern of the file; the behavior is covered by the tab tests of `features/tabs/` and `features/checklist/`.

### AI output

None.

## Browser test

None — no screen changes (a comment and tests only).

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-scope-page.test.mjs
node .claude/scripts/check-slot.mjs one test/ship-script.test.mjs
node .claude/scripts/check-slot.mjs one test/pipeline-projects-example.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
grep -n "acme-api" apps/dashboard/page/js/ship/plan-rows.js
```

Each test command must end with exit 0 and `fail 0`. The last command must print the comment line.

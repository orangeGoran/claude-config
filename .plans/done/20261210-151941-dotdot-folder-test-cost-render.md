# Plan: a folder named ..x is inside the repo (test-cost.mjs and render.mjs)

- **Base**: main
- **Tickets**: #126

## Goal

Fix one defect in two scripts: a relative path that starts with `..` counts as "outside", also when the first folder is only named `..cache` or `..x`. Only `..` itself, or a path that starts with `..` + `path.sep`, is outside. Ticket #126 (a sibling of #124, which the plan `.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md` fixes in other files).

- `scripts/test-cost.mjs` → `shown()`: a test file below a folder named `..cache` shows only its base name in the table and in `--json` `rows[].file`.
- `skills/bootstrap-project/scripts/render.mjs` → `setValues()`: an answers file (`--params`) below a folder named `..x` in the repo counts as outside, so `symlinkedPath()` does not check its folders, and `--set` writes through a symlinked `..x` folder.

## Context

- Parent plan sections: none (a small fix from a ticket; `docs/roadmap.md` has no section for it).
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.
- Siblings outside this ticket: `skills/browser-usability-test/scripts/publish.mjs` → `publish()` has the same defect (`project.startsWith("..")`, double quotes); it fails safe (no link). Ticket orangeGoran/claude-config#127, not in this plan. `apps/dashboard/server.mjs` has one more site that the #124 plan (`.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md`) fixes.
- Edge case: a relative path that is exactly `..` (the parent folder of the root) or starts with `../` stays outside in both scripts; the new test-cost test also asserts the outside case (the same file run from the repo root, outside both the root and the current folder, shows only its base name). No render test runs `--set` with a `--params` path outside the repo; the fix does not change that case (`../` stays outside), so this plan adds none.
- Old data: none. The fix changes only how a path is classified at run time; no stored data has the old shape.
- **Merge hazard.** `render.mjs` is also changed by the pushed plans of #73 and #119 (`checkParams`) and by the running plan of #117. This plan changes only the one `inside` line in `setValues()` (and the doc comment above it, when one is added), far from `checkParams()`, so a merge conflict is unlikely; when one comes, keep both sides. `test/bootstrap-project.test.mjs` gets one new test, added at the end of the `--set` tests, after `'--set refuses to write through a symlink: a repo file or the answers file'`.

## Decisions taken for the owner

- Approach: write the correct check inline in each of the two places, the same way as `normalizeFailed()` in `.claude/scripts/suite-mark.mjs` (`rel === '..' || rel.startsWith(\`..${path.sep}\`)`), and no shared helper module. Reason: the two scripts live in different trees (`scripts/` and the global skill `skills/bootstrap-project/`), and a shared import across them would add wiring for a one-line check.
- `test-cost.mjs`: one local helper `outside(rel)` used by both checks in `shown()`, so the two checks cannot drift apart. Reason: `shown()` has the check twice.

## Hard rules

- Restart after dashboard changes: not touched — no file in `apps/dashboard/` changes.
- No npm dependencies: kept — only `node:path`, already imported in both scripts.
- Public repo: no private data: kept — the tests use temp folders and made-up folder names (`..cache`, `..x`).
- Global rules affect every project: `skills/bootstrap-project/scripts/render.mjs` is in a global skill; the change is a generic bug fix of one line and changes no rule text.
- Never stop processes by name: not touched — no process is stopped.
- Tests for logic changes: kept — one new test in `test/test-cost.test.mjs` and one in `test/bootstrap-project.test.mjs`.
- Docs: current state only: kept — no doc changes; the changelog entry describes the fix.
- Test data: kept — made-up folder names only (`..cache`, `..x`, `outside-x`).

## Contracts

None.

## Reference implementation

- Closest existing pattern: `.claude/scripts/suite-mark.mjs` → `normalizeFailed()` (the same check, already correct).
- Files read end to end: `scripts/test-cost.mjs` → `shown()` and its callers (the `parseFailures(result.stdout, shown, abs)` and `rowOf(shown(abs), …)` calls); `skills/bootstrap-project/scripts/render.mjs` → `symlinkedPath()`, `setValues()` (the `relParams` / `inside` / `linked` lines), `main()` (how `--params` resolves against the current folder); `test/test-cost.test.mjs` → `folder()`, `run()`, test `'a relative file name resolves against the current folder'`; `test/bootstrap-project.test.mjs` → `pendingRepo()`, `setValue()`, `ANSWERS`, `noEntryBody`, test `'--set refuses to write through a symlink: a repo file or the answers file'`.
- Mirror: `suite-mark.mjs` `normalizeFailed()` check `!rel || rel === '..' || rel.startsWith(\`..${path.sep}\`) || path.isAbsolute(rel)` → `test-cost.mjs` `shown()` and `render.mjs` `setValues()` `inside`.
- Deviations: `test-cost.mjs` `outside()` has no empty-path test (`!rel` of `normalizeFailed()`) — `shown()` always gets a file path, so the relative path is never empty. `render.mjs` keeps its `relParams &&` test (an empty relative path is "not inside" today, which keeps the answers file out of the `symlinkedPath()` list) — no behavior change for that case.

## Affected files

- `scripts/test-cost.mjs` — modified: `shown()` uses a local `outside(rel)` helper: `rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)`.
- `skills/bootstrap-project/scripts/render.mjs` — modified: `setValues()` `inside` = `relParams && relParams !== '..' && !relParams.startsWith('..' + path.sep) && !path.isAbsolute(relParams)`.
- `test/test-cost.test.mjs` — modified: one new test (folder `..cache`).
- `test/bootstrap-project.test.mjs` — modified: one new test (`--params` below a symlinked folder `..x`).
- `changelog.d/20261210-dotdot-folder-test-cost-render.yaml` — new: the changelog entry.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. Both test files are already in `npm test` (`test/*.test.mjs`).

## Breaking changes

None. `shown()` is module-local (not exported); `setValues()` is module-local. Only the classification of a first folder whose name starts with `..` changes.

## Steps

1. `scripts/test-cost.mjs`: above `shown()`, add `const outside = (rel) => rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel);` with a one-line comment ("a folder named `..cache` is inside"). In `shown()`, replace `!r.startsWith('..') && !path.isAbsolute(r)` with `!outside(r)`, and `!c.startsWith('..') && !path.isAbsolute(c)` with `!outside(c)`.
2. `test/test-cost.test.mjs`: after the test `'a relative file name resolves against the current folder'`, add the test `'a test file below a folder named ..cache keeps its folder in the name'`: `folder(t, { '..cache/pass.test.mjs': PASS })`, `run(['--json', path.join('..cache', 'pass.test.mjs')], { cwd: dir })`, assert status 0 and `rows[0].file === path.join('..cache', 'pass.test.mjs')`. Then run `run(['--json', path.join(dir, '..cache', 'pass.test.mjs')])` with no `cwd` (the repo root of the test process, so the file is outside the root and the current folder) and assert `rows[0].file === 'pass.test.mjs'` (the outside case still gives only the base name). Run `node --test test/test-cost.test.mjs`.
3. `skills/bootstrap-project/scripts/render.mjs` → `setValues()`: replace `const inside = relParams && !relParams.startsWith('..') && !path.isAbsolute(relParams);` with `const inside = relParams && relParams !== '..' && !relParams.startsWith('..' + path.sep) && !path.isAbsolute(relParams);`.
4. `test/bootstrap-project.test.mjs`: after the test `'--set refuses to write through a symlink: a repo file or the answers file'`, add the test `'--set refuses an answers file below a symlinked folder named ..x'`: `const r = pendingRepo(noEntryBody)`; `mkdirSync(path.join(r.dir, 'outside-x'))`, `writeFileSync` into it as `answers.json` the bytes of `readFileSync(path.join(r.repo, ANSWERS))`, `symlinkSync(path.join(r.dir, 'outside-x'), path.join(r.repo, '..x'))` (all these fs functions are already imported by the test file); keep the bytes of `outside-x/answers.json` and of `path.join(r.repo, 'AGENTS.md')`; run `node('render.mjs', ['.', '--params', '..x/answers.json', '--set', 'changelog.validateCmd=pnpm changelog:validate'], r.repo)`; assert status 1, stderr matches `/symlink/`, and both files keep their bytes (as the existing symlink test does); remove `r.dir` in `finally`. Run `node --test --test-name-pattern "symlink" test/bootstrap-project.test.mjs`.
5. Sibling sweep: run `grep -rnF "startsWith('..')" apps scripts skills .claude test` and `grep -rnF 'startsWith("..")' apps scripts skills .claude test`. Expected hits after steps 1 and 3, at most: `apps/dashboard/server.mjs` (the #124 plan owns it; the hit is gone when that plan merged first) and `skills/browser-usability-test/scripts/publish.mjs` (ticket #127). Any other hit: fix it in this plan when it is in `scripts/test-cost.mjs` or `render.mjs`, else report it in the run report under Open items. A grep with no hit prints nothing and exits 1: that is a good result.
6. Add the changelog entry with `/changelog-entry` (`changelog.d/20261210-dotdot-folder-test-cost-render.yaml`): a fix, no customer note. Run `node .claude/scripts/changelog-validate.mjs --base origin/main`; it must print `PASS`.

## Tests

### Unit tests

- `test/test-cost.test.mjs` → `'a test file below a folder named ..cache keeps its folder in the name'`: with the old check, `shown()` gives `pass.test.mjs` (the base name), so the test fails without the fix. Its second run (from the repo root) keeps the outside case: only the base name.
- `test/bootstrap-project.test.mjs` → `'--set refuses an answers file below a symlinked folder named ..x'`: with the old check, `inside` is false and `lstatSync(paramsFile).isSymbolicLink()` is false (the file itself is not a link), so `--set` exits 0 and writes `outside-x/answers.json`; the test fails without the fix.
- The existing tests `'a relative file name resolves against the current folder'` and `'--set refuses to write through a symlink: a repo file or the answers file'` still pass (no change for a plain name or a real outside path).

### End-to-end tests

None — the project has no HTTP API change and no end-to-end command ("Test (end to end)" is not available yet).

### Harness constraints

None. The `..`-relative-to-ROOT branch of `shown()` needs a test file inside the repo; the test covers the current-folder branch, and both branches call the same `outside()` helper.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node --test test/test-cost.test.mjs
node --test --test-name-pattern "symlink" test/bootstrap-project.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```

The two new tests are the check of the fix: each fails on the old code (see Tests). The changelog check must print `PASS`.

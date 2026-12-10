**Validation round:** 2

## Plan validation: 20261210-151941-dotdot-folder-test-cost-render.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy] Context line 19 says the existing `--set` symlink test "uses an answers file outside the repo". It does not. Both cases of that test use `.claude/bootstrap.json` inside the repo: in the second case that file is a symlink to a file outside (`test/bootstrap-project.test.mjs:3411-3415`). So `relParams` is `.claude/bootstrap.json`, `inside` is true, and the `!inside && lstatSync(paramsFile).isSymbolicLink()` branch (`skills/bootstrap-project/scripts/render.mjs:1494`) never runs with a real outside path. No test runs `--set` with `--params ../…`; every `'--params'` call in the test file is `answers.json` with no `--set` (lines 76, 408, 1547, 1577, 1634, 1836). The fix is still safe: if `../x` were wrongly called "inside", `symlinkedPath()` would only `lstat` `root/..` and `root/../x`, and neither is a link. Suggestion: correct the sentence to say that no render test covers a real outside `--params` path, and that the `..` / `../` boundary is kept by the literal check. Or add a small case: `--params ../outside.json --set …` exits 0 and writes the file.
- [Steps] Step 5 greps exit 1 when they find nothing. For example, the single-quote grep finds nothing once the #124 plan has merged and fixed `apps/dashboard/server.mjs:2137`. Say in the step that exit 1 (no output) is the expected "no hit" result, so a headless run does not report it as a failure.
- [Tests] The Tests section says that without the fix, `--set` "exits 0 and writes `outside-x/answers.json`". I checked this by reading the code, not by running it. `relParams` = `..x/answers.json` → old `inside` = false → `symlinkedPath` gets only `res.written` (with no link in this repo) → the `lstatSync(paramsFile)` check is false because the file is not a link → no die. The test fails without the fix whatever the exit path, because nothing else prints "symlink". So this is fine as written.
- [Hard rules] The Hard rules list leaves out the root "Test data" rule. The tests use made-up names (`..cache`, `..x`, `outside-x`, `acme-api`), so the rule is kept. Add a line for completeness.
- [Reference] `outside(rel)` in `test-cost.mjs` leaves out the `!rel ||` part of `normalizeFailed()` (`.claude/scripts/suite-mark.mjs:452`). This is correct: `shown()` gets a file path, so `rel` is never empty. Name this in Deviations so it is not seen as a silent deviation.

### Checks done (all match the plan)

- `scripts/test-cost.mjs:241-246` `shown()` has the two `startsWith('..')` checks that step 1 quotes. `path` is imported (line 25). `rowOf(shown(abs), …)` is at line 343 and `parseFailures(result.stdout, shown, abs)` at line 342, so `--json` `rows[].file` is `shown(abs)`.
- `render.mjs:1491-1495` matches the `relParams` / `inside` / `linked` lines that step 3 quotes. `main()` resolves `--params` against the current folder (`path.resolve(opt.params)`, line 1550), so `..x/answers.json` with cwd `r.repo` gives `r.repo/..x/answers.json`, and the symlink is not resolved.
- New render test with the fix: `inside` is true → `symlinkedPath(repo, ['..x/answers.json'])` → `lstat(repo/..x)` is a symlink → die before any write (line 1495 comes before 1497/1504). Exit 1, stderr `/symlink/`, both files keep their bytes. Without the fix the test fails. The repo scan at line 475 skips names that start with `.`, so `..x` does not change the render.
- Test helpers exist as named: `pendingRepo` (3185, returns `{dir, repo, stage}` from `bootstrapRepo` at 16-26, and the repo lies in `dir`), `node` (13), `ANSWERS` (3165), `noEntryBody` (3178). `mkdirSync`, `writeFileSync`, `readFileSync`, `symlinkSync` and `rmSync` are imported (line 6). The anchor test is at line 3396.
- test-cost test: `folder()` (22) makes subfolders, `run()` (97) takes `cwd`, and the anchor test is at 413. The temp folder lies outside ROOT, so the cwd branch decides. Old code → `pass.test.mjs`, new code → `..cache/pass.test.mjs`. The test fails without the fix.
- Step 5 sweep: today both greps find exactly the hits the plan names: `apps/dashboard/server.mjs:2137`, `scripts/test-cost.mjs:243,245`, `render.mjs:1492` (single quotes), and `skills/browser-usability-test/scripts/publish.mjs:17` (double quotes). A wider regex `startsWith\(.\.\..\)` (template literals too) finds no other site. The new code `startsWith('..' + path.sep)` does not match the fixed-string greps.
- Steps are numbered 1-6 with no gap. The changelog file name follows the `changelog.d/` pattern. `changelog-validate.mjs` prints `Changelog check: PASS` (line 254).
- No nested `AGENTS.md` in `scripts/`, `skills/bootstrap-project/` or `test/`.
- Allow rules (`.claude/settings.json`): `Bash(node --test*)` (38) covers the two test commands, `Bash(node .claude/scripts/changelog-validate.mjs*)` (46), `Bash(node .claude/scripts/check-slot.mjs *)` (36), `Bash(grep *)` (25) for step 5. No deny rule (53-66) matches any of them.

### Edge cases the plan should address

- A real outside `--params` path (`../answers.json`) with `--set`: no render test covers it today (see above). It does not block, because the literal `..` / `..${sep}` check keeps it outside.
- The repo-root branch of `shown()` (a `..x` folder inside the repo) is not tested. The plan says this under Harness constraints, and both branches call one helper. This is acceptable.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (one wrong sentence in Context line 19)
- [x] Reference implementation mirrored, deviations justified (the left-out `!rel` is not named)
- [x] Breaking changes for changed symbols listed (consumer search done: `shown` and `setValues` are module-local)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: N/A, no endpoint
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (one-line bug fix in a global skill script, no rule text)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261210-151941-dotdot-folder-test-cost-render.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Context, correct the sentence "the existing --set symlink test uses an answers file outside the repo": that test uses .claude/bootstrap.json inside the repo (in its second case a symlink to an outside file), so no render test runs --set with a real outside --params path. Say so, or add a small case to step 4 (--params ../outside.json --set ... exits 0 and writes it). (evidence: test/bootstrap-project.test.mjs:3411-3415; skills/bootstrap-project/scripts/render.mjs:1494)
2. In step 5, say that a grep with no output (exit 1) is the expected "no hit" result, not a failure. (evidence: apps/dashboard/server.mjs:2137 is fixed by the #124 plan)
3. In Reference implementation > Deviations, name that outside(rel) in test-cost.mjs leaves out the !rel test of normalizeFailed(), because shown() always gets a file path. (evidence: .claude/scripts/suite-mark.mjs:452)
4. In Hard rules, add the Test data line: kept, only made-up names (..cache, ..x, outside-x). (evidence: AGENTS.md Hard rules "Test data")

ADD THESE EDGE CASES:
- A real outside --params path (../answers.json) with --set stays outside (no symlinkedPath check, the lstat check runs).

Do not change anything the validation did not flag.
```

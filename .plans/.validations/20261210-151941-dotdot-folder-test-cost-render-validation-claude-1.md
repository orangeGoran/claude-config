**Validation round:** 1

## Plan validation: 20261210-151941-dotdot-folder-test-cost-render.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Commands / verify step] The third "How to verify" command, `grep -n "startsWith('..')" scripts/test-cost.mjs skills/bootstrap-project/scripts/render.mjs`, uses a basic regex. Each `.` matches any character, so the pattern also matches `startsWith('--')`. — `skills/bootstrap-project/scripts/render.mjs:1540` (`else if (a.startsWith('--')) die('unknown option ' + a);`). That line does not change in this plan. — The plan says "The `grep` must print no line" (plan line 104). After a correct fix, the grep still prints render.mjs:1540, so the check always fails, and a headless run cannot pass its own verify step. — Use a fixed-string search: `grep -nF "startsWith('..')" scripts/test-cost.mjs skills/bootstrap-project/scripts/render.mjs`. I confirmed that the `-F` form today prints only test-cost.mjs:243, test-cost.mjs:245 and render.mjs:1492, which are the three lines the plan replaces. After the fix it prints nothing. `Bash(grep *)` in `.claude/settings.json:25` allows it.

### Non-blocking concerns
- [Consistency sweep] A sibling defect is outside the plan and outside ticket #124. — `skills/browser-usability-test/scripts/publish.mjs:17` has `project.startsWith("..")` on the first segment of `relative(STORE, abs)`. A project folder named `..x` in the store counts as outside, so `publish()` gives no URL. It fails safe (no link, no write), but it is the same defect class. My first search used single quotes only, so the plan's sweep probably missed it because of the double quotes. — Add it to this plan (one line: `project === ".."`; the segment is already split on `sep`) with a test, or name it in Context as a known sibling that a new ticket covers.
- [How to verify] There is no changelog check, but step 5 adds `changelog.d/20261210-dotdot-folder-test-cost-render.yaml`. The sibling plan `.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:139` runs `node .claude/scripts/changelog-validate.mjs --base origin/main` (allow rule at `.claude/settings.json:46`). — Add the same line.
- [Tests] Step 4 says "make the folder" and "copy". Name the calls (`mkdirSync`, `writeFileSync(…, readFileSync(…))`, `symlinkSync(target, path.join(r.repo, '..x'))`). All are already imported at `test/bootstrap-project.test.mjs:6`. This keeps the implementer from adding imports or from using `cpSync`, which is not imported.
- [Tests] The render.mjs test could also assert that the repo files were not written (for example, `AGENTS.md` keeps its bytes). This matches the existing symlink test at `test/bootstrap-project.test.mjs:3408-3409`. It proves that the refusal happens before any write, not only before the answers write.

### Verified (no finding)
- `scripts/test-cost.mjs:241-246` `shown()` has the two `startsWith('..')` checks as the plan quotes them. `path` is imported (line 25). `shown` is module-local and used at lines 342-343 only.
- `skills/bootstrap-project/scripts/render.mjs:1491-1495`: the `relParams` / `inside` / `linked` lines are as quoted. `setValues` is module-local (called at line 1564 only). `symlinkedPath()` (line 1404) walks each prefix of the path with `lstatSync`, so `'..x/answers.json'` reaches `lstat(<repo>/..x)`, which is a symlink, and then it dies before any write (line 1495 is before the writes at 1497 and 1504).
- Reference: `.claude/scripts/suite-mark.mjs:452` `normalizeFailed()` has `rel === '..' || rel.startsWith(\`..${path.sep}\`) || path.isAbsolute(rel)`. It is mirrored correctly, and the `!rel` / `relParams &&` deviation is explained.
- Test helpers exist as named: `folder(t, files)` (`test/test-cost.test.mjs:22`, makes subfolders), `PASS` (31), `run(args, opts)` (97), the test `'a relative file name resolves against the current folder'` (413). In `test/bootstrap-project.test.mjs`: `node(script, args, cwd)` (13), `ANSWERS` (3165), `setValue` (3177), `noEntryBody` (3178), `pendingRepo(edit)` (3185, returns `{ dir, repo, stage }` from `bootstrapRepo`, line 25), the test `'--set refuses to write through a symlink…'` (3396).
- The render.mjs test fails without the fix, and it reaches the symlink check (I reasoned this through; I did not run it):
  - `main()` resolves `--params` with `path.resolve(opt.params)` against the child's cwd `r.repo` (line 1550). `repo` comes from `path.resolve('.')` (line 1548), so both come from the same `process.cwd()`, and the macOS `/var` to `/private/var` alias cannot make them differ.
  - `existsSync(paramsFile)` (line 1551) follows the `..x` link to the copied file, so it is true.
  - The copied answers are the `noEntryBody` answers after the `pendingRepo` upgrade. `checkParams(partsOff(answers))` passes in lenient mode (line 1556-1559; also `test/bootstrap-project.test.mjs:3201`), and `changelog.validateCmd` is an asked key, so `setValues` reaches line 1491.
  - Old code: `relParams = '..x/answers.json'`, so `inside` is false, `lstatSync(paramsFile).isSymbolicLink()` is false (a regular file behind a folder link), and `res.written` holds no symlinked path. The run exits 0 and writes `outside-x/answers.json`, so the asserts on status 1 and on equal bytes fail.
  - New code: `inside` is true, `symlinkedPath` finds `..x`, and the run exits 1 with "…is a symlink or lies under one…" (matches `/symlink/`).
- The test-cost.mjs test fails without the fix. The tmp folder is outside ROOT, so `path.relative(ROOT, abs)` starts with `../`, which is outside under both checks. `path.relative(cwd, abs)` is `..cache/pass.test.mjs`: the old check gives `pass.test.mjs`, and the new check keeps the folder.
- The `--test-name-pattern "symlink"` filter matches the new test name (`…symlinked folder…`) and the existing one.
- Other single-quote `startsWith('..'` sites (`grep -rnF`): only `apps/dashboard/server.mjs:2137`, which the sibling plan for #124 owns.
- Hard rules: no dashboard file changes (no restart needed). No npm dependencies. No private data (temp folders, made-up names). The global-skill change is a generic one-line fix. No process is stopped. Tests are added. No doc changes. Contracts: none.
- Allow rules: `Bash(node --test*)` (`.claude/settings.json:38`), `Bash(grep *)` (25), `Bash(node .claude/scripts/check-slot.mjs *)` (36). No deny rule matches.
- The changelog skill exists (`.claude/skills/changelog-entry`).

### Edge cases the plan should address
- A path that is exactly `..` (for example, `--params ..` from a subfolder, or a test file named `..`) must still count as outside. The new check covers it, but no test names it. This is optional: `existsSync`/`isFile` reject a folder first in test-cost.mjs.
- A first folder named `...` (three dots) is inside under the new check. This is correct; no action.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the grep can never pass: see Blocking)

```
Update the plan at .plans/20261210-151941-dotdot-folder-test-cost-render.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In "How to verify", change the grep to a fixed-string search: `grep -nF "startsWith('..')" scripts/test-cost.mjs skills/bootstrap-project/scripts/render.mjs`. The basic-regex form also matches `a.startsWith('--')` at render.mjs:1540, so it always prints a line and the check "must print no line" can never pass. (evidence: skills/bootstrap-project/scripts/render.mjs:1540)

SHOULD FIX:
1. Name the sibling defect skills/browser-usability-test/scripts/publish.mjs:17 (`project.startsWith("..")`): fix it here with a test (`project === ".."`, because the value is one path segment), or list it in Context as a known sibling for a new ticket. (evidence: skills/browser-usability-test/scripts/publish.mjs:17)
2. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to "How to verify", because step 5 adds a changelog entry. (evidence: .claude/settings.json:46; sibling plan .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:139)
3. In step 4, name the fs calls (mkdirSync, writeFileSync + readFileSync, symlinkSync), which are already imported, and also assert that the repo's AGENTS.md keeps its bytes, as the existing symlink test does. (evidence: test/bootstrap-project.test.mjs:6, 3408-3409)

ADD THESE EDGE CASES:
- A relative path that is exactly `..` stays outside (optional test, or one line in Tests).

Do not change anything the validation did not flag.
```

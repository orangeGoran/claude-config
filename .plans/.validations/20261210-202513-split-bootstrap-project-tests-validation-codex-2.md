## Plan validation (codex): 20261210-202513-split-bootstrap-project-tests.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Test harness] Step 8 passes names returned from the clone’s `test/` directory to `git rm` while running Git from the repository root. Those names need the `test/` prefix; otherwise Git cannot find the tracked paths once the split files exist in the cloned commit. This would break the collector test harness after the change lands. — [.plans/20261210-202513-split-bootstrap-project-tests.md:101](/Users/gorantubic/Workspace/claude-config/.plans/20261210-202513-split-bootstrap-project-tests.md:101), [test/bootstrap-collect-run.test.mjs:123](/Users/gorantubic/Workspace/claude-config/test/bootstrap-collect-run.test.mjs:123) — Map each name to `test/<name>` before calling `g(repo, 'rm', ...)`, and cover a clone that already contains the split files.
- [Helper dependencies] Step 2 moves a helper to the shared module based on which test files directly use it, but a shared helper can depend on another top-level declaration. For example, `chainSetup()` depends on `chainReport`, which the plan gives as an example to leave local when only one file uses it. That leaves the shared module without a binding and breaks the fresh-session tests. — [.plans/20261210-202513-split-bootstrap-project-tests.md:95](/Users/gorantubic/Workspace/claude-config/.plans/20261210-202513-split-bootstrap-project-tests.md:95), [test/bootstrap-project.test.mjs:4344](/Users/gorantubic/Workspace/claude-config/test/bootstrap-project.test.mjs:4344), [test/bootstrap-project.test.mjs:4443](/Users/gorantubic/Workspace/claude-config/test/bootstrap-project.test.mjs:4443) — Move the transitive dependencies of shared helpers into the shared module too, and check their bindings.

### Non-blocking concerns

- [Parent plan] The parent describes item 14a as nine area files; this plan specifies ten new area files. Update the parent’s description when the plan is revised so the two remain consistent. — [.plans/20261208-161147-pipeline-diet-3-parent.md:145](/Users/gorantubic/Workspace/claude-config/.plans/20261208-161147-pipeline-diet-3-parent.md:145), [.plans/20261210-202513-split-bootstrap-project-tests.md:10](/Users/gorantubic/Workspace/claude-config/.plans/20261210-202513-split-bootstrap-project-tests.md:10)

### Edge cases the plan should address

- A collector-test clone made after the split files are committed — the removal setup must work both before and after those files exist at `HEAD`.
- Helpers used indirectly by other helpers — moving only direct test consumers can leave unresolved module bindings.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-202513-split-bootstrap-project-tests.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 8, prefix each filename found in the clone's test/ directory with test/ before passing it to git rm from the repository root. Add coverage for a clone whose committed HEAD already contains split test files. (evidence: .plans/20261210-202513-split-bootstrap-project-tests.md:101; test/bootstrap-collect-run.test.mjs:123)
2. Move the transitive dependencies of shared helpers into the shared module as well, and check their bindings. In particular, account for chainSetup() and its dependency on chainReport instead of treating chainReport as necessarily local. (evidence: .plans/20261210-202513-split-bootstrap-project-tests.md:95; test/bootstrap-project.test.mjs:4344; test/bootstrap-project.test.mjs:4443)

SHOULD FIX:
1. Align the parent plan's item 14a file count with this plan's ten new area files. (evidence: .plans/20261208-161147-pipeline-diet-3-parent.md:145; .plans/20261210-202513-split-bootstrap-project-tests.md:10)

ADD THESE EDGE CASES:
- The collector-test clone has the split files committed at HEAD, as well as the pre-commit case where they are absent.
- A shared helper depends indirectly on a declaration that no test file imports directly.

Do not change anything the validation did not flag.
```
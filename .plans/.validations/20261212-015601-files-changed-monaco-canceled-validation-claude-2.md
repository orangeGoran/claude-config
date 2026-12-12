**Validation round:** 2

## Plan validation: 20261212-015601-files-changed-monaco-canceled.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The code fix is right. The guard is sound, the two names exist in `monacoOperations`, and the unit tests fail on the old code. But the planned browser proof cannot work with a made-up project that has no PR. Such a plan never shows the "Not in the PR yet" group. Its load path may also never cancel a diff, so the old app can give 0 "Canceled" errors there, and step 1 says nothing about what to do then.

### Blocking issues

- [Edge cases / Browser test] A plan with only local worktree changes (no PR) never shows the "Not in the PR yet" group. So the planned fold-and-reload check (plan line 102) and the sibling check (plan line 98) cannot be done on the test dashboard. — Evidence: `apps/dashboard/features/pr/not-pushed.js:35` (`if (!p.pr) return … L.base.map((f) => { f.where = null; return f; })`); `apps/dashboard/features/pr/monaco.js:182-184` (the groups are made only when `files.some((f) => f.where)`, or else `[[null, files]]`, a list with no label and no `data-grp` row). A no-PR plan opens Files changed through `renderLocalTab()` (`apps/dashboard/features/pr/selected-lines.js:121-144`, gated by `localOnly()` in `apps/dashboard/page/js/pr/tabs.js:32`). Step 1 itself says that a made-up project has no real PR (plan line 63). — Why it breaks: the run reaches a browser step that it cannot do. It then reports the check as failed or skipped, and the save of the fold has no browser proof. — Fix: remove the fold-and-reload check and the "Not in the PR yet" sibling from the Browser test. State in Harness constraints that a test dashboard with no PR has no group rows (cite not-pushed.js:35 and monaco.js:182). The fold save is then proved only by the `saveClosedGroups` unit test and the source check. Optionally, list a hand check on a real PR plan after the merge as an Open item.

- [Edge cases / Step 1 can give no answer] The no-PR load path may cancel no diff. The old code can then give 0 "Canceled" errors in the planned setup, and step 1 has no branch for 0 (it stops only for "another shape" or "no Monaco frame"). — Evidence: on the no-PR path, Monaco mounts only when both the editor and the whole file are loaded (`monaco.js:261`, `showMono = mono && monaco && !(wantFull && cur.full === undefined)`). The 3-second state tick returns early (`selected-lines.js:124`). `localTick()` repaints only when `/api/local` reports a change (`not-pushed.js:16`, `:138`). So after the first mount, a static worktree gets no repaint while the diff computes. The paint chain in the plan's Context (`drawFiles()` in `diff.js:93-105`, `/api/pr-file`) is the PR path. A made-up project cannot reach it, because `diff.js:98` calls `/api/pr-diff` with `p.pr.number`. Also, Browser test line 102 compares the old app on :4899 (real projects, real PR plans) with the new code on the test dashboard (a no-PR made-up project): two different data sets. — Why it breaks: the run cannot confirm the root cause, and the "Old: 4 to 6, New: 0" comparison proves nothing when the old side gives 0 too. — Fix: (a) In step 1 and the Browser test, force repaints while a diff computes: use a large modified file (for example 3000+ lines), and right after Monaco shows, toggle Changes only / Whole file twice quickly, or change a worktree file so that `localTick()` repaints. (b) Treat any count of 1 or more as confirmed (not "4 to 6"). (c) When the old code still gives 0 in the test setup, read the error shape on the old app at :4899 by opening a real PR plan's Files changed with no click that posts. Or write "not reproduced in a no-PR setup" as an open item and say whether steps 2 and 3 still run. (d) Compare old and new on the same test setup: the old code from `origin/main` on a second test dashboard, or the current tree before step 2.

### Non-blocking concerns

- [Commands / allow rule] Step 1 asks for "a throwaway HOME", but the run allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:80`). A command that starts with `HOME=…` matches no rule. — Suggestion: write the command out in full with `HOME` after `DASH_PORT`, for example `DASH_PORT=<port> HOME=<tmp> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`.
- [Tests / source check] Old line 341 is `[...byId('ptree')…` (`monaco.js:341`): the character before `byId` is a `.` from the spread operator. A careless "not after `.`" rule would miss it. — Suggestion: name the exact patterns: `/(?<!ctx\.)\bbyId\(/` and `/(?<!ctx\.)\bclosedGroups\b/`. `saveClosedGroups` (capital C) and `getElementById` do not match them. Also say that the doc comment of `saveClosedGroups` must not use the bare word `closedGroups`.
- [Tests / harness] `monaco.js:99` runs `new ResizeObserver(...)` when the module loads, and the module is cached. Each new test must set the stub and then use a dynamic `import()`, as the existing test does (`apps/dashboard/test/chat-pr-checklist-modules.test.mjs:73-82`). A static top-level import would crash the whole file. — Suggestion: write this down in the Tests section.
- [Reference / check done] The guard match is sound. Monaco's `canceled()` and `CancellationError` both make an `Error` with name and message `"Canceled"`, so `instanceof` cannot be used, and the editor code loads by script tags from `MONACO` (`monaco.js:7`, `:17`, `:20`), so its stack frames hold the CDN base. One case is not verified: a rejection whose error is made in the worker and passed to the page (its stack would hold `workerMain.js` under the same base, so it still matches). Step 1 already checks the real shape.
- [Consistency sweep] The existing operations test (`chat-pr-checklist-modules.test.mjs:183-200`) checks only `ctx.<name>` reads, which is why bare names got through. — Suggestion: in step 4, run one grep for other bare names of `main.js` (for example `byId(` with no `ctx.`) in the other `features/pr/*.js` modules, and fix or report what it finds.
- [Not verified] How a made-up project gets `p.worktree` on a test dashboard (the worktree folder and branch that the server expects) was not traced. The plan leaves this to "the browser-test profile notes". Proof: a dry setup in the run, before the first click.

### Edge cases the plan should address

- Old code gives 0 "Canceled" errors in the test setup — step 1 needs a defined outcome (see blocking item 2).
- No-PR plan: Files changed has no group rows — the browser checks must not depend on them.
- A layout or file switch while the first diff of the new editor still computes (fast clicks) — this is the most likely way to reproduce on the no-PR path. It is also the case the guard must cover.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`monaco.js:341` bare `byId`, `:424` bare `closedGroups`, `main.js:106`, `:275-276`, `:654-670`, `:734`; no `unhandledrejection` listener in page/features)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: only `features/index.mjs` and the test import `monaco.js`)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — N/A, no endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (each unit test fails on the old code: missing exports, and the source check matches `monaco.js:341` and `:424`)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny match). Step 1 server start: see the HOME note.

```
Update the plan at .plans/20261212-015601-files-changed-monaco-canceled.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the "fold the Not in the PR yet group and reload" check and the "Not in the PR yet" sibling from the Browser test. A plan with no PR has no group rows: viewFiles() sets where = null for every file, so drawFilesView() makes one group with no label. In Harness constraints, say that the fold save is proved by the saveClosedGroups unit test and the source check only. Optionally, add a hand check on a real PR plan after the merge as an Open item. (evidence: apps/dashboard/features/pr/not-pushed.js:35, apps/dashboard/features/pr/monaco.js:182-184)
2. Make step 1 and the Browser test reproduce the error on the no-PR path, and define the outcome when the old code gives 0. On that path, Monaco mounts only after the editor and the whole file are both loaded, the state tick returns early, and localTick() repaints only on a worktree change, so a load may cancel no diff. Force repaints while a diff computes: use a large modified file (3000+ lines), toggle Changes only / Whole file quickly right after Monaco shows, or change a worktree file so that localTick() repaints. Treat a count of 1 or more as confirmed. When the old code still gives 0, read the error shape on the old app at :4899 (open a real PR plan's Files changed with no click that posts), or write "not reproduced" as an open item and say whether steps 2-3 still run. Compare old and new on the same test setup (the old code from origin/main on a second test dashboard, or the tree before step 2), not :4899 real data against a made-up project. (evidence: apps/dashboard/features/pr/monaco.js:261, apps/dashboard/features/pr/selected-lines.js:124, apps/dashboard/features/pr/not-pushed.js:16 and :138, apps/dashboard/features/pr/diff.js:98)

SHOULD FIX:
1. Write the step 1 start command in full with HOME after DASH_PORT (DASH_PORT=<port> HOME=<tmp> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs), so that it matches the run allow rule Bash(DASH_PORT=* node apps/dashboard/server.mjs*). (evidence: .claude/scripts/auto-pipeline.sh:80)
2. Name the source-check patterns exactly: /(?<!ctx\.)\bbyId\(/ and /(?<!ctx\.)\bclosedGroups\b/. The old line is "[...byId(", so the character before byId is a "." from the spread operator. Say that the saveClosedGroups doc comment must not use the bare word closedGroups. (evidence: apps/dashboard/features/pr/monaco.js:341, :424)
3. In Tests, say that each new test sets the ResizeObserver stub and then uses a dynamic import() of monaco.js, because the module calls new ResizeObserver when it loads. (evidence: apps/dashboard/features/pr/monaco.js:99, apps/dashboard/test/chat-pr-checklist-modules.test.mjs:73-82)
4. In step 4, add one grep for other bare main.js names (for example byId( with no ctx.) in the other features/pr/*.js modules, and fix or report what it finds. (evidence: apps/dashboard/test/chat-pr-checklist-modules.test.mjs:183-200 checks only ctx.<name> reads)

ADD THESE EDGE CASES:
- The old code gives 0 "Canceled" errors in the test setup: step 1 has a defined outcome.
- A plan with no PR has no group rows in Files changed.
- A file or layout switch while the first diff of the new editor still computes (fast clicks).

Do not change anything the validation did not flag.
```

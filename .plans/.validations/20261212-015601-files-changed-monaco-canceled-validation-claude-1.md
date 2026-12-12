**Validation round:** 1

## Plan validation: 20261212-015601-files-changed-monaco-canceled.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy / test that cannot fail] The plan says a fold of a file group "throws a ReferenceError today" (Goal, plan line 9; Decisions, line 23; Browser test, line 100: "fold the 'Not in the PR yet' group: old gives a ReferenceError page error"). That is wrong. The bare `closedGroups` is only read inside `try { localStorage.setItem('dash-closed-groups', JSON.stringify([...closedGroups])); } catch {}` — `apps/dashboard/features/pr/monaco.js:424`. The empty `catch {}` swallows the ReferenceError. The toggle itself already uses `ctx.closedGroups` (`monaco.js:423`), so the fold works on screen; the real defect is that the fold state is never saved to `localStorage` (main.js reads it back at `apps/dashboard/page/js/main.js:276`, so a reload forgets the fold). Consequence: the planned unit test "a click on a group row ... toggles `ctx.closedGroups` and throws no ReferenceError" (plan line 79) passes on the old code, and the browser-test expectation "old gives a ReferenceError page error" will not be seen. — Fix: describe the defect as "the group fold is not saved, so a reload forgets it"; in the fake-DOM variant, stub `globalThis.localStorage` with a recorder and assert that `setItem('dash-closed-groups', '["local"]')` is called after the click (fails on the old code); in the browser test, check that the fold survives a reload instead of counting a page error. The source-check fallback (no bare `closedGroups`) still fails on the old code and is fine.

### Non-blocking concerns

- [Design detail / test conflict] Step 2 says "once per window (a flag on the module)" (plan line 63). A module-level boolean is once per module, not once per window. `chat-pr-checklist-modules.test.mjs` imports `monaco.js` once per process (module cache), so the second fake window in the later tests (plan lines 75–78: the `error` listener test, the non-matching reasons) gets no listener and the tests fail or depend on order. — Use a `WeakSet` of windows (or a flag on the window object), or say that all guard tests share one fake window created once.
- [Scope of the byId defect] The bare `byId` at `monaco.js:341` runs on every keydown that reaches `#ptree`, before the `if (i < 0) return` guard. The search box `#pfq` is inside `#ptree` (`monaco.js:266-267`), and its keydown handler stops propagation only for Escape-with-text and ArrowDown (`monaco.js:325-339`). So every character typed in the file search also throws a ReferenceError today, not only a key press in the file list. — Name this in the Goal and add "type in the file search box: old gives one ReferenceError per key, new gives none" to the Browser test.
- [Fake-DOM test size] The keydown variant of the unit test needs a global `document` stub (`document.activeElement` is read at `monaco.js:263-265` and `:342`) and many `ctx` members (`viewFiles`, `localStrip`, `bindStrip`, `syncUrl`, `prClosedDirs`, `prFileQ`, `isViewed`, `isRecheck`, `escA`, `marksText`, `treeWidth`, `splitObs`, `FRESH_MS`, …). The plan allows the source-check fallback; say that the source check is the default and the fake DOM is optional, so the implementer does not spend the step on it.
- [Browser-test feasibility] "a made-up project whose plan has an open PR" (plan line 99): the Monaco view of a PR file needs `/api/pr-file` and the PR diff, which come from `gh` and a real GitHub PR. A throwaway project has no PR. Not verified that the browser-test profile notes allow a fake PR. — Use the local-changes path ("Not in the PR yet" group, `/api/local-file`, `monaco.js:240-242`) of a made-up worktree to reach Monaco without GitHub, or name the read-only real-dashboard comparison on 4899 as the source of the "old" count.
- [Not verified: preventDefault vs. the page-error counter] Chromium suppresses the console report of an unhandled rejection after `preventDefault()`, and Playwright's `pageerror` follows the same CDP exception event; I could not prove this within the review limits. The browser test is the proof; keep it as the acceptance check.
- [Not verified: event shape] The plan assumes the error arrives as a raw `CancellationError` (`name` and `message` both `"Canceled"`, which matches Monaco's `CancellationError` class). If it arrives through Monaco's default `setTimeout` rethrow (`new Error(e.message + '\n\n' + e.stack)`), the `error`-listener branch would not match. Step 1 already says to log the event type and stack; add: "when the reason does not match `name === 'Canceled' && message === 'Canceled'`, stop and report, do not widen the match".
- [Stop by PID] The Hard rules say the test dashboard is stopped by its PID (plan line 31). No `Bash(kill *)` rule is in `.claude/settings.json` `permissions.allow` (lines 6–53), `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:80`) or the fixed rules of `write_run_settings()` (`auto-pipeline.sh:394-405`). Say that the server is started with Bash `run_in_background` and stopped through its task id, or that `kill <pid>` depends on the owner's local settings (not readable here).
- [Verify strength] `grep -n "watchMonacoCancel" apps/dashboard/features/pr/monaco.js` (plan line 106) only proves the name exists. Acceptable, as the unit tests carry the proof.

### Edge cases the plan should address

- A reload after folding "Not in the PR yet" — today it comes back open (the save fails silently); after the fix it stays folded.
- Typing in the file search box — today one ReferenceError per key.
- Two guard tests on two fake windows in one process — a module flag breaks the second.
- A real error whose `message` is `"Canceled"` but `name` is `"Error"` (for example `new Error('Canceled')`) — must still show; add it to the negative cases next to `'Canceled by user'`.
- `e.reason` is `null` or `undefined` (a `Promise.reject()` with no value) — the guard must not throw while it reads `name`.
- Monaco failed to load (`monacoFailed`, offline) — `loadMonaco()` still installs the guard before the failure; harmless, but say so.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated — files, symbols and quoted code exist; the fold "throws a ReferenceError" claim is wrong (`monaco.js:424` is inside `try/catch`).
- [x] Reference implementation mirrored, deviations justified (existing Monaco test at `chat-pr-checklist-modules.test.mjs:73-83`; source checks in `apps/dashboard/test/page-modules-c.test.mjs` exist).
- [x] Breaking changes for changed symbols listed (consumer search done: `drawFilesView` consumers in `main.js`, `diff.js`, `not-pushed.js`, `selected-lines.js`; `ctx.byId` and `ctx.closedGroups` are already in `monacoOperations`, `main.js:655` and `:670`, so the "every operations object" test stays green).
- [x] Wiring & registration matches the code (`monaco.js` is in the `pr` entry, `features/index.mjs:34`).
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap has no Monaco or Files changed line).
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — not applicable, no endpoint.
- [x] Restart after dashboard changes respected.
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected (see the note on the allow rule for stop by PID).
- [ ] Tests for logic changes respected — the fold test as written cannot fail on the old code.
- [x] Docs: current state only respected.
- [x] Contracts respected.
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` settings.json:41, `Bash(grep *)` :25, `Bash(node .claude/scripts/changelog-validate.mjs*)` :49; no deny rule matches).

### Undeclared names: confirmed

- `byId` at `monaco.js:341`: `monaco.js` declares no `byId`. `main.js:106` declares `const byId` at module top level, and `page.html:97` loads `main.js` as `type="module"`, so it is module-scoped, not a global. No `window.byId` / `globalThis.byId` in `apps/dashboard/page` or `apps/dashboard/features`. Real ReferenceError on each keydown in `#ptree`.
- `closedGroups` at `monaco.js:424`: same — `main.js:275` `let closedGroups` is module-scoped. Real ReferenceError, but swallowed by the `catch {}` on the same line.

### Root cause chain (monaco.js)

Plausible against the code: each `drawFilesView()` replaces `v.innerHTML` (`monaco.js:266`), then disposes the old diff editor and models (`:293`) and mounts a new one (`:294`). Repaints come from the `loadMonaco()` resolve (`:234`), the whole-file fetch (`:247`), `diff.js:103,105` and `not-pushed.js:89-147`. Disposing a diff editor mid-computation is a known source of Monaco `Canceled` rejections. The count (4 to 6) and the event type are not verified here; step 1 measures them.

```
Update the plan at .plans/20261212-015601-files-changed-monaco-canceled.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Correct the fold defect: the bare closedGroups is inside try { localStorage.setItem(...) } catch {}, so the fold throws no page error; the real defect is that the fold state is never saved and a reload forgets it. Fix the Goal, the Decisions bullet and the Browser test line ("old gives a ReferenceError page error" → "old forgets the fold after a reload"). In the unit test, stub globalThis.localStorage and assert setItem('dash-closed-groups', '["local"]') after the group click, so the test fails on the old code (evidence: apps/dashboard/features/pr/monaco.js:423-424, apps/dashboard/page/js/main.js:276).

SHOULD FIX:
1. Step 2: replace "once per window (a flag on the module)" with a WeakSet of windows (or a flag on the window), or state that all guard tests share one fake window; a module flag blocks the second fake window in the same test process (evidence: apps/dashboard/test/chat-pr-checklist-modules.test.mjs:77 imports the module once).
2. Goal and Browser test: the bare byId throws on every keydown that reaches #ptree, including each character typed in the file search box (#pfq is inside #ptree); add "type in the search box: old one ReferenceError per key, new none" (evidence: monaco.js:266-267, 325-341).
3. Tests: make the source check the default for the two names and the fake DOM optional; the fake DOM needs a document stub and many ctx members (evidence: monaco.js:153-170, 263-265).
4. Browser test: a made-up project has no real GitHub PR for /api/pr-file; reach Monaco through a made-up worktree's local changes (/api/local-file) or name the read-only comparison on 4899 as the "old" source (evidence: monaco.js:240-242).
5. Step 1: when the logged reason does not match name === 'Canceled' && message === 'Canceled' (for example Monaco's setTimeout rethrow wraps it), stop and report; do not widen the match.
6. Hard rules / Browser test: say how the test dashboard is stopped headless (Bash run_in_background and its task id); no Bash(kill *) allow rule exists in .claude/settings.json or auto-pipeline.sh (evidence: .claude/settings.json:6-53, .claude/scripts/auto-pipeline.sh:80, 394-405).

ADD THESE EDGE CASES:
- A reload after folding "Not in the PR yet" keeps the fold (fails today).
- new Error('Canceled') (name 'Error') still shows.
- e.reason null or undefined: the guard does not throw.
- Two guard tests on two fake windows in one process.

Do not change anything the validation did not flag.
```

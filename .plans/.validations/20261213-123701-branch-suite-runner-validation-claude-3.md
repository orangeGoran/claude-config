**Validation round:** 3

## Plan validation: 20261213-123701-branch-suite-runner.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round 2 edits (diff of `-pre-round-2.md` against the plan), checked against the code, plus a pass over the whole plan for anything still blocking. The owner decisions in Context are not questioned. Items fixed or rejected in rounds 1 and 2 are not raised again.

Round 2 edits that are correct and grounded:
- `ctx.sprintsLoad` exists: `apps/dashboard/server.mjs:511` `sprintsLoad: (group) => features.sprints.load(group)`; `load` is `loadSprints` (`features/sprints/routes.mjs:86-114`, `:771`), entries `{ name, path, file, text, stamp, sprint }` (the plan's `[{ name, sprint }]` is a correct subset). `sprint.status` and `sprint.errors` exist (`routes.mjs:126`, `:698` uses the same `active || paused` and no errors rule).
- `ctx.longSprints` exists (`server.mjs:511`; `routes.mjs:132-134`): long, not ended, `active` false for proposed and paused. The plan text is correct.
- `normalizeFailed(root, name, testFiles, files = testFiles)` (`skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:532`) and `TEST_FILE_RE` (`:76`) exist; the 4th argument fix is correct.
- `collect-run.mjs:357-359` deletes `NODE_TEST_CONTEXT`, as the plan says.
- The `--help` text has `DASH_WATCH_MS=<n>` at `server.mjs:103`.
- `#hdmenuBtn` exists (`page/page.html:8`), `#testLineBtn` is inside `#hdmenu` (`page.html:17`, `:22`).
- `scopeMuted(value, projects)` exists (`page/js/shell/scope.js:83`); `state` in `main.js` is the project list (`main.js:84` `let state = []`), so `scopeMuted(project, ctx.state)` has the right arguments.
- The `initTestLine({ … })` call at `page/js/main.js:374` passes `byId, closeLog, setBack, esc, escA, scopeHas, projScope (getter), state (getter)`, as the plan quotes.
- Contracts (502, the leftover 409, `phase`, `noted`), Steps 3, 4, 6, 7, Wiring (the `sprintsLoad` key) and the Tests (TAP `location:`, `allFiles`, the sequences, exit codes, notify error, env, queued request, branches) agree with each other.
- `envFor()` of both helpers ends with `...extra` (`watcher-helpers.mjs:75`, `conductor-helpers.mjs:201-210`), so `DASH_BRANCH_SUITE: '0'` before it works; `tickServer(prefix, entries, extra)` passes `extra` (`watcher-helpers.mjs:728-733`).
- `fleet.tick(projects)` with the `LOST_LOCK` / `redact` catch pattern exists at `features/watcher/watcher.mjs:449`.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy] Step 11 and the Affected files row say `main.js` changes by "one name in an existing line", but `main.js` does not import `scopeMuted` today: line 17 imports only `scopeHas, scopeFor, scopeValid, scopeOpenSwitch, alertMuted` from `./shell/scope.js` — evidence `apps/dashboard/page/js/main.js:17`, `:374` — adding the name only to the call gives a `ReferenceError` at page start. Simpler and an existing pattern: `drawer.js` imports `scopeMuted` itself, as `features/launch/launch-bar.js:2` and `features/chat/chats-side.js:1` import `scopeHas` from `'../../page/js/shell/scope.js'`; then `main.js` does not change. Either change both `main.js` lines (import and call) or import in `drawer.js` and drop `main.js` from Affected files.
- [Discrepancy] Context line 41 and step 11 say `#hdmenuBtn` is "the ⋯ button that is always shown". In Shipyard it is hidden: `apps/dashboard/page/js/shell/base.css:111` `.nativemenu #hdmenuBtn { display:none; }` (the items are in the macOS menu bar). So in the Mac app the red mark shows nowhere; only the Mac notification reaches the owner. State this as a known limit in Context (a native menu mark is not part of this plan), and fix the "always shown" wording.
- [Reference implementation] A mark on `#hdmenuBtn` already exists: the Scout drawer toggles the class `flag` (`features/scout/drawer.js:17-18`), drawn as a dot with `#hdmenuBtn.flag::after` (`page/js/shell/base.css:112`). The plan adds a separate `tl-red` class without naming this pattern. A separate class is right (Scout's `classList.toggle('flag', …)` would clear a shared class), but a `tl-red` rule that also uses `::after` overrides or fights the Scout dot when both are on. Name the Scout `flag` dot as the pattern, and say how the two marks show together (for example, `tl-red` colors the button text or border, and leaves `::after` to the Scout dot).
- [Tests consistency] The round 2 mark change did not reach the Tests and Browser test sections. The page test (Tests, `dashboard-test-line.test.mjs` paragraph) checks only `#testLineBtn`; it does not check `#hdmenuBtn`, the title text and its restore, or that a red branch of a muted project (`mute: true` in `state`) sets no mark. The Browser test says only "a red row marks the 🧪 Test line button". Add those checks. Note for the harness: the existing page test cuts `drawer.js` from `const LINE_TITLE = '` onward (`features/test-line/dashboard-test-line.test.mjs:54`), so code inside `initTestLine()` (above that line, `drawer.js:4-8`) is not in the harness; put the mark logic in a function below `LINE_TITLE` (for example `paintSuiteMark(list)`) that the harness can call, as Scout's `paintScoutBtn()` is a separate function.
- [Performance] `ctx.sprintsLoad(group)` has no tick cache: it is `loadSprints()`, which reads every sprint file, runs `noteRecover()` for `.note-old` files and stats each file on every call (`features/sprints/routes.mjs:86-114`); only `longSprints(group, cache)` uses the tick cache (`:119-124`). If `branchesOf()` runs on every watcher tick (the due check), each tick reads each group's sprint folder twice. Suggest: call `sprintsLoad` only inside `tipsOf()` reads (at most every `DASH_SUITE_LOOK_MS`) and keep the branch list with the tips, or only when `longSprints` has an entry with `active: false` (the only case where paused and proposed must be told apart).
- [Edge] `sprintsLoad` and `longSprints` join by sprint `name`; a sprint file with errors whose kind parsed as long is in `longSprints` with `active: false` (`routes.mjs:129-130`) and is then dropped by the "no errors" rule. That is the plan's intent; a unit test row "a long sprint with errors gives no branch" would pin it (the branches test lists active, paused, proposed and short only).

### Edge cases the plan should address

- The Mac app (Shipyard, `nativemenu`): the ⋯ button is hidden, so the red mark is not visible; say what the owner sees there.
- Both marks on the ⋯ button at once (Scout `flag` and suite `tl-red`).
- A red branch of a muted project: no mark, no notification (the notification part is covered through `notifyMac(proj, …)`; the mark part has no test).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (except the "one name" claim for `main.js` and "always shown" for `#hdmenuBtn`, above)
- [ ] Reference implementation mirrored, deviations justified (the Scout `flag` mark on `#hdmenuBtn` is not named)
- [x] Breaking changes for changed symbols listed (consumer search done in rounds 1 and 2; round 2 adds no changed symbol; `main.js` call change is additive)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (403 cross-site, 400, 404, 409, 502; loopback-only dashboard, no tenants)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`, `Bash(grep *)` at `:25`; `check-slot.mjs one` takes several files, `parseArgs` at `.claude/scripts/check-slot.mjs:153`)

```
Update the plan at .plans/20261213-123701-branch-suite-runner.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Fix the scopeMuted wiring: main.js does not import scopeMuted today (only alertMuted and others at page/js/main.js:17). Either let drawer.js import scopeMuted from '../../page/js/shell/scope.js' (as features/launch/launch-bar.js:2 imports scopeHas) and remove main.js from Affected files and step 11, or say that main.js changes two lines (the import at line 17 and the initTestLine call at line 374). (evidence: apps/dashboard/page/js/main.js:17, :374)
2. Fix "the ⋯ button that is always shown" in Context and step 11: Shipyard hides it (.nativemenu #hdmenuBtn { display:none; }). Add a known limit: in the Mac app the red mark is not visible; the Mac notification is the signal there. (evidence: apps/dashboard/page/js/shell/base.css:111)
3. Name the existing Scout mark on #hdmenuBtn (class flag, drawn with #hdmenuBtn.flag::after) as the pattern in Reference implementation, keep the separate tl-red class (Scout's classList.toggle would clear a shared class), and say how tl-red shows so it does not fight the Scout ::after dot (for example a red text or border color). (evidence: apps/dashboard/features/scout/drawer.js:17-18; apps/dashboard/page/js/shell/base.css:112)
4. Bring the mark change into the Tests and Browser test sections: the page test checks tl-red and the title on #hdmenuBtn and #testLineBtn, the old title back when no branch is red, and no mark for a red branch of a muted project (mute: true in state). Put the mark logic in a function below the LINE_TITLE line (for example paintSuiteMark(list)), because the page test harness cuts drawer.js from that line. The Browser test checks the mark on the ⋯ button. (evidence: apps/dashboard/features/test-line/dashboard-test-line.test.mjs:54; apps/dashboard/features/test-line/drawer.js:4-8)
5. Keep ctx.sprintsLoad off the per-tick path: it has no tick cache and reads every sprint file and runs noteRecover on each call. Call it only with a tipsOf() read (at most every DASH_SUITE_LOOK_MS), or only when longSprints gives an entry with active: false. (evidence: apps/dashboard/features/sprints/routes.mjs:86-124)

ADD THESE EDGE CASES:
- The Mac app (Shipyard, nativemenu): the ⋯ button is hidden, so the red mark does not show.
- Both marks on the ⋯ button at once (Scout flag and suite tl-red).
- A red branch of a muted project sets no mark (page test).
- A long sprint file with errors gives no branch (unit test row in "branches").

Do not change anything the validation did not flag.
```

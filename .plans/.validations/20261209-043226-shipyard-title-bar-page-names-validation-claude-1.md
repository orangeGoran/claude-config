**Validation round:** 1

## Plan validation: 20261209-043226-shipyard-title-bar-page-names.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None. Every reference, quote, regex and step was checked against the current files, and the plan's fix gives a green, meaningful test.

Checks done:
- `apps/plans-mac/src/main.swift:66-88`: doc comment and `headerScript` are as the plan quotes (style text at :79-80, comment at :82, `empty` at :83). Step 1 and step 2 lines are valid JS inside the Swift multi-line string (no `\(` or `"""` in them).
- `apps/plans-mac/test/build.test.mjs:171-202`: the title-bar test; the `empty` regex at :184, the `.rbar` padding regex at :186, the `PAGE_HTML` loop at :193-194, the `PAGE_JS` loop at :195-197 (fails at :197 `<div class="rsw">`) and the `--asw:` / `--hdl:` loop at :198. Step 4 matches.
- The new regexes in step 4 match the new lines of steps 1 and 2 exactly (escapes checked).
- Step 4 slice: `'let headerScript = """'.length` is 22, so `indexOf('"""', start + 22)` finds the closing `"""` at main.swift:88. The slice starts after the doc comment, so the doc comment text does not count for the `gone` loop. After steps 1-2 the script holds none of `.rbar`, `.rsw`, `--hdl`, `--asw`: the loop passes; with `, .shipyard .rbar` put back it fails (revert check is real).
- Page side: `app.css:675` `body.review aside, body.review #asplit { display:none; }`, no `body.review > header`; `app.css:55` has `--scw` / `--asw`, no `--hdl`; `.rbar` at `app.css:677-680` has 3 columns, `padding:5px 14px`; `app.js:2626-2629` and `:2667-2670` have `.rbar`/`.rleft`/`.rright`, no `.rsw`; `alignHeaderSwitch()` at `app.js:2576-2592` measures boxes and returns in review mode. `page.html:8` has every header part the kept loop checks.
- `apps/dashboard/test/dashboard.test.mjs:850-851` pins `!/body\.review > header/` and `!/class="rsw"/`, so "restore the old names" is correctly ruled out.
- c9f2123 exists and changed only app.css, app.js and dashboard.test.mjs (it did not touch main.swift, the Mac test or the docs). 96e7689 exists.
- Consumers: `headerScript` and `macinset` appear only in main.swift, apps/plans-mac/AGENTS.md and build.test.mjs (plus plan/validation files). No other consumer.
- `npm test` = `node --test ... apps/*/test/*.test.mjs test/*.test.mjs` (package.json:9): the Mac test runs in the full suite.
- How to verify allow rules (`.claude/settings.json`): `Bash(node --test*)` :37, `Bash(grep *)` :25, `Bash(node .claude/scripts/changelog-validate.mjs*)` :45, `Bash(node .claude/scripts/check-slot.mjs *)` :35. No deny rule (:51-66) matches.
- Changelog fields (`kind: fixed`, `audience: internal`, `scope: plans-mac`, no `customer`) follow changelog.d/README.md and changelog.d/AGENTS.md:6-7.

### Non-blocking concerns

- [Docs: current state only / consistency sweep] `docs/plans-dashboard.md:410` still says "**Files changed** opens in review mode: the plan list and the page header are hidden, and one bar holds **‹ Plan** ..., the plan name, the tabs and that next step. The **Plan · PR** / **Files changed** switch is at the same place in this bar as in the page header." Since c9f2123 the header stays and the bar has no switch. The plan's Hard rules line says the docs need no change, which is true only for the "Mac app" section (`docs/plans-dashboard.md:368`). It is the same stale design that this plan fixes in the Mac app, and the plan already rewrites the rule text for this design. Suggestion: add one step to correct line 410 (the plan list is hidden; the header with the Plan / Files switch stays; the bar under it holds ‹ Plan, the plan name and the next step), and list the file in Affected files; or name it as a follow-up in the plan. Fixing it in this PR is cheap and keeps the docs current.
- [Tests] The step 4 slice gives an empty string when `let headerScript = """` is not found (`indexOf` -1 → `slice(-1, n)` is `''`), so the `gone` loop passes with nothing checked. Other asserts (`addUserScript(... headerScript ...)`, the `empty` regex) catch most renames, but a direct guard is clearer: `const at = SWIFT.indexOf('let headerScript = """'); assert.ok(at >= 0, 'main.swift has headerScript');` and use `at` in the slice.
- [How to verify] `grep -n "rsw\|--hdl\|\.rbar" apps/plans-mac/src/main.swift` passes with exit 1. A headless run can read exit 1 as a failed step. `\|` in a basic regex also depends on the grep build (not verified on this Mac's grep). Suggestion: `grep -nE "rsw|--hdl|\.rbar" apps/plans-mac/src/main.swift` and keep the note "no line printed, exit 1 is the pass"; or drop the line, because the new `gone` loop in the test checks the same thing and fails with a clear message.
- [Wording] Step 3 quotes "room on the left for the window buttons (--macinset), the open-plan tabs still at the sidebar's right edge, and a drag …" as one string; in main.swift:67-68 it spans a `///` line break ("...sidebar's right" / "/// edge, and a drag"). Say so, so the implementer replaces across the two comment lines and rewraps.
- [Hard rules] "Restart after dashboard changes" — correct that no `apps/dashboard/` file changes, so no `npm run restart`. The `npm run build-app` Open item is right. Good.

### Edge cases the plan should address

- Files changed at a narrow window (≤600 px) or with a large `--fs`: the header can wrap and get taller than 40 px, while `placeWindowButtons()` centers the buttons on `headerHeight` (40). This is older than this plan and also true in Plan view; the owner's look after `npm run build-app` can check Files changed at a narrow width too. Just name it in How to verify, no code change.
- Files changed with the header now always on top: a mouse-down on `#hdtabs` empty space drags the window (kept on purpose); a click on a real button inside `.hdl` / `#hdtabs` must not drag. The `empty()` check uses `e.target` matches on the container elements only, so buttons are safe; the owner check should include "click Plan / Files in the header does not move the window".

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no endpoint; N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (docs/plans-dashboard.md:410 stays stale; non-blocking)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261209-043226-shipyard-title-bar-page-names.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Add a step that corrects docs/plans-dashboard.md:410 to the c9f2123 page: in Files changed the plan list is hidden, the page header with the Plan / Files switch stays, and the bar under it holds ‹ Plan, the plan name and the next step. Add the file to Affected files and change the "Docs: current state only" hard-rule line, which now says the docs need no change (evidence: docs/plans-dashboard.md:410 "the plan list and the page header are hidden ... The Plan · PR / Files changed switch is at the same place in this bar").
2. In step 4, guard the slice: `const at = SWIFT.indexOf('let headerScript = """'); assert.ok(at >= 0, 'main.swift has headerScript');` and slice from `at`, so a renamed constant cannot make the gone loop pass on an empty string (evidence: build.test.mjs title-bar test, step 4 slice).
3. In How to verify, use `grep -nE "rsw|--hdl|\.rbar" apps/plans-mac/src/main.swift` (or drop the grep, since the gone loop checks the same thing) (evidence: plan How to verify line 3).
4. In step 3, say that the "room on the left ... right edge, and a drag" sentence spans two `///` lines (main.swift:67-68), and rewrap the comment after the edit.

ADD THESE EDGE CASES:
- Owner check after npm run build-app: in Files changed, a click on Plan / Files in the header does not move the window; at a narrow window the header can wrap and the window buttons still sit in it.

Do not change anything the validation did not flag.
```

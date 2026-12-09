**Validation round:** 2

## Plan validation: 20261209-043226-shipyard-title-bar-page-names.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Docs: current state only] Step 5 leaves a wrong subject in the rule line. The replacement ends with "The header stays in every view, also in Files changed", and the original text after it is ", and posts `"header"`, `"drag"` and `"zoom"` to the `plans` message handler." The result reads "The header stays in every view, also in Files changed, and posts …", so the header (not the script) posts the messages. — apps/plans-mac/AGENTS.md (header title bar rule line, "… (the title bar test checks that the page still has them), and posts `"header"` …") — End the new text with a full stop and start the rest with "The script posts …", or put the sentence "The header stays in every view, also in Files changed." after the "posts …" sentence.
- [Discrepancies] Step 3 says only the first replaced sentence runs across two `///` lines. The third replacement ("room on the left for the window buttons (--macinset), the open-plan tabs still at the sidebar's right edge, and a drag …") also runs across two lines: "…sidebar's right" ends line 67 and "edge, and a drag …" starts line 68. — apps/plans-mac/src/main.swift:67-68 — Say that this text also runs across lines 67 and 68, so a literal search for the one-line text does not fail.
- [Follow the existing pattern] Step 7 uses `scope: plans-mac`. The two earlier Shipyard entries use `scope: dashboard`. — changelog.d/20261125-plans-mac-app-shell.yaml:3, changelog.d/20261127-shipyard-native-parts.yaml:3 — Both values are valid kebab-case. Use `dashboard` to match, or keep `plans-mac` and say why.

### Verified (round-1 edits and regexes)

- Step 6 old sentence: exact match with docs/plans-dashboard.md:410 ("**Files changed** opens in review mode: the plan list and the page header are hidden, and one bar holds **‹ Plan** (or Esc), the plan name, the tabs and that next step. The **Plan · PR** / **Files changed** switch is at the same place in this bar as in the page header."). The new sentence is true for the current page: `body.review` hides only `aside` and `#asplit` (the plan's Context). The `.rbar` in `renderLocalTab()` and `renderPrTab()` (apps/dashboard/page/app.js:2626-2629, 2667-2670) holds `#rback` "‹ Plan", the project pill, `.rname` and `.rright` with `#ract` (the next step, from `drawBarAction()` at app.js:2692). It has no tabs. The switch is only in `#hdtabs` (`drawHdTabs`, app.js:1606). `alignHeaderSwitch()` returns in review mode and keeps the last width (app.js:2580-2582). No test pins the old docs sentence (grep in test/, apps/dashboard/test/, apps/plans-mac/test/).
- Step 7: `audience: both` with `customer.en` agrees with changelog.d/README.md:34 and :44 ("a changed … behavior" → `both`) and changelog.d/AGENTS.md. `kind: fixed` is valid (README.md:28).
- Step 4 slice guard: `'let headerScript = """'` is 22 characters, so `SWIFT.indexOf('"""', at + 22)` finds the closing `"""` at main.swift:88. The script body has no other `"""`. The doc comment (main.swift:66-71) is before `at`, so its words do not count. After steps 1-2 the slice has `header.mainhd` and none of `.rbar`, `.rsw`, `--hdl`, `--asw` (`.hdl` is not `--hdl`). With `at === -1`, the `assert.ok(at >= 0)` fails first.
- Step 4 regexes match the step 1 and step 2 lines character for character. The Swift `"""` literal has no backslash escapes in these lines.
- Step 4 removals: `PAGE_CSS` is used only by the `--asw:` / `--hdl:` loop and `PAGE_JS` only by the `.rbar` loop (build.test.mjs:191-198). Removing both leaves no dangling name. The `PAGE_HTML` loop stays.
- Step 5 old text: exact match with the apps/plans-mac/AGENTS.md header title bar rule.
- How to verify: `node --test …` matches `Bash(node --test*)` (.claude/settings.json:37), `node .claude/scripts/changelog-validate.mjs --base origin/main` matches settings.json:45, `node .claude/scripts/check-slot.mjs full` matches settings.json:35 and RUN_EXTRA_ALLOW (auto-pipeline.sh:68). No deny rule (settings.json:51-66) matches. Each command can fail (the title-bar test fails on today's main; the changelog check fails without the file).
- Owner check "the Files bar under it starts at the normal 14 px left padding": true, `.rbar { … padding:5px 14px; … }` (apps/dashboard/page/app.css:677-678).
- Consumers: `.rbar` / `.rsw` / `--hdl` / `--macinset` appear only in main.swift, build.test.mjs, apps/plans-mac/AGENTS.md, docs/plans-dashboard.md:410, and the page's own `.rbar` CSS (unchanged). docs/plans-dashboard.md:368 ("The page's header row is the window's title bar") stays true.
- docs/roadmap.md takes no open decision about Shipyard's title bar; the plan has no Parent and no Waits for.

### Edge cases the plan should address

- None new. The round-1 owner checks (double-click, switch click, full screen, narrow window) cover the window behavior that the node test cannot see.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard file changes; build-app listed for the owner)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (step 5 wording, non-blocking)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261209-043226-shipyard-title-bar-page-names.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 5, make the new text end a sentence so the rest of the rule line keeps the script as its subject: for example end with "… (the title bar test checks that `page.html` still has them). The header stays in every view, also in Files changed. The script posts" and keep the rest (`"header"`, `"drag"` and `"zoom"` …). Today the result reads "The header stays …, and posts …" (evidence: apps/plans-mac/AGENTS.md, header title bar rule line).
2. In step 3, say that the third replaced text ("room on the left … sidebar's right edge, and a drag …") also runs across two `///` lines (evidence: apps/plans-mac/src/main.swift:67-68).
3. In step 7, use `scope: dashboard` as the earlier Shipyard entries do, or say why `plans-mac` (evidence: changelog.d/20261125-plans-mac-app-shell.yaml:3, changelog.d/20261127-shipyard-native-parts.yaml:3).

ADD THESE EDGE CASES:
- None.

Do not change anything the validation did not flag.
```

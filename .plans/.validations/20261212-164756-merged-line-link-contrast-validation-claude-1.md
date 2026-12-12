**Validation round:** 1

## Plan validation: 20261212-164756-merged-line-link-contrast.md

**Verdict:** APPROVE WITH CHANGES

I recomputed every contrast number with a Node one-liner (WCAG 2 luminance; the merged-line background is 14% `--merge` over the page background in sRGB). All of them match the plan:

| Pair | Plan | Measured |
| --- | --- | --- |
| light #0366d6 on mix over --bg (#e0dcee) | 4.04 | 4.036 |
| light #0366d6 on mix over --card (#e8e2f2) | 4.28 | 4.281 |
| light #0366d6 on --sel #e2e5e9 | 4.29 | 4.288 |
| light #005cc5 on the same three | 4.69 / 4.97 / 4.98 | 4.687 / 4.972 / 4.980 |
| light #005cc5 on #ffffff | 6.29 | 6.293 |
| dark #79b8ff on mix over --card (#414356), the lowest | 4.68 | 4.678 (over --bg 5.53, over --panel 5.94) |
| dark #79b8ff on --sel #39414a | 4.98 | 4.984 |

Other checks that pass:
- The token values sit at the cited lines. `base.css:14` holds `--link:#0366d6` and `--run:#0366d6`. `base.css:17` holds `--gitM:#005cc5`. `base.css:7` holds the dark `--link:#79b8ff` and `--sel:#39414a`. The comment at `base.css:2-4` says "step ... darker (light) ... keeps 4.5:1 contrast", as the plan quotes.
- `plan-tree.css:19` holds `background:color-mix(in srgb, var(--merge) 14%, transparent)` and `plan-tree.css:20` holds `.mergedline a { ... color:var(--link); ... }`.
- The plan lists every consumer of `--link`. A repo grep finds `buttons.css:38,39,46`, `review.css:157`, `lanes.css:31`, `board.css:17`, `plan-tree.css:20`, `cards.css:63,102`, and the separate tokens of `qa-reports.mjs:139-156`, which do not change. No test pins `#0366d6` or `--link`. `features/sprints/sprint-share.js:45` has its own `#0366d6` literal, which does not use the token and is not affected.
- The reference implementation exists: `dashboard-activity-bar.test.mjs:7` imports `readFileSync`, and line 178 reads `read('../page/js/shell/base.css')`.
- The `package.json:9` test glob includes `apps/*/test/*.test.mjs`, so the new test runs with `npm test`.
- The changelog follows `changelog.d/AGENTS.md`: `kind: fixed`, `audience: internal`, no `customer` key, and the scope is kebab-case.
- Headless allow rules exist for every "How to verify" command: `Bash(node .claude/scripts/check-slot.mjs *)` (settings.json:38), `Bash(node .claude/scripts/changelog-validate.mjs*)` (settings.json:49) and `Bash(grep *)` (settings.json:25). No deny rule matches them. The test dashboard command of the Browser test matches `RUN_EXTRA_ALLOW` `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (auto-pipeline.sh:81).
- The tests fail on main. The light merged line over `--bg` measures 4.04 and the light `--sel` pair measures 4.29, both under 4.5. After the change they measure 4.69 and 4.98, so the tests pass.
- `docs/roadmap.md` has no theme, contrast or axe section (the grep finds nothing), so the plan takes no open decision.

### Blocking issues
None.

### Non-blocking concerns
- [Verify step cannot fail] `grep -n "005cc5" apps/dashboard/page/js/shell/base.css` already matches on main, because `base.css:17` holds `--gitM:#005cc5`. This step passes even when the change is missing. Suggestion: use `grep -n -e "--link:#005cc5" apps/dashboard/page/js/shell/base.css`. The `-e` keeps grep from reading the leading dashes as an option, and `Bash(grep *)` still allows the command.
- [Test parsing] `base.css` has three `:root {` blocks (lines 5, 20 and 39, plus the one inside `@media` at lines 21-22). "Parses the tokens of the `:root {` block" works only when the regex takes the first block, the one that holds `--link`. Suggestion: name it in Step 2 as "the `:root {` block that holds `--link`", or take the first match and assert that it holds `--link`, `--sel`, `--merge`, `--bg`, `--panel` and `--card`.
- [Test robustness] Step 2 reads the 14% from plan-tree.css. Make the test assert that the `.mergedline` `color-mix(in srgb, var(--merge) <n>%, transparent)` regex matches, and never fall back to 14 by default. Then a rewrite of that rule, for example a mix with `var(--panel)` instead of `transparent`, makes the test fail loudly instead of checking the wrong formula.
- [Context accuracy] Context names [PR #235](https://github.com/orangeGoran/claude-config/pull/235) under "open PRs" and says it changes only `page/js/pr/merged.css`. `features/pr/merged-card.js:46` (`mergedLine`) is already on main. Not verified: whether #235 is still open (`gh pr view 235 --json state,files` would prove it). The overlap finding does not change.

### Edge cases the plan should address
- The painted parent of `.mergedline` (from `merged-card.js:46`) is not verified. The unit test covers `--bg`, `--panel` and `--card`, which covers the likely parents. The Browser test axe run is the real proof, so keep it.
- Other tinted light backgrounds that hold links (for example `.item.live`, which mixes 8% `--run`, at `plan-tree.css:29`) are not in the unit test. The darker token only raises their contrast, so no regression is possible. A mention is enough.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (n/a: no endpoint)
- [x] Restart after dashboard changes respected (listed under Open items for the worktree run)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (stopped by PID)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all real and allowed; the grep step cannot fail)

```
Update the plan at .plans/20261212-164756-merged-line-link-contrast.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In How to verify, replace `grep -n "005cc5" apps/dashboard/page/js/shell/base.css` with `grep -n -e "--link:#005cc5" apps/dashboard/page/js/shell/base.css`. The old grep already matches `--gitM:#005cc5` on main, so it cannot fail. (evidence: apps/dashboard/page/js/shell/base.css:17)
2. In Step 2, say that the dark tokens come from the first `:root {` block, the one that holds `--link`, and that the test asserts every needed token (--link, --sel, --merge, --bg, --panel, --card) is found in both blocks. base.css has more than one `:root {` block. (evidence: apps/dashboard/page/js/shell/base.css:5,20,39)
3. In Step 2, say that the test asserts the `.mergedline` color-mix regex matches and has no default percent, so a rewrite of the rule fails the test. (evidence: apps/dashboard/features/plans/plan-tree.css:19)

ADD THESE EDGE CASES:
- The merged line's painted parent background is checked only by the Browser test axe run; the unit test covers --bg, --panel and --card.

Do not change anything the validation did not flag.
```

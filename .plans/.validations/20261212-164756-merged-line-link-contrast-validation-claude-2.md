**Validation round:** 2

## Plan validation: 20261212-164756-merged-line-link-contrast.md

**Verdict:** APPROVE

All four round-1 fixes are in the plan (Step 3 `audience: both` with a `customer` `en` text; How to verify greps `--link:#005cc5`; Step 2 parses the first `:root {` block and asserts each token; no fallback for the 14% mix). Every path, symbol, color value and contrast number I checked is correct. The new unit test fails on main. No blocking issues.

### Blocking issues

None.

### Non-blocking concerns

- [Test precision] The `.mergedline` rule spans two lines (`apps/dashboard/features/plans/plan-tree.css:18-19`; the `background:color-mix(in srgb, var(--merge) 14%, transparent)` is on line 19), and `.mergedline a` (line 20) and `.mergedline .mini` (line 21) also start with `.mergedline`. — Suggestion: Step 2 can say that the percent regex matches `color-mix(in srgb, var(--merge) <n>%, transparent)` inside the `.mergedline {` rule body (multi-line), not the first line that starts with `.mergedline`. The plan text already implies it; this only makes the implementer's regex choice explicit.
- [Test math] The helper is described as "the sRGB mix of two hex colors at a percent (the same math as `color-mix(in srgb, A p%, B)`)", but the CSS mixes with `transparent`, not with the page color. The painted color is `--merge` at alpha 0.14 composited over the background, which gives the same numbers as `mix(--merge, bg, 14%)` (I checked: light over `--bg` gives #e0dcee, over `#ffffff` gives #e8e2f2, as the plan says). — Suggestion: one sentence in Step 2 that the test mixes `--merge` with each background because `transparent` composited over that background gives the same color.
- [Margin] Dark `--link` #79b8ff on the merged line over `--card` is 4.68:1 (my hand calculation: 4.676). The test does not round the mix to integer hex, so its value can differ by about 0.01 from the plan's number; still above 4.5. No change needed; noted so a later tweak of `--merge` or the 14% in the dark theme is known to be close.
- [Scope, info] `apps/dashboard/features/sprints/sprint-share.js:45` also holds `#0366d6` (`going` state color of the share image). It is not a link and not `--link`, so the plan correctly leaves it out. No change.

### Edge cases the plan should address

None beyond the notes above. Checked: no other rule overrides `--link` (only `base.css:7` and `base.css:14`, plus the separate tokens of `features/qa/qa-reports.mjs:139-140`); no `prefers-color-scheme` CSS override in the page (the theme is set by `data-theme` from `page/js/main.js:66`); no test or Swift file pins `#0366d6` or `--link`.

### Verified facts

- `apps/dashboard/page/js/shell/base.css:2-4` comment ("a step ... darker (light) ... keeps 4.5:1 contrast"), `:root {` dark block lines 5-11 with `--link:#79b8ff`, `--sel:#39414a`, `--merge:#b392f0`; light block lines 12-18 with `--bg:#f6f8fa`, `--panel:#ffffff`, `--card:#ffffff`, `--run:#0366d6`, `--link:#0366d6`, `--sel:#e2e5e9`, `--gitM:#005cc5`, `--merge:#5a32a3`. Later `:root {` blocks at lines 20-22 and 39/42 hold only `--fs`, `--scw`, `--asw`, so "the first `:root {` block" is the dark token block.
- `apps/dashboard/features/plans/plan-tree.css:19` 14% mix; line 20 `.mergedline a { ... color:var(--link); ...}`.
- The `--link` consumer list of Context matches `grep -rn -e "--link"` exactly (buttons.css:38,39,46; review.css:157; board.css:17; lanes.css:31; plan-tree.css:20; cards.css:63,102; qa-reports.mjs own tokens).
- Contrast numbers (hand calculation with the WCAG 2 formula): light #0366d6 on #e0dcee = 4.04, on `--sel` #e2e5e9 = 4.29; #005cc5 on #e0dcee = 4.69, on #e2e5e9 = 4.98; dark #79b8ff on the mix over #2f363d = 4.68. All match the plan.
- Tests fail on main: light `--link` #0366d6 gives 4.04 (< 4.5) on the merged line over `--bg` and 4.29 on `--sel`.
- Reference: `apps/dashboard/test/dashboard-activity-bar.test.mjs:12` `const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');` and line 178 reads `../page/js/shell/base.css`. Mirrored.
- `package.json:9` test glob includes `apps/*/test/*.test.mjs`, so the new file runs under `npm test`. `apps/dashboard/test/theme-contrast.test.mjs` does not exist yet.
- `changelog.d/README.md:38-46` asks `both` for a changed screen; `changelog.d/AGENTS.md:6` asks a `customer` `en` text for it. Step 3 complies. File name pattern `<date>-<slug>.yaml` matches `changelog.d/README.md:9`. `changelog-validate.mjs:220` also counts untracked files, so it passes before the commit.
- `docs/roadmap.md`: `grep -n -i -e contrast -e theme -e axe` finds nothing, as the plan says. No open decision is taken.
- How to verify: `check-slot.mjs` rows exist in AGENTS.md **Commands**; allow rules `Bash(node .claude/scripts/check-slot.mjs *)` (settings.json:38), `Bash(node .claude/scripts/changelog-validate.mjs*)` (:49), `Bash(grep *)` (:25); no deny rule (settings.json:55-70) matches. The grep `-e "--link:#005cc5"` finds nothing on main (light is `--link:#0366d6`, `--gitM:#005cc5` does not match), so it can fail.
- Not verified here (outside a read-only review): open-PR overlap (`gh pr list`) and the painted axe result; the Browser test covers the latter.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-164756-merged-line-link-contrast.md. A validation found the issues below. There is no blocking item; the items are optional and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Step 2, say that the percent regex reads `color-mix(in srgb, var(--merge) <n>%, transparent)` inside the body of the `.mergedline {` rule, which spans two lines, not inside `.mergedline a` or `.mergedline .mini` (evidence: apps/dashboard/features/plans/plan-tree.css:18-21).
2. In Step 2, add one sentence: the test mixes `--merge` with each page background at the read percent, because `color-mix(..., transparent)` painted over that background gives the same color (evidence: apps/dashboard/features/plans/plan-tree.css:19).

ADD THESE EDGE CASES:
- None.

Do not change anything the validation did not flag.
```

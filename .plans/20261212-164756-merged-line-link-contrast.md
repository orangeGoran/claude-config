# Plan: The PR merged line link passes the 4.5:1 color contrast in the light theme

- **Base**: main
- **Tickets**: #236
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

The GitHub link in the PR merged line ("✓ PR #<n> was merged") fails the axe color-contrast check in the light theme: 4.04:1 against the 4.5:1 that WCAG AA asks for normal text. This plan makes the light theme link color one step darker, so this link passes 4.5:1 on the merged line over each page background (`--bg`, `--panel`, `--card`), and links on a selected row (`--sel`) pass too. These are the backgrounds the test checks. The dark theme does not change.

## Context

- Parent plan sections: none. The ticket is a follow-up of the PR merged card run ([PR #235](https://github.com/orangeGoran/claude-config/pull/235)); `docs/roadmap.md` has no theme or contrast section (`grep -n -i -e contrast -e theme -e axe docs/roadmap.md` finds nothing).
- Measured contrast (a Node one-liner with the WCAG luminance formula, run in this session; the merged line background is `color-mix(in srgb, var(--merge) 14%, transparent)` over the page background):
  - Light, `--link` #0366d6 on the merged line over `--bg` #f6f8fa (mix #e0dcee): 4.04:1 (the ticket's 4.03:1). Over `--card` #ffffff (mix #e8e2f2): 4.28:1. On `--sel` #e2e5e9 (a selected row): 4.29:1.
  - Light, #005cc5 on the same backgrounds: 4.69:1, 4.97:1, 4.98:1. On #ffffff: 6.29:1.
  - Dark, `--link` #79b8ff on the merged line: lowest 4.68:1 (over `--card` #2f363d). On `--sel` #39414a: 4.98:1. The dark theme passes and does not change.
- Why the token and not only the merged line: `--link` #0366d6 also fails on `--sel` (4.29:1), so other links on a selected or tinted row fail the same check. The comment above the tokens in `apps/dashboard/page/js/shell/base.css` already says that a few text colors are a step darker in the light theme "so small text on tinted chips keeps 4.5:1 contrast". #005cc5 is already a value of the light theme (`--gitM`), so the change adds no new color.
- Other users of `--link` (`grep -rn -e "--link" apps/dashboard/page apps/dashboard/features`): `a` and `.mdc a` and `.plink` in `page/js/shell/buttons.css`, `details.mdfold > summary` in `page/js/pr/review.css`, `.bcol.proposed .bchead` in `page/js/ship/board.css`, the focus outline of `.lanes .lsubt` in `page/js/drawers/lanes.css`, `.mergedline a` in `features/plans/plan-tree.css`, two summaries in `features/checklist/cards.css`. All get the darker blue in the light theme; each gets more contrast, none gets less. `features/qa/qa-reports.mjs` has its own `--link` tokens and does not change.
- Open PRs checked for overlap (`gh pr list --state open`): no open PR changes `page/js/shell/base.css` or `features/plans/plan-tree.css`. [PR #235](https://github.com/orangeGoran/claude-config/pull/235) changes `page/js/pr/merged.css` only.
- Related ticket not merged: #202 names low contrast on `#pageDash`, a different element with a different color; this plan does not cover it.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: none.

## Decisions taken for the owner

- **Fix at the theme token:** change the light theme `--link` from #0366d6 to #005cc5, not a separate merged line token. Reason: #0366d6 also fails on `--sel` (4.29:1), the theme comment already uses "a step darker for 4.5:1", and #005cc5 is an existing theme value (`--gitM`).
- **Keep the dark theme `--link` #79b8ff.** Reason: its lowest measured pair on the changed backgrounds is 4.68:1.
- **Keep `--run` #0366d6.** Reason: `--run` colors the live dot and chips, not links; the ticket is about links.

## Hard rules

- Restart after dashboard changes: the change is in `apps/dashboard/page/js/shell/base.css`. The pipeline runs in a worktree, so its report lists `npm run restart` under Open items for after the merge.
- No npm dependencies: none added; the test uses `node:test`, `node:assert` and `node:fs`.
- Public repo: no private data: only color values and made-up names in the test.
- Global rules affect every project: not touched (no root CLAUDE.md or skills/ change).
- Never stop processes by name: the browser test stops its test dashboard by its PID.
- Tests for logic changes: no logic change; a new test still guards the contrast, so a later token change cannot bring the failure back.
- Docs: current state only: the base.css comment stays current; no doc describes the link color.

## Contracts

None.

## Reference implementation

- Closest existing pattern: the light theme tokens in `apps/dashboard/page/js/shell/base.css` that are already "a step darker" for contrast (`--ok` #116329, `--warn` #9a6700), and the CSS assertions in `apps/dashboard/test/dashboard-activity-bar.test.mjs` (the test that reads `../page/js/shell/base.css` with `readFileSync`).
- Files read end to end: `apps/dashboard/page/js/shell/base.css` (the token block, lines 1–25), `apps/dashboard/features/plans/plan-tree.css` (the `.mergedline` rules), the `read()` helper and the base.css test of `apps/dashboard/test/dashboard-activity-bar.test.mjs`.
- Mirror: `read('../page/js/shell/base.css')` in `dashboard-activity-bar.test.mjs` → the same read in the new `apps/dashboard/test/theme-contrast.test.mjs`.
- Deviations: the new test computes the WCAG contrast from the token values instead of a regex match on one rule — a regex on the hex value would pass with any other failing color.

## Affected files

- `apps/dashboard/page/js/shell/base.css` — modified: the light theme `--link` value becomes #005cc5.
- `apps/dashboard/test/theme-contrast.test.mjs` — new: contrast checks of `--link` on the merged line and on `--sel`, both themes.
- `changelog.d/20261212-merged-line-link-contrast.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new test file sits in `apps/dashboard/test/`, which the `npm test` glob `apps/*/test/*.test.mjs` of `package.json` already runs.

## Breaking changes

None. The token name stays; only its light theme value changes.

## Steps

1. In `apps/dashboard/page/js/shell/base.css`, in the `:root[data-theme="light"]` block, change `--link:#0366d6` to `--link:#005cc5`. Leave `--run:#0366d6` and the dark block unchanged.
2. Add `apps/dashboard/test/theme-contrast.test.mjs` (node:test). It reads `../page/js/shell/base.css` and `../features/plans/plan-tree.css` with `readFileSync(new URL(rel, import.meta.url))`. It parses the dark tokens from the first `:root {` block of base.css (the one that holds `--link`; base.css has more `:root {` blocks, for `--fs`) and the light tokens from the `:root[data-theme="light"] {` block, with a regex per token, and asserts that each token it needs (`--bg`, `--panel`, `--card`, `--sel`, `--merge`, `--link`) is found in both blocks. A small pure helper computes the relative luminance (WCAG 2 formula), the contrast ratio, and the sRGB mix of two hex colors at a percent (the same math as `color-mix(in srgb, A p%, B)`). Read the merge mix percent from the `.mergedline` rule of plan-tree.css (`color-mix(in srgb, var(--merge) 14%, transparent)`), so a change of that rule changes the test. There is no fallback percent: the test fails with a clear message when it cannot find that rule or its percent. The `package.json` `test` script already covers it (its glob `apps/*/test/*.test.mjs`).
3. Add `changelog.d/20261212-merged-line-link-contrast.yaml` with `/changelog-entry` (`kind: fixed`, `audience: both`, `scope: dashboard`, with a `customer` `en` text: in the light theme, links are a darker blue and are easier to read on tinted and selected rows, such as the PR merged line). `changelog.d/README.md` (## Choose an audience) asks for `both` for a changed screen.

## Tests

### Unit tests

- For each theme, `--link` on the merged line background over `--bg`, `--panel` and `--card` (the mix of `--merge` at the percent read from plan-tree.css) is at least 4.5. Fails on main: light over `--bg` is 4.04.
- For each theme, `--link` on `--sel` is at least 4.5. Fails on main: light is 4.29.
- `.mergedline a` still takes its color from `var(--link)` (a regex on plan-tree.css), so the token check covers the merged line link.
- A missing token or a missing `.mergedline` mix rule fails the test with a message (asserted through the parse helper on a short made-up CSS text), so the contrast checks cannot pass by skipping.
- The helper: contrast of #000000 on #ffffff is 21 (to two decimals) and of a color on itself is 1, so a broken formula fails.

### End-to-end tests

None — no endpoint changes.

### Harness constraints

The unit test checks the token values and the mix formula, not the painted pixels. The real check of the painted page (axe color-contrast on the merged line) goes into the Browser test below.

### AI output

None.

## Browser test

- Routes: `/` with a plan open whose PR is merged (the plan view shows the "✓ PR #<n> was merged" line).
- Siblings: links in the markdown of the open plan (`.mdc a`), the `.plink` links, a folded `details.mdfold` summary in the PR review, the checklist `.ck-ask-more` summary, and a link on a selected row (`--sel`).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, light theme and dark theme.
- Account and data: a test dashboard (`DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`, stopped by its PID) under a throwaway HOME, with one made-up project in the test's own folder that has one plan with a merged PR. Take the port from a free-port check (as `freePort()` in `features/conductor/conductor-helpers.mjs` does), never a fixed port that can hold a stale test dashboard. Before any scripted click or post, read `/api/state` and check that every project root is inside the test's own folder (apps/dashboard/AGENTS.md, "A test dashboard proves it is its own before it writes"); stop when one is not.
- What to compare: the old app on http://127.0.0.1:4899 against the new code. Run axe on the plan view in the light theme: the old code has the color-contrast finding on `.mergedline a` (about 4.03:1); the new code has no color-contrast finding on it. The dark theme looks the same on both. The siblings show the darker blue in the light theme and no new axe finding.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/theme-contrast.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-activity-bar.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
grep -n -e "--link:#005cc5" apps/dashboard/page/js/shell/base.css
```

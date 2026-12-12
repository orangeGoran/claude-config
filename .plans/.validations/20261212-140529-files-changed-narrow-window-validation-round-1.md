# Validation round 1: 20261212-140529-files-changed-narrow-window

- Claude (plan-validator): ON, APPROVE WITH CHANGES — `20261212-140529-files-changed-narrow-window-validation-claude-1.md`
- Codex (validate-plan): ON, NEEDS REWORK — `20261212-140529-files-changed-narrow-window-validation-codex-1.md`
- Regressions from the previous round: none (first round of this run)

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The fake ctx of drawFakeFiles() lacks narrowDiff and watchNarrow, so three file-list tests throw | VALID | `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` → `drawFakeFiles()` ctx has no such names | Step 8 adds both to the fake ctx; Breaking changes lists the consumer; step 5 places the calls after the `df.error` return |
| F2 | Claude (blocking) | `docs/plans-dashboard.md` describes Files changed (minimap, divider, list drag); the plan said no doc does | VALID | `docs/plans-dashboard.md`, the **Files changed** item | New step 10 and an Affected files line; Hard rules updated |
| F3 | Codex (blocking) | Putting the shown split in the view key loses the scroll place on a width redraw | VALID | `monaco.js` → `drawFilesView()`, the `view` and `keepTop` lines | Step 5: the view keys stay on `ctx.diffSplit`; new decision bullet; browser step 4 checks the place |
| F4 | Codex (blocking) | `changelog-validate.mjs` is not in the AGENTS.md Commands table, but is in How to verify | PARTIALLY VALID | It has an allow rule in `.claude/settings.json` and is named by `changelog.d/AGENTS.md` and `/changelog-entry`, but the root rule takes skill commands only from the table or package.json | Removed from How to verify; `/changelog-entry` (step 11) runs it |
| F5 | Claude (should fix) | Add page-modules-c.test.mjs (existing diffHtml tests) to How to verify | VALID | `page-modules-c.test.mjs` holds the diffHtml test | The narrow diffHtml test moves there; verify row added |
| F6 | Claude (should fix) | The activity-bar verify row cannot fail from this change | VALID | the plan does not touch activity-bar | Row removed |
| F7 | Claude (should fix) | Mirror the existing `narrow()` in `page/js/shell/activity-bar.js` | VALID | `activity-bar.js` → `const narrow = () => matchMedia('(max-width:600px)').matches` | Named in Reference implementation |
| F8 | Claude (should fix) | `.pdiff { min-height:0 }` in the stacked layout | VALID | `.pdiff` is a flex child of the column `.prfiles` | Added to step 7 |
| F9 | Codex (should fix) | Behavior test of the width redraw, not only source text | VALID | `drawFilesView()` can be driven by the fake ctx harness | New unit test "The width redraw"; step 5 registers once per ctx so the cached module re-registers per test |
| F10 | Codex (should fix) | Browser data for the no-PR route | VALID | `renderLocalTab()` in `selected-lines.js` | Account and data names both routes and the test server command |
| F11 | Claude (edge) | The emptyFeature fallback returns '' from watchNarrow | VALID | `main.js` → `const emptyFeature = () => ''` | Step 5: never call the returned value |
| F12 | Codex / Claude (edge) | Resize with the saved One column, while the whole file loads, long chip, short window | VALID | — | Browser steps 4 and 4b |
| F13 | Codex (edge) | A resize while the search box composes text | PARTIALLY VALID | `drawFilesView()` already puts the focus and the caret back (`caret` and `setSelectionRange`); a redraw happens only when the window crosses 600 px | No plan change |
| F14 | Claude (edge) | A resize during a Monaco divider drag | INVALID for this plan | At 600 px or less there is no side divider (one column); the crossing redraw ends a drag as any repaint does today | No plan change |

Found by only one validator: F1, F2, F5–F8, F11, F14 (Claude); F3, F4, F9, F10, F13 (Codex).

## Validation response

Accepted and applied: F1, F2, F3, F4 (partly), F5–F12. Rejected with evidence: F13 (the caret is restored already), F14 (no divider in the narrow layout). Owner questions: none.
